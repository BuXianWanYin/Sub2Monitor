// Feed entries are immutable; merges may allocate a fresh array holding the
// same entries. Keep only the last view and invalidate it on expiry.
export function eventView(prev,chosen,filter,now,select){
 const same=prev?.filter===filter&&prev.time<=now&&now<=prev.expires&&
  prev.sources.length===chosen.length&&chosen.every(({site,feed},i)=>{
   const old=prev.sources[i]
   return site===old.site&&old.name===site.name&&old.color===site.color&&
     old.rows.length===feed.rows.length&&old.rows.every((row,j)=>row===feed.rows[j])
  })
 if(same)return prev
 const events=select()
 return {filter,events,time:now,expires:events.length?events.at(-1).at+3600000:Infinity,
  sources:chosen.map(({site,feed})=>({site,name:site.name,color:site.color,rows:feed.rows.slice()}))}
}

const idFor=e=>e.site.id+'-'+e.code+'-'+e.id
// Copies use bounded, stable slots rather than visual indices. A renewed
// copyRef updates its target without replacing a focused or busy button.
export function patchEvents(root,previous,events,message,reset,alarmFor,makeNode){
 if(!events.length){
  if(previous?.message!==message){
   const empty=root.ownerDocument.createElement('div')
   empty.className='noevents';empty.textContent=message;root.replaceChildren(empty)
  }
  if(reset)root.scrollTop=0
  return {message,targets:[],rows:new Map()}
 }
 const old=previous?.rows||new Map(),rows=new Map(),targets=[]
 const keep=new Set(events.map(idFor))
 const used=new Set()
 for(const [id,r] of old)if(keep.has(id))used.add(r.index)
 let free=0
 for(const e of events){
  const id=idFor(e),r=old.get(id),alarm=alarmFor(e)
  if(!r)while(used.has(free))free++
  const index=r?r.index:free++
  const name=e.account||''
  targets[index]={name,copyRef:e.copyRef}
  if(r&&r.name===name&&r.label===e.label&&r.at===e.at&&r.aggregate===e.aggregate&&
     r.site===e.site.name&&r.color===e.site.color){
   if(r.alarm!==alarm){r.node.querySelector('.tag').dataset.alarm=alarm;r.alarm=alarm}
   rows.set(id,r)
  }else{
   const node=makeNode(e,index,alarm)
   rows.set(id,{index,node,name,label:e.label,at:e.at,aggregate:e.aggregate,site:e.site.name,color:e.site.color,alarm})
  }
 }
 const nodes=[...rows.values()].map(r=>r.node)
 if(nodes.length===root.childElementCount&&nodes.every((n,i)=>root.children[i]===n)){
  if(reset)root.scrollTop=0
  return {rows,targets}
 }
 const focused=root.ownerDocument.activeElement
 const active=focused?.closest?.('[data-event]')
 const focusId=active?.dataset.event
 const anchor=!reset&&root.scrollTop>8?Array.from(root.children).find(n=>rows.has(n.dataset.event)&&
  n.getBoundingClientRect().bottom>root.getBoundingClientRect().top):null
 const top=anchor?.getBoundingClientRect().top
 if(!old.size)root.replaceChildren(...nodes)
 else{
  for(const [id,r] of old)if(rows.get(id)?.node!==r.node)r.node.remove()
  for(let i=0;i<nodes.length;i++)if(root.children[i]!==nodes[i])root.insertBefore(nodes[i],root.children[i]||null)
 }
 if(active&&old.get(focusId)?.node===active&&rows.has(focusId)&&root.ownerDocument.activeElement!==focused){
  const match=rows.get(focusId)
  if(match.name===old.get(focusId).name&&focused.dataset.act)
   match.node.querySelector('[data-act="'+focused.dataset.act+'"]')?.focus({preventScroll:true})
 }
 if(anchor)root.scrollTop+=rows.get(anchor.dataset.event).node.getBoundingClientRect().top-top
 else root.scrollTop=0
 return {rows,targets}
}
