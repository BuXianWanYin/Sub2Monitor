import {slots} from './error-options.mjs'
import {billingDay} from '../core/group-cost.mjs'
import {onlineErrors} from './alert-feed.mjs'
import {onlineMetrics} from './stats.mjs'
export const layouts = {auto:'自动', classic:'经典', grid:'网格', compact:'紧凑', table:'表格'}
export function resolveMode(layout,count,width){
 if(layout!=='auto'&&Object.hasOwn(layouts,layout))return layout
 if(count>12&&width>=760)return 'table'
 if(count>=7||count>3&&width<690)return 'compact'
 if(count>=4||count>=2&&width>=690)return 'grid'
 return 'classic'
}
export function siteProblem(item){
 const f=item.frame
 const available='groupAvailable' in item?item.groupAvailable:f?.available
 if(item.site.authMode==='admin'&&item.site.authenticated===false&&!item.site.remember)return true
 return !!(f&&(f.authFailed||f.issues?.length||available!=null&&item.need!=null&&available<item.need))
}
export function order(items,{query='',group='',problems=false,sort='',ascending=true,priority=false,onlyStarred=false,focus=''}) {
 const text=query.trim().toLowerCase()
 const selected=items.filter(x=>{
  const s=x.site
  if(focus)return focus===s.id
  return (!group||group===s.group)&&(!text||(s.name+' '+(s.group||'')).toLowerCase().includes(text))
   &&(!problems||siteProblem(x))&&(!onlyStarred||s.starred)
 })
 function field(x){
  if(slots.some(k=>'e'+k===sort)&&x.minutes!=null&&x.minutes!==x.frame?.minutes)return null
  if(sort==='available'&&'groupAvailable' in x)return x.groupAvailable
  return sort==='name'?x.site.name:x.frame?.[sort]
 }
 return selected.sort((a,b)=>{
  if(priority&&siteProblem(a)!==siteProblem(b))return siteProblem(a)?-1:1
  if(!!a.site.starred!==!!b.site.starred)return a.site.starred?-1:1
  if(!sort)return 0
  const left=field(a),right=field(b)
  if(left==null||right==null)return left==null?(right==null?0:1):-1
  const n=typeof left==='string'?left.localeCompare(right,'zh-CN',{numeric:true}):left-right
  return ascending?n:-n
 })
}
// A cached amount is a single complete historical calculation. Carry only
// its oldest receipt timestamp across IPC, never the original issue strings.
function billingFields(ready,sum,costs){
 const today=costs?sum('today'):null
 if(today==null)return {today:null}
 let cachedBillAt
 for(const {frame:f} of ready){
  if(!f.issues?.some(msg=>typeof msg==='string'&&msg.includes('上次账单')))continue
  const t=f.billingAt,now=Date.now()
  if(!Number.isSafeInteger(t)||t<=0||now<t||now-t>=120000||billingDay(t)!==billingDay(now))return {today:null}
  cachedBillAt=Math.min(cachedBillAt??t,t)
 }
 return cachedBillAt?{today,cachedBillAt}:{today}
}
// A station can be in three views: the full overview, a selected group and its
// detached card. Build aligned slots together so we scan a history only once.
// Slots are local to the batch: range changes, offline/reconnect and mixed
// sampling cadences must never pick up stale values from another send.
function frameBuilder(roster,minutes,costs,reuse){
 const plans=new Map(),charts=[]
 // Resolve scope before filtering to a widget selection or online stations.
 // A pool-only selection still has no front, even when every front is offline.
 const grouped=roster.some(x=>x.role==='front'||x.role==='pool'||x.includeTraffic===false)
 const errorSource=x=>x.includeTraffic??(!grouped||x.role==='front')
 function frame(list,selected='',universe=list){
  const target=list.filter(x=>x.site.enabled!==false&&(!selected||x.site.id===selected))
  const complete=onlineMetrics(target)
  const fronts=target.filter(x=>x.role==='front')
  const split=!selected&&fronts.length>0
  const ids=new Set(fronts.map(x=>x.site.id))
  const allSites=!selected && universe===list
  const scoped=allSites && target.some(x=>typeof x.includeTraffic==='boolean')
  const {online:ready,sum}=scoped?onlineMetrics(target.filter(x=>x.includeTraffic===true)):split?onlineMetrics(fronts):complete
  const capacity=scoped?onlineMetrics(target.filter(x=>x.includeCapacity===true)):split?onlineMetrics(universe.filter(x=>x.own&&ids.has(x.site.id)||x.parents?.some(id=>ids.has(id)))):complete
  const bills=onlineMetrics(target.filter(x=>x.billable!==false && x.includeBilling!==false))
  const at=ready.length&&ready.every(i=>Number.isFinite(i.frame.at))?Math.min(...ready.map(i=>i.frame.at)):null
  const users=sum('users')
  const sources=selected||!grouped?complete.online:complete.online.filter(errorSource)
  const {coverage,ok,online:errorOnline,...errors}=onlineErrors(sources,minutes)
  const cached=reuse?.(ready)
  const points=cached||[]
  if(!cached&&at!=null&&users!=null){
   const step=Math.max(...ready.map(t=>t.site.interval))*1000
   if(Number.isFinite(step)&&step>0){
    const start=at-minutes*60000
    const last=Math.min(360,Math.floor(minutes*60000/step))
    const series=ready.map(item=>{
     let slots=plans.get(item)
     if(!slots)plans.set(item,slots=[])
     let slot=slots.find(x=>x.at===at&&x.step===step)
     if(!slot){
      slot={at,start,step,last,values:new Array(last+1)}
      slots.push(slot)
     }
     return slot.values
    })
    charts.push({series,points,last,users})
   }
  }
  const single=selected&&target.length?target[0].site:null
  return {name:single?.name||'全站监控',color:single?.color||'#2469f2',online:complete.online.length,total:target.length,at,
   errorOnline,...(single&&!errorSource(target[0])?{errorSource:false}:{}),
   // Front traffic already includes its pools. Only available stock comes from capacity.
   users,available:capacity.sum('available'),need:sum('need'),
   rpm:sum('rpm'),tpm:sum('tpm'),...billingFields(bills.online,bills.sum,costs),coverage,...errors,points,minutes}
 }
 function finish(){
  for(const [item,slots] of plans){
   for(const {t,v} of item.history??[]){
    if(!Number.isFinite(v))continue
    for(const slot of slots){
     if(t<slot.start||t>slot.at+slot.step)continue
     const index=slot.last+Math.round((t-slot.at)/slot.step)
     if(index>=0&&index<=slot.last)slot.values[index]=v
    }
   }
  }
  for(const {series,points,last,users} of charts){
   buckets:for(let k=0;k<=last;k++){
    let total=0
    for(const bucket of series){
     if(bucket[k]===undefined)continue buckets
     total+=bucket[k]
    }
    points.push(total)
   }
   if(points.length)points[points.length-1]=users
  }
 }
 return {frame,finish}
}
export function makeWidget(list,minutes,costs,selected=''){
 const batch=frameBuilder(list,minutes,costs)
 const result=batch.frame(list,selected)
 batch.finish()
 return result
}
export function widgetFrames(list,subset,minutes,costs){
 return projectFrames(list,subset,minutes,costs)
}
function projectFrames(list,subset,minutes,costs,reuse){
 const batch=frameBuilder(list,minutes,costs,reuse)
 const snapshot=batch.frame(list)
 const combined=subset===list?snapshot:batch.frame(subset,'',list)
 const sites=list.map(x=>({id:x.site.id,...batch.frame([x],x.site.id)}))
 batch.finish()
 return {snapshot,combined,sites}
}

// A supplement changes billing, RPM or coverage without inserting a sample.
// Keep just the preceding batch's numeric trends. Do not cache frames or site
// objects: every non-chart field must reflect the *current* selection/session.
function sameSamples(history,values){
 if(!values||values.length!==history.length*2)return false
 for(let i=0;i<history.length;i++){
  const p=history[i]
  if(p.t!==values[2*i]||p.v!==values[2*i+1])return false
 }
 return true
}
function samples(history,buffer){
 // A fresh primary frame usually advances an already full ring. Recycle its
 // scratch space instead of allocating another typed array each time.
 const values=buffer?.length===history.length*2?buffer:new Float64Array(history.length*2)
 for(let i=0;i<history.length;i++){
  const {t,v}=history[i]
  if(!Number.isFinite(t)||!Number.isFinite(v))return null
  values[2*i]=t;values[2*i+1]=v
 }
 return values
}
export function createWidgetFrames(){
 let previous
 function build(list,subset,minutes,costs,preview){
  // Oversized/custom iterables retain the normal single-pass path. Bound
  // auxiliary memory even if a caller supplies an arbitrarily large roster.
  if(list.length>64||subset.length>64||!list.length){
   previous=null
   return widgetFrames(list,subset,minutes,costs)
  }
  const prior=previous&&previous.minutes===minutes&&previous.costs===costs&&previous.preview===preview?previous:null
  const sources=new WeakMap(),charts=[],thisBatch=new Map()
  function source(item){
   const {history,site,frame}=item
   if(!Array.isArray(history)||history.length>721)return null
   if(thisBatch.has(item))return thisBatch.get(item)
   const old=prior?.sources.get(history)
   if(old)prior.sources.delete(history) // never reuse a scratch buffer twice
   const {at,users}=frame
   const {id,interval}=site
   // Exact check, once per history, including edits in the middle of an
   // existing array and rolling eviction at its maximum length.
   const stamp=old&&old.id===id&&old.interval===interval&&old.at===at&&old.users===users&&sameSamples(history,old.values)
    ?old:{id,interval,at,users,values:samples(history,old?.values)}
   sources.set(history,stamp)
   thisBatch.set(item,stamp)
   return stamp
  }
  function reuse(ready){
   const old=prior?.charts[charts.length]
   const keys=ready.map(source)
   const hit=old&&keys.length===old.keys.length&&keys.every((key,i)=>key&&key===old.keys[i])
   charts.push({keys,points:hit?old.points:null})
   return hit?old.points.slice():null
  }
  // Detach the old batch before touching its scratch buffers: an exception
  // part way through history evaluation must not expose partially replaced data.
  previous=null
  const result=projectFrames(list,subset,minutes,costs,reuse)
  // Copy on both paths: mutating an outbound message cannot poison the cache.
  const views=subset===list?[result.snapshot,...result.sites]:[result.snapshot,result.combined,...result.sites]
  charts.forEach((chart,i)=>{if(!chart.points)chart.points=views[i].points.slice()})
  previous={minutes,costs,preview,sources,charts}
  return result
 }
 build.clear=()=>{previous=null}
 return build
}
