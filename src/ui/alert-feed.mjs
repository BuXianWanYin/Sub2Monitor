import {slots} from './error-options.mjs'
import {minAccounts,readable} from './stats.mjs'
import {frontAvailable} from './pool-groups.mjs'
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
function shortage(feed,at,users,per,available,scope='local') {
  if(feed.capacityScope!==scope){
    feed.capacityScope=scope
    feed.low=null
  }
  const need=minAccounts(users,per)
  if(!Number.isFinite(need)||!Number.isFinite(available))return []
  if(available>=need){feed.low=null;return []}
  if(feed.low!=null&&at-feed.low<180000)return []
  feed.low=at
  return [{id:'low-'+at,code:'容量',at,account:'',label:'可用账号不足：'+available+' / '+need}]
}
export function localEvents(feed,frame,history,per,grouped=false) {
  if (!frame || feed.last===frame.at)return []
  const {at,users}=frame
  if(!Number.isFinite(at))return []
  feed.last=at
  const added=grouped?[]:shortage(feed,at,users,per,frame.available)
  if(Number.isFinite(users)){
    const values=history.filter(p=>p.t>=at-60000&&p.t<=at).map(p=>p.v)
    const base=Math.min(...values)
    if(users-base>=100&&users>=base*1.3&&(feed.jump==null||at-feed.jump>=60000)){
      added.push({id:'jump-'+at,code:'突增',at,account:'',label:'并发突增：'+base+' → '+users})
      feed.jump=at
    }
  }
  merge(feed,added,at)
  return added
}

// Let the last completed pool sample resolve a pending front check, without
// replaying its traffic spike or treating an unsampled pool as offline.
export function sampleEvents(site,sites,map,rows) {
  const row=rows.get(site.id),node=map.get(site.id),batches=[]
  if(site.enabled===false||!Number.isFinite(row?.frame?.at))return batches
  const front=node?.role==='front'
  if(readable(row.frame)){
    const items=localEvents(row.feed,row.frame,row.history,site.per,front)
    if(items.length)batches.push({site,feed:row.feed,items})
  }
  for(const id of new Set(front?[site.id]:node?.parents)){
    const owner=sites.find(s=>s.id===id&&s.enabled!==false)
    const target=rows.get(id)
    if(!owner||target?.busy||!readable(target?.frame)||!Number.isFinite(target.frame.at))continue
    const pools=sites.filter(s=>s.enabled!==false&&map.get(s.id)?.parents.includes(id))
    const waiting=pools.some(s=>{
      const pool=rows.get(s.id)
      return pool?.busy||!pool?.frame
    })
    if(waiting)continue
    const available=frontAvailable(owner,sites,map,rows)
    const at=Math.max(row.frame.at,target.frame.at)
    const scope=JSON.stringify([map.get(id).own,...new Set(pools.map(s=>s.id).sort())])
    const items=shortage(target.feed,at,target.frame.users,owner.per,available,scope)
    if(items.length){
      merge(target.feed,items,at)
      if(front&&batches.length)batches[0].items.push(...items)
      else batches.push({site:owner,feed:target.feed,items})
    }
  }
  return batches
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
// Scope the counters, not the event stream. An explicit single-site filter
// can inspect a pool. A group filter passes the front and its linked pools;
// only the front supplies request counts, even when it is offline.
export function errorSummary(stations,minutes,map,siteId=''){
 const frontsOnly=!siteId&&[...map.values()].some(node=>node.role==='front')
 const selected=new Map()
 for(const row of stations){
  const {id,enabled}=row.site
  if(enabled===false||siteId&&id!==siteId||frontsOnly&&map.get(id)?.role!=='front')continue
  selected.set(id,row)
 }
 const sources=[...selected.values()]
 return {...totals(sources,minutes,true),frontsOnly}
}
export function coverageText(result,slot){
 if(!result.online)return '无在线站点'
 return result.coverage[slots.indexOf(slot)]+'/'+result.online+' 在线站点'
}

// The feed can report an issue even when a sample has complete counters.
export function sourceStatus(feed,preview){
 return preview?'模拟记录':feed.issue||(!feed.checked?'等待同步':feed.limited?'已取最新 50 条':feed.emptyResult?'暂无匹配明细':'已同步')
}
