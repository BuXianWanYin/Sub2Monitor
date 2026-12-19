import {appendPoint,readable} from '../ui/stats.mjs'

// iOS WebView storage only. Values are pairs of time and concurrency, never a frame.
// The alert detector continues to use its own session-only history.
const prefix='s2m:ios-trend:v1:'
const validID=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)
const hour=3600000
const validPoint=(t,v,now)=>Number.isSafeInteger(t)&&t>0&&t>=now-hour&&t<=now+5000&&
  Number.isSafeInteger(v)&&v>=0
function stored(value,now){
 const result=[]
 if(!value||value.length>32000)return result
 try{
  const list=JSON.parse(value)
  if(!Array.isArray(list)||list.length>721)return result
  for(const pair of list){
   if(!Array.isArray(pair)||pair.length!==2||!validPoint(pair[0],pair[1],now)||pair[0]>now)continue
   appendPoint(result,pair[0],pair[1])
  }
 }catch{}
 return result
}
export function iosTrends(storage){
 const samples=new Map()
 function forget(id){
  if(!validID(id))return
  samples.delete(id)
  try{storage?.removeItem(prefix+id)}catch{}
 }
 function save(id,series){
  try{
   if(!series.length)storage?.removeItem(prefix+id)
   else storage?.setItem(prefix+id,JSON.stringify(series.map(p=>[p.t,p.v])))
  }catch{try{storage?.removeItem(prefix+id)}catch{}}
 }
 function reconcile(sites,op,changed,now=Date.now()){
  if(['save','logout','remove','toggle'].includes(op))forget(changed)
  const keep=new Set(sites.filter(s=>s.enabled&&validID(s.id)&&
   (s.authMode!=='admin'||s.remember)).map(s=>s.id))
  for(const id of samples.keys())if(!keep.has(id))samples.delete(id)
  // Remove only keys in our own namespace; prune expired data even for offline sites.
  try{
   for(let i=(storage?.length||0)-1;i>=0;i--){
    const key=storage.key(i)
    if(!key?.startsWith(prefix))continue
    const id=key.slice(prefix.length)
    if(!keep.has(id))storage.removeItem(key)
    else save(id,stored(storage.getItem(key),now))
   }
  }catch{}
 }
 function record(site,frame,now=Date.now()){
  if(!validID(site?.id))return
  const {id}=site
  if(!site.enabled||frame?.authFailed){forget(id);return}
  if(!readable(frame)||!validPoint(frame.at,frame.users,now)||now-frame.at>=180000)return
  if(site.authMode==='admin'&&(!site.remember||site.authenticated===false)){forget(id);return}
  let points=samples.get(id)
  if(!points){
   let raw
   try{raw=storage?.getItem(prefix+id)}catch{}
   points=stored(raw,now).filter(p=>p.t<frame.at)
   samples.set(id,points)
  }
  if(points.at(-1)?.t===frame.at)return
  if(points.at(-1)?.t>frame.at)return
  appendPoint(points,frame.at,frame.users)
  save(id,points)
 }
 function history(site,row){
  const series=samples.get(site.id)
  if(!series||row.halt||!readable(row.frame)||row.frame.users==null||
     series.at(-1)?.t!==row.frame.at)return row.history
  return series
 }
 return {record,forget,reconcile,history}
}
