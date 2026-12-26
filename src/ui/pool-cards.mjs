import {slotCode,hot,slots} from './error-options.mjs'
import {health} from './health.mjs'
import {format,formatRPM,exactRPM,slaTone,slaHint,readable} from './stats.mjs'
import {poolSupply} from './pool-groups.mjs'
import {cachedBill} from './render-cache.mjs'

const store=new WeakMap()
const num=n=>format(n), short=n=>format(n,true)
const percent=(n,d=0)=>Number.isFinite(n)?n.toFixed(d)+'%':'—'
const set=(node,text)=>{if(node.textContent!==text)node.textContent=text}
const tip=(node,text)=>{if(node.title!==text)node.title=text}
const add=(parent,tag,css,label)=>{
 const el=document.createElement(tag);el.className=css
 if(tag==='button')el.type='button'
 if(label!=null)set(el,label)
 parent.append(el);return el
}
function mount(cards,entry){
 const row=add(cards,'article','glass pool-card')
 row.id='pool-'+entry.key
 row.dataset.id=entry.site.id
 const head=add(row,'div','pg-head')
 const identity=add(head,'div','pg-identity')
 const name=add(identity,'button','pg-name')
 add(name,'i','pg-dot')
 const alias=add(name,'b','')
 const role=add(identity,'span','pg-role')
 const state=add(identity,'small','pg-state')
 const errors=add(head,'div','pg-errors')
 const fold=add(head,'button','pg-fold')
 const more=add(head,'button','pg-more','•••')
 more.dataset.act='detail'
 const stats=add(row,'div','pg-kpis')
 const fields={}
 function field(parent,id,label){
  const cell=add(parent,'span','pg-field pg-'+id)
  if(id==='cpu'||id==='ram')fields[id+'Ring']=add(cell,'i','pg-ring')
  add(cell,'span','',label)
  fields[id]=add(cell,'b','')
  return cell
 }
 field(stats,'users','并发');field(stats,'rpm','RPM');field(stats,'tpm','TPM')
 const min=add(field(stats,'avail','可用 / 最低'),'em','')
 const chart=add(row,'div','plot pr-plot pg-chart')
 chart.setAttribute('role','button');chart.tabIndex=0
 chart.onclick=()=>more.click()
 chart.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();more.click()}}
 const metrics=add(row,'div','pg-metrics')
 for(const k of ['cpu','ram','sla','ttft'])field(metrics,k,k.toUpperCase())
 const charges=add(row,'div','pg-money')
 field(charges,'today','今日');field(charges,'total','累计');field(charges,'tokens','Token')
 return {row,head,name,role,alias,state,fold,more,min,fields,chart,errors,charges}
}
// Entries are recreated even for unchanged samples. Keep only ordered scalar
// inputs, not entries (which may carry histories) or mutable frame references.
function capacityDetail(prev,front,items){
 if(!items)return null
 if(prev?.front===front&&prev.parts.length===items.length){
  let i=0
  for(;i<items.length;i++){
   const {site,frame}=items[i],p=prev.parts[i]
   if(p.id!==site.id||p.name!==site.name||p.enabled!==site.enabled||
      p.readable!==readable(frame)||!Object.is(p.available,frame?.available))break
  }
  if(i===items.length)return prev
 }
 const parts=items.map(({site,frame})=>({id:site.id,name:site.name,enabled:site.enabled,
  readable:readable(frame),available:frame?.available}))
 const {sources,online,available}=poolSupply(items)
 const breakdown=sources.map(({site,frame})=>{
  const label=(site.id===front?'自有 · ':'关联 · ')+site.name
  return label+'：'+(!readable(frame)?'离线（未计入）':Number.isFinite(frame.available)?num(frame.available):'—（暂无可用数）')
 }).join('\n')
 return {front,parts,online,available,count:sources.length,breakdown}
}
function update(ref,e,opts){
 const {site,frame,children=[],role,bill,parent,show,shared}=e
 const {row,head,name,alias,state,fold,more,min,fields,chart,errors,charges}=ref
 const f=frame||{},front=role==='front'
 // Filtered cards may hide some children. Explain the same distinct sources
 // as the total, including changes where the sum happens to stay the same.
 const capacity=capacityDetail(ref.capacity,site.id,e.capacity)
 const avail=capacity?capacity.available:f.available,need=readable(frame)?e.need:null
 const delta=Number.isFinite(avail)&&Number.isFinite(need)?avail-need:null
 const stamp=t=>t?new Date(t).toTimeString().slice(0,8):'待同步'
 const count=children.length
 let online=0
 for(const child of children)if(readable(child.frame))online++
 const type=parent?'child':front?'front':'solo'
 const color=/^#[0-9a-f]{6}$/i.test(site.color)?site.color:'#167aff'
 const status=health(site,frame)
 const tag=parent?parent.name+(shared?' 共享号池':' 号池'):role==='pool'?'后端号池':''
 const codeKey=slots.map(slotCode).join()
 const alarms=slots.map(k=>hot(slotCode(k),f['e'+k])).join()
 const linked=show?children.map(child=>row.id+':'+child.site.id).join(' '):''
 const signature=[e.key,type,color,site.name,site.starred,tag,status,bill,show,linked,count,online,avail,need,opts.minutes,opts.usage,opts.costs,codeKey,alarms,e.last,e.own,site.per].join('|')
 if(ref.capacity===capacity&&ref.signature===signature&&ref.frame===frame&&ref.graph===e.chart)return
 ref.capacity=capacity;ref.signature=signature;ref.frame=frame
 row.dataset.kind=type
 row.classList.toggle('pg-last',!!e.last)
 row.style.setProperty('--color',color)
 set(alias,(site.starred?'★ ':'')+site.name)
 set(ref.role,tag)
 ref.role.dataset.shared=String(!!shared)
 ref.role.hidden=!tag
 tip(ref.role,tag)
 state.hidden=!status
 set(state,status)
 tip(state,status+' · '+stamp(f.at))
 tip(more,'查看 '+site.name+' 详情');more.setAttribute('aria-label',more.title)
 // A front's own capacity is not a child card. Keep setup in the group editor.
 const expandable=front&&count>0
 name.dataset.act=expandable?'pool-fold':'detail'
 fold.hidden=!expandable
 if(expandable){
  fold.dataset.act='pool-fold'
  const action=show?'收起':'展开'
  set(fold,action+' '+count+' 个号池')
  fold.classList.toggle('pg-offline',online<count)
  const description=action+' '+site.name+' 的 '+count+' 个关联号池 · '+online+' 在线'
  tip(fold,description);fold.setAttribute('aria-label',description)
  tip(name,description)
  for(const button of [name,fold]){
   button.setAttribute('aria-expanded',String(!!show))
   if(linked)button.setAttribute('aria-controls',linked)
   else button.removeAttribute('aria-controls')
  }
 }else{
  tip(name,more.title)
  name.removeAttribute('aria-expanded')
  name.removeAttribute('aria-controls')
  for(const attr of ['data-act','aria-label','aria-expanded','aria-controls','title'])fold.removeAttribute(attr)
  set(fold,'')
 }
 const value=(k,v,title)=>{set(fields[k],v);tip(fields[k].parentNode,title)}
 value('users',num(f.users),'实时并发 '+num(f.users)+' · '+stamp(f.sampleAt||f.at))
 value('rpm',formatRPM(f.rpm),'RPM '+exactRPM(f.rpm)+' · '+stamp(f.statsAt))
 value('tpm',short(f.tpm),'TPM '+num(f.tpm)+' · '+stamp(f.statsAt))
 const supply=capacity?'按号池去重 · '+capacity.online+'/'+capacity.count+' 在线'+(e.own?' · 含本站自有号池':'')+
  ' · 最低仅按前端并发计算（每号 '+site.per+'）\n'+(capacity.breakdown||'暂无关联或自有号池'):'每号 '+site.per+' 并发'
 value('avail',num(avail),(delta===null?'':(delta<0?'缺 '+num(-delta):'余量 +'+num(delta))+' · ')+supply)
 set(min,' / '+num(need));fields.avail.classList.toggle('pg-low',delta<0)
 for(const k of ['cpu','ram']){
  const x=f[k]
  value(k,percent(x),k.toUpperCase()+' '+percent(x,1)+' · '+stamp(f.systemAt))
  const ring=fields[k+'Ring']
  ring.style.setProperty('--level',(x==null?0:Math.min(100,Math.max(0,x)))+'%')
  ring.style.setProperty('--t',x>=90?'#e14352':x>=80?'#eb9c13':'#10b981')
 }
 value('sla',percent(f.sla,2),'近 5 分钟 SLA'+slaHint(f.sla))
 fields.sla.dataset.sla=slaTone(f.sla)
 value('ttft',f.ttft==null?'—':num(f.ttft)+' ms','近 5 分钟平均首字延迟')
 const range=opts.minutes===60?'1 小时':opts.minutes+' 分钟'
 chart.setAttribute('aria-label',site.name+' · 近 '+range+'并发趋势，点击查看详情')
 if(ref.graph!==e.chart){
  ref.graph=e.chart
  // Shared pools can be visible under two parents; SVG paint servers must be unique.
  const token=e.key.replace(/[^a-z0-9_-]/gi,'-')
  chart.innerHTML=e.chart.replaceAll('fill'+site.id,'fill-'+token)
 }
 tip(errors,'近 '+range)
 if(ref.codeKey!==codeKey){
  ref.codeKey=codeKey;errors.replaceChildren()
  ref.chips=slots.map(k=>{
   const b=add(errors,'button','pg-chip')
   b.dataset.act='related';b.dataset.code=String(slotCode(k))
   add(b,'span','',b.dataset.code)
   return add(b,'b','')
  })
 }
 slots.forEach((k,i)=>{
  const code=slotCode(k),v=f.minutes===opts.minutes?f['e'+k]:null,b=ref.chips[i]
  set(b,v>=10000?short(v):num(v))
  b.parentNode.dataset.alarm=String(hot(code,v))
  tip(b.parentNode,site.name+' · 近 '+range+' · '+code+' × '+num(v)+' · 筛选告警')
  b.parentNode.setAttribute('aria-label',b.parentNode.title)
 })
 // Keep the four usual counts next to the site. More codes or unusually wide
 // labels get a dedicated line in the heading, never below the plot.
 const wide=slots.length>4||site.name.length>8||tag.length>11||!!status||
  ref.chips.reduce((sum,b)=>sum+b.textContent.length,0)>12
 head.classList.toggle('pg-wrap',wide)
 charges.hidden=!bill||!opts.usage
 for(const k of ['today','total','tokens']){
  const v=charges.hidden?'':k==='tokens'?short(f.tokens):opts.amt(f[k])
  value(k,v,charges.hidden?'':k==='tokens'?num(f.tokens):v+(cachedBill(f)?' · 上次账单':'')+' · '+stamp(f.billingAt||f.statsAt))
 }
}
export function renderPools(cards,items,opts){
 let refs=store.get(cards)
 if(!refs||refs.size!==cards.children.length||cards.firstElementChild&&!cards.firstElementChild.classList.contains('pool-card')){
  cards.replaceChildren()
  refs=new Map();store.set(cards,refs)
 }
 const visible=new Set(items.map(x=>x.key))
 for(const [key,ref] of refs)if(!visible.has(key)){ref.row.remove();refs.delete(key)}
 const focused=document.activeElement
 let reflow=false
 items.forEach((e,i)=>{
  let ref=refs.get(e.key)
  if(!ref){ref=mount(cards,e);refs.set(e.key,ref)}
  const node=cards.children[i]
  if(node!==ref.row)cards.insertBefore(ref.row,node||null)
  const wrapped=ref.head.classList.contains('pg-wrap')
  update(ref,e,opts)
  // Transient health messages can move all codes onto a second line.
  if(wrapped!==ref.head.classList.contains('pg-wrap'))reflow=true
 })
 if(focused!==document.activeElement&&cards.contains(focused))focused.focus({preventScroll:true})
 return reflow
}
renderPools.release=cards=>store.delete(cards)
