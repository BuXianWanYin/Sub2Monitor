// The desktop bridge calls this only AFTER rendererResult has whitelisted
// fields. The renderer keeps the original unprojected frame for this tick.
// One flat comparison is sufficient: maps contain scalars, issues is string[].
function equal(a,b){
 if(Object.is(a,b))return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 const keys=Object.keys(a)
 return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&a[k]===b[k])
}
export function desktopFrames(){
 const pending=new Map()
 return (op,args,frame)=>{
  const id=args?.id
  if(op==='poll'&&frame?.supplementId&&typeof id==='string'){
   pending.delete(id)
   if(pending.size>=128)pending.delete(pending.keys().next().value)
   pending.set(id,frame)
  }else if(op==='supplements'){
   const base=pending.get(id)
   if(!base||base.supplementId!==args?.supplementId)return frame
   pending.delete(id)
   if(!frame||frame.authFailed||frame.at!==base.at||frame.minutes!==base.minutes)return frame
   const packet={delta:base.supplementId,at:base.at,minutes:base.minutes}
   for(const key of Object.keys(frame))if(!equal(frame[key],base[key]))packet[key]=frame[key]
   for(const key of Object.keys(base)){
    if(key!=='supplementId'&&!Object.hasOwn(frame,key))(packet.omit??=[]).push(key)
   }
   return packet
  }else if(['logout','remove','toggle','save','setCostRule'].includes(op)||frame?.authFailed)pending.delete(id)
  return frame
 }
}
export function expandFrame(base,packet){
 if(!packet||!Object.hasOwn(packet,'delta'))return packet
 if(!base||packet.delta!==base.supplementId||packet.at!==base.at||packet.minutes!==base.minutes)return null
 const {delta,omit,...changed}=packet
 const full={...base,...changed}
 delete full.supplementId
 if(omit)for(const key of omit)delete full[key]
 return full
}
