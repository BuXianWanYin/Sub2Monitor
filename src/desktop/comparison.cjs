'use strict'
// Optional desktop diagnostic. Never accepts a filename or writes remote payloads.
// Only numeric, allow-listed aggregates, at most three temporary labels, expires automatically.
const fs = require('node:fs')
const path = require('node:path')
const fields = ['users','available','rpm','tpm','cpu','ram','sla','ttft','today','total','tokens','e429','e529']
function recorder(folder, now=Date.now){
  const ids=new Map(), labels=new Map(), start=now()
  const filename=path.join(folder,'compare-'+start+'.jsonl')
  fs.mkdirSync(folder,{recursive:true})
  return (op, payload, value)=>{
    if(now()-start>1800000)return
    if(Array.isArray(value)){
      ids.clear()
      for(const site of value){
        if(!site.enabled||!Number.isSafeInteger(site.per)||site.per<1)continue
        if(!labels.has(site.id)){
          if(labels.size>=3)continue
          labels.set(site.id,'site-'+(labels.size+1))
        }
        const name=labels.get(site.id)
        if(ids.has(site.id))continue
        ids.set(site.id,{name,per:site.per})
      }
      return
    }
    if(op!=='poll'||!ids.has(payload?.id)||!Number.isFinite(value?.at)||value.authFailed||value.minutes!==5)return
    const {name,per}=ids.get(payload.id)
    const row={name,at:value.at,received:now(),minutes:5}
    for(const f of fields)row[f]=Number.isFinite(value[f])?value[f]:null
    if(!fields.some(k=>row[k]!=null))return
    row.need=row.users===null?null:Math.ceil(row.users/per)
    fs.appendFileSync(filename,JSON.stringify(row)+'\n',{mode:0o600})
  }
}
module.exports={recorder}
