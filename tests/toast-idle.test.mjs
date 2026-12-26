import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import {newToast} from '../src/desktop/glass.cjs'

const item={site:'Example',code:'429',account:'sample@example.invalid',message:'sample'}
function fixture(t,load=async()=>{}){
 t.mock.timers.enable({apis:['setTimeout','Date'],now:0})
 const ipc=new EventEmitter(),windows=[],dist=path.resolve('dist'),copied=[]
 ipc.handle=(_,cb)=>{ipc.copy=cb}
 ipc.removeHandler=()=>{delete ipc.copy}
 class Window extends EventEmitter{
  constructor(){
   super();windows.push(this)
   this.webContents={
    send:(_,rows)=>{this.rows=rows},mainFrame:{url:pathToFileURL(path.join(dist,'notice.html')).href},
    setWindowOpenHandler(){},on(){}
   }
   this.event={sender:this.webContents,senderFrame:this.webContents.mainFrame}
  }
  loadFile(){return load()}
  isDestroyed(){return !!this.dead}
  destroy(){assert(!this.dead);this.dead=true;this.emit('closed')}
  setBounds(){}
  showInactive(){this.visible=true}
  hide(){this.visible=false}
 }
 const toast=newToast({BrowserWindow:Window,ipcMain:ipc,clipboard:{writeText:x=>copied.push(x)},
  screen:{getCursorScreenPoint:()=>({}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:960,height:540}})},
  dist,source:dist,open(){},smoke:false})
 t.after(()=>toast.dispose())
 return {toast,ipc,windows,copied,tick:n=>t.mock.timers.tick(n)}
}

test('isolated toast releases after 12 seconds hidden, never during hover or copy',async t=>{
 const {toast,ipc,windows,tick,copied}=fixture(t)
 assert(await toast.notify([item]))
 const w=windows[0],serial=w.rows[0].serial
 ipc.emit('glass:intent',w.event,'hold')
 tick(300000)
 assert(w.visible&&!w.isDestroyed())
 assert(ipc.copy(w.event,serial))
 assert.deepEqual(copied,[item.account])
 ipc.emit('glass:intent',w.event,'release')
 tick(8499);assert(w.visible)
 tick(1);assert(!w.visible);assert(!ipc.copy(w.event,serial));assert.deepEqual(w.rows,[])
 tick(11999);assert(!w.isDestroyed());assert.equal(await toast.notify([]),false)
 tick(1);assert(w.isDestroyed())
 assert(await toast.notify([item]));assert.equal(windows.length,2)
 assert(!ipc.copy(w.event,serial))
})

test('warm reuse cancels the old deadline, dense retention decays after quiet time',async t=>{
 const {toast,ipc,windows,tick}=fixture(t)
 await toast.notify([item]);tick(8500);tick(11999)
 await toast.notify([item]);tick(8500);tick(44999)
 assert.equal(windows.length,1);assert(!windows[0].isDestroyed())
 await toast.notify([item]);tick(1);assert(windows[0].visible)
 ipc.emit('glass:intent',windows[0].event,'hold')
 tick(60000)
 ipc.emit('glass:intent',windows[0].event,'release')
 tick(8500);assert(!windows[0].visible)
 await toast.notify([item]);assert.equal(windows.length,1)
 tick(8500);tick(11999);assert(!windows[0].isDestroyed())
 tick(1);assert(windows[0].isDestroyed())
})

test('concurrent messages during load share one renderer and preserve distinct rows for the burst',async t=>{
 let done
 const {toast,windows,tick}=fixture(t,()=>new Promise(r=>{done=r}))
 const a=toast.notify([item]),b=toast.notify([{...item,code:'529'}])
 done()
 assert.deepEqual(await Promise.all([a,b]),[true,true])
 assert.equal(windows.length,1);assert.equal(windows[0].rows.length,2)
 tick(8500);tick(44999);assert(!windows[0].isDestroyed())
 tick(1);assert(windows[0].isDestroyed())
})

test('closing while loading invalidates an old notification without reaping its replacement',async t=>{
 let done
 const {toast,windows,tick}=fixture(t,()=>new Promise(r=>{done=r}))
 const a=toast.notify([item])
 toast.close()
 const b=toast.notify([{...item,code:'529'}])
 done()
 assert.deepEqual(await Promise.all([a,b]),[false,true])
 assert.deepEqual(windows[0].rows.map(x=>x.code),['529'])
 tick(8500);tick(11999);assert(!windows[0].isDestroyed())
 tick(1);assert(windows[0].isDestroyed())
})

test('late load failure after idle release cannot destroy a new renderer',async t=>{
 let rejectOld
 const {toast,windows,tick}=fixture(t,()=>rejectOld?Promise.resolve():new Promise((_,reject)=>{rejectOld=reject}))
 const stale=toast.notify([item])
 toast.close()
 tick(12000);assert(windows[0].isDestroyed())
 assert(await toast.notify([item]))
 rejectOld(new Error('old window closed'))
 assert.equal(await stale,false)
 assert(windows[1].visible&&!windows[1].isDestroyed())
})
