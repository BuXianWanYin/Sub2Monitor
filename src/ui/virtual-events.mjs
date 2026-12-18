import {patchEvents} from './event-patch.mjs'

// All alert rows share one CSS height at the current breakpoint. Keep the
// browser's own scrollbar, not a second scroll surface or simulated gestures.
export function eventRange(length,top,height,step,pinned=-1){
 const first=Math.max(0,Math.floor(top/step)-2)
 const end=Math.min(length,Math.ceil((top+height)/step)+2)
 const indices=[]
 if(pinned>=0&&pinned<first)indices.push(pinned)
 for(let i=first;i<end;i++)indices.push(i)
 if(pinned>=end&&pinned<length)indices.push(pinned)
 return indices
}
const key=e=>e.site.id+'-'+e.code+'-'+e.id
export function eventOffset(old,events,top,step,nextStep){
 if(top<=8||!old.length)return 0
 if(old===events&&step===nextStep)return top
 const first=Math.min(old.length-1,Math.floor(top/step))
 const positions=new Map(events.map((e,i)=>[key(e),i]))
 for(let i=first;i<old.length;i++){
  const id=key(old[i])
  const next=positions.get(id)
  if(next!==undefined)return Math.max(0,(top+(next-i)*step)*nextStep/step)
 }
 return top
}

export function createEventWindow(root,onTargets){
 const list=root.ownerDocument.createElement('div')
 list.setAttribute('role','list')
 list.style.cssText='position:relative;overflow-anchor:none'
 let events=[],state,make,alarm,step=0,probe=null,range='',frame=0
 function clear(){
  cancelAnimationFrame(frame);frame=0
  if(probe)observer?.unobserve(probe)
  probe=null;events=[];state=make=alarm=null;step=0;range=''
  list.replaceChildren();root.replaceChildren();onTargets([])
 }
 function render(force=false){
  if(!events.length)return
  const active=root.ownerDocument.activeElement?.closest?.('[data-event]')
  const pinned=active&&list.contains(active)?events.findIndex(e=>key(e)===active.dataset.event):-1
  const indices=step?eventRange(events.length,root.scrollTop,root.clientHeight,step,pinned):[0,1,2].slice(0,events.length)
  const next=indices.join(',')
  if(!force&&next===range)return
  range=next
  // Only the outer root scrolls. The inner list is a fixed-height canvas;
  // patchEvents keeps copy targets and any focused control attached by ID.
  state=patchEvents(list,state,indices.map(i=>events[i]),'',true,alarm,make)
  onTargets(state.targets)
  if(!step)step=list.firstElementChild.getBoundingClientRect().height
  const height=events.length*step+'px'
  if(list.style.height!==height)list.style.height=height
  for(const i of indices){
   const node=state.rows.get(key(events[i])).node
   if(!node.style.position){
    node.style.position='absolute';node.style.insetInline='0'
    node.setAttribute('role','listitem')
   }
   const pos=i*step+'px'
   if(node.style.top!==pos)node.style.top=pos
   if(node.getAttribute('aria-posinset')!==String(i+1))node.setAttribute('aria-posinset',i+1)
   if(node.getAttribute('aria-setsize')!==String(events.length))node.setAttribute('aria-setsize',events.length)
  }
  if(probe!==list.firstElementChild){
   if(probe)observer?.unobserve(probe)
   probe=list.firstElementChild
   observer?.observe(probe)
  }
 }
 function resize(){
  if(!events.length)return
  const h=probe?.getBoundingClientRect().height
  if(h&&h!==step){
   const top=step?root.scrollTop/step*h:0
   step=h;list.style.height=step*events.length+'px'
   root.scrollTop=top;render(true)
  }else render()
 }
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null
 if(observer)observer.observe(root)
 else window.addEventListener('resize',resize)
 function schedule(){
  if(!events.length||frame)return
  frame=requestAnimationFrame(()=>{frame=0;render()})
 }
 root.addEventListener('scroll',schedule,{passive:true})
 root.addEventListener('focusout',schedule)
 // When the next actionable row is not mounted (e.g. 50 capacity alerts
 // between two account names), bring it into view before moving focus.
 root.addEventListener('keydown',e=>{
  if(e.key!=='Tab'||!step||e.altKey||e.metaKey||e.ctrlKey)return
  const row=e.target.closest('[data-event]')
  if(!row&&e.target!==root)return
  const act=e.target.dataset.act
  if(e.shiftKey&&(!row||act==='copy-alert')||!e.shiftKey&&act==='show-account')return
  const delta=e.shiftKey?-1:1
  for(let i=row?Number(row.getAttribute('aria-posinset'))-1+delta:0;i>=0&&i<events.length;i+=delta){
   if(!events[i].account)continue
   const id=key(events[i])
   if(state.rows.has(id))return
   root.scrollTop=i*step;render()
   const focus=state.rows.get(id)?.node.querySelector(e.shiftKey?'.copy':'.account-detail')
   if(focus){e.preventDefault();focus.focus()}
   return
  }
 })
 function paint(rows,message,reset,alarmFor,makeNode){
  if(!rows.length){
   if(events.length)clear()
   state=patchEvents(root,state,[],message,reset,alarmFor,makeNode)
   return
  }
  const start=!events.length
  if(start){state=null;root.replaceChildren(list)}
  const top=reset||!step?0:eventOffset(events,rows,root.scrollTop,step,step)
  events=rows;alarm=alarmFor;make=makeNode
  if(step)list.style.height=events.length*step+'px'
  if(Math.abs(root.scrollTop-top)>.5)root.scrollTop=top
  const measuring=!step
  render(true)
  if(measuring&&step)render()
 }
 return {clear,paint}
}
