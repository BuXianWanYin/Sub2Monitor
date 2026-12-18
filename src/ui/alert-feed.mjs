import {slots} from './error-options.mjs'
import {readable} from './stats.mjs'
// Only bounded summaries live in memory. Counters are never derived from the list.
export function createFeed() {
  return { rows:[], last:null, low:null, jump:null, loading:false, due:0, issue:'', limited:false, checked:false }
}
export function merge(feed, items, now) {
  const unique=new Map()
  for (const x of [...items,...feed.rows]) {
    if(!Number.isFinite(x.at)||x.at<now-3600000||x.at>now+30000)continue
    const id=x.code+':'+x.id
    if(!unique.has(id))unique.set(id,x)
  }
  feed.rows=[...unique.values()].sort((a,b)=>b.at-a.at).slice(0,150)
}
export function localEvents(feed,frame,history,per) {
  if (!frame || feed.last===frame.at)return
  const {at,users,available}=frame
  if(!Number.isFinite(at))return
  feed.last=at
  const added=[]
  if(Number.isFinite(users)){
    const need=Math.ceil(users/per)
    if (Number.isFinite(available)) {
      if (available>=need)feed.low=null
      else if(feed.low==null||at-feed.low>=180000){
        added.push({id:'low-'+at,code:'容量',at,account:'',label:'可用账号不足：'+available+' / '+need})
        feed.low=at
      }
    }
    const values=history.filter(p=>p.t>=at-60000&&p.t<=at).map(p=>p.v)
    const base=Math.min(...values)
    if(users-base>=100&&users>=base*1.3&&(feed.jump==null||at-feed.jump>=60000)){
      added.push({id:'jump-'+at,code:'突增',at,account:'',label:'并发突增：'+base+' → '+users})
      feed.jump=at
    }
  }
  merge(feed,added,at)
}
export function filteredRows(stations,siteId,filter,now,selected=null){
  const out=[]
  for(const {site,feed} of stations){
    if(!site.enabled||siteId&&site.id!==siteId)continue
    for(const row of feed.rows){
      if(row.at<now-3600000)continue
      if(filter==='local'&&typeof row.code!=='string')continue
      if(filter==='selected'&&typeof row.code!=='number')continue
      if((filter==='all'||filter==='selected')&&selected&&typeof row.code==='number'&&!selected.includes(row.code))continue
      if(!['local','all','selected'].includes(filter)&&String(row.code)!==filter)continue
      out.push({...row,site})
    }
  }
  return out.sort((a,b)=>b.at-a.at).slice(0,150)
}
// Coverage is kept separately for every selected code.
export function onlineErrors(online,minutes) {
 const coverage=slots.map(()=>0),sums=slots.map(()=>0)
 let ok=0
 for(const {frame:f} of online){
  if(f.minutes!==minutes)continue
  let full=true
  slots.forEach((slot,i)=>{
   const n=f['e'+slot]
   if(!Number.isSafeInteger(n)||n<0){full=false;return}
   coverage[i]++;sums[i]+=n
  })
  if(full)ok++
 }
 const result={ok,online:online.length,coverage,e429:null,e529:null}
 slots.forEach((slot,i)=>{
   result['e'+slot]=online.length&&coverage[i]===online.length&&Number.isSafeInteger(sums[i])?sums[i]:null
 })
 return result
}
export function totals(stations,minutes,withCoverage=false){
 const active=stations.filter(x=>x.site.enabled!==false)
 const {online,coverage,...values}=onlineErrors(active.filter(x=>readable(x.frame)),minutes)
 return {count:active.length,...values,...(withCoverage?{online,coverage}:{})}
}
export function coverageText(result,slot){
 if(!result.online)return '无在线站点'
 return result.coverage[slots.indexOf(slot)]+'/'+result.online+' 在线站点'
}
