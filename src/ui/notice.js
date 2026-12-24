'use strict'
const pane=document.querySelector('main'), rows=document.querySelector('section'), counter=document.querySelector('#accounts')
function update(events){
 const stamp=new Date().toTimeString().slice(0,8)
 document.querySelector('#time').textContent=stamp
 const named=events.some(x=>x.account)
 pane.classList.toggle('named',named)
 const count=new Set(events.map(x=>x.site)).size
 counter.textContent=events.length>1?count+' 站 · '+events.length+' 项':''
 const offset=rows.scrollTop
 rows.replaceChildren(...events.map(item=>{
  const entry=document.createElement('div')
  entry.className='item';entry.style.setProperty('--site',item.color)
  const site=document.createElement('strong'),type=document.createElement('span'),box=document.createElement('div')
  site.textContent=item.site;site.title=item.site
  type.textContent=type.dataset.code=item.code
  box.className='body'
  const msg=document.createElement('b')
  msg.textContent=item.account||item.message
  msg.title=msg.textContent
  box.append(msg)
  entry.append(site,type,box)
  if(item.account){
   const sub=document.createElement('small')
   sub.textContent=sub.title=item.message
   box.append(sub)
   const copy=document.createElement('button')
   copy.className='copy';copy.type='button';copy.title='复制完整账号名称'
   copy.innerHTML='<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="5" y="5" width="9" height="10" rx="2"/><path d="M3 11H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v1"/></svg>复制'
   const original=copy.innerHTML
   copy.addEventListener('click',async e=>{
    e.stopPropagation()
    if(copy.disabled)return
    copy.disabled=true
    let ok=false
    try{ok=await window.glass.copy(item.serial)}catch{}
    if(!copy.isConnected)return
    copy.textContent=ok?'已复制':'请重试';copy.classList.toggle('success',ok)
    setTimeout(()=>{copy.classList.remove('success');copy.innerHTML=original;copy.disabled=false},1400)
   })
   entry.append(copy)
  }
  return entry
 }))
 rows.scrollTop=pane.matches(':hover')?offset:0
}
window.glass?.listen(update)
pane.onclick=e=>{
 if(e.target.closest('.copy'))return
 window.glass?.act(e.target.closest('header button:not(.open)')?'close':'open')
}
pane.onpointerenter=()=>window.glass?.act('hold')
pane.onpointerleave=()=>window.glass?.act('release')
