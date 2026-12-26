import {slaTone,slaHint} from './stats.mjs'
import {slotCode,hot,slots} from './error-options.mjs'
import {cachedBill} from './render-cache.mjs'
import {health} from './health.mjs'
import {format, formatRPM, exactRPM, minAccounts} from './stats.mjs'

// Normal and compact cards share a DOM; layout changes never require a second chart.
const mounts=new WeakMap()
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const finite=Number.isFinite
// Keep compact labels within their tracks; exact totals stay in the tooltip.
const abbreviated=n=>format(n,true).replace(/^([0-9]+(?:[.][0-9]+)?)([kMBT])$/,(_,v,k)=>Number(Number(v).toFixed(Number(v)>=10?0:1))+k)
const count=n=>n>=10000?abbreviated(n):format(n)
const stamp=t=>finite(t)&&t>0?' · '+new Date(t).toTimeString().slice(0,8):''
const pct=(n,d=0)=>finite(n)?(n===100?'100':n.toFixed(d))+'%':'—'
const money=(n,show)=>!show?'••••':finite(n)?usd.format(n):'—'
function make(parent,tag,cls,content){
 const el=document.createElement(tag)
 el.className=cls
 if(tag==='button')el.type='button'
 if(content!=null)el.textContent=content
 parent.append(el)
 return el
}
const text=(node,v)=>{if(node.textContent!==v)node.textContent=v}
const attr=(node,k,v)=>{if(node.getAttribute(k)!==v)node.setAttribute(k,v)}
const data=(node,k,v)=>{if(node.dataset[k]!==v)node.dataset[k]=v}
const hint=(node,title)=>{if(node.title!==title)node.title=title}
const hidden=(node,v)=>{if(node.hidden!==v)node.hidden=v}
const usageLabels={today:'今日消费',total:'累计消费',tokens:'今日 Token',tpm:'TPM 每分钟 Token'}
function metric(parent,key,label){
 const cell=make(parent,'span','pr-'+key+' pr-cell')
 const ring=key==='cpu'||key==='ram'?make(cell,'i','pr-ring'):null
 make(cell,'span','pr-label',label)
 const wrap=key==='available'?make(cell,'span','pr-cap'):cell
 const value=make(wrap,'b','pr-value')
 return {cell,value,ring}
}
function create(cards,id){
 const row=make(cards,'article','pr-card')
 row.dataset.id=id
 const top=make(row,'div','pr-top')
 const name=make(top,'button','pr-name')
 name.dataset.act='detail'
 const identity=make(name,'span','pr-id')
 make(identity,'i','pr-dot')
 const alias=make(identity,'b','pr-alias')
 const state=make(name,'small','pr-state')
 const metrics={users:metric(top,'users','并发')}
 const plot=make(top,'div','plot pr-plot')
 attr(plot,'role','img')
 metrics.rpm=metric(top,'rpm','RPM')
 metrics.available=metric(top,'available','可用')
 make(metrics.available.value.parentElement,'span','pr-slash','/')
 const min=make(metrics.available.value.parentElement,'em','pr-min')
 const more=make(top,'button','pr-more')
 more.dataset.act='detail'
 for(let j=0;j<3;j++)make(more,'i','pr-more-dot')
 const low=make(row,'div','pr-low')
 const chips=make(low,'span','pr-chips'),codes={}
 data(row,'errors',String(slots.length))
 for(const k of slots){
  const b=make(chips,'button','pr-chip')
  b.dataset.act='related';b.dataset.code=String(k)
  make(b,'span','pr-label',k)
  codes[k]=make(b,'b','pr-count')
 }
 for(const k of ['cpu','ram','sla','ttft'])metrics[k]=metric(low,k,k.toUpperCase())
 const unit=make(metrics.ttft.cell,'em','pr-unit','ms')
 const usage=make(row,'div','pr-usage')
 for(const [key,label] of [['today','今日'],['total','累计'],['tokens','Token'],['tpm','TPM']])
  metrics[key]=metric(usage,key,label)
 // One named group per readout. The label below carries the full value,
 // unit and timestamp. Its visual fragments (caption/ring/digits/slash)
 // and the duplicate captions of already named buttons are not controls.
 for(const {cell} of Object.values(metrics)){
  attr(cell,'role','group')
  for(const part of cell.children)attr(part,'aria-hidden','true')
 }
 for(const b of [name,more,...chips.children])
  for(const part of b.children)attr(part,'aria-hidden','true')
 return {row,name,alias,state,metrics,plot,min,more,codes,usage,unit}
}
function update(ref,{site,frame,need,chart=''},minutes,costs,usage,compact){
 const f=frame||{}
 const required=finite(need)?need:minAccounts(f.users,site.per)
 const low=finite(required)&&finite(f.available)&&f.available<required
 const status=health(site,frame)
 const message=status||(low?'缺 '+format(required-f.available):'')
 const {row,name,alias,state,metrics,plot,min,more,codes,unit}=ref
 data(row,'compact',String(compact))
 if(ref.frame!==frame||ref.site!==site||ref.need!==required||ref.message!==message||ref.minutes!==minutes){
  const color=/^#[0-9a-f]{6}$/i.test(site.color)?site.color:'#2873ef'
  if(ref.color!==color){row.style.setProperty('--color',color);ref.color=color}
  data(row,'tone',status?'wait':low?'low':'normal')
  text(alias,(site.starred?'★ ':'')+site.name)
  text(state,message);hidden(state,!message)
  const label=site.name+' · '+(message||'已连接')+stamp(f.at)
  hint(name,label);attr(name,'aria-label',(site.starred?'已星标 · ':'')+label+' · 查看详情')
  hint(more,'查看 '+site.name+' 详情');attr(more,'aria-label',more.title)
  function field(k,v,description,spoken=description){
   const {value,cell}=metrics[k]
   text(value,v);hint(cell,description);attr(cell,'aria-label',spoken)
  }
  // Supplement frames usually reuse all real-time values. Include timestamps
  // in each check so hover details stay fresh even when numbers are stable.
  const prev=ref.site===site?ref.frame:null
  if(!prev||prev.users!==f.users||prev.sampleAt!==f.sampleAt)
   field('users',count(f.users),'实时并发 '+format(f.users)+stamp(f.sampleAt))
  if(!prev||prev.rpm!==f.rpm||prev.tpm!==f.tpm||prev.statsAt!==f.statsAt)
   field('rpm',formatRPM(f.rpm),'RPM '+exactRPM(f.rpm)+' · TPM '+format(f.tpm)+stamp(f.statsAt))
  if(!prev||prev.available!==f.available||ref.need!==required||ref.per!==site.per){
   const available=count(f.available),minimum=count(required)
   field('available',available,'可用 '+format(f.available)+' / 最低 '+format(required)+' · 每号 '+format(site.per)+' 并发')
   text(min,minimum)
   data(metrics.available.cell,'low',String(low))
   data(metrics.available.cell,'dense',String(Math.max(available.length,minimum.length)>3))
   ref.per=site.per
  }
  for(const k of ['cpu','ram']){
   if(prev&&prev[k]===f[k]&&prev.systemAt===f.systemAt)continue
   const n=f[k],ring=metrics[k].ring
   field(k,pct(n),k.toUpperCase()+' '+pct(n,1)+' · 站点系统快照'+stamp(f.systemAt))
   const level=!finite(n)?'none':n>=90?'hot':n>=80?'warm':'normal'
   data(ring,'level',level)
   const fill=finite(n)?Math.min(100,Math.max(0,n))+'%':'0%'
   if(ref[k]!==fill){ring.style.setProperty('--fill',fill);ref[k]=fill}
  }
  if(!prev||prev.sla!==f.sla){
   const sla=pct(f.sla,2),detail='最近 5 分钟可用性 · '+sla+slaHint(f.sla)
   data(metrics.sla.value,'sla',slaTone(f.sla))
   field('sla',sla,detail,'SLA '+detail)
  }
  if(!prev||prev.ttft!==f.ttft){
   const ms=format(f.ttft)
   field('ttft',ms,'最近 5 分钟平均首字 · '+ms+(finite(f.ttft)?' ms':''),'TTFT 最近 5 分钟平均首字 · '+ms+(finite(f.ttft)?' 毫秒':''))
   hidden(unit,!finite(f.ttft))
   data(metrics.ttft.cell,'dense',String(ms.length>5))
  }
  const range=minutes===60?'1 小时':minutes+' 分钟'
  attr(plot,'aria-label',site.name+' · 近 '+range+'并发趋势')
  for(const slot of slots){
   const code=slotCode(slot)
   const n=f.minutes===minutes?f['e'+slot]:null
   const number=codes[slot],button=number.parentElement
   const title='近 '+range+' · '+code+' × '+format(n)+stamp(f.extraAt?.[code])+' · 筛选告警'
   data(button,'code',String(code));data(button,'alarm',String(hot(code,n)))
   text(button.children[0],String(code))
   text(number,abbreviated(n));data(button,'has',n>0?'yes':'no')
   attr(button,'aria-label',title);hint(button,title)
  }
 }
 // The only markup here comes from the application's chart() builder.
 // Timestamps, amount visibility and control changes must not disturb an existing plot.
 if(ref.chart!==chart){plot.innerHTML=chart;ref.chart=chart}
 if(ref.frame!==frame||ref.site!==site||ref.usageShown!==usage||ref.costs!==costs){
  hidden(ref.usage,!usage)
  for(const k of ['today','total','tokens','tpm']){
   const m=metrics[k],amount=k==='today'||k==='total'
   if(ref.site===site&&ref.frame&&ref.usageShown===usage&&ref.costs===costs&&
      (!usage||ref.frame[k]===f[k]&&ref.frame.statsAt===f.statsAt&&ref.frame.billingAt===f.billingAt&&
       (!amount||cachedBill(ref.frame)===cachedBill(f))))continue
   const display=!usage?'':amount?money(f[k],costs):format(f[k],true)
   text(m.value,display)
   data(m.cell,'dense',String(display.length>11))
   const title=!usage?'':amount?(costs?display+(cachedBill(f)?' · 上次账单':'')+stamp(site.billingGroup?f.billingAt:f.statsAt||f.billingAt):display):format(f[k])+stamp(f.statsAt)
   hint(m.cell,title)
   attr(m.cell,'aria-label',!usage?'':usageLabels[k]+' '+(amount&&!costs?'已隐藏':title))
  }
  ref.costs=costs;ref.usageShown=usage
 }
 ref.frame=frame;ref.site=site;ref.need=required;ref.message=message;ref.minutes=minutes
}
export function renderPrism(cards,items,{minutes=5,costs=true,usage=false,compact=false}={}){
 let rows=mounts.get(cards)
 if(!rows||rows.slots!==slots||rows.size!==cards.children.length||cards.firstElementChild!==rows.get(cards.firstElementChild?.dataset.id)?.row){
  cards.replaceChildren()
  rows=new Map();rows.slots=slots;mounts.set(cards,rows)
 }
 const visible=new Set(items.map(({site})=>site.id))
 for(const [id,ref] of rows)if(!visible.has(id)){ref.row.remove();rows.delete(id)}
 const focused=cards.contains(document.activeElement)?document.activeElement:null
 items.forEach((item,i)=>{
  const id=item.site.id
  let ref=rows.get(id)
  if(!ref){ref=create(cards,id);rows.set(id,ref)}
  const target=cards.children[i]
  if(ref.row!==target)cards.insertBefore(ref.row,target||null)
  update(ref,item,minutes,costs,usage,compact)
 })
 if(focused&&document.activeElement!==focused&&cards.contains(focused))focused.focus({preventScroll:true})
}
renderPrism.release=cards=>mounts.delete(cards)
