import {widgetIdentity} from './android-widget.mjs'
import {pairOf,limitOf} from '../core/codes.mjs'

// Do not spread the station into the native grant. Only validated grouping
// fields accompany the existing explicit widget authorization payload.
function scopeFields(s,ids){
 const fields={}
 if(['front','pool','solo'].includes(s.role))fields.role=s.role
 for(const key of ['billable','own','includeTraffic','includeCapacity','includeBilling']){
  if(typeof s[key]==='boolean')fields[key]=s[key]
 }
 if(Array.isArray(s.parents))fields.parents=[...new Set(s.parents.filter(id=>
   typeof id==='string'&&id!==s.id&&ids.has(id)))]
 return fields
}

// The extension never receives a stored app credential, login or session.
// Only a deliberately entered scoped key may be written, using platform secure storage.
export function refreshConfig(sites,show,suspend=false,android=null){
 const ids=new Set(),scope=[]
 for(const s of sites){
  if(!s.enabled||typeof s.id!=='string'||!/^[a-f0-9]{32}$/.test(s.id)||ids.has(s.id))continue
  ids.add(s.id);scope.push(s)
  if(scope.length===64)break
 }
 const config={suspend,showAmounts:show===true&&!suspend,sites:suspend?[]:scope.map((s,i)=>({
  ...(android?widgetIdentity(s,i):{}),...scopeFields(s,ids),
  id:s.id,url:s.url,per:s.per,...(s.billingGroup?{billingGroup:s.billingGroup,billingFactor:s.billingFactor}:{})
 }))}
 if(android&&!suspend){
  const codes=pairOf(android.codes)
  config.minutes=[5,15,30,60].includes(android.minutes)?android.minutes:5
  config.codes=codes
  config.limits=codes.map((_,i)=>limitOf(android.limits?.[i]))
 }
 return config
}

export function makeWidgetAccess({nativeWidget,open,head,btn,esc,modal,selectHTML,roster,costs,suspended,history,back,androidOptions}){
 let last='', grants=new Set(), pending=Promise.resolve(false)
 function sync(force=false){
  const config=refreshConfig(roster(),costs(),suspended(),androidOptions?.())
  const next=JSON.stringify(config)
  if(!force&&last===next)return pending
  last=next
  pending=pending.then(async()=>{
   if(next!==last)return false
   try{
    const res=await nativeWidget()?.plugin.syncRefreshSites(config)
    if(!res||!Array.isArray(res.ids))throw Error()
    grants=new Set(res.ids)
    return true
   }catch{
    if(next===last)last=''
    grants.clear()
    return false
   }
  })
  return pending
 }
 async function resume(){
  if(!await sync()||suspended()||!grants.size||!history)return
  try{
   const ticket=last
   const {samples}=await nativeWidget().plugin.widgetTrendCache()
   if(!Array.isArray(samples)||ticket!==last||suspended())return
   const enabled=new Map(roster().map(s=>[s.id,s]))
   for(const point of samples.slice(-4608).sort((a,b)=>a.at-b.at)){
    const s=enabled.get(point.id)
    if(grants.has(point.id)&&s)history.record(s,{users:point.v,at:point.at})
   }
  }catch{}
 }
 async function show(){
  const sites=roster().slice(0,64)
  open(head('原地刷新授权')+'<div id="widgetGrant" class="panel">'+
   (sites.length?'<label>选择站点'+selectHTML('accessSite',sites.map(s=>[s.id,s.name]),sites[0].id,'选择站点')+'</label>'+
    '<div id="accessTarget" class="dim"></div><label>组件专用受限 Key<input type="password" id="widgetKey" maxlength="512" spellcheck="false" autocapitalize="none" autocomplete="new-password" placeholder="adm_sc_…"></label>'+
    '<p>仅用于桌面独立刷新，不共享主程序登录。最多授权 5 个站点。</p>':'<p>请先登录并启用站点</p>')+
   '<p id="accessNote" role="status"></p><div class="row">'+btn('grant-back','返回',null,'big soft')+
   (sites.length?'<div class="grow"></div>'+btn('grant-revoke','移除授权',null,'big danger')+btn('grant-save','保存',null,'big primary'):'')+
   '</div></div>')
  const area=modal.querySelector('#widgetGrant'),select=area.querySelector('#accessSite')
  const field=area.querySelector('#widgetKey'),note=area.querySelector('#accessNote')
  const save=area.querySelector('[data-act=grant-save]'),revoke=area.querySelector('[data-act=grant-revoke]')
  const current=()=>roster().find(s=>s.id===select?.value&&sites.some(x=>x.id===s.id&&s.url===x.url))
  let ready=false
  function showSite(){
   if(!area.isConnected||!select)return
   const s=current()
   area.querySelector('#accessTarget').textContent=s?.url||'站点已变更'
   revoke.hidden=!s||!grants.has(s.id)
   save.disabled=!s||!ready
   note.textContent=!ready?'正在确认共享权限…':!s?'站点不可用':grants.has(s.id)?'本机已配置，留空保留原授权':'未配置 · 仅本机快照'
  }
  area.querySelector('[data-act=grant-back]').onclick=back
  if(!select)return
  select.addEventListener('change',()=>{field.value='';showSite()})
  async function apply(remove){
   const s=current()
   if(!s||!ready||suspended()||save.disabled)return
   let key=remove?'':field.value.trim()
   if(!remove&&!key&&grants.has(s.id))return back()
   if(!remove&&!/^adm_sc_[A-Za-z0-9._~-]{8,505}$/.test(key)){note.textContent='请使用受限只读 Key';return}
   select.disabled=field.disabled=save.disabled=revoke.disabled=true
   field.value='';note.textContent='保存中…'
   try{
    const res=await nativeWidget().plugin.setRefreshKey({id:s.id,url:s.url,key})
    if(!Array.isArray(res?.ids))throw Error()
    grants=new Set(res.ids)
    if(area.isConnected){showSite();note.textContent=remove?'已移除授权':'已保存，请在主屏点刷新验证'}
   }catch{note.textContent='保存失败，请检查权限或授权站点数量（最多 5 个）'}
   finally{key='';select.disabled=field.disabled=save.disabled=revoke.disabled=false}
  }
  save.onclick=()=>apply(false)
  revoke.onclick=()=>apply(true)
  showSite()
  ready=await sync(true)
  showSite()
  if(!ready)note.textContent='暂时无法访问组件共享空间'
 }
 return {show,sync,resume}
}
