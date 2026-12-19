// The service supplies a clock, never a second set of credentials or requests.
// Both entry points below go through the foreground sampler's auth, rate and retry guards.
export const periods = [10,30,60]
export function dueForBackground(row,interval,now) {
  if(!row || row.busy || row.halt || row.manualOnly || !periods.includes(interval))return false
  if(!row.startedAt || now<row.startedAt)return true
  const delay=Math.min(120,interval*2**Math.min(4,row.failures||0))*1000
  return now-row.startedAt>=delay-350
}

export function createWidgetControl({native, tick, refresh, openSite, changed, hidden, allowed, now=Date.now}){
  if(!native)return null
  const {platform,plugin}=native
  const apple=platform==='ios'
  let state={running:false,interval:30,supported:false,shared:false,ready:false}
  let busy=false,lastRefresh=-Infinity,requested=false,revision=0
  const handles=[]
  let pendingSite=null,attachment=0
  const hasInbox=apple&&typeof plugin.takeWidgetTap==='function'
  async function takeTap(){
    if(!hasInbox||hidden()||!handles.length)return
    const token=attachment
    try{
      const tap=await plugin.takeWidgetTap()
      if(token!==attachment||!allowed())return
      if(tap?.action==='site')openStation(tap)
      else if(tap?.action==='refresh')request()
    }catch{}
  }
  function openStation(event){
    const id=event?.id
    if(!apple||!openSite||typeof id!=='string'||id.length!==32||!/^[a-f0-9]+$/.test(id))return
    if(!allowed()){pendingSite=null;return}
    if(hidden()){pendingSite=id;requested=false;return}
    pendingSite=null
    openSite(id)
  }
  function update(raw){
    revision++
    state={running:raw?.running===true,interval:periods.includes(raw?.interval)?raw.interval:30,
      supported:!apple||raw?.supported===true, shared:!apple||raw?.shared===true,ready:true}
    changed(state)
    return state
  }
  async function inspect(){
    const ticket=revision
    try {
      const raw=await (apple?plugin.liveStatus():plugin.monitorStatus())
      if(revision===ticket)update(raw)
    }catch{
      if(revision===ticket){state={...state,ready:false};changed(state)}
    }
    return state
  }
  function request(inPlace=false){
    pendingSite=null
    if(!allowed())return false
    if(hidden()&&(apple||!state.running||inPlace!==true)){requested=true;return false}
    requested=false
    const time=now()
    if(time>=lastRefresh && time-lastRefresh<3000)return false
    lastRefresh=time
    Promise.resolve().then(refresh).catch(()=>{})
    return true
  }
  async function attach(){
    if(handles.length)return
    try{
      if(hasInbox){
        handles.push(await plugin.addListener('widgetTap',takeTap))
        await takeTap()
      }else{
        handles.push(await plugin.addListener('manualRefresh',event=>request(!apple&&event?.inPlace===true)))
        if(apple&&openSite)handles.push(await plugin.addListener('openSite',openStation))
      }
      if(!apple){
        handles.push(await plugin.addListener('monitorState',update))
        handles.push(await plugin.addListener('monitorTick',event=>{
          if(state.running&&hidden()&&allowed()&&periods.includes(event?.interval))tick(event.interval)
        }))
      }
      await inspect()
    }catch{
      await detach()
      state={...state,ready:false}
    }
  }
  async function detach(){
    attachment++
    pendingSite=null;requested=false
    for(const handle of handles.splice(0))try{await handle.remove()}catch{}
  }
  async function setRunning(on,interval){
    if(busy)return state
    if(on&&(!allowed()||hidden()))throw Error('请在前台打开已连接的站点。')
    if(on&&!apple&&!periods.includes(interval))throw Error('请选择刷新间隔。')
    busy=true
    try{
      const result=apple?await (on?plugin.startLive():plugin.stopLive()):
        await (on?plugin.startMonitor({interval}):plugin.stopMonitor())
      update(result)
      if(on && !allowed()){
        update(await (apple?plugin.stopLive():plugin.stopMonitor()))
      }
      if(state.running!==on)throw Error()
      if(on)request()
      return state
    }catch{
      await inspect()
      throw Error(on?(apple?'开启失败，请检查实时活动权限与小组件签名。':'开启失败，请检查通知权限和系统后台运行限制。'):'停止未确认，请检查系统状态。')
    }finally{busy=false}
  }
  return {
    apple,attach,detach,inspect,setRunning,
    get state(){return state},
    resume(){
      void inspect()
      void takeTap()
      if(pendingSite&&!hidden()){
        const id=pendingSite
        pendingSite=null
        openStation({id})
        return false
      }
      return requested&&request()
    },
    invalidate(){
      attachment++
      pendingSite=null;requested=false
      if(!busy&&state.running)void setRunning(false).catch(()=>{})
    }
  }
}
