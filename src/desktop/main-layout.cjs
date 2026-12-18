'use strict'
const fs=require('node:fs')
const path=require('node:path')

// Electron returns DIP rectangles. Never mix physical pixels or use primary
// coordinates to clamp a window restored on a secondary display.
const validCoord=n=>Number.isSafeInteger(n)&&Math.abs(n)<=100000
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
const maxWidth=area=>Math.min(area.width,Math.max(380,area.width-24))
const wideWidth=area=>Math.min(1150,maxWidth(area))
function rect(o){
 if(!o||![o.x,o.y,o.width,o.height].every(validCoord)||o.width<1||o.height<1)return null
 return {x:o.x,y:o.y,width:o.width,height:o.height}
}
function fit(box,area){
 const width=clamp(box.width,Math.min(380,area.width),area.width)
 const height=clamp(box.height,Math.min(480,area.height),area.height)
 return {
  x:clamp(box.x,area.x,area.x+area.width-width),
  y:clamp(box.y,area.y,area.y+area.height-height),
  width,height
 }
}
function initial(area){
 return {width:Math.min(650,maxWidth(area)),height:Math.min(840,Math.max(480,area.height-32),area.height)}
}
// Migrate narrow legacy windows once. Later manual resizes remain authoritative.
function migrate(box,area){
 if(box.width>=640)return box
 return {...box,width:Math.min(650,Math.max(box.width,maxWidth(area))),
  height:box.height===980?initial(area).height:box.height}
}
const eq=(a,b)=>a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height

function createMainLayout({screen,folder,disabled=false}) {
 const file=path.join(folder,'main-layout.v1.json')
 let win=null,timer=null,box=null,prior=null,persisted='',stopped=false
 const work=b=>screen.getDisplayMatching(b).workArea
 const normal=()=>win&&!win.isDestroyed()&&!win.isMinimized()&&!win.isMaximized()&&!win.isFullScreen()
 if(!disabled){
  try {
   if(fs.statSync(file).size<=2048){
    const prefs=JSON.parse(fs.readFileSync(file,'utf8'))
    const candidate=rect(prefs?.bounds)
    if(prefs?.v===1&&candidate){
     const area=work(candidate)
     const legacy=prefs.layoutRevision!==2
     box=fit(legacy?migrate(candidate,area):candidate,area)
     const saved=rect(prefs.previous)
     const narrow=legacy&&saved?fit(migrate(saved,area),area):saved
     if(narrow && narrow.width<box.width && box.width>=wideWidth(area)-1)prior=narrow
    }
   }
  }catch{/* Default size is safe if the preferences are absent or unusable. */}
 }
 function options(){
  const area=box?work(box):screen.getPrimaryDisplay().workArea
  return {...(box||initial(area)),minWidth:Math.min(380,area.width),minHeight:Math.min(480,area.height)}
 }
 function write(){
  clearTimeout(timer)
  if(disabled||!box)return
  const text=JSON.stringify({v:1,layoutRevision:2,bounds:box,previous:prior})
  if(text===persisted)return
  try{
   fs.writeFileSync(file+'.tmp',text,{mode:0o600})
   fs.renameSync(file+'.tmp',file)
   persisted=text
  }catch{/* Read-only preferences must not stop monitoring. */}
 }
 // Window movement can generate hundreds of native events per second.
 // Keep OS dragging synchronous; coalesce only preference bookkeeping.
 let capture=null
 function scheduleCapture(){
  if(stopped||capture)return
  capture=setTimeout(snapshot,60)
 }
 function snapshot(){
  clearTimeout(capture);capture=null
  if(stopped||!normal())return
  const value=rect(win.getBounds())
  if(!value)return
  box=fit(value,work(value))
  if(prior && (box.width<wideWidth(work(box))-1 || box.width<=prior.width))prior=null
  if(!disabled){
   clearTimeout(timer)
   timer=setTimeout(write,420)
  }
 }
 function isWide(){
  if(!win||win.isDestroyed())return false
  const current=win.getBounds()
  return current.width>=wideWidth(work(current))-1
 }
 function toggle(){
  if(stopped||!normal())return isWide()
  if(capture)snapshot()
  const current=win.getBounds(),area=work(current),wide=wideWidth(area)
  const growing=current.width<wide-1
  const target=growing?wide:Math.min(prior?.width??initial(area).width,maxWidth(area))
  // Prefer the original horizontal position if it is still on this display.
  const stillHere=!growing&&prior&&prior.x>=area.x&&prior.x+target<=area.x+area.width
  const x=stillHere?prior.x:Math.round(current.x+(current.width-target)/2)
  prior=growing?rect(current):null
  const next=fit({...current,x,width:target},area)
  win.setBounds(next)
  snapshot()
  return isWide()
 }
 function adjust(){
  if(!normal()||stopped)return
  const b=win.getBounds(),area=work(b)
  const target=fit(b,area)
  const [minW,minH]=win.getMinimumSize()
  const w=Math.min(380,area.width),h=Math.min(480,area.height)
  if(minW!==w||minH!==h)win.setMinimumSize(w,h)
  if(!eq(b,target))win.setBounds(target)
  snapshot()
 }
 const events=['display-added','display-removed','display-metrics-changed']
 function attach(window){
  win=window
  win.on('resize',scheduleCapture)
  win.on('move',scheduleCapture)
  win.on('restore',adjust)
  win.on('unmaximize',adjust)
  win.on('leave-full-screen',adjust)
  win.on('close',snapshot)
  win.on('closed',dispose)
  for(const ev of events)screen.on(ev,adjust)
 }
 function dispose(){
  if(stopped)return
  snapshot();stopped=true
  write()
  for(const ev of events)screen.removeListener(ev,adjust)
  win=null
 }
 return {options,attach,toggle,isWide,dispose}
}
module.exports={createMainLayout,rect,fit,initial,wideWidth}

