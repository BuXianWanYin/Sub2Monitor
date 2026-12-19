// WKWebViews before iOS 15.4 lack some helpers. Never replace native support.
if(typeof Object.hasOwn!=='function')Object.defineProperty(Object,'hasOwn',{
 configurable:true,writable:true,value(obj,key){return Object.prototype.hasOwnProperty.call(obj,key)}
})
if(typeof Array.prototype.at!=='function')Object.defineProperty(Array.prototype,'at',{
 configurable:true,writable:true,value(index){
  const n=Math.trunc(Number(index)||0),i=n<0?this.length+n:n
  return i<0||i>=this.length?undefined:this[i]
 }
})
export function prepareDialog(dialog,app){
 if(typeof dialog.showModal==='function'&&typeof dialog.close==='function')return
 const shade=document.createElement('div')
 shade.hidden=true
 shade.style.cssText='position:fixed;inset:0;z-index:999;background:#14223e4f'
 dialog.before(shade)
 dialog.setAttribute('role','dialog')
 dialog.setAttribute('aria-modal','true')
 dialog.style.cssText='display:none;position:fixed;z-index:1000;top:50%;left:50%;transform:translate(-50%,-50%);margin:0;max-height:calc(100vh - 40px)'
 let prior
 const focusables=()=>[...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href],summary,[tabindex="0"]')].filter(n=>n.getClientRects().length)
 const cancel=()=>dialog.dispatchEvent(new Event('cancel',{cancelable:true}))
 shade.addEventListener('click',cancel)
 dialog.addEventListener('keydown',e=>{
  if(e.defaultPrevented)return
  if(e.key==='Escape'){e.preventDefault();cancel()}
  else if(e.key==='Tab'){
   const list=focusables(),first=list[0],last=list[list.length-1]
   if(!first)return e.preventDefault()
   if(e.shiftKey&&document.activeElement===first||!e.shiftKey&&document.activeElement===last){
    e.preventDefault();(e.shiftKey?last:first).focus()
   }
  }
 })
 dialog.showModal=()=>{
  prior=document.activeElement
  shade.hidden=false
  dialog.open=true;dialog.setAttribute('open','');dialog.style.display='block'
  focusables()[0]?.focus({preventScroll:true})
  app.inert=true;app.setAttribute('aria-hidden','true')
 }
 dialog.close=()=>{
  app.inert=false;app.removeAttribute('aria-hidden')
  dialog.open=false;dialog.removeAttribute('open');dialog.style.display='none';shade.hidden=true
  if(prior?.isConnected)prior.focus({preventScroll:true})
  prior=null
 }
}
