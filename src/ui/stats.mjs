// SLA is already a percentage; use the original value and keep unknowns neutral.
export const slaTone=n=>!Number.isFinite(n)||n<0||n>=95?'normal':n<90?'critical':'warning'
export const slaHint=n=>slaTone(n)==='critical'?' · 低于 90%':slaTone(n)==='warning'?' · 低于 95%':''
export const minAccounts=(n,per)=>n==null||!Number.isInteger(per)||per<=0?null:Math.ceil(n/per)
const groupedInteger=new Intl.NumberFormat('en-US',{maximumFractionDigits:0})
export function format(n,short=false){
 if(!Number.isFinite(n))return '—'
 if(!short)return groupedInteger.format(n)
 const suffix=['','k','M','B','T']
 let i=0
 while(n>=999.995&&i<4){i++;n/=1000}
 return String(+n.toFixed(i===0?0:2))+suffix[i]
}
// RPM alone switches at 1,000. Keep the unscaled value for hover and sorting.
const rpmCompact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2})
const rpmFull=new Intl.NumberFormat('en-US',{maximumSignificantDigits:17})
export const formatRPM=n=>!Number.isFinite(n)?'—':n<1000?String(Math.round(n)):rpmCompact.format(n)
export const exactRPM=n=>Number.isFinite(n)?rpmFull.format(n):'—'
export function appendPoint(list,t,v){
 if(!Number.isFinite(t)||!Number.isFinite(v)||v<0||list.at(-1)?.t>=t)return
 list.push({t,v})
 while(list.length>721||list[0].t<t-3600000)list.shift()
}
const counts=['users','available','rpm','tpm','tokens','today','total','sla','e429','e529']
export const readable=f=>!!f&&!f.authFailed&&counts.some(k=>Number.isFinite(f[k]))

// A disconnected site is excluded altogether. Do not silently count a missing
// field on a connected site as zero (especially for billing).
export function onlineMetrics(items){
 const online=items.filter(x=>x.site.enabled!==false&&readable(x.frame))
 function sum(key){
  if(!online.length)return null
  let n=0
  for(const {frame,site} of online){
   const value=key==='need'?minAccounts(frame.users,site.per):frame[key]
   if(!Number.isFinite(value))return null
   n+=value
  }
  return Number.isFinite(n)?n:null
 }
 return {online,sum}
}
export function summarize(sites,rows){
 const {sum}=onlineMetrics(sites.map(site=>({site,frame:rows.get(site.id)?.frame})))
 const result={}
 for(const key of ['users','available','need','rpm','tpm','tokens','today','total'])result[key]=sum(key)
 return result
}
