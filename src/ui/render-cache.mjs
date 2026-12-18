import {onlineMetrics,readable} from './stats.mjs'

// A failed group read can carry exactly the same numbers and timestamp as
// the fast frame. The label / tooltip still need to change on that transition.
export const groupNotice=f=>f?.issues?.find(x=>typeof x==='string'&&/^(分组|跨日更新|账单跨日|旧账单)/.test(x))||''
export const cachedBill=f=>Number.isFinite(f?.billingAt)&&!!f.issues?.some(x=>typeof x==='string'&&x.includes('上次账单'))
export function expireGroupBill(f,now){
 if(!Number.isFinite(f?.billingAt)||(!cachedBill(f)&&!Number.isFinite(f.groupToday)))return f
 const age=now-f.billingAt
 if(age>=0&&age<120000)return f
 const issues=(f.issues||[]).filter(x=>!x.includes('上次账单'))
 return {...f,today:null,total:null,groupToday:null,groupTotal:null,rawToday:null,rawTotal:null,
  billingAt:null,billingStatsAt:null,issues:[...issues,'旧账单已过期，等待分组汇总。']}
}

// Frames are immutable once attached to the row. Keep only one previous
// snapshot, never accumulate pending operations or rounded deltas.
export const summarySnapshot=(sites,rows)=>sites.map(site=>({site,frame:rows.get(site.id)?.frame}))
const fields=['users','available','rpm','tpm','tokens','today','total']
export function summaryDelta(before,after){
 if(!before||before.length!==after.length)return null
 const changed=new Set()
 let stamp=false
 for(let i=0;i<after.length;i++){
  const a=before[i],b=after[i]
  if(a.site!==b.site)return null
  if(a.frame===b.frame)continue
  const f=a.frame,g=b.frame
  if(!f||!g||f.at!==g.at||readable(f)!==readable(g)||f.authFailed!==g.authFailed)return null
  if(!readable(g))continue
  for(const k of fields)if(f[k]!==g[k])changed.add(k)
  if(f.statsAt!==g.statsAt||f.billingAt!==g.billingAt||groupNotice(f)!==groupNotice(g))stamp=true
 }
 if(changed.has('users')||changed.has('available')){
  changed.add('available')
  changed.add('need')
 }
 if(changed.has('today')||changed.has('total'))stamp=true
 const totals={}
 if(changed.size){
  const {sum}=onlineMetrics(after)
  for(const k of changed)totals[k]=sum(k)
 }
 return {totals,stamp}
}

// History is append-only with eviction at the head. A new point must
// invalidate even at the fixed 721-point limit. Re-evaluate window expiry
// and the moving right edge for a stalled stream without a new sample.
export function graphKey(site,row,minutes,mode,time){
 const last=row.history.at(-1),first=row.xy?.[0]
 return {last,size:row.history.length,site,minutes,mode,time,
  auth:row.frame?.authFailed,users:row.frame?.users,waiting:!row.frame,
  expires:first?first.t+minutes*60000:Infinity,
  moves:first&&last?last.t+site.interval*1900:Infinity}
}
export function graphReusable(key,site,row,minutes,mode,time){
 return !!key&&key.site===site&&key.mode===mode&&key.minutes===minutes&&
  key.auth===row.frame?.authFailed&&key.users===row.frame?.users&&key.waiting===!row.frame&&
  key.size===row.history.length&&key.last===row.history.at(-1)&&
  time>=key.time&&time<key.expires&&time<=key.moves
}
