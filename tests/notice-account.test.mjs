import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { takeNotice } from '../src/ui/notices.mjs'
import { createIndex, newToast, sanitize } from '../src/desktop/glass.cjs'
const t=Date.now()
const first={id:'a1',name:'North',color:'#11cc77',enabled:true}
const second={id:'b2',name:'South',color:'#128cff',enabled:true}
const event=(id,name,code=429)=>({id:String(id),at:t,account:name,code})
const address='provider+one@example.invalid'
const items=[event(2,address),event(3,address),event(4,'other@example.invalid'),event(5,address,529)]
const init=()=>{
 const idx=createIndex()
 idx.update('list',{},[first,second])
 idx.update('alerts',{id:first.id},{items})
 idx.update('alerts',{id:second.id},{items:[event(3,'separate@example.invalid')]})
 const feed={}
 takeNotice(feed,'remote',[],t-5000)
 const batch=takeNotice(feed,'remote',items,t,60)
 return {idx,batch,feed}
}
test('per-site cooldown retained, per-account rows, duplicate counts and two codes',()=>{
 const {batch,feed,idx}=init()
 assert.equal(batch.length,3)
 assert.match(batch[0].message,/2 条/)
 assert.ok(!JSON.stringify(batch).includes('@'))
 const named=idx.resolve({items:batch.map(x=>({...x,siteId:first.id}))})
 assert.deepEqual(named.map(x=>x.account),[address,'other@example.invalid',address])
 assert.equal(takeNotice(feed,'remote',[event(6,'new')],t+1000,60).length,0)
 assert.equal(takeNotice(feed,'remote',[event(6,'new')],t+80000,60).length,0)
 assert.equal(takeNotice(feed,'remote',[event(7,'new')],t+80000,60).length,1)
})
test('resolve only trusted, current account+site+code; no address for rollup, capacity or expired grants',()=>{
 const {idx,batch}=init()
 const resolve=(change={})=>idx.resolve({items:[{...batch[0],siteId:'a1',account:'forged',...change}]})[0]
 assert.equal(resolve().account,address)
 assert.equal(resolve({siteId:'b2'}).account,'separate@example.invalid')
 assert.equal(resolve({siteId:'missing'}),undefined)
 assert.equal(resolve({code:'529'}).account,'')
 assert.equal(resolve({code:'容量'}).account,'')
 assert.equal(resolve({eventId:undefined}).account,'')
 idx.update('alerts',{id:'a1'},{issue:'unavailable',items:[]})
 assert.equal(resolve().account,'')
 idx.update('poll',{id:'a1'},{authFailed:true})
 assert.equal(resolve(),undefined)
 assert.equal(sanitize([{site:'North',code:'429',message:'OK',account:'Bearer sample'}])[0].account,'')
})
test('glass rows keep all distinct names, copy only a displayed serial on trusted IPC, never close on copy',async()=>{
 const {idx,batch}=init()
 const mock=new EventEmitter()
 const dist=path.resolve('dist')
 let accepted,values,win,open=0,hidden=0
 const copies=[]
 class W extends EventEmitter{
  constructor(){
    super()
    win=this
    this.webContents={send:(_,v)=>{values=v},mainFrame:{url:pathToFileURL(path.join(dist,'notice.html')).href},setWindowOpenHandler(){},on(){}}
  }
  setBounds(b){assert.ok(b.height<=226)}
  isDestroyed(){return false}
  showInactive(){}
  hide(){hidden++}
  async loadFile(){}
  destroy(){}
 }
 mock.handle=(ch,h)=>{assert.equal(ch,'glass:copy');accepted=h}
 mock.removeHandler=()=>{}
 const toast=newToast({BrowserWindow:W,screen:{getCursorScreenPoint:()=>({}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:800,height:600}})},ipcMain:mock,clipboard:{writeText:x=>copies.push(x)},dist,source:dist,open:()=>open++,smoke:false})
 try{
  const a=idx.resolve({items:batch.map(v=>({...v,siteId:'a1'}))})
  await toast.notify(a)
  await toast.notify(idx.resolve({items:[{...batch[0],siteId:'b2'}]}))
  assert.equal(values.length,4)
  const key=values.find(v=>v.site==='North'&&v.account===address).serial
  const e={sender:win.webContents,senderFrame:win.webContents.mainFrame}
  assert(!accepted({...e,senderFrame:{}},key))
  assert(!accepted(e,'clipboard input'))
  assert(accepted(e,key));assert.deepEqual(copies,[address])
  assert.equal(hidden,0);assert.equal(open,0)
  mock.emit('glass:intent',e,'open')
  assert.equal(open,1);assert.equal(hidden,1);assert(!accepted(e,key))
 }finally{toast.dispose()}
})

test('idle notification renderer is released, recreated, and guarded while active',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const mock=new EventEmitter(),windows=[]
 mock.handle=()=>{};mock.removeHandler=()=>{}
 class W extends EventEmitter{
  constructor(){
   super();windows.push(this)
   this.webContents={send(){},setWindowOpenHandler(){},on(){}}
  }
  setBounds(){}
  isDestroyed(){return !!this.dead}
  showInactive(){}
  hide(){}
  async loadFile(){}
  destroy(){this.dead=true;this.emit('closed')}
 }
 const {idx,batch}=init()
 const notify=idx.resolve({items:batch.map(v=>({...v,siteId:'a1'}))})
 const toast=newToast({BrowserWindow:W,screen:{getCursorScreenPoint:()=>({}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:800,height:600}})},ipcMain:mock,clipboard:{},dist:path.resolve('dist'),source:path.resolve('dist'),open:()=>{},smoke:false})
 try{
  assert.equal(await toast.notify(notify),true)
  t.mock.timers.tick(8500)
  t.mock.timers.tick(179999)
  assert(!windows[0].isDestroyed())
  assert.equal(await toast.notify(notify),true)
  t.mock.timers.tick(2)
  assert(!windows[0].isDestroyed())
  assert.equal(windows.length,1)
  t.mock.timers.tick(8500);t.mock.timers.tick(180000)
  assert(windows[0].isDestroyed())
  assert.equal(await toast.notify(notify),true)
  assert.equal(windows.length,2)
 }finally{toast.dispose()}
 assert.equal(mock.listenerCount('glass:intent'),0)
 assert(windows[1].isDestroyed())
 assert.equal(await toast.notify(notify),false)
})
