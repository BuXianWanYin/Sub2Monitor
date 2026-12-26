import {createFreshness,patchText,sourceAge,markLate} from './freshness.mjs'
import {startupRoster,deadline} from './startup.mjs'
import {version as appVersion} from '../../package.json'
import {showBillingPicker,validBillingSelection} from './billing-picker.mjs'
import {makeWidgetAccess} from '../mobile/widget-access.mjs'
import {prepareDialog} from './compat.mjs'
import {protectSiteEdits} from './edit-guard.mjs'
import {slaTone,slaHint} from './stats.mjs'
import {expandFrame} from '../core/frame-delta.mjs'
import {billingDay} from '../core/group-cost.mjs'
import {choices,setChoices,widgetOptions,slots,slotCode,projectErrors,hot,codeName,codesForRequest,popupItems,errorOptions} from './error-options.mjs'
import {renderPrism} from './prism.mjs'
import {frontAvailable,groupKey,topology,snapshot,projection,groupTotals,groupBoard} from './pool-groups.mjs'
import {managerUI,mergeManagement} from './manage.mjs'
import {renderPools} from './pool-cards.mjs'
import {renderStations} from './stations.mjs'
import {mark,buildSummary,textValue,bindReadings} from './ocean.mjs'
import {health,feedFailure} from './health.mjs'
import {createPicker} from './widget-picker.mjs'
import {selectHTML,installSelects} from './glass-select.mjs'
import { boardCard, boardTable } from './board.mjs'
import { layouts, resolveMode, order } from './layout.mjs'
import { iosTrends } from '../mobile/ios-trends.mjs'
import { createHomeSnapshot } from '../mobile/widget-snapshot.mjs'
import { nativeWidget, syncHomeWidget } from '../mobile/android-widget.mjs'
import { createWidgetControl, dueForBackground, periods } from '../mobile/widget-control.mjs'
import { widgetPanel, refreshResult } from '../mobile/widget-panel.mjs'
import { webService } from '../web/pwa.mjs'
import { takeNotice, aggregateFallback } from './notices.mjs'
import releaseConfig from '../../updates.json'
import { createFeed, merge, sampleEvents, filteredRows, errorSummary, coverageText } from './alert-feed.mjs'
import {bindAlertStats} from './alert-stats.mjs'
import { mobileBridge } from '../mobile/bridge.mjs'
import { formatRPM, exactRPM, minAccounts, summarize, format, appendPoint, readable } from './stats.mjs'
import { demoData, demoHistory, demoFrame } from './demo.mjs'
const $=s=>document.querySelector(s), app=$('#app'), cards=$('#cards'), modal=$('#modal')
const web=typeof __PWA__!=='undefined'&&__PWA__
const host=web?null:window.sub2
prepareDialog(modal,app)
import {glassControls,glyph,themePicker,actionLabel} from './controls.mjs'
import {colorPicker,trendColor,nextColor,pickColor} from './trend-colors.mjs'
import {hoverPoint,visibleTrends,updateComparison} from './trend-inspect.mjs'
const paths={
 undo:'M3 4v6h6M4 9a9 9 0 1 1 0 7' ,
 grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
 network:'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4',
 layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
 screen:'M3 4h18v13H3zM12 17v4m-4 0h8',wallet:'M20 9V6H4a2 2 0 0 1 0-4h13v4M2 4v15a2 2 0 0 0 2 2h16v-5m2-6h-6v6h6z',
 pause:'M9 6v12M15 6v12',resume:'M7 5v14l12-7z',sort:'M8 3v18m-4-4 4 4 4-4m4 4V3m-4 4 4-4 4 4',
 info:'M12 11v6m0-10v.5M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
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
const option=(a,label,code)=>{
 const selected=code==='ok'
 const shape=selected?(a.startsWith('range-')?'clock':a==='pick-group'?'network':a==='pick-site'?'pulse':'list'):code
 return btn(a,label,shape,'option',true).replace('class="option"','class="option" aria-pressed="'+selected+'"')
}
const help=(label,body)=>'<details class="more-info"><summary>'+esc(label)+'</summary>'+body+'</details>'
const head=(title,back=false)=>'<div class="section-head">'+(back?btn('sites','站点管理','back'):'')+'<h2 id="panelTitle">'+esc(title)+'</h2><div class="grow"></div>'+btn('dismiss','关闭','x')+'</div>'
const clock=t=>new Date(t).toTimeString().slice(0,8)
const range=m=>m===60?'1 小时':m+' 分钟'
const pref=(k,x)=>{try{const val=localStorage.getItem('s2m:'+k);return val===null?x:JSON.parse(val)}catch{return x}}
const persist=(k,x)=>{try{localStorage.setItem('s2m:'+k,JSON.stringify(x))}catch{}}
let call,offline=false,preview=false,locked=false,sites=[],epoch=0,rangeMin=+pref('range',5)
if(![5,15,30,60].includes(rangeMin))rangeMin=5
let costs=pref('cost',true)!==false,pin=false,job=0,sequence=0
let rows=new Map(),frameTimer,hideTimer
let loadingRoster=!!host,emptyProbe=false,rosterUnavailable=false
let dashboardVisible=true,desktopWide=false,hasTray=true,usageOpen=pref('usage-open',!!host)===true
$('#title').insertAdjacentHTML('afterbegin',mark)
$('#summary').innerHTML=buildSummary()
const syncReadings=bindReadings($('#summary'))
$('#ranges').innerHTML=[5,15,30,60].map(m=>'<button data-act="range-'+m+'" data-duration="'+m+'">'+range(m)+'</button>').join('')
const active=()=>sites.filter(s=>s.enabled)
let groupMap=new Map(),groupFilter=''
const scope=()=>projection(sites,groupMap)
const billable=()=>!web&&scope().frontMode?scope().billing:active()
const charged=site=>!flags.size||flags.get(site.id)?.includeBilling===true
let flags=new Map()
function updateFlags(){
 const {frontMode,traffic,billing,resources}=scope()
 flags=new Map()
 if(web||!frontMode)return
 const include=list=>new Set(list.map(s=>s.id))
 const usage=include(traffic),money=include(billing),capacity=include(resources)
 for(const s of sites){
  const {role,bill,own,parents}=groupMap.get(s.id)
  flags.set(s.id,{role,billable:bill,own,parents,includeTraffic:usage.has(s.id),
   includeCapacity:capacity.has(s.id),includeBilling:money.has(s.id)})
 }
}
const widgetOrder=(a,b)=>Number(flags.get(b.id)?.includeTraffic===true)-Number(flags.get(a.id)?.includeTraffic===true)
function loadGroups(){
 if(web)return
 const saved=preview?null:pref(groupKey,null)
 groupMap=topology(sites,saved)
 if(preview&&sites.length>=3){
  const [f,...rest]=sites
  groupMap.set(f.id,{id:f.id,role:'front',own:false,open:false,bill:true,parents:[]})
  for(const s of rest.slice(0,3))groupMap.set(s.id,{id:s.id,role:'pool',own:false,bill:false,parents:[f.id]})
 }
 if(!preview&&sites.length&&!saved&&[...groupMap.values()].some(n=>n.bill))persist(groupKey,snapshot(groupMap))
 updateFlags()
 if(groupFilter&&!active().some(s=>s.id===groupFilter&&groupMap.get(s.id)?.role==='front'))groupFilter=''
}
function saveGroups(next){
 if(!preview){
  try{localStorage.setItem('s2m:'+groupKey,JSON.stringify(snapshot(next)))}catch{return false}
 }
 groupMap=next;updateFlags();groupFilter='';selectedStation=''
 return true
}
const management=managerUI({esc,icon,head,btn,open,modal})
function editGroups(billing=false,fromBill=false){
 if(!sites.length)return siteList()
 const back=fromBill?()=>{bills();modal.querySelector('[data-act=billing-settings]')?.focus()}:null
 management.editor({sites,map:groupMap,rows,amt,billing,preview,back,cancel:back||(()=>siteList()),save(draft){
  const {next,error}=mergeManagement(sites,groupMap,draft,billing)
  if(error)return error
  if(!saveGroups(next))return '本机保存失败，原设置未变。'
  if(!billing){
   view={...view,...defaults(),layout:'pools'}
   if(!preview)saveView()
   cards.scrollTop=0
  }
  dismiss();draw();inform((billing?'已保存计费范围':'已保存号池归属')+(preview?' · 仅本次演示有效':''))
 }})
}
function poolScope(id){return new Set(active().filter(s=>s.id===id||groupMap.get(s.id)?.parents.includes(id)).map(s=>s.id))}
const redacted=new WeakMap()
function withoutBill(frame){
 if(!frame)return frame
 if(!redacted.has(frame))redacted.set(frame,{...frame,today:null,total:null,rawToday:null,rawTotal:null,groupToday:null,groupTotal:null})
 return redacted.get(frame)
}
function localItem(site){
 const item=itemFor(site)
 if(web)return item
 return {...item,
  frame:charged(site)?item.frame:withoutBill(item.frame)}
}
const dataFor=s=>rows.get(s.id)
const empty=()=>({feed:createFeed(),history:[],frame:null,busy:false,due:0,halt:false,failures:0})
function inform(text){
 clearTimeout(hideTimer)
 const el=$('#snack');el.textContent=text;el.classList.add('show')
 hideTimer=setTimeout(()=>el.classList.remove('show'),3600)
}
// Retain just the static desktop settings menu, never a form or site dialog.
// Native dialog focus trapping and Escape remain intact. Avoid tearing down the
// menu and the invoking toolbar on every return to an unchanged dashboard.
let cachedMenu=null,menuReturn=null
const leaveDirectly=leave=>leave()
let requestLeave=leaveDirectly
function open(content,staticMenu=false){
 requestLeave=leaveDirectly
 clearPending()
 ++sequence
 const reusable=staticMenu&&!!host&&!web
 if(!reusable||content!==cachedMenu||!modal.firstElementChild){modal.innerHTML=content;glassControls(modal)}
 cachedMenu=reusable?content:null
 if(modal.open&&menuReturn&&!staticMenu){
  const heading=modal.querySelector('.section-head')
  if(heading&&!heading.querySelector('[data-act=sites]'))heading.insertAdjacentHTML('afterbegin',btn('settings-back','返回设置','back'))
 }
 if(modal.querySelector('#panelTitle'))modal.setAttribute('aria-labelledby','panelTitle')
 else modal.removeAttribute('aria-labelledby')
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function dismiss(){
 requestLeave=leaveDirectly
 menuReturn=null
 clearPending()
 ++sequence
 if(modal.open)modal.close()
 if(cachedMenu===null)modal.replaceChildren()
}
modal.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&(e.target.id==='password'||e.target.id==='code')){e.preventDefault();authenticate(e.target.id==='code'?'verify2fa':'login')}})
function requestDismiss(){
 if(modal.querySelector('#removePrompt'))modal.querySelector('[data-act=cancel-remove]').click()
 else requestLeave(dismiss)
}
modal.addEventListener('cancel',e=>{e.preventDefault();requestDismiss()})
modal.addEventListener('click',e=>{if(e.target===modal){
 const r=modal.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)requestDismiss()
}})
const dollars=new Intl.NumberFormat('en-US',{maximumFractionDigits:2,minimumFractionDigits:2})
const amt=x=>!costs?'••••':x==null?'—':'$'+dollars.format(x)
const short=x=>format(x,true), num=x=>format(x,false)
const pct=(x,p=0)=>x==null?'—':x.toFixed(p)+'%'
const ring=x=>'<i class="ring" style="--v:'+Math.min(100,x??0)+'%;--t:'+(x==null?'#acb6c6':x>=90?'#eb3d50':x>=80?'#ffac0e':'#10b981')+'"></i>'
const metric=(label,value,hint='',prefix='')=>'<div class="metric" title="'+esc(hint||label)+'"><span>'+prefix+esc(label)+'</span><strong>'+value+'</strong></div>'
const mini=(label,v,hint='',tone='')=>'<div class="mini" title="'+esc(hint||label)+'"><span>'+label+'</span><b'+(tone?' data-sla="'+tone+'"':'')+'>'+v+'</b></div>'
const supply=(a,b)=>'<b class="'+(a!=null&&b!=null&&a<b?'bad':'')+'">'+num(a)+'</b><em> / '+num(b)+'</em>'
// Alarm history is a separate read-only view; changing the chart range
// affects the two totals, not the already collected event rows.
let openFeed=pref('feed-open',true)!==false, selectedStation='', kind='all', feedResize=0
let customHeight=Number(pref('feed-height',0))||0
const panel=$('#alerts'),scroll=$('#events'),handle=$('#feedGrip')
const feedRows=()=>active().map(site=>({site,...dataFor(site)}))
let lastSignature='',pendingCopy=[],paintQueued=false
setChoices(pref('error-options-v1',null))
let alertRevision=0
const selectedCodes=()=>codesForRequest(!!host&&popupDelay>=0)
const contentCodes=()=>choices.pair.join(' / ')
function editErrors(tab='pair',back=null){
 errorOptions({open:html=>alertPage(html,back),head,modal,host,dismiss:back||dismiss,apply:config=>{
  const old=choices, changed=old.pair.join()!==config.pair.join()
  const queryChanged=old.list.join()!==config.list.join()||changed||old.popup.join()!==config.popup.join()
  setChoices(config);persist('error-options-v1',choices)
  if(queryChanged)alertRevision++
  if(tab==='list'&&!back)kind='selected'
  else if(/^\d{3}$/.test(kind)&&!choices.pair.includes(+kind)&&!choices.list.includes(+kind))kind='all'
  if(changed&&/^e(?:429|529|x[0-9]+)$/.test(view.sort)){view.sort='';saveView()}
  for(const s of active()){
   const r=dataFor(s),feed=r.feed
   r.frame=projectErrors(r.frame)
   if(queryChanged){
    feed.due=0;feed.checked=preview;feed.emptyResult=false
    feed.rollup=null;feed.rows=feed.rows.filter(x=>!x.aggregate)
    if(feed.notice)feed.notice.loaded=false
   }
   if(changed)r.due=0
  }
  draw()
  if(!preview&&queryChanged){
   tick()
   for(const site of active())fetchLog(site,dataFor(site),true)
  }
  if(back)back();else dismiss()
  inform('已保存错误码规则')
 }},tab)
}
function countText(t){
 return slots.map(k=>slotCode(k)+' '+num(t['e'+k])+'（'+coverageText(t,k)+'）').join(' · ')
}
// Measure the cards that actually survived the filters. Reflow on layout
// changes only; live samples update text and curves, not this sizing loop.
let fitFrame=0
function scheduleFit(){
 if(fitFrame||!dashboardVisible)return
 fitFrame=requestAnimationFrame(()=>{
  fitFrame=0
  if(dashboardVisible&&!grab)resizeFeed()
 })
}
function gutter(element,key){
 if(!element.clientWidth)return
 const width=(element.offsetWidth-element.clientWidth)+'px'
 if(element.style.getPropertyValue(key)!==width)element.style.setProperty(key,width)
}
// The divider can change the board height without resizing the BrowserWindow.
// Measure the *rendered* rows (including repeated shared pools) once per resize.
function sizePoolRows(height){
 if(!cards.classList.contains('board-pools')||height<=0)return
 const n=cards.childElementCount
 if(!n)return
 // Measure only the intrinsic text rows: no chart height, margins or
 // padding that change with density. This also counts wrapped chips, shared
 // children and just the bills that are actually on screen.
 let fixed=6*(n-1)
 for(const row of cards.querySelectorAll('.pg-head,.pg-kpis,.pg-metrics,.pg-money:not([hidden])')){
  fixed+=row.getBoundingClientRect().height
 }
 const room=(height-fixed)/n
 const density=room<60?'dense':room<130?'compact':'full'
 if(cards.dataset.density!==density)cards.dataset.density=density
 // 30px minimum plot + 16px dense spacing. By default give a folded
 // chart ~130px and an expanded one ~46px, then let the divider override.
 const inline=!!cards.querySelector('[data-kind="child"]')
 return {minimum:Math.ceil(fixed+46*n),preferred:Math.ceil(fixed+(inline?73:176)*n)}
}
function resizeFeed(){
 const isPrism=prismLayout(view.layout)
 app.classList.toggle('prismatic',isPrism)
 app.classList.toggle('ocean-board',view.layout==='stations')
 const side=view.side&&innerWidth>=960&&innerHeight>=410&&openFeed&&!panel.hidden
 const flipped=side!==app.classList.contains('right-pane')
 app.classList.toggle('right-pane',side)
 if(flipped)requestAnimationFrame(()=>{showBoard();fit(app)})
 if(isPrism){gutter(cards,'--cards-gutter');gutter(scroll,'--events-gutter')}
 const header=$('header').getBoundingClientRect(), bar=$('#strip').getBoundingClientRect()
 const free=$('footer').getBoundingClientRect().top-bar.bottom
 const area=app.clientHeight-bar.height-header.height-$('footer').offsetHeight-30
 const available=isPrism?free-12:area
 const visible=cards.children.length
 const first=cards.firstElementChild
 const chosen=isPrism&&first?.classList.contains('pr-card')
 if(chosen){
  const extra=slots.length>2?Math.max(0,(first.querySelector('.pr-low')?.offsetHeight||20)-20):0
  if(cards.style.getPropertyValue('--extra-chips')!==extra+'px')cards.style.setProperty('--extra-chips',extra+'px')
 }
 const css=getComputedStyle(panel)
 const feedWidth=panel.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)
 const minPanel=isPrism&&feedWidth<=435?168:127
 // When the whole board fits at the tightest density, do not let the
 // divider clip the last line of a card. Long lists remain scrollable.
 const sizing=view.layout==='pools'&&!side&&sizePoolRows(cards.clientHeight)
 const reserve=sizing?.minimum||0
 const floor=reserve>0&&reserve+minPanel<=available?reserve:isPrism?104:144
 const ceiling=Math.max(127,available-floor)
 const short=!side&&openFeed&&!customHeight&&area<349
 const expanded=openFeed&&!short&&!panel.hidden
 let suggested=view.layout==='stations'?Math.min(249,Math.max(140,area-38-Math.min(4,visible)*(usageOpen?105:86))):Math.min(260,Math.max(173,area-3*166-12))
 if(sizing&&!customHeight)suggested=Math.max(minPanel,available-sizing.preferred)
 if(chosen&&!side&&!customHeight){
  const plot=first.querySelector('.pr-plot')
  const height=first.getBoundingClientRect().height
  const bounds=getComputedStyle(cards)
  const width=cards.clientWidth-parseFloat(bounds.paddingLeft)-parseFloat(bounds.paddingRight)
  const target=view.layout==='prism'&&width>445&&plot?height-plot.getBoundingClientRect().height+66:height
  const demand=target*visible+Math.max(0,visible-1)*6
  suggested=Math.max(minPanel,available-demand)
 }
 const h=Math.max(127,Math.min(ceiling,customHeight||suggested))
 const px=Number(h.toFixed(2))+'px'
 if(panel.style.getPropertyValue('--feed-height')!==px)panel.style.setProperty('--feed-height',px)
 panel.classList.toggle('folded',!openFeed)
 panel.classList.toggle('short',short)
 app.classList.toggle('show-feed',expanded)
 handle.hidden=side||!expanded
 handle.setAttribute('aria-valuenow',Math.round(h))
 handle.setAttribute('aria-valuemax',Math.round(ceiling))
 $('#feedToggle').setAttribute('aria-expanded',String(expanded))
}
if(typeof ResizeObserver==='function'){
 let poolFrame=0
 const monitor=new ResizeObserver(events=>{
  if(events.some(e=>e.target===cards)&&!poolFrame&&cards.classList.contains('board-pools')){
   poolFrame=requestAnimationFrame(()=>{
    poolFrame=0
    if(dashboardVisible)sizePoolRows(cards.clientHeight)
   })
  }
  scheduleFit()
 })
 for(const el of [cards,scroll,$('header'),$('#strip'),$('footer')])monitor.observe(el)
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
handle.addEventListener('lostpointercapture',()=>{grab=null;persist('feed-height',customHeight);scheduleFit()})
handle.addEventListener('dblclick',()=>{customHeight=0;persist('feed-height',0);resizeFeed()})
handle.addEventListener('keydown',e=>{
 if(['ArrowUp','ArrowDown','Home'].includes(e.key)){
  e.preventDefault()
  if(e.key==='Home')customHeight=0
  else changeHeight(panel.offsetHeight+(e.key==='ArrowUp'?12:-12))
  persist('feed-height',customHeight);resizeFeed()
 }
})
import {eventView,patchEvents} from './event-patch.mjs'
import {createEventWindow,latestButton} from './virtual-events.mjs'
$('#feedToggle').insertAdjacentHTML('beforebegin','<button id="feedLatest" title="回到最新" aria-controls="events" hidden></button>')
$('#feedToggle').setAttribute('aria-label','告警记录')
const visibleEvents=createEventWindow(scroll,targets=>{pendingCopy=targets},latestButton(scroll,$('#feedLatest')))
function paintLogs(reset=false){
 if(!dashboardVisible||loadingRoster)return
 modal.querySelector('#alertRecords,#alertStats')?.refresh()
 const selected=active().find(s=>s.id===selectedStation)
 if(!selected)selectedStation=''
 const hidePanel=locked||active().length===0
 if(reset||panel.hidden!==hidePanel){panel.hidden=hidePanel;resizeFeed()}
 if(panel.hidden){visibleEvents.clear();lastSignature='';return}
 const scopeIds=groupFilter?poolScope(groupFilter):null
 const stations=scopeIds?feedRows().filter(s=>scopeIds.has(s.site.id)):feedRows()
 const t=errorSummary(stations,rangeMin,groupMap,selectedStation)
 const counterScope=selected?selected.name+' · ':t.frontsOnly?'前端 · ':''
 const countsHTML='<span class="period">近 '+range(rangeMin)+'</span>'+
  slots.map(k=>{
   const title=esc(counterScope)+slotCode(k)+' · '+coverageText(t,k)
   return '<span title="'+title+'" class="'+(hot(slotCode(k),t['e'+k])?'trigger':'')+'">'+slotCode(k)+'</span><b title="'+title+'">'+num(t['e'+k])+'</b>'
  }).join('')
 const countsNode=$('#feedCounts')
 if(countsNode._last!==countsHTML){
  countsNode.dataset.many=String(slots.length>2)
  countsNode._last=countsHTML
  countsNode.innerHTML=countsHTML
  countsNode.setAttribute('role','group')
  countsNode.setAttribute('aria-label',counterScope+'近 '+range(rangeMin)+' · '+countText(t))
  for(const child of countsNode.children)child.setAttribute('aria-hidden','true')
 }
 if(!$('#foldFeed').firstChild)$('#foldFeed').innerHTML=icon('arrow',16)
 const chosen=stations.filter(s=>!selectedStation||s.site.id===selectedStation)
 const warnings=chosen.filter(r=>r.feed.issue)
 $('#feedInfo').classList.toggle('attention',warnings.length>0)
 const info=$('#feedInfo')
 if(!info.firstChild){info.innerHTML=icon('bell',21);info.setAttribute('aria-label','查看告警记录与统计')}
 const description='查看告警记录与统计 · '+counterScope+range(rangeMin)+' · '+countText(t)
 if(info.title!==description)info.title=description
 const pick=$('#error-list')
 const direct=/^\d{3}$/.test(kind)
 const picked=(direct?kind:'错误码 '+choices.list.length)+' ▾'
 if(pick.textContent!==picked)pick.textContent=picked
 pick.classList.toggle('on',direct||kind==='selected')
 const pickTitle='选择告警错误码 · '+(choices.list.join(' / ')||'已关闭')
 if(pick.title!==pickTitle)pick.title=pickTitle
 if(!openFeed){visibleEvents.clear();lastSignature='';return}
 const logSite=$('#logSite'),stationName=selected?.name||(groupFilter?sites.find(s=>s.id===groupFilter)?.name+' 分组':'全部站点')
 if(logSite.textContent!==stationName)logSite.innerHTML='<span>'+esc(stationName)+'</span>'+icon('arrow',13)
 for(const b of panel.querySelectorAll('[data-filter]')){
   const pressed=b.dataset.filter===kind
   b.classList.toggle('on',pressed)
   if(b.getAttribute('aria-pressed')!==String(pressed))b.setAttribute('aria-pressed',pressed)
 }
 const now=Date.now()
 const filter=[preview,groupFilter,selectedStation,kind,rangeMin,...choices.list].join('|')
 const view=eventView(lastSignature?.view,chosen,filter,now,()=>filteredRows(chosen,selectedStation,kind,now,choices.list))
 const events=view.events
 const hint=warnings.length?warnings.map(r=>r.site.name).join('、')+' · '+warnings[0].feed.issue:
    chosen.some(r=>r.feed.limited)?'每站仅列最新 50 条':''
 const note=$('#logNote')
 const hideNote=!warnings.length||kind==='local'
 if(note.hidden!==hideNote)note.hidden=hideNote
 if(note.textContent!==hint){note.textContent=hint;note.title=hint}
 const loading=chosen.some(r=>!r.feed.checked&&!r.feed.issue)
 const noRows=chosen.some(r=>r.feed.emptyResult&&slots.some(k=>r.frame?.minutes===rangeMin&&r.frame?.['e'+k]>0&&(direct?String(slotCode(k))===kind:choices.list.includes(slotCode(k)))))
 const message=kind==='selected'&&!choices.list.length?'暂未勾选错误码':loading?'正在同步告警…':kind==='local'?'暂无并发或容量告警':warnings.length?'当前筛选下无可显示的记录':noRows?'概览有报错，接口未返回匹配明细':'最近一小时暂无匹配记录'
 const alarms=new Set()
 for(const {site,frame} of chosen)if(frame?.minutes===rangeMin)
  for(const c of choices.pair)if(hot(c,frame.counts?.[c]))alarms.add(site.id+':'+c)
 const signature=[...alarms].join('|')
 if(!reset&&lastSignature?.view===view&&lastSignature.signature===signature&&(events.length||lastSignature.message===message))return
 visibleEvents.paint(events,message,reset,e=>alarms.has(e.site.id+':'+e.code),(e,index,alarm)=>{
  const isLocal=typeof e.code==='string'
  const account=e.account||''
  const sourceParents=!web?groupMap.get(e.site.id)?.parents||[]:[]
  const origin=sourceParents.map(id=>sites.find(s=>s.id===id)?.name).filter(Boolean).join(' / ')
  const sourceLabel=origin?origin+' › '+e.site.name:e.site.name
  const label=isLocal||e.aggregate?e.label:(codeName(e.code))
  const type=e.aggregate?'统计快照':isLocal?'本机检测':account?'':'无账号明细'
  const detail=account?'<button class="account-detail" data-act="show-account" data-key="'+index+'" title="'+esc(account)+'">'+esc(account)+'</button>':'<small>'+type+'</small>'
  const row=document.createElement('div')
  row.className='event';row.dataset.event=e.site.id+'-'+e.code+'-'+e.id
  row.innerHTML=
    '<time>'+clock(e.at)+'</time><span class="source" style="--color:'+e.site.color+'" title="'+esc(sourceLabel)+'">'+esc(e.site.name)+'</span>'+
    '<span class="tag c'+(isLocal?'local':e.code)+'" data-alarm="'+alarm+'">'+esc(e.code)+'</span>'+
    '<span class="log-main"><b title="'+esc(label)+'">'+esc(label)+'</b>'+detail+'</span>'+
    (account?'<button class="copy" data-act="copy-alert" data-key="'+index+'" aria-label="复制完整账号名称" title="复制完整账号名称（含后缀）">'+icon('copy',17)+'</button>':'')
  // The list item describes the event once, including its time, source and
  // status. Keep the detail and copy controls as native actionable children.
  row.setAttribute('aria-label',[clock(e.at),sourceLabel,e.code,label,type].filter(Boolean).join(' · '))
  for(const part of row.querySelectorAll('time,.source,.tag,.log-main > b,.log-main > small'))
   part.setAttribute('aria-hidden','true')
  return row
 })
 lastSignature={view,signature,message}

}
function requestLogPaint(){
 if(!dashboardVisible||paintQueued)return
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
 if(preview||(!desktopNotify&&!modal.querySelector('#alertRecords')&&(!openFeed||panel.classList.contains('short')||document.hidden))||feed.loading||r.halt||!readable(r.frame)||!s.enabled||(!manual&&feed.due>Date.now()))return
 feed.loading=true
 const gen=epoch,startedFrame=r.frame,revision=alertRevision
 feed.due=Date.now()+Math.max(30,s.interval)*1000
 try{
  const result=await call('alerts',{id:s.id,selectedCodes:selectedCodes()})
  if(gen!==epoch||dataFor(s)?.feed!==feed||!s.enabled||revision!==alertRevision)return
  if(result.authFailed&&r.frame!==startedFrame&&r.frame?.at!==startedFrame?.at){feed.due=0;return}
  feed.issue=result.issue||''
  if(result.authFailed||feed.issue.includes('未授权')||feed.issue.includes('不支持')){
   feed.rows=feed.rows.filter(x=>typeof x.code==='string')
  }
  if(result.authFailed){
   iosHistory?.forget(s.id)
   r.halt=true;r.frame={at:Date.now(),authFailed:true,issues:[feed.issue]}
   if(s.authMode==='admin')s.authenticated=false
   queueBoard(s)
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
  feed.loading=false
  if(revision!==alertRevision&&gen===epoch){feed.due=0;fetchLog(s,r,true)}
  else feed.checked=true
  if(gen===epoch){
   if(r.frame&&!r.halt&&readable(r.frame))rollups(s,r)
   requestLogPaint()
  }
 }
}
function rollups(site,row){
 if(row.frame?.supplementId)return
 const hints=aggregateFallback(row.feed,row.frame,Date.now(),popupDelay)
 if(host&&!preview&&hints.length)host.invoke('notice',{items:hints.map(v=>({siteId:site.id,...v}))}).catch(()=>{})
}
function syncAlertRow(site,row){
 if(!preview)for(const batch of sampleEvents(site,sites,groupMap,rows)){
  sendNotice(batch.site,batch.feed,'local',batch.items)
 }
 if(preview)loadDemoRows(site,row)
 else if(row.halt){
  row.feed.rows=[];row.feed.stale=true;row.feed.issue=feedFailure(site,row.frame)
 }else if(!readable(row.frame)){
  row.feed.stale=true;row.feed.issue=feedFailure(site,row.frame)
 }else{
  if(row.feed.stale){row.feed.issue='';row.feed.due=0;row.feed.stale=false}
  fetchLog(site,row)
  if(!row.feed.loading)rollups(site,row)
 }
 requestLogPaint()
}
function openListFor(id,code='all',parent=''){
 groupFilter=parent
 selectedStation=id;kind=String(code)
 openFeed=true;persist('feed-open',true)
 dismiss();paintLogs(true)
 for(const s of active())fetchLog(s,dataFor(s))
}
const fullCopyTargets=new WeakMap()
async function copyAccount(button,target){
 if(!target?.name||button.disabled)return
 const initial=button.innerHTML,initialLabel=button.getAttribute('aria-label'),initialTitle=button.title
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
 const feedback=ok?'已复制':'请重试'
 if(button.classList.contains('copy')){
  button.innerHTML=icon(ok?'ok':'sync',15)
  button.title=feedback;button.setAttribute('aria-label',feedback)
  button.classList.toggle('copy-error',!ok)
  if(!ok)inform('复制失败，可打开账号详情手动复制')
 }else button.textContent=feedback
 button.classList.toggle('copied',ok)
 if(!ok&&button.dataset.act==='copy-full'){
  const el=$('#accountCaption')
  if(el){const range=document.createRange();range.selectNodeContents(el);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range)}
 }
 setTimeout(()=>{
  if(!button.isConnected)return
  button.innerHTML=initial;button.classList.remove('copied','copy-error');button.disabled=false
  button.title=initialTitle
  if(initialLabel!=null)button.setAttribute('aria-label',initialLabel)
 },1400)
}


// The dialog filters a separate view of the same bounded feed. It never
// changes the dashboard's filter, trend period or notification preferences.
function alertPage(content,back){
 open(content)
 if(back){
  const h=modal.querySelector('.section-head')
  h.querySelector('[data-act=settings-back]')?.remove()
  h.insertAdjacentHTML('afterbegin',btn('alert-back','返回','back'))
  h.firstElementChild.onclick=back
 }
}
function alertStats(selected,back,siteId=''){
 alertPage(head('告警统计')+'<div class="ax" id="alertStats"><h3></h3><div class="ax-totals">'+
  slots.map(k=>'<div><span>'+slotCode(k)+' · '+codeName(slotCode(k))+'</span><b></b><small></small></div>').join('')+
  '</div><h3></h3><div class="panel"></div>'+
  help('统计范围与告警规则','<p>统计跟随趋势范围，在线站点数据不全时显示 —。没有明细时，仅在统计上升时提醒。</p>'+
  '<p>每站每次最多读取近 1 小时的 50 条明细。列表最多展示 150 条，条数不等于统计总数。</p>'+
  '<p>容量不足：可用账号低于最低值。分组最低只按前端并发计算。并发突增：1 分钟内增长至少 30% 且增加至少 100。</p>')+'</div>',back)
 const pane=$('#alertStats'),render=bindAlertStats(pane)
 pane.refresh=()=>render(selected(),rangeMin,groupMap,siteId,preview,range(rangeMin))
 pane.refresh()
}
const alertLabel=e=>typeof e.code==='string'||e.aggregate?e.label:codeName(e.code)
const alertBadge=code=>'<span class="ax-badge" data-code="'+esc(code)+'">'+esc(code)+'</span>'
function alertDetails(e,back){
 const parents=groupMap.get(e.site.id)?.parents||[]
 const origin=parents.map(id=>sites.find(s=>s.id===id)?.name).filter(Boolean).join(' / ')
 const type=e.aggregate?'统计快照':typeof e.code==='string'?'本机检测':'上游请求'
 alertPage(head('告警详情')+'<div class="ax"><div class="panel"><div class="ax-line"><b>'+esc(e.site.name)+'</b>'+alertBadge(e.code)+'<span>'+clock(e.at)+'</span></div>'+
  '<b>'+esc(alertLabel(e))+'</b><p>'+type+(origin?' · 所属前端 '+esc(origin):'')+'</p></div>'+
  (e.account?'<h3>完整账号名称</h3><strong class="panel" id="accountCaption">'+esc(e.account)+'</strong>':'')+
  '<div class="actions"><span data-id="'+esc(e.site.id)+'">'+btn('detail','查看站点',null,'ax-link')+'</span><div class="grow"></div>'+
  (e.account?btn('copy-full','复制完整名称','copy','big primary',true):'')+'</div></div>',back)
 if(e.account)fullCopyTargets.set(modal.querySelector('[data-act=copy-full]'),{name:e.account,copyRef:e.copyRef})
}
// Child dialogs outlive the list. Build both callbacks outside its scope so
// neither the originating button nor the detached rows stay reachable.
function alertRecordSelection(filter){
 return ()=>{
  const id=filter.site
  const ids=id.startsWith('group:')?poolScope(id.slice(6)):new Set([id])
  return feedRows().filter(x=>!id||ids.has(x.site.id))
 }
}
function backToAlertRecords(filter,bookmark,key,act){
 return ()=>{
  alertRecords(filter,'',bookmark)
  const scope=key?[...$('#axList').children].find(el=>el.dataset.event===key):modal
  scope?.querySelector('[data-act="'+act+'"]')?.focus({preventScroll:true})
 }
}
function alertRecords(filter={site:'',minutes:60,code:'all'},focus='',restore=null){
 const groups=web?[]:scope().traffic.filter(s=>groupMap.get(s.id)?.role==='front')
 const list=[['','全部站点'],...groups.map(s=>['group:'+s.id,s.name+' · 含关联号池']),...active().map(s=>[s.id,s.name])]
 const codes=[['all','全部'],...choices.list.map(c=>[String(c),c]),['local','并发 / 容量']]
 if(!codes.some(([c])=>c===filter.code))filter.code='all'
 open(head('告警记录')+'<div class="ax" id="alertRecords"><div class="ax-select">'+selectHTML('axSite',list,filter.site,'筛选站点')+
  selectHTML('axTime',[5,15,30,60].map(m=>[m,'最近 '+range(m)]),filter.minutes,'记录时间')+'</div>'+
  '<div class="ax-chips">'+codes.map(([c,n])=>'<button data-ax-code="'+c+'">'+n+'</button>').join('')+'</div>'+
  '<div class="ax-line"><b id="axCount"></b><button id="axLatest" title="回到最新" aria-controls="axList" hidden></button>'+btn('ax-stats','查看统计','pulse','ax-link',true)+'</div>'+
  '<div id="axList" tabindex="-1" aria-label="筛选后的告警记录"></div><div class="ax-line">'+btn('ax-reset','重置筛选','undo','ax-link',true)+btn('ax-rules','设置错误码',null,'big soft')+'</div></div>')
 const pane=$('#alertRecords'),box=$('#axList')
 const latest=latestButton(box,$('#axLatest'),restore)
 const selected=alertRecordSelection(filter)
 let state=null,events=[]
 function refresh(reset=false){
  const rows=selected(),now=Date.now()
  events=filteredRows(rows,'',filter.code,now,choices.list).filter(e=>e.at>=now-filter.minutes*60000)
  const issue=filter.code!=='local'&&rows.some(x=>x.feed.issue)
  const count='最近告警 · '+events.length+' 条'+(issue?' · 同步异常':'')
  if($('#axCount').textContent!==count)$('#axCount').textContent=count
  const msg=issue?'同步异常，请查看统计':!preview&&filter.code!=='local'&&rows.some(x=>!x.feed.checked)?'正在同步告警…':'暂无匹配记录'
  state=patchEvents(box,state,events,msg,reset,()=>false,(e,index)=>{
   const el=document.createElement('div')
   el.className='ax-row'
   el.dataset.event=e.site.id+'-'+e.code+'-'+e.id
   el.innerHTML='<button class="ax-event" data-act="ax-view"><i style="background:'+esc(e.site.color)+'"></i><span><b>'+esc(e.site.name)+'</b>'+alertBadge(e.code)+'<strong>'+esc(alertLabel(e))+'</strong></span>'+
    '<small>'+clock(e.at)+(e.account?' · '+esc(e.account):e.aggregate?' · 统计快照':'')+'</small></button>'+
    (e.account?'<button data-key="'+index+'" class="ax-copy gctl" data-act="ax-copy" title="复制完整账号名称">'+icon('copy',14)+'复制</button>':'')
   return el
  })
  if(restore){
   const anchor=state.rows.get(restore.anchor)?.node
   box.scrollTop=anchor?anchor.getBoundingClientRect().top-box.getBoundingClientRect().top-restore.delta:restore.offset
   modal.scrollTop=restore.modalTop
   restore=null
  }
  latest.update(events,reset,i=>box.children[i].getBoundingClientRect().top<box.getBoundingClientRect().top)
  for(const b of pane.querySelectorAll('[data-ax-code]')){
   const pressed=String(b.dataset.axCode===filter.code)
   if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)
  }
 }
 pane.refresh=refresh
 pane.onchange=()=>{
  filter.site=$('#axSite').value;filter.minutes=Number($('#axTime').value);refresh(true)
 }
 function returnTo(b){
  const offset=box.scrollTop,key=b.closest('[data-event]')?.dataset.event
  const top=box.getBoundingClientRect().top
  const anchor=offset>8?[...box.children].find(el=>el.getBoundingClientRect().bottom>top):null
  const bookmark={...latest.snapshot(),offset,modalTop:modal.scrollTop,anchor:anchor?.dataset.event,
   delta:anchor?anchor.getBoundingClientRect().top-top:0}
  return backToAlertRecords(filter,bookmark,key,b.dataset.act)
 }
 pane.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  const a=b.dataset.act
  if(b.dataset.axCode){filter.code=b.dataset.axCode;refresh(true)}
  if(a==='ax-reset')alertRecords(undefined,a)
  if(a==='ax-stats')alertStats(selected,returnTo(b),filter.site.startsWith('group:')?'':filter.site)
  if(a==='ax-rules')editErrors('list',returnTo(b))
  if(a==='ax-copy')copyAccount(b,state.targets[Number(b.dataset.key)])
  if(a==='ax-view')alertDetails(events[Array.prototype.indexOf.call(box.children,b.parentElement)],returnTo(b))
 }
 if(host){
  const h=modal.querySelector('.section-head')
  h.lastElementChild.insertAdjacentHTML('beforebegin',btn('ax-popup','通知设置','bell','ax-link',true))
  h.querySelector('[data-act=ax-popup]').classList.add('gctl')
  h.querySelector('[data-act=ax-popup]').onclick=e=>popupOptions(returnTo(e.currentTarget))
 }
 refresh()
 if(focus)modal.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true})
 for(const s of active())fetchLog(s,dataFor(s))
}

function logActions(a,b,found){
 if(a==='error-list'){editErrors('list')}
 else if(a==='feedToggle'){
  if(panel.classList.contains('short')){customHeight=150;openFeed=true}else openFeed=!openFeed;persist('feed-open',openFeed);paintLogs(true)
  if(openFeed)for(const s of active())fetchLog(s,dataFor(s))
 }else if(a==='filter'){
  kind=b.dataset.filter;paintLogs(true)
 }else if(a==='logSite'){
  open(head('筛选站点')+'<div class="listbox">'+option('pick-all','全部站点',!selectedStation&&!groupFilter?'ok':'list')+
    (!web?scope().traffic.filter(s=>groupMap.get(s.id)?.role==='front').map(s=>'<div data-id="'+s.id+'">'+option('pick-group',s.name+' · 含关联号池',groupFilter===s.id?'ok':'list')+'</div>').join(''):'')+
    active().map(s=>'<div data-id="'+s.id+'">'+option('pick-site',s.name,s.id===selectedStation?'ok':'pulse')+'</div>').join('')+'</div>')
 }else if(a==='pick-group'&&found){
  openListFor('',kind,found.id)
 }else if(a==='pick-all'||a==='pick-site'){
  openListFor(found?.id||'',kind)
 }else if(a==='related'&&found){
  openListFor(found.id,b.dataset.code)
 }else if(a==='records'||a==='feedInfo'){
  if(a==='feedInfo'&&(selectedStation||groupFilter))alertRecords({site:selectedStation||'group:'+groupFilter,minutes:60,code:'all'})
  else alertRecords()
 }else if(a==='show-account'){
  const target=pendingCopy[Number(b.dataset.key)]
  const name=target?.name
  if(!name)return true
  const el=b.closest('.event')
  const event=lastSignature?.view?.events.find(x=>x.site.id+'-'+x.code+'-'+x.id===el.dataset.event&&x.account===name)
  if(event){alertDetails(event);return true}
  const info=['.source','.tag','time'].map(k=>esc(el.querySelector(k)?.textContent)).join(' · ')
  open(head('上游账号')+'<div class="panel"><p>'+info+'</p><strong id="accountCaption">'+esc(name)+'</strong>'+btn('copy-full','复制账号名称','copy','big soft',true)+'</div>')
  fullCopyTargets.set(modal.querySelector('[data-act="copy-full"]'),target)
 }else if(a==='copy-alert'||a==='copy-full'){
  const target=a==='copy-full'?fullCopyTargets.get(b):pendingCopy[Number(b.dataset.key)]
  copyAccount(b,target)
 }else if(a==='logNote'){
  const ids=groupFilter?poolScope(groupFilter):null
  alertStats(()=>feedRows().filter(({site})=>(!ids||ids.has(site.id))&&(!selectedStation||site.id===selectedStation)),null,selectedStation)
 }else return false
 return true
}

const toolbar=$('#tools')
// With pointer activation from the page background the desktop toolbar
// should not take focus just to lose it to the dialog and regain it on close.
// Keyboard and assistive activations keep native focus restoration.
if(host)toolbar.addEventListener('mousedown',e=>{
 if(e.button===0&&document.activeElement===document.body&&e.target.closest('[data-act="settings"]'))e.preventDefault()
})
let toolbarCosts,toolbarRange,toolbarDemo
function displayTools(){
 if(!toolbar.firstElementChild){
  toolbar.innerHTML=btn('privacy',costs?'隐藏消费':'显示消费',costs?'eye':'closed')+
  (host?btn('pin','窗口置顶','pin',pin?'ico on':'ico'):'')+btn('add','添加站点','add')+
  btn('settings','设置','sliders')+(host?'<i class="sep"></i>'+btn('minimize',host.platform==='win32'?'最小化到任务栏':hasTray?'最小化到托盘':'最小化','minus')+btn('close',hasTray?'收起到托盘':'退出程序','x'):'')
  $('#refresh').innerHTML=icon('sync',14)+'刷新'
  $('#manage').innerHTML=icon('list',15)+'站点管理'
  glassControls(toolbar)
  toolbarCosts=costs
 }
 if(toolbarCosts!==costs){
  toolbarCosts=costs
  const p=toolbar.querySelector('[data-act=privacy]'),label=costs?'隐藏消费':'显示消费'
  p.title=label;p.setAttribute('aria-label',label);p.innerHTML=icon(costs?'eye':'closed')
 }
 if(!web){
  const hidden=sites.filter(s=>!s.enabled).length

  const manage=$('#manage')
  const label=hidden?'站点管理 · 暂停 '+hidden+' 个站点':'站点管理'
  manage.title=label
  manage.setAttribute('aria-label',label)
  manage.toggleAttribute('data-paused',hidden>0)
 }
 if(host){
  const p=toolbar.querySelector('[data-act=pin]')
  p.classList.toggle('on',pin)
  p.setAttribute('aria-pressed',String(pin))
  p.title=pin?'取消置顶':'窗口置顶'
  p.setAttribute('aria-label',p.title)
 }
 if(toolbarDemo!==preview)$('#demo').innerHTML=preview?'<span class="badge">模拟数据</span>':host?.comparing?'<span class="badge" title="临时诊断：仅在本机记录匿名汇总指标，30 分钟后停止">本机联调</span>':''
 toolbarDemo=preview
 if(toolbarRange===rangeMin)return
 toolbarRange=rangeMin
 for(const b of $('#ranges').children){
  const pressed=String(Number(b.dataset.duration)===rangeMin)
  if(b.getAttribute('aria-pressed')!==pressed)b.setAttribute('aria-pressed',pressed)
 }
 $('#period').innerHTML='趋势 · '+range(rangeMin)+icon('arrow',14)
}
import {summarySnapshot,summaryDelta,graphKey,graphReusable,cachedBill,groupNotice,expireGroupBill} from './render-cache.mjs'
function amountTime(s,f){
 if(!f||!Number.isFinite(f.today)||!Number.isFinite(f.total))return null
 return (s.billingGroup?f.billingAt:f.statsAt||f.billingAt)||(preview?f.at:null)
}
const billLabel=(s,f)=>cachedBill(f)?'上次账单':s.billingGroup?'分组取数':f?.statsAt?'报表更新':'本机取数'
function billStamp(s,f){
 const stamp=amountTime(s,f)
 return stamp?billLabel(s,f)+' '+clock(stamp):'账单待同步'
}
function billStatus(enabled){
 if(!web)enabled=billable()
 const nodes=enabled.filter(s=>readable(dataFor(s).frame))
 const times=nodes.map(s=>amountTime(s,dataFor(s).frame))
 const valid=times.filter(t=>Number.isFinite(t)&&t>0)
 const status=$('#billStamp')
 const hide=!enabled.length||locked
 if(status.hidden!==hide)status.hidden=hide
 if(status.hidden){for(const key of ['#todayCost','#allCost'])$(key).removeAttribute('title');return}
 const complete=valid.length===times.length&&valid.length>0
 const cached=nodes.some(s=>cachedBill(dataFor(s).frame))
 const pending=nodes.some(s=>dataFor(s)?.frame?.supplementId)
 const caption=cached?'含上次账单':pending&&(!complete||$('#refresh')?.disabled)?'账单同步中':complete?'账单明细':'账单待同步'
 actionLabel(status,'wallet',caption)
 const spoken='查看分站账单时间 · '+caption+(complete?' · 最早 '+clock(Math.min(...valid)):'')
 if(status.getAttribute('aria-label')!==spoken)status.setAttribute('aria-label',spoken)
 status.classList.toggle('wait',cached||!complete)
 const hint=nodes.map(s=>{
  const f=dataFor(s).frame
  return s.name+' · '+billStamp(s,f)+(groupNotice(f)?' · '+groupNotice(f):'')
 }).join('\n')
 const tooltip=hint+'\n点击查看分站时间。'
 if(status.title!==tooltip)status.title=tooltip
 for(const key of ['#todayCost','#allCost'])if($(key).title!==hint)$(key).title=hint
}
function billRows(){
 const accounts=billable()
 const sum=!web&&scope().frontMode?groupTotals(sites,groupMap,rows):summarize(accounts,rows)
 const pair=(a,b)=>'<div class="ux-pair"><span>今日消费<b>'+amt(a)+'</b></span><span>累计消费<b>'+amt(b)+'</b></span></div>'
 return '<div class="ux-amounts">'+pair(sum.today,sum.total)+'</div>'+accounts.map(s=>{
  const f=dataFor(s).frame||{},usable=readable(f)
  return '<div class="panel ux-receipt"><div class="row"><b>'+esc(s.name)+'</b><div class="grow"></div><small>'+(usable?billStamp(s,f):'未连接 · 未计入')+'</small></div>'+
   (groupNotice(f)?'<p class="wait">'+esc(groupNotice(f))+'</p>':'')+pair(usable?f.today:null,usable?f.total:null)+
   (s.billingGroup&&usable?costBreakdown(s,f):'')+'</div>'
 }).join('')
}
function bills(){
 open(head('账单明细')+'<div data-bill-rows>'+billRows()+'</div>'+(!web&&sites.length?'<div class="actions">'+btn('billing-settings','计费范围','sliders','big soft',true)+'<div class="grow"></div>'+btn('dismiss','完成',null,'big primary')+'</div>':''))
}
// Open details must not keep displaying an expired price or mask a recovery.
function syncBillDialog(changedSite){
 if(!modal.open)return
 modal.querySelector('#manageBilling')?.dispatchEvent(new Event('bill-change'))
 const pickerPanel=modal.querySelector('.bp')
 if(pickerPanel&&pickerPanel.dataset.id===changedSite.id)pickerPanel.dispatchEvent(new Event('bill-change'))
 const panel=modal.querySelector('[data-bill-rows]')
 if(panel){
  if(!charged(changedSite))return
  const content=billRows()
  if(panel.lastBill!==content){panel.innerHTML=content;panel.lastBill=content}
  return
 }
 const detail=modal.querySelector('[data-bill-detail][data-id]')
 if(!detail||detail.dataset.id!==changedSite.id)return
 const site=changedSite,f=dataFor(site).frame||{}
 if(detail.lastFrame===f)return
 detail.lastFrame=f
 patchText(detail.querySelectorAll('[data-detail-kpi] b'),detailValues(site,f))
 patchText(detail.querySelectorAll('.ux-times b'),detailStamps(f).map(([,v])=>v?clock(v):'—'))
 updateDetailAge(detail,site,f)
 const line=detail.querySelector('p[data-bill-detail]')
 if(line&&site.billingGroup){
  const content=costBreakdown(site,f)
  if(line.outerHTML!==content)line.outerHTML=content
 }
 const issue=detail.querySelector('[data-site-issues]')
 if(issue){
  const message=f.issues?.length?f.issues.map(esc).join('<br>'):''
  if(issue.innerHTML!==message)issue.innerHTML=message
  if(issue.hidden===Boolean(message))issue.hidden=!message
  const tone=f.issues?.length?'wait':'muted'
  if(issue.className!==tone)issue.className=tone
 }
}
let paintedSummary
function updateTotals(total){
 if('users' in total)textValue('users',num(total.users))
 if('rpm' in total){
  textValue('allRpm',formatRPM(total.rpm))
  const label='RPM '+exactRPM(total.rpm),el=$('#allRpm')
  if(el.title!==label)el.title=label
 }
 if('available' in total)textValue('allAccounts',num(total.available))
 if('need' in total)textValue('minimum',num(total.need))
 if('need' in total||'available' in total)
  $('#allAccounts').classList.toggle('deficit',total.available!=null&&total.need!=null&&total.available<total.need)
 if(!usageOpen)return
 if('today' in total)textValue('todayCost',amt(total.today))
 if('total' in total)textValue('allCost',amt(total.total))
 for(const [key,id] of [['tokens','tokenCount'],['tpm','allTpm']]){
  if(!(key in total))continue
  textValue(id,short(total[key]))
  const label=num(total[key]),el=document.getElementById(id)
  if(el.title!==label)el.title=label
 }
}
function patchSummary(){
 if(!web&&scope().frontMode)return summary()
 const enabled=active(),next=summarySnapshot(enabled,rows)
 const delta=summaryDelta(paintedSummary,next)
 if(!delta)return summary()
 paintedSummary=next
 if(delta.stamp)billStatus(enabled)
 updateTotals(delta.totals)
 syncReadings(usageOpen)
}
function summary(){
 if(loadingRoster){
  textValue('online','读取中')
  textValue('stamp','正在读取本机站点…')
  return
 }
 const enabled=active()
 paintedSummary=summarySnapshot(enabled,rows)
 const total=!web&&scope().frontMode?groupTotals(sites,groupMap,rows):summarize(enabled,rows)
 billStatus(enabled)
 const ok=enabled.filter(s=>readable(dataFor(s)?.frame)).length
 const partial=ok>0&&ok<enabled.length
 const o=$('#online')
 const title=[partial?'仅汇总在线站点，不含：'+enabled.filter(s=>!readable(dataFor(s)?.frame)).map(s=>s.name).join('、'):'',
  !web&&scope().frontMode?'流量：'+(scope().traffic.map(s=>s.name).join('、')||'无启用前端')+' · 计费：'+(billable().map(s=>s.name).join('、')||'无启用计费前端'):''].filter(Boolean).join('\n')
 const ready=ok>0&&ok===enabled.length
 if(o.title!==title)o.title=title
 if(o.className!==(ready?'':'wait'))o.className=ready?'':'wait'
 textValue('online',locked?(host?'读取失败':'未解锁'):enabled.length?ok+'/'+enabled.length+' 在线':sites.length?'已暂停':'未配置')
 textValue('scope',partial?'在线并发':'全站并发')
 updateTotals(total)
 const supplyHint=!web&&scope().frontMode?'可用按自有及关联号池去重 · 最低按在线前端分别向上取整后相加':'最低数量为各在线站点最低账号数相加'
 if($('#supply').title!==supplyHint)$('#supply').title=supplyHint
 if($('#usage').getAttribute('aria-expanded')!==String(usageOpen))$('#usage').setAttribute('aria-expanded',usageOpen)
 if($('#billing').hidden===usageOpen)$('#billing').hidden=!usageOpen
 if(!usageOpen)for(const key of ['todayCost','allCost','tokenCount','allTpm'])textValue(key,'—')
 syncReadings(usageOpen)
 const frames=enabled.map(s=>dataFor(s).frame).filter(ok?readable:Boolean)
 const newest=frames.length?Math.max(...frames.map(f=>f.at)):null
 const intervals=[...new Set(enabled.map(s=>s.interval))]
 const refresh=intervals.length===1?'每 '+intervals[0]+' 秒刷新':'按站点间隔刷新'
 const stamp=$('#stamp'),state=ready?'ready':''
 if(stamp.className!==state)stamp.className=state
 textValue('stamp',locked?(host?'站点配置未就绪':'安全存储不可用'):!enabled.length?'Sub2Monitor · 只读':!newest?'连接中…':(preview?'演示':ok?'采样':'暂无数据')+' '+clock(newest)+'  ·  '+(ok===enabled.length?refresh:'仅汇总在线 '+ok+'/'+enabled.length))
}
let restoreTarget=null
function dashboardVisibility(visible){
 if(!host||typeof visible!=='boolean')return
 if(visible===dashboardVisible)return
 dashboardVisible=visible
 if(!visible){
  clearHints()
  // Electron confirmed the dashboard itself is hidden. The sibling dialog
  // and all widget windows stay untouched. Never use blur as this signal.
  restoreTarget=app.contains(document.activeElement)?document.activeElement:null
  app.inert=true
  clearTimeout(boardTimer);boardTimer=0;dirty.clear();primaryPending=false;paintedSummary=null
  return
 }
 app.inert=false
 if(host&&!loadingRoster&&!sites.length)void recheckEmpty()
 const previous=restoreTarget
 restoreTarget=null
 requestAnimationFrame(()=>{
  if(!dashboardVisible)return
  displayTools();summary();resizeFeed();paintLogs();showBoard()
  if(!modal.open&&previous?.isConnected&&app.contains(previous)&&document.activeElement===document.body)
   previous.focus({preventScroll:true})
 })
}
let chartRevision=0
function chart(site,row){
 chartRevision++
 const all=iosHistory?.history(site,row)??row.history
 const anchor=Date.now()
 const pts=all.filter(p=>p.t>anchor-rangeMin*60000)
 if(row.frame && row.frame.users==null)return '<div class="pending">并发数据暂不可用</div>'; if(!pts.length)return '<div class="pending">'+(!row.frame?'正在连接…':row.frame.users==null?'并发数据暂不可用':'等待下一次采样')+'</div>'
 const values=pts.map(p=>p.v)
 const lo=Math.min(...values),hi=Math.max(...values),spread=Math.max(5,hi-lo)
 const end=anchor-pts.at(-1).t>site.interval*1900?anchor:pts.at(-1).t
 const scale=Math.max(10000,end-pts[0].t)
 row.msPerX=scale/492
 const prism=prismLayout(view.layout)
 const g='fill'+site.id
 const xy=pts.map(p=>({x:Math.round((4+492*(1-(end-p.t)/scale))*100)/100,y:Math.round((49-70*(p.v-(hi+lo)/2)/spread)*100)/100,...p}))
 row.xy=xy
 const groups=[]
 xy.forEach((p,i)=>{if(!i||p.t-xy[i-1].t>site.interval*1850)groups.push([]);groups.at(-1).push(p)})
 let svg='<svg aria-hidden="true" viewBox="0 0 500 100" preserveAspectRatio="none"><defs><linearGradient id="'+g+'" x1="0" y1="0" x2="0" y2="1"><stop stop-color="'+site.color+'" stop-opacity="'+(prism?'.27':'.32')+'" /><stop offset="1" stop-color="'+site.color+'" stop-opacity="0"/></linearGradient></defs>'
 for(const points of groups){
  if(points.length>2&&lo===hi)points.splice(1,points.length-2)
  let prev=points[0],d='M'+prev.x+','+prev.y
  for(let i=1;i<points.length;i++){
   const p=points[i],dx=p.x-prev.x
   if(prism){
    // Smooth within a contiguous run, without adding extrema between samples.
    const a=points[i-2]||prev,b=points[i+1]||p
    const clamp=y=>Math.max(Math.min(prev.y,p.y),Math.min(Math.max(prev.y,p.y),y))
    const y1=clamp(prev.y+dx*(p.y-a.y)/(3*(p.x-a.x||1)))
    const y2=clamp(p.y-dx*(b.y-prev.y)/(3*(b.x-prev.x||1)))
    d+='C'+(prev.x+dx/3).toFixed(2)+','+y1.toFixed(2)+' '+(p.x-dx/3).toFixed(2)+','+y2.toFixed(2)+' '+p.x+','+p.y
   }else{
    const k=dx*.4
    d+='C'+(prev.x+k).toFixed(2)+','+prev.y+' '+(p.x-k).toFixed(2)+','+p.y+' '+p.x+','+p.y
   }
   prev=p
  }
  if(points.length>1)svg+='<path d="'+d+' L'+prev.x+',100 L'+points[0].x+',100Z" fill="url(#'+g+')"/><path d="'+d+'" stroke="'+site.color+'" fill="none" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(prism?'2.1':'2.3')+'" />'
  else svg+='<path d="'+d+'h.1" stroke="'+site.color+'" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-width="4"/>'
 }
 let last=xy.at(-1)
 return svg+'</svg><i class="end" style="top:'+last.y+'%;left:'+last.x/5+'%"></i>'
}
function trend(site,row,allowReuse){
 const now=Date.now()
 if(!allowReuse||!row.graph||!graphReusable(row.graphKey,site,row,rangeMin,view.layout,now)){
  row.xy=[]
  row.graph=chart(site,row)
  row.graphKey=graphKey(site,row,rangeMin,view.layout,now)
 }
 return row.graph
}
function renderCard(s,allowReuse){
 const el=document.getElementById('s'+s.id);if(!el)return
 const row=dataFor(s), f=localItem(s).frame||{}, bad=!readable(row.frame)
 const issues=f.issues||[], need=minAccounts(f.users,s.per)
 const snapshot=f.systemAt?'系统快照 '+clock(f.systemAt):'系统快照 · 非整机实采'
 const rateTime=f.statsAt?' · 报表 '+clock(f.statsAt):''
 const errButton=(code,value)=>'<button data-alarm="'+hot(code,f.minutes===rangeMin?value:null)+'" data-act="related" data-code="'+code+'" aria-label="筛选 '+code+' 告警" class="mini log-link" title="近 '+range(rangeMin)+' · 站点上游统计，点击筛选记录"><span>'+code+'</span><b>'+num(f.minutes===rangeMin?value:null)+'</b></button>'
 const label=health(s,row.frame)||(need!=null&&f.available!=null&&need>f.available?'缺 '+num(need-f.available)+' 个':'已连接')
 const graph=trend(s,row,allowReuse)
 if(el.style.getPropertyValue('--color')!==s.color)el.style.setProperty('--color',s.color)
 if(el.classList.contains('board-tile')){
  el.innerHTML=boardCard({...localItem(s),chart:graph})
  return
 }
 el.innerHTML='<div class="lead"><span class="dot"></span><h3 title="'+esc(s.name)+'">'+(s.starred?'★ ':'')+esc(s.name)+'</h3>'+
  '<button class="signal '+(bad||issues.length?'wait':label.includes('缺')?'bad':'')+'" data-act="detail" title="查看采样详情">'+label+'</button><div class="grow"></div>'+
  '<small>'+(f.at?clock(f.at):'')+'</small>'+btn('detail','站点详情','more')+'</div>'+
  '<div class="grid readout">'+metric('并发',num(f.users),'实时用户并发'+(f.sampleAt?' · '+clock(f.sampleAt):''))+metric('RPM',formatRPM(f.rpm),'每分钟请求 · '+exactRPM(f.rpm)+rateTime)+
  metric('TPM',short(f.tpm),'每分钟 Token · '+num(f.tpm)+rateTime)+metric('CPU',pct(f.cpu),'CPU · '+snapshot,ring(f.cpu))+metric('RAM',pct(f.ram),'RAM · '+snapshot,ring(f.ram))+
  metric('可用 / 最低',supply(f.available,need),'站点 API 可用数 · 每号 '+s.per+' 并发')+'</div>'+
  '<div class="plot" role="img" aria-label="用户并发趋势">'+graph+'</div>'+
  '<div class="cardstats">'+slots.map(k=>errButton(slotCode(k),f['e'+k])).join('')+'<div class="grow"></div>'+
  mini('SLA',pct(f.sla,2),'最近 5 分钟'+slaHint(f.sla),slaTone(f.sla))+mini('TTFT',f.ttft==null?'—':num(f.ttft)+' ms','近 5 分钟平均首字时间')+'</div>'+
  '<div class="costline">'+mini('今日',amt(f.today),cachedBill(f)?billStamp(s,f):'')+mini('累计',amt(f.total),cachedBill(f)?billStamp(s,f):'')+mini('Token',short(f.tokens),num(f.tokens))+'</div>'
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
const sortKeys=()=>({'':'自定义顺序',name:'站点名',users:'并发',available:'可用',rpm:'RPM',tpm:'TPM',cpu:'CPU',ram:'RAM',sla:'SLA',ttft:'TTFT',...Object.fromEntries(slots.map(k=>['e'+k,String(slotCode(k))])),today:'今日消费',total:'累计消费',tokens:'今日 Token'})
const modeNames={...(!web?{pools:'前端分组'}:{}),prism:'玻璃卡片','prism-compact':'紧凑',stations:'监控列表',...layouts,compact:'旧紧凑'}
const prismLayout=mode=>mode==='prism'||mode==='prism-compact'||mode==='pools'
const saved=pref('layout',{})
const initialMode=!web&&!host?.demo&&!pref('front-layout-chosen',false)?'pools':null
const defaults=()=>({query:'',group:'',onlyStarred:false,problems:false,focus:''})
let view={...defaults(),layout:initialMode||(Object.hasOwn(modeNames,saved?.layout)&&saved?.prismV1?saved.layout:'prism'),
 sort:Object.hasOwn(sortKeys(),saved?.sort)?saved.sort:'',ascending:saved?.ascending!==false,priority:!!saved?.priority,side:saved?.side!==false}
function saveView(){
 if(!web&&!preview)persist('front-layout-chosen',true)
 const {layout,sort,ascending,priority,side}=view
 persist('layout',{layout,sort,ascending,priority,side,ocean:true,prismV1:true})
}
const check=(id,label,checked)=>'<label class="remember-choice"><input type="checkbox" id="'+id+'"'+(checked?' checked':'')+'>'+esc(label)+'</label>'
function showViews(){
 const groups=[...new Set(active().map(s=>s.group).filter(Boolean))]
 const sorts=Object.entries(sortKeys()).filter(([v])=>costs||!['today','total'].includes(v))
 open(head('布局与筛选')+'<div class="inputs view-options"><div class="view-tabs">'+Object.entries(modeNames).map(([key,title])=>
  '<button data-act="view-mode" data-mode="'+key+'" aria-pressed="'+(key===view.layout)+'">'+title+'</button>').join('')+'</div>'+
  '<div class="pair"><label>查找站点<input type="search" id="findSite" placeholder="名称或标签" maxlength="48" value="'+esc(view.query)+'"></label>'+
  '<label>标签'+selectHTML('selectGroup',[['','全部标签'],...groups.map(g=>[g,g])],view.group,'站点标签')+'</label></div>'+
  '<div class="pair"><label>排序'+selectHTML('selectSort',sorts,view.sort,'排序')+'</label><label>方向'+selectHTML('sortDir',[['asc','升序'],['desc','降序']],view.ascending?'asc':'desc','方向')+'</label></div>'+
  '<div class="pair">'+check('starFilter','只看收藏',view.onlyStarred)+check('problemFilter','只看异常',view.problems)+check('firstProblem','异常优先',view.priority)+check('feedSide','宽屏右侧告警',view.side)+'</div></div>'+

  (preview?'<div class="row demo-size">演示站点'+[3,6,12,24].map(n=>'<button class="soft" data-act="demo-size" data-count="'+n+'">'+n+'</button>').join('')+'</div>':'')+
  '<div class="actions">'+btn('view-reset','重置',null,'big soft')+'<div class="grow"></div>'+btn('view-apply','应用布局',null,'big primary')+'</div>')
 $('#findSite').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)$('#modal [data-act=view-apply]').click()})
}
function applyView(reset){
 const read=id=>$('#'+id).checked
 view=reset?{...defaults(),layout:!web&&scope().frontMode?'pools':'prism',sort:'',ascending:true,priority:false,side:true}:{
  layout:$('#modal [data-mode][aria-pressed=true]').dataset.mode,query:$('#findSite').value.trim(),group:$('#selectGroup').value,
  onlyStarred:read('starFilter'),problems:read('problemFilter'),priority:read('firstProblem'),side:read('feedSide'),
  sort:$('#selectSort').value,ascending:$('#sortDir').value==='asc',focus:''}
 saveView();dismiss();draw()
}
const itemFor=site=>{
 const row=dataFor(site)
 return {...flags.get(site.id),site,frame:row.frame,need:minAccounts(row.frame?.users,site.per),history:iosHistory?.history(site,row)??row.history,minutes:rangeMin,costs}
}
const picker=host?createPicker({host,modal,open,dismiss,inform,icon,head,
 read:()=>({list:active().map(localItem),minutes:rangeMin,costs,preview})}):null
let widgetTimer,widgetReady=null,widgetControl=null,widgetBusy=false,widgetRefreshing=false,widgetPeriod=30,widgetQueued=false
const canMonitor=()=>!offline&&!locked&&!preview&&active().some(site=>{
 const row=dataFor(site)
 return row&&!row.halt&&(site.authMode!=='admin'||site.authenticated||site.remember)
})
function widgetSettings(){
 const apple=widgetControl?.apple??(window.Capacitor?.getPlatform?.()==='ios')
 const html=widgetPanel({apple,state:widgetControl?.state??{},chosen:widgetPeriod,
   preview,ready:canMonitor(),busy:widgetBusy,refreshing:widgetRefreshing,widgetReady})
 const previous=modal.querySelector('#mw-control')
 const expanded=previous?.querySelector('details')?.open
 const top=previous?modal.scrollTop:0
 const focus=previous?.contains(document.activeElement)?document.activeElement.dataset.seconds:null
 open(head(apple?'桌面小组件与实时活动':'桌面小组件与刷新')+html)
 if(expanded)modal.querySelector('#mw-control details').open=true
 if(focus)modal.querySelector('[data-seconds="'+focus+'"]')?.focus({preventScroll:true})
 modal.scrollTop=top
}
function widgetOpen(){return modal.open&&!!modal.querySelector('#mw-control')}
function widgetChanged(){
 if(widgetOpen()&&!widgetBusy){
  const note=modal.querySelector('.mw-result')?.textContent
  widgetSettings()
  if(note)modal.querySelector('.mw-result').textContent=note
 }
}
async function widgetAction(action,button){
 if(action==='mw-access'&&widgetAccess&&!preview&&!locked)return widgetAccess.show()
 if(action==='home-widget'){
  widgetPeriod=widgetControl?.state.interval??30
  widgetSettings()
  await widgetControl?.inspect()
  return
 }
 if(!widgetOpen()||widgetBusy)return
 if(action==='mw-interval'){
  const next=Number(button?.dataset.seconds)
  if(periods.includes(next)&&next!==widgetPeriod){widgetPeriod=next;widgetSettings()}
  return
 }
 widgetBusy=true
 widgetRefreshing=action==='mw-refresh'
 widgetSettings()
 let note=''
 try{
  if(action==='mw-refresh')note=await refreshFromHome()
  else if(widgetControl){
   const result=await widgetControl.setRunning(action==='mw-start',widgetPeriod)
   note=result.running?'已开启':'已停止'
  }
 }catch(e){note=e.message}
 finally{
  widgetBusy=false
  widgetRefreshing=false
  if(widgetOpen()){
   widgetSettings()
   modal.querySelector('.mw-result').textContent=note
  }
 }
}
async function refreshFromHome(){
 if(!canMonitor())return '请先登录并启用站点'
 const now=Date.now(),ticket=epoch
 if(now>=job&&now-job<3000)return '请稍后再刷新'
 job=now
 // Join the foreground poll instead of counting the old frame, or starting a second call.
 await Promise.all(active().map(s=>{
  const r=dataFor(s)
  if(!r||r.halt)return
  if(r.busy)return r.sampling
  if(!r.startedAt||now<r.startedAt||now-r.startedAt>=2500)return poll(s,true)
 }))
 if(ticket!==epoch||!canMonitor())return '站点状态已变化，请重新刷新'
 const bills=active().map(s=>dataFor(s)?.billingSync).filter(Boolean)
 if(bills.length)await Promise.allSettled(bills)
 if(ticket!==epoch||!canMonitor())return '站点状态已变化，请重新刷新'
 const receipt={count:0,unchanged:false,total:active().length,busy:0,expired:0}
 const ok=await publishWidget(receipt)
 if(ticket!==epoch||!canMonitor())return '站点状态已变化，请重新刷新'
 const stamp=Date.now()
 for(const s of active()){
  const r=dataFor(s)
  if(r?.busy)receipt.busy++
  if(readable(r?.frame)&&stamp-r.frame.at>=180000)receipt.expired++
 }
 return refreshResult(ok,receipt.count,widgetControl?.apple,widgetControl?.state,receipt)
}

let siteIntent=0
async function openWidgetSite(id){
 const intent=++siteIntent,ticket=epoch,screen=sequence
 if(locked||offline||preview||web||host)return
 const site=active().find(s=>s.id===id)
 if(!site)return inform('站点已暂停或移除')
 // Do not overwrite a form or a confirmation dialog when resuming.
 if(modal.open&&!modal.querySelector('[data-bill-detail][data-id],.settings-block,#mw-control'))return
 const row=dataFor(site)
 if(row?.busy&&(!readable(row.frame)||site.authMode==='admin'&&!site.authenticated)){
  if(!modal.open)inform('正在读取站点…')
  await row.sampling
 }
 if(intent!==siteIntent||ticket!==epoch||screen!==sequence||document.hidden||
    locked||offline||preview||dataFor(site)!==row||!site.enabled)return
 if(!row||row.halt||row.frame?.authFailed||
    (site.authMode==='admin'&&!site.authenticated))return inform('请先登录该站点')
 menuReturn=null
 details(site)
}
async function refreshFromTap(){
 if(modal.open&&modal.querySelector('[data-bill-detail][data-id]'))dismiss()
 if(!modal.open)inform('正在采样…')
 const text=await refreshFromHome()
 if(!modal.open)inform(text)
}
function initWidgets(){
 if(host||web||offline)return
 try{
  widgetControl=createWidgetControl({native:nativeWidget(),allowed:canMonitor,hidden:()=>document.hidden,
   tick:seconds=>tick(seconds),refresh:refreshFromTap,openSite:openWidgetSite,changed:widgetChanged})
  widgetControl?.attach().then(()=>{if(!canMonitor())widgetControl.invalidate()}).catch(()=>{})
 }catch{widgetControl=null}
}
const iosHistory=(()=>{
 if(web||host||window.Capacitor?.getPlatform?.()!=='ios')return null
 try{return iosTrends(window.localStorage)}catch{return iosTrends(null)}
})()
const mobileSnapshot=!web&&!host?createHomeSnapshot({exactSites:!!iosHistory}):null
const androidAccess=mobileSnapshot&&window.Capacitor?.getPlatform?.()==='android'
const widgetAccess=(iosHistory||androidAccess)?makeWidgetAccess({nativeWidget,open,head,btn,esc,modal,selectHTML,
 androidOptions:androidAccess?()=>({minutes:rangeMin,...widgetOptions()}):null,
 roster:()=>preview||locked||offline?[]:active().filter(s=>!dataFor(s)?.halt&&
   (s.authMode!=='admin'||s.authenticated||s.remember)).sort(widgetOrder).map(s=>({...s,...flags.get(s.id)})),
 costs:()=>costs,suspended:()=>preview||locked||offline,history:iosHistory,back:widgetSettings}):null
function publishWidget(receipt){
 clearTimeout(widgetTimer);widgetTimer=0
 if(web)return
 if(host){if(!locked&&!loadingRoster)picker.sync()}
 else if(!offline){
  if(!canMonitor())widgetControl?.invalidate()
  const send=()=>{
   let packet=null
   try{packet=mobileSnapshot(preview||locked?[]:active().map(itemFor).sort((a,b)=>Number(b.includeTraffic===true)-Number(a.includeTraffic===true)),rangeMin,costs)}
   catch{widgetReady=false;syncHomeWidget(null).catch(()=>{});return false}
   return syncHomeWidget(packet,receipt).then(ok=>{widgetReady=ok;return ok}).catch(()=>{widgetReady=false;return false})
  }
  if(typeof widgetAccess!=='undefined'&&widgetAccess){
   return widgetAccess.sync().then(ok=>{
    // Android high-frequency publishing is independent of manual refresh grants.
    if(!ok&&androidAccess)return send()
    if(!ok){widgetReady=false;return false}
    if(canMonitor()&&costs&&active().every(s=>!dataFor(s)?.frame))return false
    return send()
   })
  }
  return send()
 }
}
let dirty=new Set(),boardTimer,primaryPending=false
function queueBoard(site,supplement=false){
 // Avoid relying on hidden WebView timers or painting the invisible dashboard.
 if(mobileSnapshot&&document.hidden&&!offline){
  if(!widgetQueued){
   widgetQueued=true
   Promise.resolve().then(()=>{widgetQueued=false;publishWidget()})
  }
  return
 }
 syncBillDialog(site)
 if(dashboardVisible){
  dirty.add(site.id)
  if(!supplement)primaryPending=true
 }
 if(dashboardVisible&&!boardTimer)boardTimer=setTimeout(()=>{
  boardTimer=0
  if(dashboardVisible){
   if(primaryPending)summary()
   else patchSummary()
   showBoard(dirty)
  }
  dirty.clear();primaryPending=false
 },60)
 clearTimeout(widgetTimer);widgetTimer=setTimeout(publishWidget,125)
}
const markFreshness=createFreshness(cards,clock)
function showBoard(changed){
 renderBoard(changed)
 if(dashboardVisible&&!loadingRoster&&!locked)markFreshness(sites,rows,changed)
}
// The board container lives across layouts. Its WeakMap entries would otherwise
// keep detached articles, charts and their last samples alive after replacement.
function releaseBoardRows(){
 renderPools.release(cards)
 renderPrism.release(cards)
 renderStations.release(cards)
}
function renderBoard(changed){
 if(!dashboardVisible)return
 if(loadingRoster){
  releaseBoardRows()
  if(!cards.querySelector('[data-boot]'))cards.innerHTML='<div class="glass empty" data-boot role="status"><h2>正在读取本机站点…</h2></div>'
  return
 }
 const list=active()
 const source=list.map(localItem)
 // Use the same supply as the group card for deficit filters, before filtering children.
 if(view.layout==='pools'&&(view.problems||view.priority||view.sort==='available')){
  for(const entry of source)if(entry.role==='front')entry.groupAvailable=frontAvailable(entry.site,sites,groupMap,rows)
 }
 const entries=order(source,!costs&&['today','total'].includes(view.sort)?{...view,sort:''}:view)
 const mode=view.layout==='stations'||prismLayout(view.layout)?view.layout:resolveMode(view.layout,list.length,cards.clientWidth||innerWidth)
 const narrowed=view.query||view.group||view.onlyStarred||view.problems||view.focus
 actionLabel($('#views'),'grid',(mode==='stations'||mode==='prism'||mode==='pools'?'站点监控':modeNames[mode])+(narrowed?' '+entries.length+'/'+list.length:''))
 app.classList.toggle('ocean-board',mode==='stations')
 $('#views').classList.toggle('selected',!!narrowed)
 if(cards.dataset.codes!==String(slots.length))cards.dataset.codes=String(slots.length)
 const style=entries.length?'board-'+(mode==='table'?'table-mode':mode):''
 const rebuild=cards.className!==style
 if(rebuild||!entries.length)releaseBoardRows()
 if(rebuild)cards.className=style
 if(!changed||rebuild||(mode!=='pools'&&cards.children.length!==entries.length)){clearHints();scheduleFit()}
 if(!entries.length){
  if(list.length){
   if(!changed||!cards.querySelector('[data-act="view-clear"]'))cards.innerHTML='<div class="glass empty"><h2>当前筛选没有匹配站点</h2>'+btn('view-clear','清除筛选',null,'big soft')+'</div>'
   glassControls(cards)
   return
  }
  const first=!sites.length
  cards.innerHTML='<div class="glass empty"><div class="symbol">'+icon(locked?'power':'pulse',41)+'</div><h2>'+(locked?'暂时无法读取站点':first?'连接第一个站点':'所有站点已暂停')+'</h2>'+
   '<p>'+(locked?(rosterUnavailable?'原有站点暂未读到。请重新读取，无需添加站点。':'请确认系统安全存储已解锁，然后重试。原配置不会被覆盖。'):first?(web?'受限管理 Key 仅在本页有效':'用管理 Key 或管理员账号连接'):'在站点管理中选择「恢复」')+'</p><div class="emptyActions">'+
   (locked?btn('reload','重试',null,'big soft'):first?btn('add','添加站点','add','big primary',true)+btn('preview','查看演示',null,'big soft')+(host?btn('reload','重新读取',null,'big soft'):''):btn('sites','站点管理',null,'big primary'))+'</div></div>'
  glassControls(cards)
  return
 }
 if(mode==='pools'){
  if(rebuild)cards.replaceChildren()
  const visible=groupBoard(entries,groupMap)
  if(!scope().frontMode)for(const entry of visible)entry.bill=true
  // A display filter must never change a front's actual pool capacity.
  if(narrowed)for(const entry of visible){
   if(entry.role==='front')entry.capacity=list.filter(s=>s.id===entry.site.id?entry.own:groupMap.get(s.id)?.parents.includes(entry.site.id)).map(localItem)
  }
  const previous=cards.children.length
  for(const item of visible){
   const r=dataFor(item.site)
   item.chart=trend(item.site,r,true)
  }
  const wrapped=renderPools(cards,visible,{minutes:rangeMin,costs,usage:usageOpen,amt})
  if(rebuild||wrapped||previous!==visible.length||cards.usageShown!==usageOpen){
   cards.usageShown=usageOpen
   resizeFeed()
   sizePoolRows(cards.clientHeight)
   scheduleFit()
  }
  return
 }
 if(mode==='stations'||prismLayout(mode)){
  if(rebuild)cards.replaceChildren()
  for(const item of entries){
   const r=dataFor(item.site)
   if(!changed||changed.has(item.site.id)||!r.graph)trend(item.site,r,changed&&!rebuild)
   item.chart=r.graph
  }
  if(prismLayout(mode)){
   if(cards.dataset.count!==String(entries.length)){
    cards.dataset.count=String(entries.length)
    cards.style.setProperty('--station-count',String(entries.length))
   }
   renderPrism(cards,entries,{minutes:rangeMin,costs,usage:usageOpen,compact:mode==='prism-compact'})
   if(usageOpen!==cards.usageShown){cards.usageShown=usageOpen;scheduleFit()}
  }
  else renderStations(cards,entries,{minutes:rangeMin,costs,usage:usageOpen,sort:view.sort,ascending:view.ascending})
  return
 }
 if(mode==='table'){
  const focused=cards.contains(document.activeElement)?document.activeElement:null
  const rowId=focused?.closest('[data-id]')?.dataset.id
  const left=cards.scrollLeft,top=cards.scrollTop
  for(const item of entries){
   const r=dataFor(item.site)
   if(!changed||changed.has(item.site.id)||!r.graph)trend(item.site,r,changed&&!rebuild)
   item.chart=r.graph
  }
  cards.innerHTML=boardTable({items:entries,costs,minutes:rangeMin,sort:view.sort,ascending:view.ascending})
  cards.scrollLeft=left;cards.scrollTop=top
  if(focused)Array.from(cards.querySelectorAll('button')).find(b=>b.closest('[data-id]')?.dataset.id===rowId&&b.dataset.act===focused.dataset.act&&b.dataset.sort===focused.dataset.sort&&b.dataset.code===focused.dataset.code)?.focus({preventScroll:true})
  return
 }
 if(rebuild)cards.replaceChildren()
 const prev=new Map(Array.from(cards.children,el=>[el.dataset.id,el]))
 entries.forEach(({site},index)=>{
  let node=prev.get(site.id)
  const fresh=!node
  if(!node){
   node=document.createElement('article');node.id='s'+site.id;node.dataset.id=site.id
   node.className='glass'+(mode==='compact'?' board-tile':'')
  }
  if(cards.children[index]!==node)cards.insertBefore(node,cards.children[index]||null)
  prev.delete(site.id)
  if(fresh||!changed||changed.has(site.id))renderCard(site,changed&&!fresh&&!rebuild)
 })
 for(const node of prev.values())node.remove()
}
// A user may restore the tray window after the disk became available.
async function recheckEmpty(){
 if(!host||loadingRoster||locked||offline||preview||sites.length||emptyProbe||modal.open)return
 const stamp=epoch
 emptyProbe=true
 try{
  const next=await deadline(call('list',{}),8000)
  if(epoch===stamp&&!preview&&!modal.open&&!sites.length&&next.length)
   await reload('list',{},next)
 }catch{
  if(epoch===stamp&&!preview&&!modal.open&&!sites.length){locked=true;draw()}
 }finally{emptyProbe=false}
}
function draw(){
 if(dashboardVisible){displayTools();summary();paintLogs(true);showBoard()}
 publishWidget()
}
function previewStart(count=3){
 epoch++;preview=true;Object.assign(view,defaults())
 const examples=demoData()
 sites=Array.from({length:count},(_,i)=>({...examples[i%3],id:'demo'+i,name:examples[i%3].name+(i<3?'':' '+(Math.floor(i/3)+1)),starred:count>3&&i===0,group:['华东','北区','南区'][i%3],per:i%7===5?4:20}))
 rows=new Map(sites.map((s,i)=>[s.id,{...empty(),history:demoHistory(i%3),frame:projectErrors(demoFrame(i%3,rangeMin)),due:Date.now()+10000}]))
 loadGroups()
 for(const site of sites)loadDemoRows(site,dataFor(site))
 draw()
}
async function reload(op='list',args={},initial){
 const next=initial??await call(op,args)
 if(host&&!host.demo){
  if(!next.length&&op==='list'&&pref('had-sites',false)===true){
   rosterUnavailable=true
   throw new Error('原有站点暂未读到')
  }
  if(next.length||op==='remove')persist('had-sites',next.length>0)
 }
 iosHistory?.reconcile(next,op,args.id)
 epoch++
 const old=rows
 rows=new Map(next.map(s=>{
  const prior=sites.find(x=>x.id===s.id)
  const preserve=prior&&prior.url===s.url&&prior.enabled===s.enabled&&!((op==='save'||op==='logout')&&s.id===args.id)&&!preview
  if(op==='setCostRule'&&s.id===args.id){
   const r=old.get(s.id)
   return [s.id,{...r,frame:r.frame?{...r.frame,today:null,total:null,billingAt:null}:null,busy:false,due:0}]
  }
  const prev=old.get(s.id)
  return [s.id,preserve?{...prev,busy:false,manualQueued:false,due:prev.frame?.supplementId?0:prev.due}:empty()]
 }))
 if(preview)Object.assign(view,defaults())
 sites=next.map(site=>{
  const color=trendColor(site.color)
  return color===site.color?site:{...site,color}
 })
 preview=false;locked=false;loadGroups()
 if(widgetAccess)await widgetAccess.resume()
 draw();tick()
}
const currentPair=selection=>selection.length===choices.pair.length&&selection.every((c,i)=>choices.pair[i]===c)
function acceptState(s,r,f){
 if(s.authMode==='admin'){
  if(f.authFailed)s.authenticated=false
  else if(typeof f.authenticated==='boolean')s.authenticated=f.authenticated
  else if(readable(f))s.authenticated=true
 }
 r.manualOnly=f.issues?.some(x=>x.includes('HTTP 423')&&x.includes('手动刷新'))===true
 r.frame=f;r.halt=!!f.authFailed
 if(iosHistory&&!preview&&!offline&&!locked)iosHistory.record(s,f)
}
function dropPriorDay(f){
 if(!f)return f
 const d=billingDay(Date.now())
 if([f.at,f.billingStatsAt,f.statsAt,f.billingAt].every(t=>!t||billingDay(t)===d))return expireGroupBill(f,Date.now())
 return {...f,today:null,total:null,tokens:null,groupToday:null,groupTotal:null,rawToday:null,rawTotal:null,billingAt:null,billingStatsAt:null,issues:f.issues?.filter(x=>!x.includes('上次账单'))||[]}
}
async function completeFrame(s,r,base,ticket,requested,selection){
 const valid=()=>ticket===epoch&&dataFor(s)===r&&requested===rangeMin&&currentPair(selection)&&r.frame?.supplementId===base.supplementId&&r.frame?.at===base.at&&!r.halt
 let result
 try{result=await call('supplements',{id:s.id,supplementId:base.supplementId})}catch{}
 if(!valid())return
 result=expandFrame(base,result)
 if(!result||result.at!==base.at||result.minutes!==requested){
  r.frame={...r.frame,supplementId:undefined,issues:[...(r.frame.issues||[]),'补充数据未同步，稍后重试。']}
 }else{
  // Never insert a second point or replay a capacity event for the same tick.
  const next=projectErrors(dropPriorDay(result))
  delete next.supplementId
  acceptState(s,r,next)
  if(readable(next))r.failures=0
 }
 if(r.halt)syncAlertRow(s,r)
 else{
  if(readable(r.frame)&&!r.feed.loading)rollups(s,r)
  requestLogPaint()
 }
 queueBoard(s,true)
}
async function poll(s,force=false,backgroundSeconds=0){
 const r=dataFor(s)
 if(!s.enabled||!r)return
 if(r.busy){if(force)r.manualQueued=true;return}
 if(backgroundSeconds){
  if(!dueForBackground(r,backgroundSeconds,Date.now()))return
 }else if(!force&&(r.halt||r.manualOnly||r.due>Date.now()))return
 r.busy=true
 let sampled
 r.sampling=new Promise(resolve=>{sampled=resolve})
 const ticket=epoch,requested=rangeMin,started=Date.now(),selection=choices.pair
 if(mobileSnapshot)r.startedAt=started
 let pending=null
 try{
  const raw=preview?demoFrame(Number(s.id.slice(4))%3,requested):await call('poll',{id:s.id,minutes:requested,pair:selection,split:true,...(force?{manual:true}:{})})
  if(ticket!==epoch||requested!==rangeMin||!currentPair(selection))return
  const f=projectErrors(preview?raw:dropPriorDay(raw))
  acceptState(s,r,f)
  r.failures=readable(f)?0:r.failures+1
  if(readable(f)&&f.users!=null)appendPoint(r.history,f.at,f.users)
  if(f.supplementId&&!f.authFailed)pending=raw
 }catch{
  if(ticket!==epoch)return
  r.frame={issues:['暂时无法刷新，请检查站点设置。'],at:Date.now()};r.failures++
 }finally{
  r.busy=false
  if(sampled){r.sampling=null;sampled()}
  const queued=r.manualQueued===true;r.manualQueued=false
  if(ticket===epoch&&requested===rangeMin&&currentPair(selection)){
   r.due=Math.max(Date.now()+500,started+Math.min(120,s.interval*2**Math.min(4,r.failures))*1000)
   syncAlertRow(s,r);queueBoard(s)
   r.billingSync=pending?completeFrame(s,r,pending,ticket,requested,selection):null
   if(queued&&!r.halt&&!r.manualOnly)void poll(s,true)
  }else if(ticket===epoch&&!r.halt)void poll(s,queued)
 }
}
let currentDay=billingDay(Date.now())
function tick(backgroundSeconds=0){
 if(!backgroundSeconds&&dashboardVisible&&!document.hidden&&!loadingRoster&&!locked){
  markFreshness(sites,rows,null,true)
  if(modal.open&&Date.now()>=nextDetailExpiry){
   const panel=modal.querySelector('.ux-detail')
   const site=panel&&sites.find(s=>s.id===panel.dataset.id)
   if(site)updateDetailAge(panel,site,dataFor(site).frame||{})
   else nextDetailExpiry=Infinity
  }
 }
 if(backgroundSeconds){
  if(!mobileSnapshot||!document.hidden||!widgetControl?.state.running||!canMonitor())return
 }else if(!host&&document.hidden)return
 const day=billingDay(Date.now())
 if(day!==currentDay){
  currentDay=day
  for(const s of active()){
   const r=dataFor(s);r.frame=dropPriorDay(r.frame);r.due=0;queueBoard(s)
  }
  if(modal.open&&modal.querySelector('[data-bill-detail],[data-bill-rows]'))dismiss()
 }
 for(const s of active()){
  const r=dataFor(s)
  if(s.billingGroup&&r?.frame){
   const next=expireGroupBill(r.frame,Date.now())
   if(next!==r.frame){r.frame=next;queueBoard(s,true)}
  }
  poll(s,false,backgroundSeconds)
 }
}
function chooseRange(m){
 rangeMin=m;persist('range',m);dismiss()
 for(const s of active()){const r=dataFor(s);r.due=0;r.feed.rows=r.feed.rows.filter(x=>!x.aggregate);r.feed.rollup=null;if(preview)r.frame=projectErrors(demoFrame(Number(s.id.slice(4))%3,m))}
 draw();tick()
}
cards.addEventListener('pointermove',e=>{
 const plot=e.target.closest('.plot');if(!plot)return
 const current=plot.closest('[data-id]')?.dataset.id
 const r=rows.get(current);if(!r?.xy?.length)return
 const box=plot.getBoundingClientRect(),x=(e.clientX-box.left)*500/box.width
 const compare=!web&&e.pointerType!=='touch'
 const p=hoverPoint(r,x,compare)
 let hint=plot.querySelector('.hint')
 if(!p){
  if(hint)plot.querySelectorAll('.hint,.bar').forEach(el=>el.remove())
  return
 }
 if(hint?.point===p&&hint.revision===chartRevision&&hint.lastLeft===box.left&&hint.lastTop===box.top&&hint.lastWidth===box.width)return
 if(!hint){
  plot.insertAdjacentHTML('beforeend','<div class="bar"></div><span class="hint"></span>')
  hint=plot.querySelector('.hint')
  if((compare||plot.classList.contains('pr-plot'))&&typeof hint.showPopover==='function'){
   hint.setAttribute('popover','manual')
   hint.showPopover()
  }
 }
 if(hint.revision!==chartRevision){
  const ids=compare?Array.from(cards.querySelectorAll('.plot'),el=>el.closest('[data-id]')?.dataset.id):[]
  hint.visible=compare?visibleTrends(sites,ids,current):[]
  hint.revision=chartRevision
 }
 updateComparison(hint,hint.visible,rows,p,clock(p.t))
 hint.point=p;hint.lastLeft=box.left;hint.lastTop=box.top;hint.lastWidth=box.width
 const px=p.x*box.width/500
 const half=hint.offsetWidth/2
 if(hint.hasAttribute('popover')){
  const card=plot.closest('[data-id]').getBoundingClientRect()
  const x=box.left+px
  const left=Math.min(innerWidth-2*half-6,Math.max(6,card.left+4,Math.min(card.right-2*half-4,x-half)))
  const height=hint.offsetHeight
  const below=box.top<height+11&&innerHeight-box.bottom>box.top
  hint.classList.toggle('trend-below',below)
  hint.style.left=left+'px'
  hint.style.top=Math.max(6,Math.min(innerHeight-height-6,below?box.bottom+5:box.top-height-5))+'px'
  hint.style.setProperty('--pointer',Math.min(half*2-8,Math.max(8,x-left))+'px')
 }else{
  const guard=Math.min(box.width/2,half+1)
  hint.style.left=Math.min(box.width-guard,Math.max(guard,px))+'px'
 }
 plot.querySelector('.bar').style.left=p.x/5+'%'
})
function clearHints(){cards.querySelectorAll('.plot .hint,.plot .bar').forEach(el=>el.remove())}
cards.addEventListener('scroll',clearHints,{passive:true})
cards.addEventListener('pointercancel',clearHints)
window.addEventListener('blur',clearHints)
document.addEventListener('keydown',e=>{if(e.key==='Escape')clearHints()})
cards.addEventListener('pointerout',e=>{
 const p=e.target.closest('.plot')
 if(p&&!p.contains(e.relatedTarget))p.querySelectorAll('.hint,.bar').forEach(h=>h.remove())
})

const popupChoices=[[-1,'关闭'],[60,'1 分钟'],[180,'3 分钟'],[300,'5 分钟']]
let popupDelay=pref('popup-delay',60)
if(!popupChoices.some(([d])=>d===popupDelay))popupDelay=60
function sendNotice(s,feed,mode,items){
 if(!host||preview||offline)return
 const batch=takeNotice(feed,mode,mode==='remote'?popupItems(items):items,Date.now(),popupDelay)
 if(batch.length)host.invoke('notice',{items:batch.map(v=>({siteId:s.id,...v}))}).catch(()=>{})
}
function popupOptions(back=null,delay=popupDelay,interval=delay<0?60:delay){
 const enabled=delay>=0
 const code=choices.popup[0]||'容量'
 const example=typeof code==='number'?codeName(code):'可用账号不足'
 alertPage(head('弹窗通知')+'<div class="ax" id="axPopup"><div class="panel">'+
  '<div class="ax-line">'+icon('bell')+'<b>桌面通知</b><button class="switch" data-act="popup-toggle" role="switch" aria-checked="'+enabled+'" aria-label="桌面通知"><i></i></button></div>'+
  '<button class="ax-line" data-act="popup-codes">'+icon('sliders')+'<b>提醒错误码</b><span>'+ (choices.popup.join('、')||'仅并发和容量')+'</span> ›</button></div>'+
  '<h3>同站同类提醒间隔</h3><div class="notice-options">'+
  popupChoices.filter(([v])=>v>0).map(([v,n])=>'<button data-act="popup-delay" data-delay="'+v+'">'+n+'</button>').join('')+
  '</div><p>提醒间隔不影响统计或告警记录。</p>'+
  '<div class="ax-line"><h3>通知预览 · 示例</h3>'+btn('popup-test','试发一条','bell','ax-link',true)+'</div>'+
  '<div class="ax-sample"><div class="panel"><div class="ax-line"><b>示例站</b>'+alertBadge(code)+'<strong>'+example+'</strong><small>刚刚</small></div>'+
  (choices.popup.length?'<b>sample+alert@example.invalid</b>':'')+'</div></div>'+
  '<p id="axFeedback" role="status"></p><div class="actions">'+btn('ax-cancel','取消',null,'big soft')+'<div class="grow"></div>'+btn('popup-save','保存通知设置',null,'big primary')+'</div></div>',back)
 const pane=$('#axPopup'),toggle=pane.querySelector('[role=switch]')
 function sync(){
  toggle.classList.toggle('active',delay>=0)
  toggle.setAttribute('aria-checked',String(delay>=0))
  for(const b of pane.querySelectorAll('[data-delay]')){
   b.disabled=delay<0
   b.setAttribute('aria-pressed',String(Number(b.dataset.delay)===interval))
  }
 }
 sync()
 pane.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  const a=button.dataset.act
  if(a==='popup-toggle'){delay=delay<0?interval:-1;sync()}
  if(a==='popup-delay'){delay=interval=Number(button.dataset.delay);sync()}
  if(a==='popup-codes')editErrors('popup',()=>{
   popupOptions(back,delay,interval)
   modal.querySelector('[data-act=popup-codes]').focus()
  })
  if(a==='ax-cancel'){if(back)back();else dismiss()}
  if(a==='popup-save'){
   if(popupDelay<0&&delay>=0)for(const r of rows.values()){r.feed.due=0;if(r.feed.notice)r.feed.notice.loaded=false}
   popupDelay=delay;persist('popup-delay',delay)
   if(back)back();else dismiss()
   inform(delay<0?'已关闭桌面通知':'已保存通知设置')
  }
 }
}
function versions(){
 const repo=pref('release-repo','')||releaseConfig.repository||''
 open(head('检查更新')+'<div class="panel">'+
 '<div class="pref-line"><b>Sub2Monitor</b><span class="muted">v'+appVersion+'</span></div>'+
 '<details class="more-info"'+(repo?'':' open')+'><summary>更新来源</summary><label>GitHub 仓库<input id="repo" type="text" spellcheck="false" autocomplete="off" value="'+esc(repo)+'" placeholder="owner/repo 或完整仓库地址"></label>'+
 btn('save-repo','保存地址',null,'big soft')+'</details><p id="updateResult" role="status">'+(repo?'':'尚未配置发布仓库。')+'</p>'+
 '<div class="row"><div class="grow"></div>'+btn('check-version','检查更新','sync','big primary',true)+'</div></div>')
 $('#repo').addEventListener('input',()=>{
  const go=$('[data-act="download-version"]')
  if(go){go.dataset.act='check-version';go.innerHTML=glyph('refresh')+'检查更新'}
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
  if(data.newer){go.innerHTML=glyph('arrow')+'查看发布页';go.dataset.act='download-version'}
 }catch{el.textContent='检查失败，请稍后再试。'}
 finally{input.disabled=go.disabled=false}
}

function settings(){
 const item=(a,label,glyph,value='',trail=true)=>'<button class="option ux-option" type="button" data-act="'+a+'"><i>'+icon(glyph,16)+'</i>'+label+'<span class="grow"></span>'+(value?'<small>'+esc(value)+'</small>':'')+(trail?icon('back',14):'')+'</button>'
 const section=(label,content)=>!content?'':'<div class="ux-caption">'+label+'</div><div class="listbox settings-block">'+content+'</div>'
 const ui=item('sites','站点管理','list',active().length+' / '+sites.length+' 监听中')+item('add','添加站点','add')+
  item('views','布局与筛选','layers',modeNames[view.layout])+
  (host?item('wide',desktopWide?'切换窄屏':'切换宽屏','screen','',false)+item('widgets','桌面挂件','grid'):'')+
  (host?.platform==='darwin'?'<button type="button" class="option ux-option" role="switch" data-act="capsule" aria-checked="'+picker.capsule+'"><i>'+icon('pulse',16)+'</i>顶部悬浮胶囊<span class="grow"></span><span class="ux-switch"></span></button>':'')+
  (!web&&!host&&!offline?item('home-widget',widgetControl?.apple?'小组件与实时活动':'桌面小组件','pulse'):'')+
  '<button type="button" class="option ux-option" role="switch" data-act="privacy" aria-checked="'+costs+'"><i>'+icon(costs?'eye':'closed',16)+'</i>显示消费金额<span class="grow"></span><span class="ux-switch"></span></button>'
 const alerts=item('range','趋势与错误码时段','clock',range(rangeMin))+(active().length?item('records','告警记录','bell'):'')+
  item('error-options','错误码设置','sliders','常显 '+choices.pair.length+' 个')+(host?item('popup-options','弹窗通知','bell',popupDelay<0?'已关闭':'已开启'):'')
 const system=(host?item('versions','检查更新','sync','v'+appVersion):'')+
  (!preview?item('preview','查看演示','pulse','',false):!offline?item('real','退出演示','back','',false):'')+
  (web?'<form method="post" action="/_lock"><button type="submit" class="option">'+icon('power')+'退出访问</button></form>':'')+
  (host?item('quit','退出程序','power','',false):'')
 open(head('设置')+'<div class="ux-settings">'+themePicker()+section('监控与显示',ui)+section('趋势与告警',alerts)+section('应用',system)+'</div>'+(web?'<p class="notice">本页授权 · v'+appVersion+'</p>':''),true)
}
// Card visibility and monitoring deliberately share one persisted enabled flag.
function visibilityButton(s){
 const text=s.enabled?'暂停':'恢复',label=text+'监听 · '+esc(s.name)
 return '<button type="button" class="mg-listen" data-act="toggle" aria-label="'+label+'" title="'+label+'" data-enabled="'+s.enabled+'">'+icon(s.enabled?'pause':'resume',14)+text+'</button>'
}
function siteList(restore){
 const sorting=!!restore?.sorting
 const move=(s,up,disabled)=>'<button type="button" class="mg-move" data-act="'+(up?'up':'down')+'" aria-label="'+(up?'上移':'下移')+' '+esc(s.name)+'"'+(disabled?' disabled':'')+'>'+icon(up?'up':'down')+'</button>'
 const rowsHTML=sites.map((s,i)=>{
  const n=groupMap.get(s.id)
  const parents=n?.parents.map(id=>sites.find(t=>t.id===id)?.name).filter(Boolean)
  const line=[s.group,s.url.replace(/^https?:\/\//i,''),parents?.length?'归属 '+parents.join('、'):''].filter(Boolean).join(' · ')
  return '<div class="entry mg-row" data-id="'+esc(s.id)+'">'+management.badge(s,n?.role)+
   '<div class="mg-name"><div class="mg-label"><b title="'+esc(s.name)+'">'+(s.starred?'★ ':'')+esc(s.name)+'</b>'+
   (!s.enabled?'<span class="mg-tag stopped">已暂停</span>':management.tags(n))+'</div><small title="'+esc(line)+'">'+esc(line)+'</small></div>'+
   (sorting?move(s,true,i===0)+move(s,false,i===sites.length-1):'<button type="button" class="mg-edit" data-act="edit" aria-label="编辑 '+esc(s.name)+'">编辑</button>'+visibilityButton(s))+'</div>'
 }).join('')
 const undo=restore?.undo&&sites.find(s=>s.id===restore.id)
 const feedback=undo?'<div class="mg-feedback" role="status" data-id="'+esc(undo.id)+'"><span>'+esc(undo.name)+(undo.enabled?' 已恢复监听，重新参与汇总和告警。':' 已暂停，不参与汇总和告警。')+'</span>'+btn('undo-listen','撤销',null,'mg-link')+'</div>':''
 management.shell(!web&&sites.length?'sites':'',
  '<div class="mg-title"><strong>监听中 '+active().length+' / '+sites.length+'</strong>'+
  (sites.length>1?btn('manage-sort',sorting?'完成排序':'调整顺序',sorting?'list':'sort','mg-link',true):'')+'</div>'+
  (sorting?'<p class="mg-note">移动后立即保存。监控面板按布局中的排序方式显示。</p>':'')+
  '<div class="listbox">'+(rowsHTML||'<p class="mg-empty">尚未添加站点</p>')+'</div>'+
  (preview?'<p class="mg-note">演示更改仅本次有效</p>':'')+feedback+
  '<div class="actions">'+btn('dismiss','查看监控','pulse','mg-link',true)+(preview&&!offline?btn('real','退出演示',null,'mg-link'):'')+
  '<div class="grow"></div>'+btn('add','添加站点','add','big primary',true)+'</div>')
 if(restore){
  modal.scrollTop=restore.top
  const row=[...modal.querySelectorAll('.entry')].find(el=>el.dataset.id===restore.id)
  const target=row?.querySelector('[data-act="'+restore.action+'"]:enabled')||row?.querySelector('button:enabled')||modal.querySelector('[data-act=manage-sort]')
  target?.focus({preventScroll:true})
  target?.scrollIntoView?.({block:'nearest'})
 }
}
let selectedColor, editing
let loginMode='key',authStage='form',authBusy=false,rememberLogin=true
let loginRevision=0
function clearPending(){
 const refreshKey=modal.querySelector('#widgetKey')
 if(refreshKey)refreshKey.value=''
 if(!modal.querySelector('#authPanel'))return
 for(const field of modal.querySelectorAll('#password,#code,#email,#key'))field.value=''
 if(!preview&&!offline&&call)call('cancelLogin',{}).catch(()=>{})
 authBusy=false
}
function resetAuth(mode,stage='form'){
 if(web){mode='key';stage='form'}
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
  fields='<label>受限管理 Key<input id="key" type="password" autocomplete="new-password" spellcheck="false" placeholder="'+(sampleOnly?'演示模式':keyHint)+'" '+(sampleOnly?'disabled':'')+'></label>'+
   '<p>'+(sampleOnly?'':web?'密钥仅在本页有效':'建议权限：ops.read、dashboard.read')+'</p>'+(web&&!sampleOnly?help('连接要求','<p>使用 adm_sc_ 开头的受限管理 Key。站点 CORS 需允许本页来源、GET 和 x-api-key。</p>'):'')
 }else if(sampleOnly){
  fields='<p>退出演示后可登录</p>'
 }else if(stage==='otp'){
  fields='<p>验证站点 <b>'+esc(url.value.trim())+'</b></p><label>两步验证 · 2FA<input id="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="6 位动态验证码"></label>'+
   '<div class="row">'+btn('auth-reset','重新登录',null,'big')+'<div class="grow"></div>'+btn('auth-verify','验证并登录',null,'big primary')+'</div>'
 }else if(stage==='ready'){
  fields='<div class="row"><span class="badge">'+glyph('lock',14)+' 管理员已登录</span><div class="grow"></div>'+btn('auth-reset','切换账号',null,'soft')+'</div>'
 }else{
  fields='<div class="auth-fields"><label>管理员邮箱<input id="email" inputmode="email" type="email" autocapitalize="none" autocomplete="username" spellcheck="false" maxlength="254" placeholder="请输入邮箱"></label>'+
   '<label>密码<input id="password" type="password" autocomplete="current-password" placeholder="管理员密码"></label></div>'+

   btn('auth-login','登录',null,'big soft')
 }
 if(mode==='admin'&&!sampleOnly&&stage!=='otp')fields+='<label class="remember-choice"><input id="remember" type="checkbox" '+(rememberLogin?'checked':'')+'>记住登录</label>'
 slot.innerHTML=web?fields:'<div class="auth-tabs">'+tab('key','管理 Key')+tab('admin','管理员登录')+'</div>'+fields
 glassControls(slot)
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
 const used=Array.from(modal.querySelectorAll('input:not(:disabled),button:not(:disabled):not([data-act=dismiss])'))
 used.forEach(x=>x.disabled=true)
 result.textContent='正在验证…';result.className=''
 try{
  const reply=await call(step,body)
  if(ticket!==sequence)return
  used.forEach(x=>x.disabled=false)
  if(reply.requires2FA)return resetAuth('admin','otp')
  if(!reply.authenticated)throw Error('登录未完成，请重试。')
  ++loginRevision
  resetAuth('admin','ready')
  show('已登录，保存后生效',true)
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
 selectedColor=site?trendColor(site.color):nextColor(sites)
 const sampleOnly=preview||offline
 open(head(site?'编辑站点':'添加站点',true)+
  '<div class="inputs ux-editor"><label>站点名称<input id="name" autocomplete="off" maxlength="24" placeholder="例如：主站" value="'+esc(site?.name)+'"></label>'+
  '<label>站点地址<input id="url" type="url" spellcheck="false" autocomplete="off" autocapitalize="none" placeholder="https://example.com" value="'+esc(site?.url)+'" '+(sampleOnly?'disabled':'')+'></label>'+
  '<div id="authPanel"></div>'+
  '<div class="ux-caption">监听与显示</div><div class="pair"><label>标签<input id="siteGroup" autocomplete="off" maxlength="24" placeholder="可选" value="'+esc(site?.group)+'"></label>'+check('siteStar','收藏站点',site?.starred)+'</div>'+
  '<div class="pair"><label>单号并发<input id="per" type="number" inputmode="numeric" min="1" max="9999" value="'+(site?.per??20)+'"></label>'+
  '<label>刷新间隔'+selectHTML('interval',[10,15,30,60].map(n=>[n,n+' 秒']),site?.interval??10,'刷新间隔')+'</label></div>'+
  colorPicker(selectedColor)+'</div>'+
  '<div id="result" role="status"></div>'+
  '<div class="actions">'+(site?btn('remove','移除站点',null,'big danger'):'')+'<div class="grow"></div>'+
  (sampleOnly?(offline?btn('dismiss','关闭',null,'big soft'):btn('real','退出演示',null,'big primary')):btn('test','测试连接',null,'big soft')+btn('save','保存站点',null,'big primary'))+'</div>')
 resetAuth(site?.authMode||'key',site?.authMode==='admin'&&site.authenticated?'ready':'form')
 if(!sampleOnly)requestLeave=protectSiteEdits(modal,()=>({
  mode:loginMode,stage:authStage,login:loginRevision,remember:rememberLogin,color:selectedColor
 }))
 if(!site&&!sampleOnly)$('#name').focus()
 modal.querySelectorAll('input,.glass-select').forEach(el=>el.addEventListener('input',()=>$('#result').textContent=''))
}
function costEditor(site){
 const viaBilling=!!modal.querySelector('#manageBilling')
 const fromBill=viaBilling&&!!modal.querySelector('[data-act=mg-back]')
 const pending=showBillingPicker({site,call,open,head,btn,esc,modal,frame:()=>dataFor(site)?.frame,costs:()=>costs})
 const form=modal.querySelector('.bp')
 if(viaBilling&&form){
  const back=form.querySelector('[data-act=detail]')
  form.dataset.viaBilling=fromBill?'bills':'manage'
  back.dataset.act='return-billing'
  back.setAttribute('aria-label','返回计费范围')
 }
 return pending
}
function costBreakdown(s,f){
 if(!s.billingGroup)return ''
 const part=(real,amount,display)=>amt(real)+' − '+amt(amount)+' + '+amt(amount*s.billingFactor)+' = '+amt(display)
 const ready=f.billingAt&&Number.isFinite(f.groupToday)&&Number.isFinite(f.groupTotal)&&Number.isFinite(f.today)&&Number.isFinite(f.total)
 const text=!costs?'金额已隐藏':!ready?'等待有效的分组汇总':'今日　'+part(f.rawToday,f.groupToday,f.today)+'<br>累计　'+part(f.rawTotal,f.groupTotal,f.total)
 return '<p data-bill-detail="">本组实扣 × '+s.billingFactor+'<br>'+text+(ready?'<br>'+billLabel(s,f)+' '+clock(f.billingAt)+'　历史基数报表 '+(f.billingStatsAt?clock(f.billingStatsAt):'未提供'):'')+'</p>'
}
const detailKeys=['users','rpm','tpm','need']
let nextDetailExpiry=Infinity
function updateDetailAge(panel,site,f){
 const now=Date.now()
 nextDetailExpiry=Infinity
 panel.querySelectorAll('[data-detail-kpi] b').forEach((el,i)=>{
  const age=sourceAge(detailKeys[i],f,site)
  nextDetailExpiry=Math.min(nextDetailExpiry,markLate(el,el.textContent!=='—'?age:null,now,clock))
  const title=el.dataset.late||(age?'更新于 '+clock(age.at):'')
  if(el.title!==title)el.title=title
 })
}
function detailValues(site,f){
 return [num(f.users),formatRPM(f.rpm),short(f.tpm),num(minAccounts(f.users,site.per))]
}
function detailMetrics(site,f){
 const labels=['并发','RPM','TPM','最低账号']
 return '<div class="ux-readings">'+detailValues(site,f).map((v,i)=>'<div><small>'+labels[i]+'</small><b>'+v+'</b></div>').join('')+'</div>'
}
function detailStamps(f){
 return [['并发采样',f.sampleAt||f.at],['资源快照',f.systemAt],['报表更新',f.statsAt],...choices.pair.map(c=>[c+' · '+range(rangeMin),f.extraAt?.[c]||((c===429||c===529)&&f.at)])]
}
function detailTimes(f){
 return detailStamps(f).map(([label,v])=>'<div class="row">'+label+'<span class="grow"></span><b>'+(v?clock(v):'—')+'</b></div>').join('')
}
function details(site){
 const f=dataFor(site).frame||{}, a=f.issues||[]
 const reconnect=site.authMode==='admin'&&!site.authenticated&&(!site.remember||f.authFailed)
 open(head(site.name)+'<div class="panel ux-detail" data-bill-detail data-id="'+esc(site.id)+'"><div class="ux-origin">'+esc(site.url)+'</div><small>'+(site.authMode==='admin'?'管理员':'管理 Key')+' · 每 '+site.interval+' 秒刷新 · 单号 '+site.per+' 并发</small>'+
  '<p data-site-issues class="wait" '+(a.length?'':'hidden')+'>'+a.map(esc).join('<br>')+'</p>'+
  '<div data-detail-kpi>'+detailMetrics(site,f)+'</div>'+
  help('数据更新时间','<div class="ux-times">'+detailTimes(f)+'</div><small>可用账号取全平台 · SLA 和 TTFT 取近 5 分钟</small>')+
  (!preview&&charged(site)?costBreakdown(site,f)+btn('cost-rule','费用折算'+(site.billingGroup?' · 实扣 × '+site.billingFactor:''),'sliders','big soft',true):'')+
  '<div class="row ux-controls">'+btn('edit',reconnect?'重新登录':'编辑站点','edit','big primary',true)+btn('toggle',site.enabled?'暂停监听':'恢复监听',null,'big soft')+
  (site.authMode==='admin'&&site.authenticated?'<div class="grow"></div>'+btn('logout','退出登录',null,'big danger'):'')+'</div></div>')
 const detail=modal.querySelector('.ux-detail')
 if(detail){detail.lastFrame=f;updateDetailAge(detail,site,f)}
}
function confirmLeave(site){
 const logout=!!site
 open(head(logout?'退出本站登录？':'退出程序？')+'<div class="panel ux-confirm"'+(site?' data-id="'+esc(site.id)+'"':'')+'><p>'+
   (site?'清除「'+esc(site.name)+'」的本机登录授权，保留站点配置。':'退出后停止监听和桌面提醒。')+'</p><div class="row ux-controls">'+
   btn(logout?'detail':'settings-back','取消',null,'big soft')+'<span class="grow"></span>'+
   (!logout&&hasTray?btn('close-tray','收起到托盘',null,'big primary'):'')+btn(logout?'logout-now':'quit-now',logout?'退出登录':'退出程序',null,'big danger')+'</div></div>')
 modal.querySelector('.ux-controls button')?.focus()
}
async function submit(op){
 if(authBusy||loginMode==='admin'&&authStage!=='ready')return
 const out=$('#result'),token=sequence
 const body={id:editing,group:$('#siteGroup').value.trim(),starred:$('#siteStar').checked,name:$('#name').value.trim(),url:$('#url').value.trim(),authMode:loginMode,remember:loginMode==='admin'&&rememberLogin,key:$('#key')?.value.trim()||undefined,color:selectedColor,interval:+$('#interval').value,per:+$('#per').value}
 const inputs=modal.querySelectorAll('input:not(:disabled),button:not([data-act=dismiss]):not(:disabled)')
 try{
  inputs.forEach(el=>el.disabled=true)
  out.textContent=op==='test'?'正在测试连接…':'正在保存…';out.className=''
  if(op==='test'){
   const f=await call('test',body)
   if(token!==sequence)return
   out.className=f.issues.length?'wait':'success'
   out.textContent=(readable(f)?'已连接 · 并发 '+num(f.users)+' · 可用 '+num(f.available):'连接未通过')+(f.issues.length?'\n'+f.issues.join('\n'):'')
  }else{
   await reload('save',body)
   if(token===sequence){dismiss();inform('站点已保存')}
  }
 }catch(e){if(sequence===token){out.textContent=e.message;out.className='bad'}}
 finally{body.key='';inputs.forEach(el=>el.disabled=false)}
}
async function action(a,button){
 if(a==='set-theme'){
  const next=button.dataset.themeChoice
  window.dispatchEvent(new CustomEvent('s2m-appearance',{detail:next}))
  modal.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===next)))
  cachedMenu=null
  return
 }
 if(!web&&a==='pool-settings')return editGroups()
 if(!web&&a==='billing-settings')return editGroups(true,!!modal.querySelector('[data-bill-rows]'))
 if(a==='manage-sort')return siteList({top:modal.scrollTop,sorting:!modal.querySelector('.mg-move')})
 if(a==='billStamp')return bills()
 if(a==='usage'){usageOpen=!usageOpen;persist('usage-open',usageOpen);summary();resizeFeed();showBoard(new Set());return}
 if(a==='views')return showViews()
 if(a==='view-mode'){
  modal.querySelectorAll('[data-mode]').forEach(node=>node.setAttribute('aria-pressed',node===button))
  return
 }
 if(a==='view-apply'||a==='view-reset')return applyView(a==='view-reset')
 if(a==='view-clear'){Object.assign(view,defaults());draw();return}
 if(a==='sort-column'){
  const key=button.dataset.sort
  if(!Object.hasOwn(sortKeys(),key)||!costs&&['today','total'].includes(key))return
  view.ascending=key!==view.sort||!view.ascending
  view.sort=key;saveView();showBoard();return
 }
 if(preview&&a==='demo-size'){dismiss();previewStart(+button.dataset.count);return}
 if(host&&a==='wide'){dismiss();desktopWide=!!(await host.invoke('window',{action:'wide'}));return}
 if(host&&a==='widgets')return picker.show()
 if(host?.platform==='darwin'&&a==='capsule'){
  button.disabled=true
  try{await picker.toggleCapsule()}catch{inform('无法切换顶部悬浮胶囊')}
  finally{button.disabled=false}
  return
 }
 const found=sites.find(s=>s.id===button?.closest('[data-id]')?.dataset.id)
 if(a==='pool-fold'&&found&&!web){
  const node=groupMap.get(found.id)
  if(node?.role!=='front')return
  const top=button.closest('article').getBoundingClientRect().top
  node.open=!node.open
  if(!preview)persist(groupKey,snapshot(groupMap))
  clearHints();showBoard()
  if(button.isConnected)cards.scrollTop+=button.closest('article').getBoundingClientRect().top-top
  return
 }
 if(a==='return-billing')return editGroups(true,button.closest('.bp').dataset.viaBilling==='bills')
 if(a==='cost-rule'&&found&&!preview&&charged(found))return costEditor(found)
 if(found&&!preview&&(a==='save-cost-rule'||a==='clear-cost-rule')){
  const clear=a==='clear-cost-rule'
  if(!clear&&!validBillingSelection(modal,found))throw Error('请从当前分组列表中选择')
  const id=clear?'':$('#costGroup').value.trim(),rate=clear?'':$('#costFactor').value.trim()
  if(!clear&&(!Number.isSafeInteger(+id)||!/^[1-9][0-9]{0,15}$/.test(id)||!/^(?:0?\.\d{1,8}|1(?:\.0{1,8})?)$/.test(rate)||+rate<=0))throw Error('请选择分组，折算系数需大于 0 且不超过 1。')
  const form=button.closest('[data-id]'),token=sequence
  if(form.hasAttribute('aria-busy'))return
  form.setAttribute('aria-busy','true')
  button.disabled=true
  try{
   await reload('setCostRule',{id:found.id,billingGroup:+id,billingFactor:+rate,clear})
   if(token===sequence){
    if(form.dataset.viaBilling)editGroups(true,form.dataset.viaBilling==='bills')
    else dismiss()
    inform(clear?'已恢复后台金额':'已保存，账单同步中')
   }
  }finally{form.removeAttribute('aria-busy');button.disabled=false}
  return
 }
 if(a==='auth-admin'||a==='auth-key'||a==='auth-reset'){
  if(authBusy)return
  const mode=a==='auth-key'?'key':'admin'
  if(mode===loginMode&&a!=='auth-reset')return
  clearPending()
  resetAuth(mode)
  return
 }
 if(a==='auth-login'||a==='auth-verify')return authenticate(a==='auth-login'?'login':'verify2fa')
 if(a==='logout'&&found)return confirmLeave(found)
 if(a==='quit'&&host)return confirmLeave()
 if(a==='close-tray'&&host){dismiss();return host.invoke('window',{action:'close'})}
 if(a==='quit-now'&&host)return host.invoke('window',{action:'quit'})
 if(a==='logout-now'&&found){
  const stamp=sequence
  button.disabled=true
  try{await reload('logout',{id:found.id});if(sequence===stamp){dismiss();inform('本站已退出登录')}}
  finally{button.disabled=false}
  return
 }
 if(a==='dismiss')return requestDismiss()
 if(a==='reload')return location.reload()
 if(['pin','minimize','close'].includes(a)){
  const result=await host?.invoke('window',{action:a})
  if(a==='pin'){pin=!!result;displayTools()}
  return
 }
 if(locked&&!['settings','settings-back'].includes(a))return inform('请先解锁系统安全存储并重试。')
 if((a==='home-widget'||a.startsWith('mw-'))&&!web&&!host&&!offline)return widgetAction(a,button)
 if(a==='privacy'){
  costs=!costs;persist('cost',costs)
  if(modal.contains(button)){
   const top=modal.scrollTop
   settings();modal.scrollTop=top;modal.querySelector('[data-act=privacy]')?.focus({preventScroll:true})
  }else dismiss()
  if(widgetAccess)await widgetAccess.sync();draw();return}
 if(a==='preview'){dismiss();previewStart();return}
 if(a==='real'){dismiss();await reload();return}
 if(a==='settings-back'){
  const restore=menuReturn
  menuReturn=null
  settings()
  if(restore){
   modal.scrollTop=restore.top
   modal.querySelector('[data-act="'+restore.key+'"]')?.focus({preventScroll:true})
  }
  return
 }
 if(a==='settings'){menuReturn=null;return settings()}
 if(a==='error-options')return editErrors()
 if(a==='popup-options')return popupOptions()
 if(a==='popup-test'){
  const status=$('#axFeedback')
  button.disabled=true
  try{
   const sent=await host.invoke('notice',{test:true})
   status.textContent=sent?'已发送测试通知':'未能发送，请重试。'
  }finally{button.disabled=false}
  return
 }
 if(a==='versions')return versions()
 if(a==='save-repo'||a==='check-version'||a==='download-version')return checkVersion(a)
 if(a==='sites')return requestLeave(()=>siteList())
 if(a==='add')return editor()
 if(a==='edit'&&found)return editor(found)
 if(a==='color'){
  selectedColor=pickColor(button);return
 }
 if(a==='refresh'){
  if(!active().length)return siteList()
  if(Date.now()-job<3000)return inform('请稍后再刷新')
  job=Date.now()
  for(const s of active())dataFor(s).feed.due=0
  const refresh=$('#refresh')
  refresh.disabled=true
  refresh.setAttribute('aria-busy','true')
  refresh.innerHTML=icon('sync',14)+'刷新中'
  try{
   const cycle=epoch
   await Promise.all(active().map(s=>dataFor(s).busy?dataFor(s).sampling:poll(s,true)))
   if(cycle!==epoch)return
   const bills=active().filter(s=>dataFor(s)?.frame?.supplementId).map(s=>dataFor(s).billingSync).filter(Boolean)
   if(bills.length){
    billStatus(active())
    refresh.innerHTML=icon('sync',14)+'同步中'
    await Promise.allSettled(bills)
   }
  }finally{
   refresh.disabled=false
   refresh.removeAttribute('aria-busy')
   refresh.innerHTML=icon('sync',14)+'刷新'
   billStatus(active())
  }
  return
 }
 if(a==='range'){
  return open(head('趋势与错误码时段')+'<div class="listbox">'+[5,15,30,60].map(m=>option('range-'+m,range(m),rangeMin===m?'ok':'clock')).join('')+'</div>')
 }
 if(a.startsWith('range-')){const m=+a.split('-')[1];if(m===rangeMin){if(modal.open)dismiss();return}return chooseRange(m)}
 if(a==='detail'&&found)return details(found)
 if(a==='remove'){
  const site=sites.find(v=>v.id===editing)
  if(!site||modal.querySelector('#removePrompt'))return
  const block=document.createElement('div')
  block.id='removePrompt';block.className='panel';block.dataset.id=site.id
  block.innerHTML='<p>从本机移除「'+esc(site.name)+'」和已保存的授权？</p><div class="row">'+btn('cancel-remove','取消',null,'big soft')+'<div class="grow"></div>'+btn('confirm','确认移除',null,'big danger')+'</div>'
  for(const section of [...modal.children]){section.hidden=true;section.dataset.removeHidden=''}
  glassControls(block)
  modal.append(block)
  block.querySelector('button').focus()
  return
 }
 if(a==='cancel-remove'){
  modal.querySelector('#removePrompt')?.remove()
  for(const el of modal.querySelectorAll('[data-remove-hidden]')){el.hidden=false;delete el.dataset.removeHidden}
  modal.querySelector('[data-act=remove]')?.focus()
  return
 }
 const undoListen=a==='undo-listen'
 if(undoListen)a='toggle'
 if(found&&['confirm','toggle','up','down'].includes(a)){
  if(modal.hasAttribute('aria-busy'))return
  const restore=a==='confirm'?null:{top:modal.scrollTop,id:found.id,action:a,sorting:a==='up'||a==='down',undo:a==='toggle'&&!undoListen}
  const before=sequence
  const delta=a==='up'?-1:1
  if(preview){
   const i=sites.indexOf(found)
   if(a==='toggle')found.enabled=!found.enabled
   else if(a==='confirm')sites.splice(i,1)
   else if(sites[i+delta])[sites[i],sites[i+delta]]=[sites[i+delta],sites[i]]
   updateFlags();draw()
  }else{
   if(modal.hasAttribute('aria-busy'))return
   modal.setAttribute('aria-busy','true')
   try{await reload(a==='confirm'?'remove':a==='toggle'?'toggle':'move',{id:found.id,delta,enabled:!found.enabled})}
   finally{modal.removeAttribute('aria-busy')}
  }
  if(before===sequence){
   siteList(restore)
   scheduleFit()
  }
  return
 }
 if((a==='test'||a==='save')&&!preview&&!offline)return submit(a)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||b.disabled||b.closest('#widgetPanel,.glass-select,.glass-select-menu'))return
 const a=b.dataset.act||b.id
 if(loadingRoster&&!['minimize','close','pin'].includes(a))return
 if(locked&&!['reload','minimize','close','pin','quit','quit-now','close-tray','dismiss','settings','settings-back'].includes(a))return inform('请重试读取本机站点。')
 if(b.classList.contains('option')&&modal.contains(b)&&modal.querySelector('.settings-block')){
  menuReturn={key:a,top:modal.scrollTop}
 }
 if(logActions(a,b,sites.find(s=>s.id===b.closest('[data-id]')?.dataset.id)))return
 if(!a)return
 modal.querySelector('[data-panel-error]')?.remove()
 const panelSequence=sequence
 action(a,b).catch(e=>{
  if(!modal.open)return inform(e.message)
  if(sequence!==panelSequence)return
  let message=modal.querySelector('[data-panel-error]')
  if(!message){
   message=document.createElement('p')
   message.className='bad notice'
   message.dataset.panelError=''
   message.setAttribute('role','alert')
   modal.append(message)
  }
  message.textContent=e.message
 })
})
$('#manage').dataset.act='sites';$('#period').dataset.act='range'
window.addEventListener('resize',()=>{clearHints();cancelAnimationFrame(frameTimer);frameTimer=requestAnimationFrame(()=>{if(dashboardVisible){resizeFeed();showBoard();fit(app)}})})
if(web)window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden){
  if(mobileSnapshot&&!offline){
   if(widgetAccess)void widgetAccess.resume().then(()=>{if(!document.hidden)draw()})
   else draw()
   widgetControl?.resume()
  }
  tick();for(const s of active())fetchLog(s,dataFor(s))
 }
 else if(mobileSnapshot&&!offline&&widgetTimer)publishWidget()
})
async function init(){
 try{
  host?.onDashboardVisible?.(dashboardVisibility)
  host?.onNotice?.(()=>{if(!modal.open&&!locked&&active().length)alertRecords()})
  if(host){
   document.body.classList.add('desktop')
   document.body.classList.toggle('win32',host.platform==='win32')
   displayTools();summary();showBoard()
   const readControl=action=>host.invoke('window',{action}).catch(()=>false)
   // Optional desktop information must never block loading the roster.
   Promise.all(['isPinned','isWide','hasTray'].map(readControl)).then(values=>{
    ;[pin,desktopWide,hasTray]=values
    displayTools()
    const close=toolbar.querySelector('[data-act=close]')
    if(close){close.title=hasTray?'收起到托盘':'退出程序';close.setAttribute('aria-label',close.title)}
   })
  }
  installSelects()
  call=host?host.invoke:web?webService():await mobileBridge()
  offline=!call||!!host?.demo
  if(host){
   const widget=deadline(picker.init(),1800).catch(()=>null)
   const initial=offline?null:await deadline(startupRoster(()=>call('list',{})),10000)
   await widget
   loadingRoster=false
   if(offline)previewStart()
   else{
    await reload('list',{},initial)
    if(!sites.length)setTimeout(recheckEmpty,5000)
   }
  }else if(offline)previewStart()
  else await reload()
  initWidgets()
  app.dataset.ready='true'
  setInterval(tick,1000)
 }catch{
  loadingRoster=false;locked=true;draw();app.dataset.ready='error'
 }
}
init()

// Never restore a signed-out dashboard from browser history.
if(web){
 window.addEventListener('pagehide',()=>{document.documentElement.hidden=true})
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
}
