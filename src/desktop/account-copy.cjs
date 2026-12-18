'use strict'
const {allowedCode}=require('../core/codes.mjs')
const {cleanAccount}=require('../core/alerts.mjs')
const {randomUUID}=require('node:crypto')

// Accept a reference only. Neither the renderer nor HTML provides clipboard text.
// The v0.4 feed retains an hour and up to 150 rows per site, not just the last page.
function accountCopies(target, now=Date.now){
 const known=new Map(), bySite=new Map()
 function clear(id){
  const set=bySite.get(id)
  if(set)for(const row of set.values())known.delete(row.ref)
  bySite.delete(id)
 }
 function observe(op,args,result){
  if(['remove','toggle','logout','save'].includes(op)&&args?.id)clear(args.id)
  if(result?.authFailed&&args?.id)clear(args.id)
  if(Array.isArray(result)){
   for(const id of bySite.keys())if(!result.some(s=>s.id===id&&s.enabled))clear(id)
  }
  if(op!=='alerts'||!args?.id||!Array.isArray(result?.items))return result
  if(result.issue||result.authFailed){
    if(result.authFailed||/未授权|不支持/.test(result.issue))clear(args.id)
    return result
  }
  const time=now(),id=args.id
  let set=bySite.get(id)
  if(!set){set=new Map();bySite.set(id,set)}
  for(const row of result.items){
   const name=cleanAccount(row.account)
   if(!name||!Number.isSafeInteger(row.at)||row.at<time-3600000||row.at>time+30000||!allowedCode(row.code))continue
   const k=JSON.stringify([row.id,row.code,row.at])
   let stored=set.get(k)
   if(!stored||stored.name!==name){
    if(stored)known.delete(stored.ref)
    stored={ref:randomUUID(),at:row.at,name}
    set.set(k,stored);known.set(stored.ref,stored)
   }
   row.copyRef=stored.ref
  }
  if(set.size>150||[...set.values()].some(x=>x.at<time-3600000)){
   const ordered=[...set.entries()].sort((a,b)=>b[1].at-a[1].at)
   for(const [i,[k,entry]] of ordered.entries()){
    if(i<150&&entry.at>=time-3600000)continue
    known.delete(entry.ref);set.delete(k)
   }
  }
  return result
 }
 function write(ref){
  if(typeof ref!=='string'||ref.length!==36)return false
  const row=known.get(ref)
  if(!row||row.at<now()-3600000)return false
  try{target.writeText(row.name);return true}catch{return false}
 }
 return {observe,write}
}
module.exports={accountCopies}
