'use strict'
const $ = id=>document.getElementById(id)
const change = (id,text)=>{if($(id).textContent!==text)$(id).textContent=text}
const integers=new Intl.NumberFormat('en-US',{maximumFractionDigits:0})
const dollars=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const clock=new Intl.DateTimeFormat('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'})
const fmt=n=>n==null?'—':integers.format(n)
const cash=n=>n==null?'—':'$'+(n>=1000000?short(n):dollars.format(n))
const bill=(s,compact=false)=>s.cachedBillAt&&s.today!=null
 ?'≈'+(compact&&s.today>=10000?'$'+short(s.today):cash(s.today))
 :cash(s.today)
const cachedNote=s=>s.cachedBillAt&&s.today!=null?
 ' · 含上次账单 '+new Date(s.cachedBillAt+8*3600000).toISOString().slice(11,19)+'（北京时间）':''
const setText=(node,value)=>{if(node.textContent!==value)node.textContent=value}
const setTitle=(node,value)=>{if(node.title!==value)node.title=value}
const hidden=(node,value)=>{if(node.hidden!==value)node.hidden=value}
const pathData=(node,d)=>{if(node.getAttribute?.('d')!==d)node.setAttribute('d',d)}
// A full-width flat trace has identical geometry at any cardinality >= 2.
// Single points and missing buckets must retain their own geometry.
const flat=[0,0]
function normalized(points=[]){
 return points.length>=2&&Number.isFinite(points[0])&&points.every(p=>p===points[0])?flat:points
}
function sameSeries(a,b){
 return a===b||!!a&&a.length===b.length&&a.every((x,i)=>x===b[i])
}
function short(n){
 if(n==null)return '—'
 let i=0
 while(n>=999.995&&i<5){n/=1000;i++}
 return (+n.toFixed(i===0?0:2))+['','k','M','B','T','P'][i]
}
// This isolated widget is loaded as a classic script. Match stats.mjs.
// RPM alone switches at 1,000. Keep the unscaled value for hover and sorting.
const rpmCompact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2})
const rpmFull=new Intl.NumberFormat('en-US',{maximumSignificantDigits:17})
const formatRPM=n=>!Number.isFinite(n)?'—':n<1000?String(Math.round(n)):rpmCompact.format(n)
const exactRPM=n=>Number.isFinite(n)?rpmFull.format(n):'—'
function tight(n){return n>=10000?short(n):fmt(n)}
function trend(points){
 // Null samples deliberately break the line; never re-create the missing interval.
 const values=points.filter(v=>v!=null), visible=values.length>0
 hidden($('pending'),visible)
 let line='',cloud='',tail=null
 if(visible){
  const hi=Math.max(...values),lo=Math.min(...values)
  const spread=Math.max(4,hi-lo),step=308/Math.max(1,points.length-1)
  let current='',prev
  const finish=()=>{
   if(current){
    line+=current
    cloud+=current+' L'+prev[0]+' 68 L'+start+' 68 Z'
   }
   current='';prev=null
  }
  let start=0
  points.forEach((v,i)=>{
   if(v==null){finish();return}
   const x=314-(points.length-1-i)*step,y=34-45*(v-(lo+hi)/2)/spread
   if(prev)current+='C'+(prev[0]+step*.42)+' '+prev[1]+' '+(x-step*.42)+' '+y+' '+x+' '+y
   else {start=x;current='M'+x+' '+y+'h0.001'}
   tail=prev=[x,y]
  })
  finish()
 }
 pathData($('trace'),line)
 pathData($('cloud'),cloud)
 const end=$('end')
 hidden(end,!tail||points.at(-1)==null)
 if(tail){
  if(end.tailX!==tail[0]){end.style.left=tail[0]/320*100+'%';end.tailX=tail[0]}
  if(end.tailY!==tail[1]){end.style.top=tail[1]/68*100+'%';end.tailY=tail[1]}
 }
}
// The classic card uses fixed grid tracks and tabular numerals. Compare
// rendered digit shapes (including separators and suffixes), not raw values.
// Keep just the last shape per element. Batch all writes before size reads.
const numberShapes=new WeakMap()
function fitNumbers(force=false){
 const fields=[]
 for(const el of document.querySelectorAll('.cell b')){
  const shape=el.textContent.replace(/\d/g,'0')
  if(!force&&numberShapes.get(el)===shape)continue
  fields.push({el,shape})
  if(el.style.fontSize)el.style.fontSize=''
 }
 for(const field of fields){
  const {el,shape}=field
  const width=el.clientWidth
  if(!width){numberShapes.delete(el);continue}
  const content=el.scrollWidth
  numberShapes.set(el,shape)
  if(content>width)field.size=Math.max(10,Math.floor(parseFloat(getComputedStyle(el).fontSize)*(width-1)/content))
 }
 for(const {el,size} of fields)if(size)el.style.fontSize=size+'px'
}
const defaultCodes=[429,529]
const codeSet=s=>s.codes||defaultCodes
const quantity=(s,i)=>s[i===0?'e429':i===1?'e529':'ex'+i]
// Preserve the full value in errorDetail. In four-column widgets a long
// suffix such as 999.99M is shortened only if it would need >5 characters.
function shownCount(s,i){
 const n=quantity(s,i),v=tight(n)
 return document.body.dataset.codeCols&&n>=10000&&v.length>5?short(Number(n.toPrecision(3))):v
}
// One cache per card, also used for the card-level hover description. A new
// timestamp must not reformat every counter, and missing is distinct from 0.
function readoutCache(){
 let last,entries=[],errorText,stamp,load,rates,amount,title
 return (s,mode)=>{
  const codes=codeSet(s),compact=document.body.dataset.codeCols,errorOnline=s.errorOnline??s.online
  const reset=!last||last.mode!==mode||last.compact!==compact||entries.length!==codes.length
  if(reset)entries=[]
  let changed=reset
  for(let i=0;i<codes.length;i++){
   const code=codes[i],value=quantity(s,i),limit=s.limits?.[i],coverage=s.coverage?.[i],old=entries[i]
   if(old&&old.code===code&&old.value===value&&old.limit===limit&&old.coverage===coverage&&old.errorOnline===errorOnline)continue
   const covered=errorOnline?(coverage??(value==null?0:errorOnline))+'/'+errorOnline+' 在线站点':'无在线站点'
   const detail=code+' × '+fmt(value)+'（'+covered+'）'
   const alarm=Number.isSafeInteger(limit)&&limit>0&&Number.isFinite(value)&&value>=limit?'true':'false'
   entries[i]={code,value,limit,coverage,errorOnline,detail,alarm,display:shownCount(s,i)}
   changed=true
  }
  if(changed)errorText=entries.map(x=>x.detail).join('，')
  const legacy=mode==='overview'||mode==='bar'
  const timeChanged=reset||s.at!==last.at||(!s.at&&(s.online!==last.online||s.total!==last.total))
  const loadChanged=reset||s.users!==last.users||s.available!==last.available||s.need!==last.need
  const rateChanged=reset||s.rpm!==last.rpm||s.tpm!==last.tpm
  const spendChanged=reset||s.today!==last.today||s.cachedBillAt!==last.cachedBillAt
  if(timeChanged)stamp=s.at?'更新 '+clock.format(s.at):legacy?'':status(s)
  if(loadChanged&&!legacy)load='并发 '+fmt(s.users)+' · 可用 '+fmt(s.available)+' / '+fmt(s.need)
  if(rateChanged)rates='RPM '+exactRPM(s.rpm)+' · TPM '+fmt(s.tpm)
  if(spendChanged)amount=s.today==null?'':(legacy?'':' · 今日 '+cash(s.today))+cachedNote(s)
  if(changed||timeChanged||rateChanged||s.minutes!==last.minutes||spendChanged||(!legacy&&(loadChanged||s.name!==last.name))){
   const prefix=legacy?(stamp?stamp+' · ':''):s.name+'\n'+stamp+'\n'+load+'\n'
   title=prefix+'近 '+s.minutes+' 分钟：'+errorText+'\n'+rates+amount+'\n点击打开主窗口'
  }
  last={mode,compact,at:s.at,online:s.online,total:s.total,users:s.users,available:s.available,need:s.need,rpm:s.rpm,tpm:s.tpm,today:s.today,cachedBillAt:s.cachedBillAt,minutes:s.minutes,name:s.name}
  return {entries,changed,title}
 }
}
function paintErrors(info,badges,numbers){
 for(let i=0;i<badges.length;i++){
  const el=badges[i],entry=info.entries[i]
  setText(el,String(entry.code))
  setTitle(el,entry.detail)
  if(el.dataset.alarm!==entry.alarm)el.dataset.alarm=entry.alarm
  setText(numbers[i],entry.display)
 }
}
let classicBadges,classicNumbers,originalCodes,originalCounts
function classicErrors(info){
 if(!info.changed)return
 const n=info.entries.length
 if(!classicBadges||classicBadges.length!==n){
  originalCodes??=[$('codeA'),$('codeB')]
  originalCounts??=[$('e429'),$('e529')]
  classicBadges=[];classicNumbers=[]
  for(let i=0;i<n;i++){
   classicBadges.push(i<2?originalCodes[i]:el('span','err'))
   classicNumbers.push(i<2?originalCounts[i]:el('strong',''))
  }
  $('classicErrors').replaceChildren(...classicBadges.flatMap((el,i)=>[el,classicNumbers[i]]))
 }
 paintErrors(info,classicBadges,classicNumbers)
}
// Each of these surfaces is one native button. Expose a single, complete
// accessible reading, not a separate UIA object for each decorative fragment.
// Keep all controls, tooltips and live values; never use cached hidden costs.
function describeButton(button,label){
 if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label)
}
function classic(mode,s,prev){
 const info=summaryInfo(s,mode)
 classicErrors(info)
 if(!prev||s.users!==prev.users)change('users',s.users>999999?short(s.users):fmt(s.users))
 if(!prev||s.available!==prev.available)change('available',tight(s.available))
 if(!prev||s.need!==prev.need)change('need',' / '+tight(s.need))
 if(!prev||s.available!==prev.available||s.need!==prev.need)
  $('available').classList.toggle('bad',s.available!=null&&s.need!=null&&s.available<s.need)
 const priceChanged=!prev||s.today!==prev.today||s.cachedBillAt!==prev.cachedBillAt
 if(priceChanged)change('today',bill(s))
 if(!prev||s.rpm!==prev.rpm)change('rpm',formatRPM(s.rpm))
 if(!prev||s.tpm!==prev.tpm)change('tpm',short(s.tpm))
 const restore=$('restore')
 setTitle(restore,info.title)
 if(priceChanged||prev.users!==s.users||prev.available!==s.available||prev.need!==s.need||prev.name!==s.name){
  const amount=s.today==null?'':' · 今日消费 '+bill(s)
  describeButton(restore,s.name+' · 用户并发 '+fmt(s.users)+' · 可用 '+fmt(s.available)+' / 最低 '+fmt(s.need)+amount+' · 打开主窗口')
 }
 if(mode!=='bar'){
  const next=normalized(s.points)
  if(!prev||!sameSeries(normalized(prev.points),next))trend(next)
 }
 const resized=!prev||mode==='bar'&&(s.name!==prev.name||s.online!==prev.online||s.total!==prev.total)
 if(resized||priceChanged||s.users!==prev.users||s.available!==prev.available||s.need!==prev.need)fitNumbers(resized)
}

// The multi-site and detached views consume only the sanitized widget frames.
// Branches never use innerHTML: site labels are plain text, not markup.
const el=(tag,cls,...children)=>{
 const node=document.createElement(tag)
 if(cls)node.className=cls
 node.append(...children)
 return node
}
const span=(cls,...children)=>el('span',cls,...children)
const bold=(text,cls='')=>el('b',cls,text)
const online=s=>s.total>0&&s.online===s.total
const status=s=>s.total===0?'已暂停':online(s)?'已连接':s.online==null||s.at==null&&s.online===0&&s.users==null?'未连接':'离线'
const svg=(tag,attrs={})=>{
 const n=document.createElementNS('http://www.w3.org/2000/svg',tag)
 for(const key in attrs)n.setAttribute(key,attrs[key])
 return n
}
// Static SVG nodes survive poll cycles, including partial or empty frames.
function makeGraph(index){
 const chart=svg('svg',{class:'trace',viewBox:'0 0 200 100',preserveAspectRatio:'none','aria-hidden':'true'})
 const defs=svg('defs'),id='shade-'+index
 const tint=svg('linearGradient',{id,x1:0,x2:0,y1:0,y2:1})
 tint.append(svg('stop',{'stop-color':'currentColor','stop-opacity':'.28'}),svg('stop',{offset:1,'stop-color':'currentColor','stop-opacity':0}))
 defs.append(tint)
 const trace=(width,color='currentColor')=>svg('path',{stroke:color,'stroke-width':width,'vector-effect':'non-scaling-stroke','stroke-linecap':'round',fill:'none'})
 const fill=svg('path',{fill:'url(#'+id+')'}),stroke=trace(2),ring=trace(7),dot=trace(3.5,'white')
 chart.append(defs,fill,stroke,ring,dot)
 return {chart,fill,stroke,ring,dot,empty:span('trace empty')}
}
function spark(graph,raw){
 const points=normalized(raw)
 if(sameSeries(graph.points,points))return
 graph.points=points
 const values=points.filter(Number.isFinite)
 if(graph.visible!==!!values.length){
  graph.visible=!!values.length
  graph.chart.style.display=graph.visible?'':'none'
  graph.empty.hidden=graph.visible
  graph.empty.textContent=graph.visible?'':'等待采样'
 }
 if(!values.length)return
 const hi=Math.max(...values),lo=Math.min(...values),step=188/Math.max(1,points.length-1)
 const y=v=>49-60*(v-(hi+lo)/2)/Math.max(4,hi-lo)
 const round=n=>Math.round(n*100)/100

 let line='',shade='',segment=[],tail=null
 // Cubic interpolation with clamped tangents keeps spikes in their real
 // range. Split at missing samples instead of inventing a recovery.
 function flush(){
  if(!segment.length)return
  let d='M'+segment[0].join(' ')
  if(segment.length===1)d+='h.01'
  for(let i=1;i<segment.length;i++){
   const [a,b]=segment[i-1],[x,h]=segment[i],before=segment[Math.max(0,i-2)],after=segment[Math.min(i+1,segment.length-1)]
   const clamp=k=>round(Math.max(Math.min(h,b),Math.min(Math.max(h,b),k)))
   d+='C'+[round(a+(x-before[0])/6),clamp(b+(h-before[1])/6),round(x-(after[0]-a)/6),clamp(h-(after[1]-b)/6),x,h].join(' ')
  }
  line+=d
  shade+=d+'L'+segment.at(-1)[0]+' 100L'+segment[0][0]+' 100Z'
  segment=[]
 }
 points.forEach((v,i)=>{
  if(!Number.isFinite(v)){flush();tail=null;return}
  tail=[round(194-step*(points.length-1-i)),round(y(v))]
  segment.push(tail)
 })
 flush()
 // Different samples may have identical normalized geometry.
 pathData(graph.fill,shade)
 pathData(graph.stroke,line)
 const dot=tail?'M'+tail.join(' ')+'h.01':''
 if(graph.lastDot!==dot){
  graph.ring.setAttribute('d',dot)
  graph.dot.setAttribute('d',dot)
  graph.lastDot=dot
 }
}
// A tiny binding table per layout, retaining text and ratio nodes instead
// of rebuilding the DOM on every sample. No markup from the host.
function cells(){
 const fields=[]
 function field(tag,cls,key,format){
  const node=el(tag,cls)
  fields.push([node,key,format])
  return node
 }
 let available
 function ratio(){
  available=field('span','','available',tight)
  return span('ratio',available,field('em','','need',n=>' / '+tight(n)))
 }
 function metric(label,key,format,cls='pair'){
  const title=label?span('label',label):field('span','label','usersLabel',String)
  return span(cls,title,key==='ratio'?bold(ratio()):field('b','',key,format))
 }
 let group,badges=[],numbers=[]
 const errors=()=>group=span('errors')
 function drawCodes(info){
  const n=info.entries.length
  if(n!==badges.length){
   badges=Array.from({length:n},()=>el('i','',''))
   numbers=Array.from({length:n},()=>el('b','',''))
   group.replaceChildren(...badges.flatMap((el,i)=>[el,numbers[i]]))
   group.dataset.many=String(n>2)
  }
  paintErrors(info,badges,numbers)
 }
 let previous
 function paint(s,info){
  if(group&&info.changed)drawCodes(info)
  for(const [node,key,format] of fields){
   if(key==='today'){
    if(!previous||s.today!==previous.today||s.cachedBillAt!==previous.cachedBillAt){
     setText(node,bill(s,true))
     if(previous?.cachedBillAt||s.cachedBillAt)setTitle(node,s.cachedBillAt?'今日 '+cash(s.today)+cachedNote(s):'')
    }
   }else if(!previous||s[key]!==previous[key])setText(node,format(s[key]))
  }
  if(available&&(!previous||previous.available!==s.available||previous.need!==s.need)){
   const tone=s.available!=null&&s.need!=null&&s.available<s.need?'bad':''
   if(available.className!==tone)available.className=tone
  }
  previous=s
 }
 return {field,metric,errors,ratio,paint}
}
function buildRow(i,mode){
 const row=el('button','row')
 const {field,metric,errors,ratio,paint}=cells()
 const name=span('station',span('dot'),field('span','alias','name',String))
 const users=field('b','use','users',tight)
 const graph=makeGraph(i)
 const trace=[graph.chart,graph.empty]
 const label=span('')
 switch(mode){
  case 'vertical':
   row.append(name,metric('并发','users',tight,'first'),...trace,metric('可用 / 最低','ratio',null,'last'),metric('今日消费','today',cash,'currency'))
   break
  case 'compact':
   row.append(name,users,...trace,bold(ratio(),'last'))
   break
  case 'horizontal':
   row.append(span('source',name,span('label','并发'),users,metric('可用','ratio',null,'pair push')),
    ...trace,span('activity',metric('RPM','rpm',formatRPM),metric('TPM','tpm',short),metric('今日','today',cash)),
    span('bottom',errors(),label))
   break
  case 'site':
   row.append(span('source',span('label','并发'),users,metric('可用','ratio',null,'pair push'),metric('今日','today',cash,'pair push')),
    ...trace,span('bottom',errors(),metric('RPM','rpm',formatRPM),metric('TPM','tpm',short)))
 }
 if(mode==='site'){
  // The complete numbers, SLA window error coverage and rates remain in
  // the button's title (accessible description), as well as on screen.
  for(const part of row.children)part.setAttribute('aria-hidden','true')
 }
 const readout=readoutCache()
 let prev
 row.paint=s=>{
  if(!prev||prev.color!==s.color)row.style.setProperty('--site',s.color)
  if(!prev||status(prev)!==status(s)){
   const tone='row '+(online(s)?'live':'offline')
   if(row.className!==tone)row.className=tone
   if(mode==='horizontal'){
    const cls=online(s)?'ok':'warn'
    if(label.className!==cls)label.className=cls
    setText(label,status(s))
   }
  }
  const info=readout(s,mode)
  setTitle(row,info.title)
  if(mode==='site'&&(!prev||prev.name!==s.name||status(prev)!==status(s))){
   describeButton(row,s.name+' · '+status(s)+' · 打开主窗口')
  }
  paint(s,info)
  spark(graph,s.points)
  prev=s
 }
 return row
}
function showRows(sites,mode){
 const rows=$('rows')
 if(!sites.length){
  if(!rows.firstElementChild?.classList.contains('waiting'))rows.replaceChildren(span('waiting','暂无启用站点'))
  return
 }
 if(rows.firstElementChild?.classList.contains('waiting'))rows.replaceChildren()
 while(rows.children.length>sites.length)rows.lastElementChild.remove()
 for(let i=0;i<sites.length;i++){
  let row=rows.children[i]
  if(!row){row=buildRow(i,mode);rows.append(row)}
  row.paint(sites[i])
 }
}
function buildSummary(mode){
 const {field,metric,errors,paint}=cells()
 if(mode==='vertical'){
  $('overall').append(metric(null,'users',tight,'stat'),metric('可用 / 最低','ratio',null,'stat'),metric('今日消费','today',cash,'stat'))
  $('totals').append(errors(),span('activity',metric('RPM','rpm',formatRPM),metric('TPM','tpm',short)))
 }else if(mode==='compact'){
  $('totals').append(errors())
  $('headline').append(field('b','','users',tight))
  $('overall').append(span('','站点'),span('','并发'),field('span','','minutes',m=>'趋势 · '+m+' 分钟'),span('','可用 / 最低'))
 }else if(mode==='horizontal'){
  $('headline').append(metric(null,'users',tight),metric('可用','ratio'),metric('今日消费','today',cash,'pair money'))
 }
 return paint
}
let lastMode='',lastSize,lastPinned,previous,paintSummary,summaryInfo
// Only when a short-lived cached bill is visible: expire it even if the next
// network request stalls. Use one deadline per window, no polling or redraw loop.
let expiryTimer,deadline=0,expiring
// macOS has a dedicated, non-draggable all-site renderer. It never switches
// to another layout and receives no spending, site names or alert details.
let capsule
function paintCapsule(s){
 const restore=$('restore')
 if(!capsule){
  document.body.dataset.mode='capsule'
  const online=span('island-count'), users=bold('—'), rpm=bold('—'),graph=makeGraph('capsule')
  restore.replaceChildren(online,span('island-field','并发 ',users),graph.chart,graph.empty,span('island-field','RPM ',rpm))
  capsule={online,users,rpm,graph}
  $('widgetHeader').title=''
  $('widgetHeader').setAttribute('aria-label','顶部悬浮胶囊')
  $('close').setAttribute('aria-label','关闭顶部胶囊')
  $('close').title='关闭顶部胶囊'
 }
 const {online:count,users,rpm,graph}=capsule
 const state=s.total===0?'已暂停':s.total==null||s.online==null?'待同步':s.online+'/'+s.total
 setText(count,state)
 count.classList.toggle('partial',!online(s))
 setText(users,tight(s.users))
 setText(rpm,formatRPM(s.rpm))
 spark(graph,s.points)
 const label='全站 · '+state+' 在线 · 并发 '+fmt(s.users)+' · RPM '+exactRPM(s.rpm)+' · 可用 '+fmt(s.available)+' / 最低 '+fmt(s.need)
 const stamp=s.at?' · '+clock.format(s.at):''
 setTitle(restore,label+stamp+'\n近 '+s.minutes+' 分钟 · 点击打开主窗口')
 describeButton(restore,label+' · 打开主窗口')
}
function update(frame){
 if(frame.mode==='capsule')return paintCapsule(frame.snapshot)
 let soonest=Infinity
 const now=Date.now()
 const check=s=>{
  if(!s?.cachedBillAt)return s
  const at=s.cachedBillAt
  const midnight=(Math.floor((at+28800000)/86400000)+1)*86400000-28800000
  const end=Math.min(at+120000,midnight)
  if(!Number.isSafeInteger(at)||at>now||now>=end||s.today==null)
   return {...s,today:null,cachedBillAt:undefined}
  soonest=Math.min(soonest,end)
  return s
 }
 const safe=check(frame.snapshot)
 const items=frame.sites?.some(x=>x.cachedBillAt)?frame.sites.map(check):frame.sites
 if(safe!==frame.snapshot||items!==frame.sites)frame={...frame,snapshot:safe,sites:items}
 expiring=soonest===Infinity?null:frame
 if(!expiring&&deadline){window.clearTimeout(expiryTimer);deadline=0}
 if(expiring&&deadline!==soonest){
  if(deadline)window.clearTimeout(expiryTimer)
  deadline=soonest
  expiryTimer=window.setTimeout(()=>{deadline=0;if(expiring)update(expiring)},soonest-now)
 }
 let {mode,size,pinned,snapshot:s,sites=[]}=frame
 // Keep this in sync with dimensions() in desktop/widget.cjs.
 const count=codeSet(s).length
 if((mode==='site'||mode==='overview')&&count>2){
  const cols=count===3?'3':'4'
  if(document.body.dataset.codeCols!==cols)document.body.dataset.codeCols=cols
 }else if(document.body.dataset.codeCols)delete document.body.dataset.codeCols
 const partial=mode!=='site'&&s.online>0&&s.online<s.total
 if(frame.filtered&&mode!=='site')s={...s,name:'所选站点'}
 setTitle($('state'),partial?'仅汇总当前在线站点':'')
 const usersLabel=partial?'在线并发':frame.filtered?'所选并发':'全站并发'
 const modern=['vertical','horizontal','compact','site'].includes(mode)
 const group=modern&&mode!=='site'
 const switched=mode!==lastMode
 const resized=switched||size!==lastSize
 if(resized){
  document.documentElement.style.zoom=modern?String([.88,1,1.12][size]||1):''
  document.body.dataset.size=size
  lastSize=size
 }
 if(switched){
  document.body.classList.toggle('glass',modern)
  document.body.dataset.mode=mode
  hidden($('logo'),!group)
  hidden($('mark'),group)
  hidden($('settings'),!group)
  hidden($('restore'),modern)
  hidden($('deck'),!modern)
  hidden($('overall'),!['vertical','compact'].includes(mode))
  hidden($('totals'),mode!=='vertical'&&mode!=='compact')
  for(const id of ['rows','overall','totals','headline'])$(id).replaceChildren()
  paintSummary=group?buildSummary(mode):null
  summaryInfo=mode==='site'?null:readoutCache()
  lastMode=mode
 }
 if(!previous||previous.color!==s.color)document.body.style.setProperty('--accent',s.color)
 if(pinned!==lastPinned){
  $('pin').setAttribute('aria-pressed',String(pinned))
  $('pin').title=pinned?'取消置顶':'窗口置顶'
  lastPinned=pinned
 }
 // One named header for the two static captions. Keep buttons, values
 // and trend controls accessible and never modify the OS accessibility mode.
 if(switched||!previous||s.name!==previous.name||s.online!==previous.online||s.total!==previous.total){
  const state=mode==='site'?status(s):s.total===0?'已暂停':s.total==null||s.online==null?'等待采样':s.online+'/'+s.total+' 在线'
  change('name',s.name)
  setTitle($('name'),s.name)
  change('state',state)
  describeButton($('widgetHeader'),s.name+' · '+state)
  if(!previous){
   $('name').setAttribute('aria-hidden','true')
   $('state').setAttribute('aria-hidden','true')
  }
 }
 if(!previous||online(previous)!==online(s))$('state').classList.toggle('warn',!online(s))
 if(!modern)classic(mode,s,resized?null:previous)
 else {
  if(group){
   const info=summaryInfo(s,mode)
   setTitle($('overall'),info.title)
   setTitle($('totals'),info.title)
   paintSummary({...s,usersLabel},info)
  }
  showRows(mode==='site'?[s]:sites,mode)
 }
 previous=s
}
for(const action of ['restore','close','pin','size','settings'])$(action).onclick=()=>window.sub2Widget?.act(action)
$('deck').onclick=e=>{if(e.target.closest('button'))window.sub2Widget?.act('restore')}
$('rows').addEventListener('wheel',e=>{
 if(document.body.dataset.mode==='horizontal'&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&$('rows').scrollWidth>$('rows').clientWidth){
  e.preventDefault()
  $('rows').scrollLeft+=e.deltaY
 }
},{passive:false})
const remeasure=()=>{if(lastMode==='overview'||lastMode==='bar')fitNumbers(true)}
window.addEventListener('resize',remeasure)
document.fonts?.addEventListener('loadingdone',remeasure)
window.sub2Widget?.listen(update)
