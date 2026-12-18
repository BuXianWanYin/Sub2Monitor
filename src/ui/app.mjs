import { takeNotice, aggregateFallback } from './notices.mjs'
import releaseConfig from '../../updates.json'
import { createFeed, merge, localEvents, filteredRows, totals } from './alert-feed.mjs'
import { mobileBridge } from '../mobile/bridge.mjs'
import { minAccounts, summarize, format, appendPoint, readable } from './stats.mjs'
import { demoData, demoHistory, demoFrame } from './demo.mjs'
const $=s=>document.querySelector(s), app=$('#app'), cards=$('#cards'), modal=$('#modal')
const host=window.sub2
const palette=['#00b978','#087dff','#9843ff','#ef8b20','#ee5776','#008ca8']
const paths={
 copy:'M8 8h12v13H8zM4 16H3V3h12v2',
 add:'M12 5v14M5 12h14', x:'M6 6l12 12M6 18L18 6', arrow:'M6 9l6 6 6-6', back:'M15 5l-7 7 7 7',
 sliders:'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 down:'M12 4v16m-6-6 6 6 6-6',up:'M12 20V4m-6 6 6-6 6 6', minus:'M5 12h14',
 eye:'M2 12Q12-2 22 12 12 26 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 closed:'M3 3l18 18M2 12q3-4 5-5m4-2q6-1 11 7l-3 4M15 18Q7 20 2 12',
 sync:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
 pin:'M8 3h8l-1 6 4 5H5l4-5-1-6M12 14v7',
 edit:'M5 16 17 4l3 3L8 19l-5 1zM14 7l3 3',
 list:'M4 4h16v6H4zM4 14h16v6H4zM7 7h1m-1 10h1',
 ok:'M4 12l5 5L20 6', more:'M4 12h1m6 0h1m6 0h1',
 pulse:'M1 12h5l3-8 4 16 3-10 2 2h5', power:'M12 2v10M6 5a9 9 0 1 0 12 0',
 bell:'M5 17h14l-2-4V9a5 5 0 0 0-10 0v4zm5 3h4',
 clock:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 7v5l4 2'
}
const icon=(name,n=16)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const btn=(a,label,code,cls='ico',txt=false)=>'<button type="button" class="'+cls+'" data-act="'+a+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+(code?icon(code):'')+(txt||!code?esc(label):'')+'</button>'
const option=(a,label,code)=>btn(a,label,code,'option',true)
const head=(title,back=false)=>'<div class="section-head">'+(back?btn('sites','站点管理','back'):'')+'<h2>'+esc(title)+'</h2><div class="grow"></div>'+btn('dismiss','关闭','x')+'</div>'
const clock=t=>new Date(t).toTimeString().slice(0,8)
const range=m=>m===60?'1 小时':m+' 分钟'
const pref=(k,x)=>{try{const val=localStorage.getItem('s2m:'+k);return val===null?x:JSON.parse(val)}catch{return x}}
const persist=(k,x)=>{try{localStorage.setItem('s2m:'+k,JSON.stringify(x))}catch{}}
let call,offline=false,preview=false,locked=false,sites=[],epoch=0,rangeMin=+pref('range',5)
if(![5,15,30,60].includes(rangeMin))rangeMin=5
let costs=pref('cost',true)!==false,pin=false,job=0,sequence=0
let rows=new Map(),frameTimer,hideTimer
const active=()=>sites.filter(s=>s.enabled)
const dataFor=s=>rows.get(s.id)
const empty=()=>({feed:createFeed(),history:[],frame:null,busy:false,due:0,halt:false,failures:0})
function inform(text){
 clearTimeout(hideTimer)
 const el=$('#snack');el.textContent=text;el.classList.add('show')
 hideTimer=setTimeout(()=>el.classList.remove('show'),3600)
}
function open(content){
 clearPending()
 ++sequence
 modal.innerHTML=content
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function dismiss(){
 clearPending()
 ++sequence;modal.close();modal.replaceChildren()
}
modal.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&(e.target.id==='password'||e.target.id==='code')){e.preventDefault();authenticate(e.target.id==='code'?'verify2fa':'login')}})
modal.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
modal.addEventListener('click',e=>{if(e.target===modal){
 const r=modal.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()
}})
const amt=x=>!costs?'••••':x==null?'—':'$'+x.toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:2})
const short=x=>format(x,true), num=x=>format(x,false)
const pct=(x,p=0)=>x==null?'—':x.toFixed(p)+'%'
const ring=x=>'<i class="ring" style="--v:'+Math.min(100,x??0)+'%;--t:'+(x==null?'#acb6c6':x>=90?'#eb3d50':x>=80?'#ffac0e':'#10b981')+'"></i>'
const metric=(label,value,hint='',prefix='')=>'<div class="metric" title="'+esc(hint||label)+'"><span>'+prefix+esc(label)+'</span><strong>'+value+'</strong></div>'
const mini=(label,v,hint='')=>'<div class="mini" title="'+esc(hint||label)+'"><span>'+label+'</span><b>'+v+'</b></div>'
const supply=(a,b)=>'<b class="'+(a!=null&&b!=null&&a<b?'bad':'')+'">'+num(a)+'</b><em> / '+num(b)+'</em>'
// Alarm history is a separate read-only view; changing the chart range
// affects the two totals, not the already collected event rows.
let openFeed=pref('feed-open',true)!==false, selectedStation='', kind='all', feedResize=0
let customHeight=Number(pref('feed-height',0))||0
const panel=$('#alerts'),scroll=$('#events'),handle=$('#feedGrip')
const feedRows=()=>active().map(site=>({site,...dataFor(site)}))
let lastSignature='',pendingCopy=[],paintQueued=false
const typeLabel={all:'全部',429:'429',529:'529',local:'并发 / 容量'}
function resizeFeed(){
 const area=app.clientHeight-$('#strip').offsetHeight-$('header').offsetHeight-$('footer').offsetHeight-30
 const ceiling=Math.max(124,area-144)
 const suggested=Math.min(260,Math.max(173,area-3*166-12))
 const h=Math.max(127,Math.min(ceiling,customHeight||suggested))
 panel.style.setProperty('--feed-height',Math.round(h)+'px')
 panel.classList.toggle('folded',!openFeed)
 panel.classList.toggle('short',area<349&&!customHeight&&openFeed)
 app.classList.toggle('show-feed',openFeed&&!panel.hidden)
 handle.hidden=panel.hidden||!openFeed
 handle.setAttribute('aria-valuenow',Math.round(h))
 handle.setAttribute('aria-valuemax',Math.round(ceiling))
 $('#feedToggle').setAttribute('aria-expanded',openFeed)
}
function changeHeight(h){
 customHeight=Math.max(127,Math.min(Number(handle.getAttribute('aria-valuemax')),h))
 resizeFeed()
}
let grab=null
handle.addEventListener('pointerdown',e=>{
 if(e.button!==0)return
 grab={y:e.clientY,h:panel.offsetHeight};handle.setPointerCapture(e.pointerId)
})
handle.addEventListener('pointermove',e=>{
 if(!grab||!handle.hasPointerCapture(e.pointerId))return
 changeHeight(grab.h+grab.y-e.clientY)
})
handle.addEventListener('lostpointercapture',()=>{grab=null;persist('feed-height',customHeight)})
handle.addEventListener('dblclick',()=>{customHeight=0;persist('feed-height',0);resizeFeed()})
handle.addEventListener('keydown',e=>{
 if(['ArrowUp','ArrowDown','Home'].includes(e.key)){
  e.preventDefault()
  if(e.key==='Home')customHeight=0
  else changeHeight(panel.offsetHeight+(e.key==='ArrowUp'?12:-12))
  persist('feed-height',customHeight);resizeFeed()
 }
})
function paintLogs(reset=false){
 const selected=active().find(s=>s.id===selectedStation)
 if(!selected)selectedStation=''
 panel.hidden=locked||active().length===0
 resizeFeed()
 if(panel.hidden){scroll.replaceChildren();lastSignature='';pendingCopy=[];return}
 const t=totals(feedRows(),rangeMin)
 $('#feedCounts').innerHTML='<span class="period">近 '+range(rangeMin)+(t.ok&&t.ok!==t.count?' · '+t.ok+'/'+t.count:'')+'</span><span class="orange">429</span><b>'+num(t.ok?t.e429:null)+'</b><span class="violet">529</span><b>'+num(t.ok?t.e529:null)+'</b>'
 $('#foldFeed').innerHTML=icon('arrow',16)
 const chosen=feedRows().filter(s=>!selectedStation||s.site.id===selectedStation)
 const warnings=chosen.filter(r=>r.feed.issue)
 $('#feedInfo').classList.toggle('attention',warnings.length>0)
 $('#feedInfo').innerHTML=icon(warnings.length?'bell':'clock',15)
 if(!openFeed){scroll.replaceChildren();pendingCopy=[];lastSignature='';return}
 $('#logSite').innerHTML='<span>'+esc(selected?.name||'全部站点')+'</span>'+icon('arrow',12)
 for(const b of panel.querySelectorAll('[data-filter]')){
   b.classList.toggle('on',b.dataset.filter===kind);b.setAttribute('aria-pressed',b.dataset.filter===kind)
 }
 const events=filteredRows(chosen,selectedStation,kind,Date.now())
 const hint=warnings.length?warnings.map(r=>r.site.name).join('、')+' · '+warnings[0].feed.issue:
    chosen.some(r=>r.feed.limited)?'每站每次只取最近 50 条，列表不代表总次数。':''
 const note=$('#logNote')
 note.hidden=!warnings.length||kind==='local'
 note.textContent=hint;note.title=hint
 const loading=chosen.some(r=>!r.feed.checked&&!r.feed.issue)
 const noRows=chosen.some(r=>r.feed.emptyResult&&((kind!=='529'&&r.frame?.e429>0)||(kind!=='429'&&r.frame?.e529>0)))
 const message=loading?'正在同步告警…':kind==='local'?'暂无并发或容量告警':warnings.length?'当前筛选下无可显示的记录':noRows?'概览有报错，接口未返回匹配明细':'最近一小时暂无匹配记录'
 const sig=JSON.stringify([preview,kind,selectedStation,events.map(e=>[e.site.id,e.site.name,e.site.color,e.code,e.id,e.at,e.account,e.copyRef,e.label]),events.length?null:message])
 if(!reset&&sig===lastSignature)return
 const anchor=!reset&&scroll.scrollTop>8?Array.from(scroll.children).find(x=>x.offsetTop+x.offsetHeight>scroll.scrollTop):null
 const prev=anchor?anchor.offsetTop-scroll.scrollTop:0
 lastSignature=sig;pendingCopy=[]
 scroll.innerHTML=events.map(e=>{
  const isLocal=typeof e.code==='string'
  const account=e.account||''
  let label=isLocal||e.aggregate?e.label:account||(e.code===429?'上游请求限流':'上游服务过载')
  const index=pendingCopy.push({name:account,copyRef:e.copyRef})-1
  const nameHTML='<b title="'+esc(label)+'">'+esc(label)+'</b>'
  const labelHTML=account?'<button class="account-detail" data-act="show-account" data-key="'+index+'" title="查看完整账号名称">'+nameHTML+'</button>':nameHTML
  return '<div class="event" data-event="'+esc(e.site.id+'-'+e.code+'-'+e.id)+'">'+
    '<span class="source" style="--color:'+e.site.color+'" title="'+esc(e.site.name)+'">'+esc(e.site.name)+'</span>'+
    '<span class="tag c'+(isLocal?'local':e.code)+'">'+e.code+'</span>'+
    '<span class="log-main">'+labelHTML+'<small>'+clock(e.at)+'  ·  '+(preview?'模拟记录':e.aggregate?'统计快照 · 无逐条明细':isLocal?'本机检测':e.code===429?'请求限流':'上游过载')+'</small></span>'+
    (account?'<button class="copy" data-act="copy-alert" data-key="'+index+'" title="复制完整账号名称（含后缀）">'+icon('copy',13)+'复制</button>':'')+'</div>'
 }).join('')||'<div class="noevents">'+esc(message)+'</div>'
 if(anchor){
  const node=Array.from(scroll.children).find(n=>n.dataset.event===anchor.dataset.event)
  if(node)scroll.scrollTop=node.offsetTop-prev
 }else scroll.scrollTop=0
}
function requestLogPaint(){
 if(paintQueued)return
 paintQueued=true
 requestAnimationFrame(()=>{paintQueued=false;paintLogs()})
}
function loadDemoRows(s,r){
 const index=Number(s.id.slice(4))
 const base=Math.floor(Date.now()/60000)*60000
 const entries=[0,1].map(j=>({id:'example-'+j,code:index===0&&!j?529:429,account:'demo-'+(index+1)+'-'+(j+1)+'@example.org',at:base-1000*(index*26+j*96)}))
 if(index===1)entries.unshift({id:'demo-up',code:'突增',label:'并发突增：226 → 348',at:base-9000,account:''})
 merge(r.feed,entries,Date.now());r.feed.checked=true
}
async function fetchLog(s,r,manual=false){
 const feed=r.feed
 const desktopNotify=host&&popupDelay>=0
 if(preview||(!desktopNotify&&(!openFeed||panel.classList.contains('short')||document.hidden))||feed.loading||r.halt||!readable(r.frame)||!s.enabled||(!manual&&feed.due>Date.now()))return
 feed.loading=true
 const gen=epoch
 feed.due=Date.now()+Math.max(30,s.interval)*1000
 try{
  const result=await call('alerts',{id:s.id})
  if(gen!==epoch||dataFor(s)?.feed!==feed||!s.enabled)return
  feed.issue=result.issue||''
  if(result.authFailed||feed.issue.includes('未授权')||feed.issue.includes('不支持')){
   feed.rows=feed.rows.filter(x=>typeof x.code==='string')
  }
  if(result.authFailed){
   r.halt=true;r.frame={at:Date.now(),authFailed:true,issues:[feed.issue]}
   if(s.authMode==='admin')s.authenticated=false
   summary();renderCard(s)
  }
  if(!feed.issue){
   feed.limited=result.limited
   feed.rows=feed.rows.filter(x=>!x.aggregate);if(feed.rollup?.at===r.frame?.at)feed.rollup=null
   merge(feed,result.items,Date.now())
   feed.emptyResult=result.items.length===0
   sendNotice(s,feed,'remote',result.items)
  }
 }catch{
  if(gen===epoch)feed.issue='告警明细暂不可用，稍后重试。'
 }finally{
  feed.loading=false;feed.checked=true
  if(gen===epoch){
   if(r.frame&&!r.halt&&readable(r.frame))rollups(s,r)
   requestLogPaint()
  }
 }
}
function rollups(site,row){
 const hints=aggregateFallback(row.feed,row.frame,Date.now(),popupDelay)
 if(host&&!preview&&hints.length)host.invoke('notice',{items:hints.map(v=>({siteId:site.id,...v}))}).catch(()=>{})
}
function syncAlertRow(site,row){
 if(preview)loadDemoRows(site,row)
 else if(row.halt){
  row.feed.rows=[];row.feed.issue='需重新认证后读取告警。'
 }else if(!readable(row.frame)){
  row.feed.issue='监控暂时中断。'
 }else{
  localEvents(row.feed,row.frame,row.history,site.per)
  sendNotice(site,row.feed,'local',row.feed.rows.filter(x=>typeof x.code==='string'&&x.at===row.frame.at))
  fetchLog(site,row)
  if(!row.feed.loading)rollups(site,row)
 }
 requestLogPaint()
}
function openListFor(id,code='all'){
 selectedStation=id;kind=String(code)
 openFeed=true;persist('feed-open',true)
 dismiss();paintLogs(true)
 for(const s of active())fetchLog(s,dataFor(s))
}
const fullCopyTargets=new WeakMap()
async function copyAccount(button,target){
 if(!target?.name||button.disabled)return
 const initial=button.innerHTML
 button.disabled=true
 let ok=false
 try{
  if(host&&!preview){
   // Electron's clipboard permissions stay denied to web content.
   ok=!!target.copyRef && (await host.invoke('copyAlert',{ref:target.copyRef}))===true
  }else if(host&&preview){
   ok=(await host.invoke('copyAlert',{demo:target.name}))===true
  }else if(navigator.clipboard?.writeText){
   await navigator.clipboard.writeText(target.name);ok=true
  }
 }catch{}
 if(!button.isConnected)return
 button.textContent=ok?'已复制':'请重试'
 button.classList.toggle('copied',ok)
 if(!ok&&button.dataset.act==='copy-full'){
  const el=$('#accountCaption')
  if(el){const range=document.createRange();range.selectNodeContents(el);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range)}
 }
 setTimeout(()=>{
  if(!button.isConnected)return
  button.innerHTML=initial;button.classList.remove('copied');button.disabled=false
 },1400)
}


function logActions(a,b,found){
 if(a==='feedToggle'){
  if(panel.classList.contains('short')){customHeight=150;openFeed=true}else openFeed=!openFeed;persist('feed-open',openFeed);paintLogs(true)
  if(openFeed)for(const s of active())fetchLog(s,dataFor(s))
 }else if(a==='filter'){
  kind=b.dataset.filter;paintLogs(true)
 }else if(a==='logSite'){
  open(head('筛选站点')+'<div class="listbox">'+option('pick-all','全部站点',!selectedStation?'ok':'list')+
    active().map(s=>'<div data-id="'+s.id+'">'+option('pick-site',s.name,s.id===selectedStation?'ok':'pulse')+'</div>').join('')+'</div>')
 }else if(a==='pick-all'||a==='pick-site'){
  openListFor(found?.id||'',kind)
 }else if(a==='related'&&found){
  openListFor(found.id,b.dataset.code)
 }else if(a==='records'){
  openListFor('')
 }else if(a==='show-account'){
  const target=pendingCopy[Number(b.dataset.key)]
  const name=target?.name
  if(!name)return true
  const el=b.closest('.event')
  const info=['.source','.tag','small'].map(k=>esc(el.querySelector(k)?.textContent)).join(' · ')
  open(head('上游账号')+'<div class="panel"><p>'+info+'</p><strong id="accountCaption">'+esc(name)+'</strong>'+btn('copy-full','复制账号名称','copy','big soft',true)+'</div>')
  fullCopyTargets.set(modal.querySelector('[data-act="copy-full"]'),target)
 }else if(a==='copy-alert'||a==='copy-full'){
  const target=a==='copy-full'?fullCopyTargets.get(b):pendingCopy[Number(b.dataset.key)]
  copyAccount(b,target)
 }else if(a==='feedInfo'||a==='logNote'){
  open(head('告警来源')+'<div class="panel"><p>标题数字来自运维概览。无逐条明细时显示统计快照，只在统计值上升时提醒。真实记录保留最近一小时。</p>'+
   '<p>每站读取最近一小时最新 50 条上游 429 / 529 明细，约每 30 秒刷新。高峰期可能不完整，不按明细行数推算总量。仅在本次运行内保留。</p>'+
   '<p>可用少于最低需求时记录容量不足；一分钟内并发增幅达到 30% 且增加至少 100 时记录突增。</p>'+
   active().map(s=>{const f=dataFor(s).feed;return '<p><b>'+esc(s.name)+'</b> · '+esc(preview?'模拟记录':f.issue||(!f.checked?'等待同步':f.limited?'已取得最新一页':f.emptyResult?'暂无匹配明细':'已同步'))+'</p>'}).join('')+'</div>')
 }else return false
 return true
}

function displayTools(){
 $('#tools').innerHTML=btn('privacy',costs?'隐藏消费':'显示消费',costs?'eye':'closed')+
  (host?btn('pin','窗口置顶','pin',pin?'ico on':'ico'):'')+btn('add','添加站点','add')+
  btn('settings','设置','sliders')+(host?'<i class="sep"></i>'+btn('minimize','最小化到托盘','minus')+btn('close','收起到托盘','x'):'')
 $('#refresh').innerHTML=icon('sync',14)+'刷新'
 $('#manage').innerHTML=icon('list',15)+'站点管理'
 $('#demo').innerHTML=preview?'<span class="badge">模拟数据</span>':host?.comparing?'<span class="badge" title="临时诊断：仅在本机记录匿名汇总指标，30 分钟后停止">本机联调</span>':''
 $('#period').innerHTML='趋势 · '+range(rangeMin)+icon('arrow',14)
}
function summary(){
 const enabled=active()
 const total=summarize(enabled,rows)
 const ok=enabled.filter(s=>readable(dataFor(s)?.frame)).length
 const o=$('#online')
 o.className=ok&&ok===enabled.length?'':'wait'
 o.textContent=locked?'未解锁':enabled.length?ok+'/'+enabled.length+' 在线':sites.length?'已暂停':'未配置'
 $('#summary').innerHTML='<div class="grid totals">'+metric('全站并发',num(total.users))+metric('RPM',short(total.rpm),num(total.rpm))+
  metric('TPM',short(total.tpm),num(total.tpm))+metric('可用 / 最低',supply(total.available,total.need),'最低数量为各站需求向上取整后相加')+'</div>'+
  '<div class="grid money">'+metric('今日消费',amt(total.today))+metric('累计消费',amt(total.total))+metric('今日 Token',short(total.tokens),num(total.tokens))+'</div>'
 const frames=enabled.map(s=>dataFor(s).frame).filter(Boolean)
 const newest=frames.length?Math.max(...frames.map(f=>f.at)):null
 $('#stamp').textContent=locked?'安全存储不可用':!enabled.length?'Sub2Monitor · 只读':!newest?'连接中…':(preview?'演示':ok===enabled.length?'更新':'部分数据不可用')+' '+clock(newest)+'  ·  '+(ok===enabled.length?'只读监控':'已连接 '+ok+'/'+enabled.length)
}
function chart(site,row){
 const all=row.history
 const anchor=Date.now()
 const pts=all.filter(p=>p.t>anchor-rangeMin*60000)
 if(row.frame && row.frame.users==null)return '<div class="pending">并发数据暂不可用</div>'; if(!pts.length)return '<div class="pending">'+(!row.frame?'正在连接…':row.frame.users==null?'并发数据暂不可用':'等待下一次采样')+'</div>'
 const values=pts.map(p=>p.v)
 const lo=Math.min(...values),hi=Math.max(...values),spread=Math.max(5,hi-lo)
 const end=anchor-pts.at(-1).t>site.interval*1900?anchor:pts.at(-1).t
 const scale=Math.max(10000,end-pts[0].t)
 const g='fill'+site.id
 const xy=pts.map(p=>({x:4+492*(1-(end-p.t)/scale),y:49-70*(p.v-(hi+lo)/2)/spread,...p}))
 row.xy=xy
 const groups=[]
 xy.forEach((p,i)=>{if(!i||p.t-xy[i-1].t>site.interval*1850)groups.push([]);groups.at(-1).push(p)})
 let svg='<svg aria-hidden="true" viewBox="0 0 500 100" preserveAspectRatio="none"><defs><linearGradient id="'+g+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+site.color+'" stop-opacity=".32"/><stop offset="1" stop-color="'+site.color+'" stop-opacity="0"/></linearGradient></defs>'
 for(const points of groups){
  let prev=points[0],d='M'+prev.x+','+prev.y
  for(const p of points.slice(1)){
   const k=(p.x-prev.x)*.4
   d+='C'+(prev.x+k)+','+prev.y+' '+(p.x-k)+','+p.y+' '+p.x+','+p.y;prev=p
  }
  if(points.length>1)svg+='<path d="'+d+' L'+prev.x+',100 L'+points[0].x+',100Z" fill="url(#'+g+')"/><path d="'+d+'" stroke="'+site.color+'" fill="none" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.3"/>'
  else svg+='<path d="'+d+'h.1" stroke="'+site.color+'" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-width="4"/>'
 }
 let last=xy.at(-1)
 return svg+'</svg><i class="end" style="top:'+last.y+'%;left:'+last.x/5+'%"></i>'
}
function renderCard(s){
 const el=document.getElementById('s'+s.id);if(!el)return
 const row=dataFor(s), f=row.frame||{}, bad=!readable(row.frame)
 const issues=f.issues||[], need=minAccounts(f.users,s.per)
 const snapshot=f.systemAt?'系统快照 '+clock(f.systemAt):'系统快照 · 非整机实采'
 const rateTime=f.statsAt?' · 报表 '+clock(f.statsAt):''
 const errButton=(code,value)=>'<button data-act="related" data-code="'+code+'" aria-label="筛选 '+code+' 告警" class="mini log-link" title="近 '+range(rangeMin)+' · 站点上游统计，点击筛选记录"><span>'+code+'</span><b>'+num(f.minutes===rangeMin?value:null)+'</b></button>'
 const label=s.authMode==='admin'&&(!s.authenticated||f.authFailed)?(s.remember&&!row.frame?'恢复中':'需登录'):!row.frame?'连接中':bad?'未连接':issues.length?'部分可用':need!=null&&f.available!=null&&need>f.available?'缺 '+num(need-f.available)+' 个':'已连接'
 row.xy=[]
 el.style.setProperty('--color',s.color)
 el.innerHTML='<div class="lead"><span class="dot"></span><h3 title="'+esc(s.name)+'">'+esc(s.name)+'</h3>'+
  '<button class="signal '+(bad||issues.length?'wait':label.includes('缺')?'bad':'')+'" data-act="detail" title="查看采样详情">'+label+'</button><div class="grow"></div>'+
  '<small>'+(f.at?clock(f.at):'')+'</small>'+btn('detail','站点详情','more')+'</div>'+
  '<div class="grid readout">'+metric('并发',num(f.users),'实时用户并发'+(f.sampleAt?' · '+clock(f.sampleAt):''))+metric('RPM',short(f.rpm),'每分钟请求 · '+num(f.rpm)+rateTime)+
  metric('TPM',short(f.tpm),'每分钟 Token · '+num(f.tpm)+rateTime)+metric('CPU',pct(f.cpu),'CPU · '+snapshot,ring(f.cpu))+metric('RAM',pct(f.ram),'RAM · '+snapshot,ring(f.ram))+
  metric('可用 / 最低',supply(f.available,need),'站点 API 可用数 · 每号 '+s.per+' 并发')+'</div>'+
  '<div class="plot" role="img" aria-label="用户并发趋势">'+chart(s,row)+'</div>'+
  '<div class="cardstats">'+errButton('429',f.e429)+errButton('529',f.e529)+'<div class="grow"></div>'+
  mini('SLA',pct(f.sla,2),'最近 5 分钟')+mini('TTFT',f.ttft==null?'—':num(f.ttft)+' ms','近 5 分钟平均首字时间')+'</div>'+
  '<div class="costline">'+mini('今日',amt(f.today))+mini('累计',amt(f.total))+mini('Token',short(f.tokens),num(f.tokens))+'</div>'
 fit(el)
}
function fit(scope){
 for(const el of scope.querySelectorAll('.metric strong,.costline b')){
  const max=el.parentElement.clientWidth-parseFloat(getComputedStyle(el.parentElement).paddingLeft||0)-1
  const width=el.closest('.costline')?max-el.previousElementSibling.offsetWidth-4:max
  el.style.fontSize=''
  const size=parseFloat(getComputedStyle(el).fontSize)
  if(width>0&&el.scrollWidth>width)el.style.fontSize=Math.max(9,Math.floor(size*(width-1)/el.scrollWidth*10)/10)+'px'
 }
}
function draw(){
 displayTools();summary()
 const filtered=active()
 cards.classList.toggle('many',filtered.length>1)
 cards.innerHTML=filtered.map(s=>'<article class="glass" data-id="'+s.id+'" id="s'+s.id+'"></article>').join('')
 if(!filtered.length){
  const first=!sites.length
  cards.innerHTML='<div class="glass empty"><div class="symbol">'+icon(locked?'power':'pulse',41)+'</div><h2>'+(locked?'暂时无法读取站点':first?'连接第一个站点':'所有站点已暂停')+'</h2>'+
   '<p>'+(locked?'请解锁系统安全存储后重新打开，现有配置不会被覆盖。':first?'填写站点地址，用管理 Key 或管理员账号登录。<br>无需 SSH，也不用安装 Python。':'在站点管理中重新开启监听。')+'</p><div class="emptyActions">'+
   (locked?btn('reload','重试',null,'big soft'):first?btn('add','添加站点','add','big primary',true)+btn('preview','查看演示',null,'big soft'):btn('sites','站点管理',null,'big primary'))+'</div></div>'
 }
 filtered.forEach(renderCard);fit($('#summary'));paintLogs(true)
}
function previewStart(){
 epoch++;preview=true;sites=demoData()
 rows=new Map(sites.map((s,i)=>[s.id,{...empty(),history:demoHistory(i),frame:demoFrame(i,rangeMin),due:Date.now()+10000}]))
 for(const site of sites)loadDemoRows(site,dataFor(site))
 draw()
}
async function reload(op='list',args={}){
 const next=await call(op,args)
 epoch++
 const old=rows
 rows=new Map(next.map(s=>{
  const prior=sites.find(x=>x.id===s.id)
  const preserve=prior&&prior.url===s.url&&prior.enabled===s.enabled&&!((op==='save'||op==='logout')&&s.id===args.id)&&!preview
  return [s.id,preserve?{...old.get(s.id),busy:false}:empty()]
 }))
 sites=next;preview=false;locked=false;draw();tick()
}
async function poll(s,force=false){
 const r=dataFor(s)
 if(!s.enabled||!r||r.busy||(!force&&(r.halt||r.due>Date.now())))return
 r.busy=true
 const ticket=epoch,requested=rangeMin,started=Date.now()
 try{
  const f=preview?demoFrame(Number(s.id.slice(4)),requested):await call('poll',{id:s.id,minutes:requested})
  if(ticket!==epoch||requested!==rangeMin)return
  if(s.authMode==='admin'){if(f.authFailed)s.authenticated=false;else if(readable(f))s.authenticated=true}
  r.frame=f;r.halt=f.authFailed;r.failures=readable(f)?0:r.failures+1
  if(f.users!=null)appendPoint(r.history,f.at,f.users)
 }catch{
  if(ticket!==epoch)return
  r.frame={issues:['暂时无法刷新，请检查站点设置。'],at:Date.now()};r.failures++
 }finally{
  r.busy=false
  if(ticket===epoch&&requested===rangeMin){
   r.due=Math.max(Date.now()+500,started+Math.min(120,s.interval*2**Math.min(4,r.failures))*1000)
   syncAlertRow(s,r);summary();fit($('#summary'));renderCard(s)
  }else if(ticket===epoch&&!r.halt)poll(s)
 }
}
function tick(){if(!host&&document.hidden)return;for(const s of active())poll(s)}
function chooseRange(m){
 rangeMin=m;persist('range',m);dismiss()
 for(const s of active()){const r=dataFor(s);r.due=0;r.feed.rows=r.feed.rows.filter(x=>!x.aggregate);r.feed.rollup=null;if(preview)r.frame=demoFrame(Number(s.id.slice(4)),m)}
 draw();tick()
}
cards.addEventListener('pointermove',e=>{
 const plot=e.target.closest('.plot');if(!plot)return
 const r=rows.get(plot.closest('article').dataset.id);if(!r?.xy?.length)return
 const box=plot.getBoundingClientRect(),x=(e.clientX-box.left)*500/box.width
 const p=r.xy.reduce((a,b)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b)
 let hint=plot.querySelector('.hint')
 if(!hint){plot.insertAdjacentHTML('beforeend','<div class="bar"></div><span class="hint"></span>');hint=plot.querySelector('.hint')}
 hint.textContent=clock(p.t)+'  ·  '+num(p.v)
 hint.style.left=Math.min(box.width-62,Math.max(62,p.x*box.width/500))+'px'
 plot.querySelector('.bar').style.left=p.x/5+'%'
})
cards.addEventListener('pointerout',e=>{
 const p=e.target.closest('.plot')
 if(p&&!p.contains(e.relatedTarget))p.querySelectorAll('.hint,.bar').forEach(h=>h.remove())
})

const popupChoices=[[-1,'关闭'],[60,'1 分钟'],[180,'3 分钟'],[300,'5 分钟']]
let popupDelay=pref('popup-delay',60)
if(!popupChoices.some(([d])=>d===popupDelay))popupDelay=60
function sendNotice(s,feed,mode,items){
 if(!host||preview||offline)return
 const batch=takeNotice(feed,mode,items,Date.now(),popupDelay)
 if(batch.length)host.invoke('notice',{items:batch.map(v=>({siteId:s.id,...v}))}).catch(()=>{})
}
function popupOptions(){
 open(head('弹窗通知')+'<div class="panel">'+
 '<div class="pref-line"><b>同站同类提醒间隔</b></div><div class="notice-options">'+
 popupChoices.map(([value,name])=>'<button class="'+(value===popupDelay?'on':'')+'" data-act="popup-delay" data-delay="'+value+'">'+name+'</button>').join('')+
 '</div><p>点击账号旁的「复制」可复制全名，点击通知打开告警。</p>'+
 btn('popup-test','发送测试通知','bell','big soft',true)+'</div>')
}
function versions(){
 const repo=pref('release-repo','')||releaseConfig.repository||''
 open(head('检查更新')+'<div class="panel">'+
 '<div class="pref-line"><b>Sub2Monitor</b><span class="muted">v1.0.0</span></div>'+
 '<label>GitHub 仓库<input id="repo" type="text" spellcheck="false" autocomplete="off" value="'+esc(repo)+'" placeholder="owner/repo 或完整仓库地址"></label>'+
 '<p id="updateResult" role="status">'+(repo?'仅检查正式发布版。':'尚未配置发布仓库。')+'</p>'+
 '<div class="row">'+btn('save-repo','保存地址',null,'big soft')+'<div class="grow"></div>'+btn('check-version','检查更新','sync','big primary',true)+'</div></div>')
 $('#repo').addEventListener('input',()=>{
  const go=$('[data-act="download-version"]')
  if(go){go.dataset.act='check-version';go.textContent='检查更新'}
  $('#updateResult').textContent=''
 })
}
async function checkVersion(a){
 const el=$('#updateResult'),input=$('#repo')
 const name=input.value.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
 el.className=''
 if(!name&&a==='save-repo'){persist('release-repo','');el.textContent='已清除自定义地址。';return}
 if(!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}$/.test(name)||/\/\.{1,2}$/.test(name)){
  el.textContent='请输入 GitHub 公开仓库地址。';return
 }
 if(a==='save-repo'){persist('release-repo',name);el.textContent='已保存 '+name;return}
 const go=$('[data-act="'+a+'"]')
 input.disabled=go.disabled=true
 try{
  el.textContent='正在检查…'
  const data=await host.invoke(a==='check-version'?'update':'release',{repo:name})
  if(!el.isConnected)return
  if(data.issue){el.textContent=data.issue;return}
  if(data.opened){el.textContent='已打开发布页面。';return}
  persist('release-repo',name)
  el.className='good'
  el.textContent=data.newer?'可更新至 v'+data.version:'当前已是最新版本。'
  if(data.newer){go.textContent='查看发布页';go.dataset.act='download-version'}
 }catch{el.textContent='检查失败，请稍后再试。'}
 finally{input.disabled=go.disabled=false}
}

function settings(){
 open(head('设置')+'<div class="listbox">'+option('sites','站点管理','list')+option('add','添加站点','add')+
  option('privacy',costs?'隐藏消费金额':'显示消费金额',costs?'eye':'closed')+option('range','趋势范围 · '+range(rangeMin),'clock')+
  (!preview?option('preview','查看模拟数据','pulse'):!offline?option('real','退出演示','back'):'')+
  (active().length?option('records','告警记录','bell'):'')+
  (host?option('popup-options','弹窗通知','bell')+option('versions','检查更新','sync'):'')+
  (host?option('quit','退出程序','power'):'')+'</div><p class="notice">Sub2Monitor · v1.0.0<br>只读 HTTPS · 站点配置仅保存在此设备</p>')
}
function siteList(){
 open(head('站点管理')+'<div class="listbox">'+(sites.length?sites.map((s,i)=>
  '<div class="entry row" style="--color:'+s.color+'" data-id="'+s.id+'">'+
  '<div class="main"><div class="site-name"><span class="dot"></span> '+esc(s.name)+'</div><small>'+esc(s.url)+'</small></div>'+
  (i?btn('up','上移','up'):'')+(i<sites.length-1?btn('down','下移','down'):'')+btn('edit','编辑','edit')+
  '<button aria-label="'+(s.enabled?'暂停':'启用')+' '+esc(s.name)+'" type="button" class="switch '+(s.enabled?'active':'')+'" role="switch" aria-checked="'+s.enabled+'" data-act="toggle"><i></i></button></div>').join(''):'<p class="notice">尚未添加站点</p>')+
  '</div><p class="notice">暂停后隐藏卡片、停止刷新，并从汇总中排除。'+(preview?'演示更改仅本次生效。':'')+'</p>'+
  '<div class="actions">'+(preview&&!offline?btn('real','退出演示',null,'big soft'):'')+'<div class="grow"></div>'+btn('add','添加站点','add','big primary',true)+'</div>')
}
let selectedColor=palette[0], editing
let loginMode='key',authStage='form',authBusy=false,rememberLogin=true
function clearPending(){
 if(!modal.querySelector('#authPanel'))return
 for(const field of modal.querySelectorAll('#password,#code,#email,#key'))field.value=''
 if(!preview&&!offline&&call)call('cancelLogin',{}).catch(()=>{})
 authBusy=false
}
function resetAuth(mode,stage='form'){
 loginMode=mode
 authStage=stage
 const sampleOnly=preview||offline
 const site=sites.find(s=>s.id===editing)
 const keyHint=site&&site.authMode!=='admin'?'留空沿用原密钥':'adm_sc_…'
 const url=$('#url')
 url.readOnly=mode==='admin'&&stage!=='form'
 const slot=$('#authPanel')
 const tab=(m,label)=>'<button type="button" data-act="auth-'+m+'" aria-pressed="'+(loginMode===m)+'">'+label+'</button>'
 let fields=''
 if(mode==='key'){
  fields='<label>受限管理 Key<input id="key" type="password" autocomplete="new-password" spellcheck="false" placeholder="'+(sampleOnly?'演示模式不接受密钥':keyHint)+'" '+(sampleOnly?'disabled':'')+'></label>'+
   '<p>'+(sampleOnly?'演示模式不会连接服务器。':'仅允许受限管理 Key（adm_sc_），建议只授予 ops.read 和 dashboard.read。')+'</p>'
 }else if(sampleOnly){
  fields='<p>演示模式不接受账号或验证码。请先退出演示。</p>'
 }else if(stage==='otp'){
  fields='<p>正在登录 <b>'+esc(url.value.trim())+'</b></p><label>两步验证 · 2FA<input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="6 位动态验证码"></label>'+
   '<div class="row">'+btn('auth-reset','重新登录',null,'big')+'<div class="grow"></div>'+btn('auth-verify','验证并登录',null,'big primary')+'</div>'
 }else if(stage==='ready'){
  fields='<div class="row"><span class="badge">'+icon('ok')+' 管理员已登录</span><div class="grow"></div>'+btn('auth-reset','切换账号',null,'soft')+'</div>'
 }else{
  fields='<div class="auth-fields"><label>管理员邮箱<input id="email" inputmode="email" type="email" autocapitalize="none" autocomplete="username" spellcheck="false" maxlength="254" placeholder="请输入邮箱"></label>'+
   '<label>密码<input id="password" type="password" autocomplete="current-password" placeholder="仅用于这次身份验证"></label></div>'+
   '<p>仅登录你信任的 HTTPS 站点。如需两步验证，请使用验证器提供的动态码。</p>'+
   btn('auth-login','登录并验证身份',null,'big soft')
 }
 if(mode==='admin'&&!sampleOnly&&stage!=='otp')fields+='<label class="remember-choice"><input id="remember" type="checkbox" '+(rememberLogin?'checked':'')+'>在此设备记住登录</label>'
 slot.innerHTML='<div class="auth-tabs">'+tab('key','管理 Key')+tab('admin','管理员登录')+'</div>'+fields
 $('#remember')?.addEventListener('change',e=>{rememberLogin=e.target.checked})
 for(const b of modal.querySelectorAll('[data-act=test],[data-act=save]')) b.disabled=mode==='admin'&&stage!=='ready'
 const result=$('#result');result.textContent='';result.className=''
 if(stage==='otp')$('#code')?.focus()
}
async function authenticate(step){
 if(offline||preview||authBusy||loginMode!=='admin')return
 const ticket=sequence
 const result=$('#result')
 const url=$('#url').value.trim()
 let body={id:editing,url}
 const show=(msg,ok=false)=>{
  if(ticket!==sequence)return
  result.className=ok?'success':'bad';result.textContent=msg
  result.scrollIntoView({block:'nearest'})
 }
 if(!/^https:\/\/[^/?#@\\\s]+(?:\/api\/v1)?\/?$/i.test(url))return show('请先确认 HTTPS 站点根地址。')
 if(step==='login'){
  if(authStage!=='form')return
  const email=$('#email'),password=$('#password')
  if(!email.value.trim()||!email.validity.valid||!password.value)return show('请填写邮箱和密码。')
  body.email=email.value.trim();body.password=password.value
  password.value=''
 }else{
  if(authStage!=='otp')return
  const otp=$('#code')
  if(!/^\d{6}$/.test(otp.value.trim()))return show('请输入验证器显示的 6 位动态验证码。')
  body.code=otp.value.trim();otp.value=''
 }
 authBusy=true
 const used=Array.from(modal.querySelectorAll('input:not(:disabled),button:not(:disabled):not([data-act=dismiss]),select:not(:disabled)'))
 used.forEach(x=>x.disabled=true)
 result.textContent='正在验证…';result.className=''
 try{
  const reply=await call(step,body)
  if(ticket!==sequence)return
  used.forEach(x=>x.disabled=false)
  if(reply.requires2FA)return resetAuth('admin','otp')
  if(!reply.authenticated)throw Error('登录未完成，请重试。')
  resetAuth('admin','ready')
  show('验证成功。可测试接口或保存站点。',true)
 }catch(e){
  if(ticket!==sequence)return
  used.forEach(x=>x.disabled=false)
  if(step==='verify2fa')resetAuth('admin')
  show(e.message||'登录未成功，请检查站点和认证方式。')
 }finally{
  body.password=body.email=body.code=''
  if(ticket===sequence)authBusy=false
 }
}


function editor(site){
 editing=site?.id
 rememberLogin=site?.authMode==='admin'&&site.authenticated?!!site.remember:true
 selectedColor=site?.color||palette[sites.length%palette.length]
 const sampleOnly=preview||offline
 open(head(site?'编辑站点':'添加站点',true)+
  '<div class="inputs"><label>站点名称<input id="name" autocomplete="off" maxlength="24" placeholder="例如：主站" value="'+esc(site?.name)+'"></label>'+
  '<label>站点地址<input id="url" type="url" spellcheck="false" autocomplete="off" autocapitalize="none" placeholder="https://example.com" value="'+esc(site?.url)+'" '+(sampleOnly?'disabled':'')+'></label>'+
  '<div id="authPanel"></div>'+
  '<div class="pair"><label>单号并发<input id="per" type="number" inputmode="numeric" min="1" max="9999" value="'+(site?.per??20)+'"></label>'+
  '<label>刷新间隔<select id="interval">'+[10,15,30,60].map(n=>'<option value="'+n+'" '+(site?.interval===n?'selected':'')+'>'+n+' 秒</option>').join('')+'</select></label></div>'+
  '<div class="palette"><span class="muted">趋势颜色</span>'+palette.map((c,i)=>'<button aria-label="颜色 '+(i+1)+'" style="--color:'+c+'" class="swatch '+(selectedColor===c?'chosen':'')+'" data-act="color" data-color="'+c+'"></button>').join('')+'</div></div>'+
  '<div id="result" role="status"></div>'+
  '<div class="actions">'+(site?btn('remove','删除',null,'big danger'):'')+'<div class="grow"></div>'+
  (sampleOnly?(offline?btn('dismiss','知道了',null,'big soft'):btn('real','退出演示',null,'big primary')):btn('test','测试连接',null,'big soft')+btn('save','保存站点',null,'big primary'))+'</div>')
 resetAuth(site?.authMode||'key',site?.authMode==='admin'&&site.authenticated?'ready':'form')
 if(!site&&!sampleOnly)$('#name').focus()
 modal.querySelectorAll('input,select').forEach(el=>el.addEventListener('input',()=>$('#result').textContent=''))
}
function details(site){
 const f=dataFor(site).frame||{}, a=f.issues||[]
 open(head(site.name)+'<div class="panel" data-id="'+site.id+'"><p>'+esc(site.url)+'<br>'+(site.authMode==='admin'?'管理员登录 · ':'')+site.interval+' 秒刷新 · 每号 '+site.per+' 并发 · 最低 '+num(minAccounts(f.users,site.per))+' 个账号</p>'+
 '<p>可用账号：站点 API 的全平台可用数<br>SLA / TTFT：近 5 分钟<br>上游 429 / 529：近 '+range(rangeMin)+'<br>CPU / RAM：站点快照，不等同于整机实时数据</p>'+
 '<p>并发采样：'+(f.sampleAt?clock(f.sampleAt):'未提供')+'<br>报表更新：'+(f.statsAt?clock(f.statsAt):'未提供')+'<br>资源快照：'+(f.systemAt?clock(f.systemAt):'未提供')+'</p>'+
 (a.length?'<p class="wait">'+a.map(esc).join('<br>')+'</p>':'<p class="muted">“—” 表示暂未取得数据，空缺项不计作 0。</p>')+
 '<div class="row">'+btn('edit',site.authMode==='admin'&&!site.authenticated?'登录':'编辑站点','edit','big soft',true)+(site.authMode==='admin'&&site.authenticated?btn('logout','退出登录',null,'big danger'):'')+'<div class="grow"></div>'+btn('toggle','暂停监听',null,'big soft')+'</div></div>')
}
async function submit(op){
 if(authBusy||loginMode==='admin'&&authStage!=='ready')return
 const out=$('#result'),token=sequence
 const body={id:editing,name:$('#name').value.trim(),url:$('#url').value.trim(),authMode:loginMode,remember:loginMode==='admin'&&rememberLogin,key:$('#key')?.value.trim()||undefined,color:selectedColor,interval:+$('#interval').value,per:+$('#per').value}
 const inputs=modal.querySelectorAll('input:not(:disabled),select,button:not([data-act=dismiss]):not(:disabled)')
 try{
  inputs.forEach(el=>el.disabled=true)
  out.textContent=op==='test'?'正在检查运维和报表接口…':'正在保存…';out.className=''
  if(op==='test'){
   const f=await call('test',body)
   if(token!==sequence)return
   out.className=f.issues.length?'wait':'success'
   out.textContent=(readable(f)?'已连接 · 并发 '+num(f.users)+' · 可用 '+num(f.available):'连接未通过')+(f.issues.length?'\n'+f.issues.join('\n'):'')
  }else{
   await reload('save',body)
   if(token===sequence){dismiss();inform('已保存，正在获取实时数据')}
  }
 }catch(e){if(sequence===token){out.textContent=e.message;out.className='bad'}}
 finally{body.key='';inputs.forEach(el=>el.disabled=false)}
}
async function action(a,button){
 const found=sites.find(s=>s.id===button?.closest('[data-id]')?.dataset.id)
 if(a==='auth-admin'||a==='auth-key'||a==='auth-reset'){
  if(authBusy)return
  const mode=a==='auth-key'?'key':'admin'
  if(mode===loginMode&&a!=='auth-reset')return
  clearPending()
  resetAuth(mode)
  return
 }
 if(a==='auth-login'||a==='auth-verify')return authenticate(a==='auth-login'?'login':'verify2fa')
 if(a==='logout'&&found){await reload('logout',{id:found.id});dismiss();inform('本站已退出登录');return}
 if(a==='dismiss')return dismiss()
 if(a==='reload')return location.reload()
 if(['pin','minimize','close','quit'].includes(a)){
  const result=await host?.invoke('window',{action:a})
  if(a==='pin'){pin=!!result;displayTools()}
  return
 }
 if(locked)return inform('请先解锁系统安全存储并重试。')
 if(a==='privacy'){costs=!costs;persist('cost',costs);dismiss();draw();return}
 if(a==='preview'){dismiss();previewStart();return}
 if(a==='real'){dismiss();await reload();return}
 if(a==='settings')return settings()
 if(a==='popup-options')return popupOptions()
 if(a==='popup-test'){await host.invoke('notice',{test:true});return}
 if(a==='popup-delay'){popupDelay=+button.dataset.delay;persist('popup-delay',popupDelay);popupOptions();return}
 if(a==='versions')return versions()
 if(a==='save-repo'||a==='check-version'||a==='download-version')return checkVersion(a)
 if(a==='sites')return siteList()
 if(a==='add')return editor()
 if(a==='edit'&&found)return editor(found)
 if(a==='color'){
  selectedColor=button.dataset.color
  modal.querySelectorAll('.swatch').forEach(b=>b.classList.toggle('chosen',b===button));return
 }
 if(a==='refresh'){
  if(!active().length)return siteList()
  if(Date.now()-job<3000)return inform('正在刷新，请稍候')
  job=Date.now()
  for(const s of active())dataFor(s).feed.due=0
  await Promise.all(active().map(s=>poll(s,true)))
  inform('已完成本轮刷新');return
 }
 if(a==='range'){
  return open(head('趋势范围')+'<div class="listbox">'+[5,15,30,60].map(m=>option('range-'+m,range(m),rangeMin===m?'ok':'clock')).join('')+'</div><p class="notice">并发趋势和上游 429 / 529 随时间范围变化。趋势只展示本次运行期间采集到的数据。</p>')
 }
 if(a.startsWith('range-'))return chooseRange(+a.split('-')[1])
 if(a==='detail'&&found)return details(found)
 if(a==='remove'){
  const s=sites.find(v=>v.id===editing)
  return open(head('移除站点')+'<p>从此设备移除「'+esc(s?.name)+'」及已保存的密钥？不会修改服务器。</p><div class="actions" data-id="'+editing+'"><div class="grow"></div>'+btn('sites','取消',null,'big soft')+btn('confirm','移除',null,'big danger')+'</div>')
 }
 if(found&&['confirm','toggle','up','down'].includes(a)){
  const delta=a==='up'?-1:1
  if(preview){
   const i=sites.indexOf(found)
   if(a==='toggle')found.enabled=!found.enabled
   else if(a==='confirm')sites.splice(i,1)
   else if(sites[i+delta])[sites[i],sites[i+delta]]=[sites[i+delta],sites[i]]
   draw()
  }else{
   await reload(a==='confirm'?'remove':a==='toggle'?'toggle':'move',{id:found.id,delta,enabled:!found.enabled})
  }
  siteList();return
 }
 if((a==='test'||a==='save')&&!preview&&!offline)return submit(a)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return
 const a=b.dataset.act||b.id
 if(logActions(a,b,sites.find(s=>s.id===b.closest('[data-id]')?.dataset.id)))return
 if(a)action(a,b).catch(e=>{if(modal.open){const t=document.createElement('p');t.className='bad notice';t.textContent=e.message;modal.append(t)}else inform(e.message)})
})
$('#manage').dataset.act='sites';$('#period').dataset.act='range'
window.addEventListener('resize',()=>{cancelAnimationFrame(frameTimer);frameTimer=requestAnimationFrame(()=>{resizeFeed();fit(app)})})
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();for(const s of active())fetchLog(s,dataFor(s))}})
async function init(){
 try{
  host?.onNotice?.(()=>{if(!modal.open)openListFor('')})
  if(host){document.body.classList.add('desktop');pin=!!(await host.invoke('window',{action:'isPinned'}))}
  call=host?host.invoke:await mobileBridge()
  offline=!call||!!host?.demo
  if(offline)previewStart()
  else await reload()
  app.dataset.ready='true'
  setInterval(tick,1000)
 }catch{
  locked=true;draw();app.dataset.ready='error'
 }
}
init()
