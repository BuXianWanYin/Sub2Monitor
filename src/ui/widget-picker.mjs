import {actionLabel} from './controls.mjs'
import {widgetOptions} from './error-options.mjs'
import {createWidgetFrames,widgetFrames} from './layout.mjs'
import {format,readable} from './stats.mjs'

export const modes={vertical:'纵向',horizontal:'横排',compact:'紧凑',site:'独立窗口',overview:'经典总览',bar:'横条'}
const primary=Object.keys(modes).slice(0,4)
const array=v=>Array.isArray(v)?v:[]
const validMode=m=>Object.hasOwn(modes,m)?m:'vertical'
const escape=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const dot=site=>'<i class="wp-dot" style="background:'+(/^#[0-9a-f]{6}$/i.test(site.color)?site.color:'#2164ef')+'"></i>'
export function selection(visible,ids){
 const wanted=new Set(array(ids))
 return visible.filter(x=>!wanted.size||wanted.has(x.site.id))
}
// Build only from already sampled frames. Don't send site settings or feed rows.
export function widgetPacket(list,minutes,costs,preview,status={},request={},build=widgetFrames){
 const action=request.action||'sync'
 const ids=array(request.ids??status.ids)
 const subset=action==='open'&&request.mode==='site'?array(status.ids):ids
 const visible=subset.length?selection(list,subset):list
 const {snapshot,combined,sites}=build(list,visible,minutes,costs,preview)
 const config=widgetOptions()
 if(config.codes.join()!=='429,529'||config.limits.some(Boolean)){
  for(const x of [snapshot,combined,...sites])Object.assign(x,config)
 }
 return {action,ids,preview,snapshot,combined,sites,...(action==='capsule'?{enabled:request.enabled===true}:{}),...(action==='open'?{mode:validMode(request.mode)}:{})}
}

export function createPicker({host,modal,open,dismiss,inform,icon,head,read}){
 let state={mode:'vertical',open:false,ids:[],detached:[]}
 const mac=host.platform==='darwin'
 const build=createWidgetFrames()

 function status(next){
  if(!next||typeof next.open!=='boolean')return
  state={capsule:mac&&next.capsule===true,open:next.open,mode:validMode(next.mode),ids:array(next.ids),detached:array(next.detached)}
  if(!state.open&&!state.detached.length&&!state.capsule)build.clear()
  // The settings menu can stay cached while the capsule closes from its own window.
  if(mac){
    const toggle=modal.querySelector?.('[data-act="capsule"]')
    if(toggle)toggle.setAttribute('aria-checked',String(state.capsule))
  }
  if(modal.open)modal.querySelector('#widgetPanel')?.refreshState?.()

 }
 // First send restores the saved window set. Keep the roster current across
 // pause/remove and preview transitions, even when no windows are open.
 // The tray asks us for the latest frame before opening, never a stale one.
 let lastRoster=null,inFlight=0,initialized=false
 async function send(request={},force=false){
  const {list,minutes,costs,preview}=read()
  const idle=!state.open&&!state.detached.length&&!state.capsule&&!inFlight
  if(!request.action&&!force&&idle&&lastRoster&&lastRoster.preview===preview&&
     lastRoster.costs===costs&&lastRoster.ids.length===list.length&&
     list.every((x,i)=>lastRoster.ids[i]===x.site.id))return
  lastRoster={preview,costs,ids:list.map(x=>x.site.id)}
  inFlight++
  try{
   const packet=widgetPacket(list,minutes,costs,preview,state,request,build)
   if(idle&&!request.action)build.clear()
   return await host.invoke('widget',packet)
  }catch(error){
   build.clear()
   lastRoster=null // let the next successful poll re-establish the bridge
   throw error
  }finally{inFlight--}
 }
 async function show(){
  const response=await host.invoke('widget',{action:'status'})
  status(response)
  const {list}=read()
  if(!list.length){inform('请先启用站点');return}
  const ids=list.map(x=>x.site.id)
  const combo=new Set(selection(list,state.ids).map(x=>x.site.id))
  if(!combo.size)for(const id of ids)combo.add(id)
  const independent=new Set(ids)
  let mode=state.mode==='site'?'vertical':state.mode
  const selected=()=>mode==='site'?independent:combo
  const segment=key=>'<button type="button" data-layout="'+key+'">'+modes[key]+'</button>'
  const choices=list.map(({site},i)=>'<button type="button" data-pos="'+i+'" role="checkbox">'+dot(site)+'<b>'+escape(site.name)+'</b><span class="wp-value"></span><span class="wp-live"></span><span class="wp-tick"></span></button>').join('')
  open(head('桌面挂件')+
   '<div id="widgetPanel"><div class="wp-label">显示方式<button type="button" id="wpMore" aria-controls="wpLegacy">更多布局 '+icon('arrow',13)+'</button></div>'+
   '<div class="wp-tabs">'+primary.map(segment).join('')+'</div><div id="wpLegacy" class="wp-tabs" hidden>'+segment('overview')+segment('bar')+'</div>'+
   '<div class="wp-label">显示站点</div><button type="button" id="wpToggle" aria-controls="wpChoices" aria-expanded="true"><span id="wpDots"></span><b></b>'+icon('arrow')+'</button>'+
   '<div id="wpChoices" role="group" aria-label="选择站点">'+choices+'</div>'+
   '<div class="ux-miniatures" aria-hidden="true"></div><div id="wpHint" aria-live="polite"></div><div class="wp-actions"><button type="button" id="wpClose"></button><button type="button" id="wpAll">全选</button>'+
   '<button type="button" id="wpApply" class="primary"></button></div></div>')
  const panel=modal.querySelector('#widgetPanel')
  const $=sel=>panel.querySelector(sel)
  const tabs=panel.querySelectorAll('[data-layout]')
  const rows=panel.querySelectorAll('[data-pos]')
  const legacy=$('#wpLegacy'),toggle=$('#wpToggle'),choicesBox=$('#wpChoices')
  const submit=$('#wpApply'),close=$('#wpClose'),hint=$('#wpHint')
  legacy.hidden=primary.includes(mode)
  const chosen=()=>ids.filter(id=>selected().has(id))
  const opened=()=>chosen().filter(id=>state.detached.includes(id))
  function paintValues(){
   const map=new Map(read().list.map(x=>[x.site.id,x.frame]))
   rows.forEach((b,i)=>{
    const frame=map.get(ids[i])
    const value='并发 '+format(readable(frame)?frame.users:null)
    const el=b.querySelector('.wp-value')
    if(el.textContent!==value)el.textContent=value
   })
  }
  function paint(){
   const single=mode==='site',set=selected(),n=set.size
   const openCount=opened().length
   const count=n-openCount
   const limit=single&&state.detached.length+count>24
   tabs.forEach(b=>b.setAttribute('aria-pressed',b.dataset.layout===mode))
   $('#wpMore').setAttribute('aria-expanded',String(!legacy.hidden))
   $('#wpMore').firstChild.nodeValue=legacy.hidden?(!primary.includes(mode)?modes[mode]+' ':'更多布局 '):'收起布局 '
   $('#wpDots').innerHTML=list.filter(x=>set.has(x.site.id)).slice(0,6).map(x=>dot(x.site)).join('')
   $('#wpToggle b').textContent='已选 '+n+' / '+ids.length+' 站'
   rows.forEach((b,i)=>{
    b.setAttribute('aria-checked',String(set.has(ids[i])))
    b.querySelector('.wp-live').textContent=state.detached.includes(ids[i])?'独立显示':''
   })
   actionLabel($('#wpAll'),'all',n===ids.length?'取消全选':'全选')
   const mini=$('.ux-miniatures')
   const chosen=list.filter(row=>set.has(row.site.id))
   const signature=mode+':'+chosen.map(x=>x.site.id).join(',')
   if(mini.dataset.key!==signature){
    mini.dataset.key=signature;mini.dataset.layout=mode;mini.hidden=!n
    mini.innerHTML=chosen.slice(0,3).map(({site})=>'<div>'+dot(site)+'<b>'+escape(site.name)+'</b><svg width="50" height="14" viewBox="0 0 50 14" aria-hidden="true"><path d="M1 11L8 7L15 9L23 3L29 7L36 5L44 8L49 2" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linejoin="round"/></svg></div>').join('')+(n>3?'<small>+'+(n-3)+'</small>':'')
   }
   hint.textContent=limit?'最多同时打开 24 个挂件':!n?'请选择站点':single?'每站一个独立窗口':state.open?'总览已开启':''
   close.hidden=single?!openCount:!state.open
   actionLabel(close,'close',single?'关闭已选 ('+openCount+')':'关闭总览')
   submit.disabled=!n||limit
   actionLabel(submit,'screen',single?(count?'打开 '+count+' 个挂件':'显示已选挂件'):state.open?'应用布局':'打开挂件')
   paintValues()
  }

  panel.addEventListener('click',async e=>{
   const b=e.target.closest('button')
   if(!b||b.disabled||panel.hasAttribute('aria-busy'))return
   if(b.dataset.layout){
    mode=b.dataset.layout
    if(primary.includes(mode))legacy.hidden=true
   }else if(b.id==='wpMore'){
    legacy.hidden=!legacy.hidden
   }else if(b===toggle){
    choicesBox.hidden=!choicesBox.hidden
    toggle.setAttribute('aria-expanded',String(!choicesBox.hidden))
   }else if(b.hasAttribute('data-pos')){
    const id=ids[+b.dataset.pos],set=selected()
    if(set.has(id))set.delete(id);else set.add(id)
   }else if(b.id==='wpAll'){
    const set=selected()
    if(set.size===ids.length)set.clear()
    else for(const id of ids)set.add(id)
   }else if(b===submit||b===close){
    panel.setAttribute('aria-busy','true')
    const single=mode==='site'
    try{
     const which=chosen()
     const feedback=b===close?
       await host.invoke('widget',{action:'close',mode,ids:single?opened():[]}):
       await send({action:'open',mode,ids:!single&&which.length===ids.length?[]:which})
     status(feedback)
     if(panel.isConnected)dismiss()
    }catch{if(panel.isConnected)hint.textContent='操作未完成，请检查当前挂件状态后重试。'}
    finally{panel.removeAttribute('aria-busy')}
    return
   }
   paint()
  })
  paint()

  panel.refreshState=paint
  panel.refreshValues=paintValues
 }
 return {
  async init(){
   host.onWidget?.(status)
   host.onWidgetFrameRequest?.(()=>{if(initialized)send({},true).catch(()=>{})})
   host.onWidgetSettings?.(()=>{if(modal.open){inform('请先关闭当前对话框');return}show().catch(()=>inform('暂时无法打开挂件设置'))})
   status(await host.invoke('widget',{action:'status'}).catch(()=>null))
  },
  show,
  get capsule(){return !!state.capsule},
  async toggleCapsule(){
   if(!mac)return
   status(await send({action:'capsule',enabled:!state.capsule}))
  },
  sync(){
   initialized=true
   if(modal.open)modal.querySelector('#widgetPanel')?.refreshValues?.()
   send().catch(()=>{})
  }
 }
}
