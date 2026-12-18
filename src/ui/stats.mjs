export const minAccounts=(n,per)=>n==null||!Number.isInteger(per)||per<=0?null:Math.ceil(n/per)
export function format(n,short=false){
 if(!Number.isFinite(n))return '—'
 if(!short)return n.toLocaleString('en-US',{maximumFractionDigits:0})
 const suffix=['','k','M','B','T']
 let i=0
 while(n>=999.995&&i<4){i++;n/=1000}
 return String(+n.toFixed(i===0?0:2))+suffix[i]
}
export function appendPoint(list,t,v){
 if(!Number.isFinite(t)||!Number.isFinite(v)||v<0||list.at(-1)?.t>=t)return
 list.push({t,v})
 while(list.length>721||list[0].t<t-3600000)list.shift()
}
export const readable=f=>!!f&&!f.authFailed&&['users','available','rpm','today','sla','e429'].some(k=>f[k]!=null)
export function summarize(sites,rows){
 const result={}
 for(const k of ['users','available','need','rpm','tpm','tokens','today','total']){
  const values=sites.map(s=>{
   const f=rows.get(s.id)?.frame
   return k==='need'?minAccounts(f?.users,s.per):f?.[k]
  })
  result[k]=values.length&&values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null
 }
 return result
}
