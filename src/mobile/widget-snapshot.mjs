// Shared native home-screen DTO. Never transmit a raw site, session or alert.
import {createWidgetFrames} from '../ui/layout.mjs'
import {widgetOptions} from '../ui/error-options.mjs'
import {onlineMetrics, readable} from '../ui/stats.mjs'
import {cachedBill, expireGroupBill} from '../ui/render-cache.mjs'
import {billingDay} from '../core/group-cost.mjs'

const valid=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isFinite(v)&&v>=0&&v<=max?v:null
const rounded=v=>valid(v)==null?null:Math.round(v)
const fresh=(at,now)=>Number.isSafeInteger(at)&&at>0&&at-now<=5000&&now-at<180000

// Preserve extrema and both endpoints; never pad a short history with made-up zeroes.
export function trend(values){
  if(!Array.isArray(values)||values.some(v=>!Number.isSafeInteger(v)||v<0))return []
  if(values.length<=72)return values.slice()
  const out=[values[0]],span=(values.length-2)/35
  for(let i=0;i<35;i++){
    const start=1+Math.floor(i*span),end=i===34?values.length-1:1+Math.floor((i+1)*span)
    let low=start,high=start
    for(let k=start+1;k<end;k++){
      if(values[k]<values[low])low=k
      if(values[k]>=values[high])high=k
    }
    out.push(values[Math.min(low,high)],values[Math.max(low,high)])
  }
  out.push(values.at(-1))
  return out
}

function metrics(s,tokens,costs,lifetime){
  return {
    rpm:rounded(s.rpm),tpm:rounded(s.tpm),tokens:Number.isSafeInteger(tokens)?valid(tokens):null,
    today:costs&&!s.cachedBillAt?valid(s.today):null,
    lifetime:costs&&!s.cachedBillAt?valid(lifetime):null,points:trend(s.points)
  }
}

export function createHomeSnapshot({exactSites=false}={}){
  const frames=createWidgetFrames()
  return function project(list,minutes,costs,now=Date.now()){
    if(!list?.length||![5,15,30,60].includes(minutes)){frames.clear();return null}
    const entries=[],seen=new Set()
    for(const item of list){
      const {site,frame:f}=item
      if(!site?.enabled||!/^[0-9a-f]{32}$/.test(site.id)||f?.authFailed||
        (site.authMode==='admin'&&site.authenticated===false&&!site.remember))continue
      // A shared backend can occur under multiple expanded cards. The
      // snapshot is keyed by station identity, never by the presentation path.
      if(seen.has(site.id))continue
      seen.add(site.id)
      let frame=readable(f)&&fresh(f.at,now)?f:null
      if(frame){
        frame=expireGroupBill(frame,now)
        // Use the already adjusted dashboard amounts; never apply the group factor twice.
        if(cachedBill(frame)||valid(frame.total)==null)frame={...frame,total:null}
        const stamp=frame.statsAt??frame.at
        if(!fresh(stamp,now)||billingDay(stamp)!==billingDay(now))
          frame={...frame,tokens:null,today:null,total:null}
      }
      const {role,own,parents,includeTraffic,includeCapacity}=item
      const includeBilling=item.includeBilling!==false&&item.billable!==false
      entries.push({site,frame,history:frame?item.history:[],role,own,parents,
        billable:includeBilling,includeTraffic,includeCapacity,includeBilling})
    }
    const {online}=onlineMetrics(entries)
    if(!online.length){frames.clear();return null}
    const traffic=onlineMetrics(online.filter(x=>x.includeTraffic!==false))
    const billing=onlineMetrics(online.filter(x=>x.includeBilling))
    const allowMoney=costs===true
    const {snapshot,sites}=frames(entries,entries,minutes,allowMoney,false)
    // When only pools are online the aggregate has no front timestamp.
    // Still publish their own fresh detail rows, without manufacturing traffic.
    if(snapshot.at==null)snapshot.at=Math.min(...online.map(x=>x.frame.at))
    // A real manual sample and an automatic poll can share the same time
    // bucket. Keep both timestamps on iOS; multi-site totals still require
    // complete buckets, never a partial or synthetic sum.
    if(exactSites){
      for(const [i,entry] of entries.entries()){
        const {frame,history}=entry
        if(!Number.isSafeInteger(frame?.users)||frame.users<0)continue
        const points=[]
        let last=0
        for(const {t,v} of history??[]){
          if(!Number.isSafeInteger(t)||t<=last||t<frame.at-minutes*60000||t>=frame.at||
             !Number.isSafeInteger(v)||v<0)continue
          points.push(v)
          last=t
        }
        points.push(frame.users)
        sites[i].points=points
        if(traffic.online.length===1&&traffic.online[0]===entry)snapshot.points=points
      }
    }
    const options=widgetOptions()
    // Aggregate across the full enabled set even when the native picker has hit its limit.
    const details=sites.slice(0,64).map((s,i)=>{
      const f=entries[i].frame
      return {
        ...s,...options,...metrics(s,f?.tokens,allowMoney&&entries[i].includeBilling,f?.total),
        cpu:valid(f?.cpu,100),ram:valid(f?.ram,100),sla:valid(f?.sla,100),ttft:rounded(f?.ttft)
      }
    })
    return {...snapshot,...options,...metrics(snapshot,traffic.sum('tokens'),allowMoney,billing.sum('total')),sites:details}
  }
}
