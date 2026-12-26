// Apply before first paint in dashboard, notification and widget windows.
;(()=>{
 const key='s2m:appearance-v1'
 const scheme=window.matchMedia('(prefers-color-scheme: dark)')
 let choice='system'
 function apply(value){
  choice=['light','dark'].includes(value)?value:'system'
  const root=document.documentElement
  root.dataset.preference=choice
  root.dataset.theme=choice==='system'?(scheme.matches?'dark':'light'):choice
 }
 try{apply(localStorage.getItem(key))}catch{apply('system')}
 scheme.addEventListener('change',()=>apply(choice))
 window.addEventListener('storage',event=>{if(event.key===key)apply(event.newValue)})
 window.addEventListener('s2m-appearance',e=>{
  apply(e.detail)
  try{localStorage.setItem(key,choice)}catch{}
 })
})()
