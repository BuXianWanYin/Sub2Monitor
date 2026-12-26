'use strict'
const {allowed}=require('../core/codes.mjs')
const errorTags=allowed.map(String)
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {cleanAccount}=require('../core/alerts.mjs')
const example='sample+alert@example.invalid'
const sparseIdleMs=12000,burstIdleMs=45000,burstWindowMs=60000

function sanitize(data){
 if(!Array.isArray(data))return []
 return data.slice(0,50).filter(x=>x&&typeof x.site==='string'&&x.site.length>0&&x.site.length<=24&&!/[\u0000-\u001f\u007f<>]/.test(x.site)
  &&[...errorTags,'容量','突增','测试'].includes(x.code)&&typeof x.message==='string'
  &&x.message.length<=76&&!/[@<>\u0000-\u001f\u007f]/.test(x.message))
  .map(x=>({site:x.site,code:x.code,message:x.message,color:/^#[a-fA-F0-9]{6}$/.test(x.color)?x.color:'#3167fd',
    account:[...errorTags,'测试'].includes(x.code)?cleanAccount(x.account):'',
    siteId:typeof x.siteId==='string'?x.siteId:''}))
}

// No general clipboard IPC. A row with a name must have arrived via the
// regular read-only API, not as clipboard text supplied by either renderer.
function createIndex(){
 const sites=new Map(),events=new Map()
 function update(op,args,result){
  if(Array.isArray(result)){
   sites.clear()
   for(const s of result)if(s.enabled)sites.set(s.id,s)
   for(const [id] of events)if(!sites.has(id)||id===args?.id&&op!=='move')events.delete(id)
  }else if(op==='poll'&&result?.authFailed){
   events.delete(args.id);sites.delete(args.id)
  }else if(op==='alerts'){
   const page=new Map()
   if(!result.issue&&!result.authFailed){
    for(const row of result.items||[]){
     const name=cleanAccount(row.account)
     if(name)page.set(row.code+':'+row.id,name)
    }
   }
   events.set(args.id,page)
  }
 }
 function resolve(payload){
  if(payload?.test===true)return [{site:'示例站',code:'测试',message:'示例账号 · 复制测试',color:'#2975EF',account:example}]
  if(!Array.isArray(payload?.items))return []
  return payload.items.slice(0,50).flatMap(x=>{
   if(!x||typeof x.siteId!=='string')return []
   const site=sites.get(x.siteId)
   if(!site)return []
   const account=typeof x.eventId==='string'&&errorTags.includes(x.code)
      ?events.get(x.siteId)?.get(x.code+':'+x.eventId)||'':''
   return [{siteId:x.siteId,site:site.name,color:site.color,code:x.code,message:x.message,account}]
  })
 }
 return {update,resolve}
}

function newToast({BrowserWindow,screen,ipcMain,clipboard,partition,dist,source,open,smoke}){
 let w,hide,idle,disposed=false,queued=[],active=false,loading=null,hover=false,seq=0,generation=0
 let lastShown=null,retention=sparseIdleMs
 const index=path.join(dist,'notice.html')
 const indexUrl=pathToFileURL(index).href
 const valid=e=>active&&w&&!w.isDestroyed()&&e.sender===w.webContents&&e.senderFrame===w.webContents.mainFrame&&e.senderFrame.url===indexUrl
 function arm(){
  clearTimeout(hide)
  if(!hover&&active)hide=setTimeout(close,8500)
 }
 // Keep bursts instant but do not keep an idle renderer alive all day.
 function cancelIdle(){
  clearTimeout(idle);idle=null
 }
 function reapLater(){
  if(disposed||smoke||idle||!w||w.isDestroyed())return
  const old=w
  idle=setTimeout(()=>{
   idle=null
   if(w!==old||active||disposed||old.isDestroyed())return
   generation++;w=null;loading=null;hover=false;queued=[]
   old.destroy()
  },retention)
  idle.unref?.()
 }
 function close(){
  generation++
  clearTimeout(hide);active=false;hover=false;queued=[]
  if(w&&!w.isDestroyed()){w.hide();w.webContents.send('glass:items',[]);reapLater()}
 }
 function ensure(){
  if(w&&!w.isDestroyed())return loading
  lastShown=null;retention=sparseIdleMs
  const t=w=new BrowserWindow({width:380,height:116,show:false,frame:false,transparent:true,
    hasShadow:false,backgroundColor:'#00000000',resizable:false,minimizable:false,maximizable:false,
    fullscreenable:false,skipTaskbar:true,alwaysOnTop:true,focusable:false,autoHideMenuBar:true,
    webPreferences:{partition,contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true,
    devTools:false,backgroundThrottling:false,preload:path.join(source,'notice-preload.cjs')}})
  t.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  t.webContents.on('will-navigate',e=>e.preventDefault())
  t.on('closed',()=>{if(t===w){generation++;cancelIdle();clearTimeout(hide);w=null;active=false;hover=false;queued=[];loading=null}})
  loading=t.loadFile(index)
  return loading
 }
 function intent(e,action){
  if(!valid(e))return
  if(action==='open'){close();open()}
  if(action==='close')close()
  if(action==='hold'){hover=true;arm()}
  if(action==='release'){hover=false;arm()}
 }
 ipcMain.on('glass:intent',intent)
 ipcMain.handle('glass:copy',(e,serial)=>{
  if(!valid(e)||!Number.isSafeInteger(serial))return false
  const row=queued.find(x=>x.serial===serial)
  if(!row?.account)return false
  try{clipboard.writeText(row.account);arm();return true}catch{return false}
 })
 async function notify(payload){
  const clean=sanitize(payload)
  if(disposed||!clean.length)return false
  cancelIdle()
  const rev=generation
  try{await ensure()}catch{
   if(rev===generation && w && !w.isDestroyed())w.destroy()
   return false
  }
  if(rev!==generation||!w||w.isDestroyed())return false
  const pool=new Map()
  for(const x of (hover?[...queued,...clean]:[...clean,...queued])){
   const k=JSON.stringify([x.siteId||x.site,x.code,x.account])
   if(!pool.has(k))pool.set(k,x)
  }
  queued=[...pool.values()].slice(0,150).map(x=>({...x,serial:x.serial||++seq}))
  const a=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const named=queued.some(x=>x.account)
  const width=Math.min(named?386:342,Math.max(250,a.width-24))
  const height=58+Math.min(3,queued.length)*(named?56:43)
  w.setBounds({x:a.x+a.width-width-14,y:a.y+a.height-height-14,width,height})
  w.webContents.send('glass:items',queued.map(({site,code,color,message,account,serial})=>({site,code,color,message,account,serial})))
  // Count a combined batch or two displays within one minute as a burst.
  // Only a hidden window is reaped. Keep no address or event history here.
  const now=Date.now()
  const recent=lastShown!==null&&now>=lastShown&&now-lastShown<=burstWindowMs
  retention=queued.length>1||recent?burstIdleMs:sparseIdleMs
  lastShown=now
  active=true
  if(!smoke)w.showInactive()
  arm();return true
 }
 return {notify,close,dispose(){
  disposed=true;cancelIdle();close()
  ipcMain.removeListener('glass:intent',intent);ipcMain.removeHandler('glass:copy')
  if(w&&!w.isDestroyed())w.destroy()
 },async check(){
  if(!smoke)return false
  await notify([{site:'示例站',code:'429',account:example,message:'请求限流 · 2 条新记录',color:'#087dff'}])
  return w.webContents.executeJavaScript("(async()=>{for(let i=0;i<40;i++){if(document.querySelectorAll('.item .copy').length===1 && document.querySelector('.item b')?.textContent==='sample+alert@example.invalid')return 'ready';await new Promise(done=>setTimeout(done,50))}return typeof window.glass==='object'?'toast-render-failed':'toast-preload-failed'})()")
 }}
}
module.exports={newToast,sanitize,createIndex}
