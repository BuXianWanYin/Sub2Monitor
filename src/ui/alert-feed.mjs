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
export function filteredRows(stations,siteId,filter,now){
  const out=[]
  for(const {site,feed} of stations){
    if(!site.enabled||siteId&&site.id!==siteId)continue
    for(const row of feed.rows){
      if(row.at<now-3600000)continue
      if(filter==='local'&&typeof row.code!=='string')continue
      if(filter!=='local'&&filter!=='all'&&String(row.code)!==filter)continue
      out.push({...row,site})
    }
  }
  return out.sort((a,b)=>b.at-a.at).slice(0,150)
}
export function totals(stations,minutes){
  const out={e429:0,e529:0,ok:0,count:0}
  for (const {site,frame} of stations) {
    if(!site.enabled)continue
    out.count++
    if(frame?.minutes!==minutes||!Number.isFinite(frame.e429)||!Number.isFinite(frame.e529))continue
    out.ok++;out.e429+=frame.e429;out.e529+=frame.e529
  }
  return out
}
