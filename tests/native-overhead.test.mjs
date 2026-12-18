import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mkdtempSync,readFileSync,rmSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createWidget} from '../src/desktop/widget.cjs'
import {readOnlyRequest} from '../src/desktop/platform.cjs'

function transport(parts,length=null){
 let index=0
 const counts={reads:0,cancels:0}
 const response={status:200,ok:true,headers:{get:()=>length},body:{
  cancel(){counts.cancels++},
  getReader(){return {
   async read(){counts.reads++;return index===parts.length?{done:true}:{done:false,value:parts[index++]}},
   async cancel(){counts.cancels++}
  }}
 }}
 const request=readOnlyRequest(async()=>response)
 return {counts,read:()=>request('https://mock.invalid/api/v1/admin/dashboard/stats','adm_sc_mock_offline'),
  profile:()=>request('https://mock.invalid/api/v1/auth/me',{bearer:'test'})}
}

test('single response uses only the supplied view; fragmented UTF-8 decodes once',async t=>{
 const value={label:'温度🌡'}
 const json=JSON.stringify(value)
 const backing=Buffer.from('x'+json+'x')
 const view=new Uint8Array(backing.buffer,backing.byteOffset+1,backing.length-2)
 const concat=t.mock.method(Buffer,'concat')
 for(const chunk of [view,backing.subarray(1,-1)]){
  const {read}=transport([new Uint8Array(0),chunk,new Uint8Array(0)])
  assert.deepEqual(await read(),{status:200,data:value})
 }
 assert.equal(concat.mock.callCount(),0)
 assert.deepEqual(await transport([...view].map(v=>Uint8Array.of(v))).read(),{status:200,data:value})
 for(const chunks of [[],[new Uint8Array(0)],[Buffer.from('{')],[Buffer.from('\ufeff{}')]])
  assert.deepEqual(await transport(chunks).read(),{status:200,data:null})
})

test('advertised and streamed response limits still apply before parsing',async()=>{
 for(const [method,limit,json] of [
  ['read',8*1024*1024,'{}'],['profile',64*1024,'{"code":0,"data":{"role":"admin"}}']
 ]){
  const buffer=Buffer.alloc(limit,32)
  buffer.write(json)
  assert.ok((await transport([buffer])[method]()).data)
  const announced=transport([buffer],String(limit+1))
  assert.equal((await announced[method]()).data,null)
  assert.deepEqual(announced.counts,{reads:0,cancels:1})
  const actual=transport([buffer,Buffer.from(' ')],'1')
  assert.equal((await actual[method]()).data,null)
  assert.deepEqual(actual.counts,{reads:2,cancels:1})
 }
})

test('one bounds read per widget per burst, flush on alignment, close and disposal',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'s2m-window-test-'))
 const file=join(folder,'widget-layout.v2.json')
 const wins=[],screen=new EventEmitter()
 screen.getCursorScreenPoint=()=>({x:100,y:100})
 screen.getDisplayNearestPoint=screen.getDisplayMatching=()=>({workArea:{x:0,y:0,width:1800,height:1080}})
 class Win extends EventEmitter{
  constructor(bounds){
   super();this.bounds=bounds;this.reads=0;wins.push(this)
   this.webContents=Object.assign(new EventEmitter(),{send(){},setWindowOpenHandler(){}})
  }
  getBounds(){this.reads++;return this.bounds}
  setBounds(b){this.bounds=b;this.emit('move')}
  move(x){this.setBounds({...this.bounds,x,y:140})}
  isDestroyed(){return this.closed}
  isMinimized(){return false}
  showInactive(){}
  async loadFile(){}
  destroy(){this.closed=true;this.emit('closed')}
 }
 const c=createWidget({BrowserWindow:Win,screen,ipcMain:new EventEmitter(),folder,source:folder,dist:folder})
 t.after(()=>{c.dispose();rmSync(file,{force:true});rmdirSync(folder)})
 const ids=['demo0','demo1'],sites=ids.map(id=>({id,name:id}))
 await c.invoke({action:'open',mode:'site',ids,sites})
 const [a,b]=wins
 a.reads=b.reads=0
 for(let i=0;i<240;i++){a.move(100+i);b.move(800+i)}
 assert.deepEqual(wins.map(w=>w.reads),[0,0])
 await new Promise(resolve=>setTimeout(resolve,100))
 assert.deepEqual(wins.map(w=>w.reads),[1,1])
 a.move(456);screen.emit('display-metrics-changed')
 assert.equal(a.bounds.x,456)
 a.move(480);a.emit('close');a.destroy()
 b.move(990);c.dispose()
 const saved=JSON.parse(readFileSync(file,'utf8'))
 assert.deepEqual(saved.detached.map(s=>[s.x,s.y,s.open]),[[480,140,false],[990,140,true]])
})
