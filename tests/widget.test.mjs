import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { widgetData, layout, bounds, createWidget } from '../src/desktop/widget.cjs'

test('widget accepts only the fixed anonymous metric DTO, no HTML or credentials',()=>{
  const dto=widgetData('site',{name:'Demo 2',color:'#7459ef',available:0,users:42,need:3,online:1,total:1,today:0,minutes:60,
    password:'forbidden',alerts:[{account:'tester@example.invalid'}],points:[1,null,'2',-1,0]})
  assert.equal(dto.available,0);assert.equal(dto.users,42);assert.equal(dto.name,'Demo 2')
  assert.deepEqual(dto.points,[1,null,null,null,0])
  assert(!JSON.stringify(dto).includes('forbidden'));assert(!JSON.stringify(dto).includes('@'))
  assert.equal(widgetData('site',{points:Array(900).fill(9)}).points.length,361)
  for(const x of ['<script>','owner@example.invalid','https://demo.invalid','adm_sc_fixture','sk-no','private token']){
    assert.equal(widgetData('site',{name:x}).name,'单站监控')
  }
  assert.equal(widgetData('bar',{name:'Lab'}).name,'全站监控')
  const bad=widgetData('overview',{users:Infinity,online:3,total:2,color:'red',rpm:-1})
  assert.equal(bad.users,null);assert.equal(bad.online,null);assert.equal(bad.rpm,null)
  assert.equal(bad.color,'#2563eb')
})
test('widget stays on-screen after moving, resizing and display changes',()=>{
 const work={x:-1920,y:-240,width:1920,height:1040}
 const edge=layout({x:-9000,y:2000,mode:'bar',size:2,pinned:false})
 assert.deepEqual(bounds(edge,work),{x:-1920,y:726,width:572,height:74})
 assert.deepEqual(bounds(layout({mode:'overview',x:500,y:-600,size:0}),work),{x:-286,y:-240,width:286,height:172})
 assert.deepEqual(bounds(layout({mode:'overview'}),work),{x:-350,y:-220,width:330,height:188})
 assert.deepEqual(bounds(edge,{x:0,y:0,width:400,height:600}),{x:0,y:526,width:400,height:74})
 assert.deepEqual(layout({name:'lab',mode:'unknown',size:-1,x:0.4,y:NaN}),{x:null,y:null,size:1,pinned:true,mode:'vertical'})
})
const S2='a'.repeat(32),S4='b'.repeat(32),P1='c'.repeat(32)
const row=(id,name,users)=>({id,name,users,need:2,available:3,e429:99,total:1,online:1,today:null,points:[0,1,0],url:'https://forbidden.invalid',token:'forbidden'})
const data={sites:[row(S2,'North',0),row(S4,'West',35),row(P1,'South',40)],snapshot:{users:75,total:3,online:3}}
function setup(t) {
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sub2monitor-widget-test-'))
 const ipcMain=new EventEmitter(),screen=new EventEmitter()
 let workArea={x:-980,y:0,width:980,height:760}
 screen.getDisplayNearestPoint=screen.getDisplayMatching=()=>({workArea})
 screen.getCursorScreenPoint=()=>({x:-440,y:200})
 const reports=[],states=[],wins=[],visits=[],controllers=[]
 class W extends EventEmitter {
  constructor(opts) {
   super()
   wins.push(this);this.opts=opts;this.rect=opts;this.top=opts.alwaysOnTop;this.alive=true
   this.webContents=new EventEmitter()
   this.webContents.setWindowOpenHandler=h=>{this.create=h}
   this.webContents.send=(c,v)=>{assert.equal(c,'widget:frame');reports.push(v);this.last=v}
  }
  isVisible(){return this.showing}
  isMinimized(){return false}
  isDestroyed(){return !this.alive}
  async loadFile(file){this.webContents.mainFrame={url:pathToFileURL(file).href}}
  setAlwaysOnTop(v){this.top=v}
  setBounds(r){this.rect=r}
  getBounds(){return this.rect}
  showInactive(){this.showing=true}
  moveTop(){this.raised=true}
  destroy(){this.alive=false;this.emit('closed')}
  send(key,override={}){ipcMain.emit('widget:intent',{sender:this.webContents,senderFrame:this.webContents.mainFrame,...override},key)}
 }
 const file=path.join(folder,'widget-layout.v2.json'),old=path.join(folder,'widget-layout.v1.json')
 const start=(options={})=>{
  const controller=createWidget({BrowserWindow:W,screen,ipcMain,partition:'demo',dist:folder,source:folder,folder,
   showMain:()=>visits.push('main'),openSettings:()=>visits.push('settings'),changed:s=>states.push(s),smoke:false,...options})
  controllers.push(controller)
  return controller
 }
 t.after(()=>{ for(const c of controllers)c.dispose();for(const p of [file,old])fs.rmSync(p,{force:true});fs.rmdirSync(folder) })
 return {file,old,start,wins,states,visits,reports,moveScreen(){
   workArea={x:0,y:0,width:1200,height:800};screen.emit('display-removed')
 }}
}
test('default vertical, tray toggle, sender isolation, resize, pin, stale events and legacy bar',async t=>{
 const {start,wins,states,visits,reports,moveScreen}=setup(t),c=start()
 assert.deepEqual(await c.invoke({...data,action:'sync'}),{open:false,mode:'vertical',detached:[],ids:[]})
 assert.equal(wins.length,0)
 await c.toggle()
 const w=wins[0]
 assert(w.opts.webPreferences.sandbox&&w.opts.webPreferences.contextIsolation&&!w.opts.webPreferences.nodeIntegration)
 assert.equal(w.create().action,'deny')
 assert.equal(reports[0].sites[0].name,'North')
 assert.equal(reports[0].sites[0].users,0)
 assert.equal(w.rect.width,466)
 assert.equal(w.rect.height,374)
 assert(w.showing)
 assert.equal(states[0].open,true)
 await c.invoke({...data,action:'sync'})
 assert.equal(reports.length,1)
 w.send('pin',{senderFrame:{url:w.webContents.mainFrame.url}});assert.equal(w.top,true)
 w.send('pin');assert.equal(w.top,false)
 w.send('size');assert.equal(w.rect.width,522)
 w.send('restore');w.send('settings');assert.deepEqual(visits,['main','main','settings'])
 await c.invoke({...data,action:'open',mode:'bar',snapshot:{users:80}})
 assert.equal(w.rect.width,572);assert.equal(reports.at(-1).snapshot.users,80)
 assert.equal(wins.length,1)
 moveScreen()
 assert.equal(w.rect.x,0)
 w.send('close');assert.equal(c.status().open,false)
 assert.equal(states.at(-1).open,false)
 await c.toggle()
 const w2=wins[1];assert.equal(w2.top,false)
 w.send('close');assert.equal(w2.isDestroyed(),false)
 await c.toggle();assert.equal(w2.isDestroyed(),true)
 await assert.rejects(c.invoke({...data,action:'open',mode:'unsupported'}))
})
test('one combined plus multiple independently movable sites; dedup and partial updates',async t=>{
 const {start,wins,reports}=setup(t),c=start()
 const open=(mode,ids)=>c.invoke({...data,action:'open',ids,mode})
 await open('vertical',[S2,S4])
 assert.equal(wins[0].last.snapshot.users,35)
 assert.equal(wins[0].last.filtered,true)
 await open('site',[S2,S4,S2])
 await open('site',[S4,P1])
 assert.deepEqual(c.status(),{open:true,mode:'vertical',ids:[S2,S4],detached:[S2,S4,P1]})
 assert.equal(wins.length,4)
 assert(wins[2].raised&&!wins[1].raised)
 assert.equal(new Set(wins.map(w=>w.rect.x+':'+w.rect.y)).size,4)
 assert.deepEqual(wins.map(w=>w.last.snapshot.users),[35,0,35,40])
 assert(!JSON.stringify(reports).includes('forbidden'))
 assert(!JSON.stringify(reports).includes(S2))
 for(const w of wins.slice(1)){
  assert.deepEqual(w.last.sites,[])
  assert.ok(w.last.snapshot.name)
  assert.ok(Array.isArray(w.last.snapshot.points))
 }
 const initial=reports.length
 await c.invoke({...data,action:'sync',sites:[data.sites[0],data.sites[1],row(P1,'South',200)]})
 assert.equal(reports.length,initial+1)
 assert.equal(wins[3].last.snapshot.users,200)
 wins[1].send('pin');wins[1].send('size')
 assert.equal(wins[1].rect.width,365);assert.equal(wins[2].rect.width,326)
 assert.equal(wins[2].top,true)
 await open('horizontal',[])
 assert.equal(wins[0].last.filtered,false);assert.equal(wins[0].rect.width,909);assert.equal(wins[0].last.snapshot.users,75)
 await open('compact',[])
 assert.equal(wins[0].rect.height,243) // compact error footer adds 25px
 wins[2].send('close')
 assert.deepEqual(c.status().detached,[S2,P1])
 await c.invoke({action:'close'})
 assert.equal(c.status().open,false)
 assert.deepEqual(c.status().detached,[S2,P1])
 await c.invoke({action:'sync',sites:[data.sites[2]],snapshot:{users:40}})
 assert.deepEqual(c.status().detached,[P1])
 await c.invoke({action:'close',mode:'site',ids:[P1]})
 assert.deepEqual(c.status().detached,[])
})
test('remembers independent position, selection and pin, restores only present sites; demo never overwrites',async t=>{
 const {start,wins,old,file}=setup(t)
 fs.writeFileSync(old,JSON.stringify({x:-600,y:100,mode:'overview'}))
 const c=start()
 await c.invoke({...data,action:'sync'})
 await c.toggle()
 assert.equal(wins[0].rect.x,-600);assert.equal(wins[0].last.mode,'vertical')
 await c.invoke({...data,action:'open',mode:'compact',ids:[S2,S4]})
 await c.invoke({...data,action:'open',mode:'site',ids:[S2,P1]})
 wins[1].send('pin');wins[1].send('size');wins[1].setBounds({x:-730,y:417});wins[1].emit('move')
 const demo={preview:true,action:'sync',snapshot:{users:10},sites:[row('demo0','Preview',10)]}
 await c.invoke(demo)
 assert.deepEqual(c.status().detached,[])
 assert(wins.slice(0,3).every(w=>w.isDestroyed()))
 await c.invoke({...demo,action:'open',mode:'site',ids:['demo0']})
 c.dispose()
 const saved=fs.readFileSync(file,'utf8')
 assert(!/demo0|Preview|North|forbidden|snapshot|users/.test(saved))
 const c2=start()
 await c2.invoke({...data,action:'sync',sites:data.sites.slice(0,2)})
 assert.deepEqual(c2.status(),{open:true,mode:'compact',ids:[S2,S4],detached:[S2]})
 const w=wins.at(-1)
 assert.equal(w.rect.x,-730);assert.equal(w.rect.y,417);assert.equal(w.rect.width,365)
 assert.equal(w.top,false)
 await c2.invoke({...data,action:'sync',sites:[data.sites[2]]})
 assert.deepEqual(c2.status(),{open:false,mode:'compact',ids:[],detached:[]})
})
test('invalid or overly large site selections do not open partial batches',async t=>{
 const {start,wins}=setup(t),c=start()
 const sites=Array.from({length:25},(_,i)=>row('demo'+i,'Test',i))
 for(const ids of [['invalid'],['demo999'],[],sites.map(r=>r.id)])await assert.rejects(c.invoke({action:'open',mode:'site',ids,sites}))
 assert.equal(wins.length,0)
})

import {createMainLayout,initial,wideWidth,fit,rect} from '../src/desktop/main-layout.cjs'
test('dashboard default and border math include small and negative work areas',()=>{
 assert.deepEqual(initial({width:1920,height:1080}),{width:650,height:840})
 assert.deepEqual(initial({width:365,height:455}),{width:365,height:455})
 assert.equal(wideWidth({width:1024}),1000)
 assert.equal(wideWidth({width:1920}),1150)
 assert.deepEqual(fit({x:-4000,y:1700,width:800,height:660},{x:-1280,y:-84,width:1280,height:860}),
   {x:-1280,y:116,width:800,height:660})
 assert.equal(rect({x:NaN,y:0,width:900,height:600}),null)
})
test('dashboard width toggle restores custom geometry, clamps removed display and ignores smoke prefs',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'sub2monitor-main-test-'))
 const file=path.join(folder,'main-layout.v1.json')
 t.after(()=>{fs.rmSync(file,{force:true});fs.rmdirSync(folder)})
 const screen=new EventEmitter()
 const primary={workArea:{x:0,y:0,width:1920,height:1040}}
 let left={workArea:{x:-1280,y:-84,width:1280,height:860}}
 screen.getPrimaryDisplay=()=>primary
 screen.getDisplayMatching=b=>b.x<0?left:primary
 class W extends EventEmitter{
  constructor(b){super();this.box=b}
  isDestroyed(){return false}
  isMinimized(){return false}
  isMaximized(){return false}
  isFullScreen(){return false}
  getMinimumSize(){return [380,480]}
  getBounds(){return {...this.box}}
  setBounds(b){this.box=b;this.emit('resize')}
 }
 const open=(disabled=false)=>createMainLayout({folder,screen,disabled})
 const first=open()
 assert.equal(first.options().width,650)
 const w=new W({x:880,y:90,width:599,height:790})
 first.attach(w)
 w.setBounds({x:-880,y:-30,width:605,height:760})
 w.setBounds({x:-870,y:-40,width:602,height:748})
 assert.equal(fs.existsSync(file),false)
 assert.equal(first.toggle(),true)
 assert.equal(w.box.width,1150)
 await new Promise(r=>setTimeout(r,480))
 assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).previous.width,602)
 first.dispose()
 assert.equal(screen.listenerCount('display-removed'),0)
 const second=open()
 assert.equal(second.options().width,1150)
 const {x,y,width,height}=second.options(),w2=new W({x,y,width,height})
 second.attach(w2);assert.equal(second.isWide(),true)
 assert.equal(second.toggle(),false)
 assert.deepEqual(w2.box,{x:-870,y:-40,width:602,height:748})
 left=primary;screen.emit('display-removed')
 assert.equal(w2.box.x,0)
 second.dispose()
 const saved=fs.readFileSync(file,'utf8')
 const testMode=open(true)
 assert.equal(testMode.options().width,650)
 testMode.attach(w2);testMode.toggle();testMode.dispose()
 assert.equal(fs.readFileSync(file,'utf8'),saved)
 fs.writeFileSync(file,'{broken')
 const last=open();assert.equal(last.options().width,650);last.dispose()
})
test('IPC fallback totals exclude offline sites and never mix error windows',async t=>{
 const {start,wins}=setup(t),c=start()
 const sites=[data.sites[0],{...data.sites[1],online:0,minutes:60}]
 await c.invoke({...data,sites,action:'open',ids:[S2,S4],mode:'vertical'})
 const group=wins[0].last.snapshot
 assert.equal(group.total,2)
 assert.equal(group.online,1)
 assert.equal(group.users,0)
 assert.equal(group.e429,99)
 assert.deepEqual(group.points,[0,1,0])
 await c.invoke({...data,sites:[{...sites[0],minutes:30},sites[1]],action:'sync'})
 assert.equal(wins[0].last.snapshot.e429,null)
 await c.invoke({...data,sites:sites.map(s=>({...s,online:0})),action:'sync'})
 assert.equal(wins[0].last.snapshot.users,null)
 assert.deepEqual(wins[0].last.snapshot.points,[])
})

test('tray requests a fresh frame and never opens with stale cached data',async t=>{
 const {start,wins}=setup(t)
 let calls=0
 const c=start({requestFrame(){calls++}})
 await c.invoke({...data,action:'sync',snapshot:{today:123}})
 await c.toggle()
 assert.equal(calls,1)
 assert.equal(wins.length,0)
 await c.invoke({...data,action:'sync'})
 assert.equal(wins.length,1)
 assert.equal(wins[0].last.snapshot.today,null)
 await c.toggle()
 assert.equal(wins[0].isDestroyed(),true)
 await c.toggle();await c.toggle()
 await c.invoke({...data,action:'sync'})
 assert.equal(wins.length,1)
})
test('independent windows launch sequentially; closing while queued suppresses opening',async t=>{
 const {start,wins}=setup(t)
 const c=start()
 const first=c.invoke({...data,action:'open',mode:'site',ids:[S2,S4,P1]})
 await Promise.resolve()
 assert.equal(wins.length,1)
 const second=c.invoke({...data,action:'sync'})
 await c.invoke({action:'close',mode:'site',ids:[S4]})
 await Promise.all([first,second])
 assert.equal(wins.length,2)
 assert.deepEqual(c.status().detached,[S2,P1])
})
test('disposal cancels queued launches',async t=>{
 const {start,wins}=setup(t)
 const c=start()
 const job=c.invoke({...data,action:'open',mode:'site',ids:[S2,P1]})
 await Promise.resolve()
 c.dispose()
 await job
 assert.equal(wins.length,1)
 assert(wins[0].isDestroyed())
})
test('legacy dashboard width migrates once; respect new narrow sizes and small monitors',t=>{
 const {file}=setup(t)
 const target=path.join(path.dirname(file),'main-layout.v1.json')
 const screen=new EventEmitter()
 const workArea={x:0,y:0,width:1920,height:1040}
 screen.getDisplayMatching=()=>({workArea})
 const open=(revision,width=480)=>{
  fs.writeFileSync(target,JSON.stringify({v:1,layoutRevision:revision,bounds:{x:1440,y:0,width,height:980}}))
  const c=createMainLayout({screen,folder:path.dirname(file)})
  const b=c.options()
  c.dispose()
  return b
 }
 try{
  const b=open(undefined)
  assert.equal(b.width,650)
  assert.equal(b.height,840)
  assert.equal(b.x,1270)
  const manual=open(2,485)
  assert.equal(manual.width,485);assert.equal(manual.height,980)
  workArea.width=360;workArea.height=465
  assert.deepEqual(open(undefined),{x:0,y:0,width:360,height:465,minWidth:360,minHeight:465})
 }finally{fs.rmSync(target,{force:true})}
})

test('widget IPC rejects partial or malformed totals; fallback respects custom code and range',async t=>{
 const dto=widgetData('overview',{online:2,total:3,coverage:[2,1],e429:0,e529:3})
 assert.deepEqual(dto.coverage,[2,1])
 assert.equal(dto.e429,0)
 assert.equal(dto.e529,null)
 const bad=widgetData('overview',{online:2,total:2,coverage:['2',3],e429:4,e529:3})
 assert.deepEqual(bad.coverage,[0,0])
 assert.equal(bad.e429,null)
 assert.equal(bad.e529,null)
 const {start,wins}=setup(t),c=start()
 const snapshot={codes:[502,503],minutes:5}
 const rows=[{...data.sites[0],codes:[502,503],e529:1},{...data.sites[1],codes:[502,504],e529:2}]
 await c.invoke({action:'open',ids:[S2,S4],mode:'vertical',sites:rows,snapshot})
 const group=wins[0].last.snapshot
 assert.deepEqual(group.coverage,[2,1])
 assert.equal(group.e429,198)
 assert.equal(group.e529,null)
 await c.invoke({action:'sync',sites:[rows[0],{...rows[1],minutes:60}],snapshot})
 assert.deepEqual(wins[0].last.snapshot.coverage,[1,1])
})

test('widget IPC keeps pool details while fallback totals and coverage use only eligible rows',async t=>{
 const {start,wins}=setup(t),c=start()
 const sites=[data.sites[0],{...data.sites[1],errorSource:false,e429:88}]
 await c.invoke({...data,action:'open',ids:[S2,S4],mode:'vertical',sites})
 const {snapshot:s,sites:rows}=wins[0].last
 assert.deepEqual([s.online,s.total,s.errorOnline,s.coverage,s.e429],[2,2,1,[1,0],99])
 assert.equal(rows[1].e429,88)
 for(const errorOnline of [0,3,'1',null]){
  const bad=widgetData('overview',{online:2,total:2,errorOnline,coverage:[1,1],e429:4})
  assert.equal(bad.e429,null)
 }
})

test('summary-only IPC ignores unrelated rows, but never drops updated counts, trend history or privacy',async t=>{
 const {start,wins,reports}=setup(t),c=start()
 const first={...data.snapshot,online:3,total:3,users:75,at:12345,points:[2,4,6],today:31.5,
   codes:[429,529,502,503],limits:[5,4,3,2],coverage:[3,3,3,3],e429:1,e529:2,ex2:3,ex3:4}
 const send=(snapshot,sites=data.sites)=>c.invoke({action:'sync',snapshot,sites})
 await c.invoke({action:'open',mode:'overview',ids:[],snapshot:first,sites:data.sites})
 const w=wins[0]
 assert.deepEqual(w.last.sites,[])
 const count=reports.length
 await send({...first,points:first.points.slice()},[data.sites[0],data.sites[1],row(P1,'Changed',40)])
 assert.equal(reports.length,count)
 await send({...first,points:[2,null,6]})
 assert.deepEqual(w.last.snapshot.points,[2,null,6])
 await send({...first,coverage:[3,3,3,2],ex3:999})
 assert.equal(w.last.snapshot.ex3,null)
 assert.deepEqual(w.last.snapshot.coverage,[3,3,3,2])
 await send({...first,limits:[5,4,3,0],today:null})
 assert.equal(w.last.snapshot.today,null)
 assert.equal(w.last.snapshot.limits[3],null)
 await send({...first,codes:[503,502,529,429]})
 assert.deepEqual(w.last.snapshot.codes,[503,502,529,429])
 await c.invoke({...data,action:'open',mode:'bar',ids:[]})
 assert.deepEqual(w.last.sites,[])
 await c.invoke({...data,action:'open',mode:'vertical',ids:[]})
 assert.equal(w.last.sites.length,3)
 const again=reports.length
 await c.invoke({...data,action:'sync',sites:data.sites.map(s=>({...s}))})
 assert.equal(reports.length,again)
 await c.invoke({...data,action:'sync',sites:[data.sites[0],data.sites[1],row(P1,'Changed',40)]})
 assert.equal(w.last.sites[2].name,'Changed')
 assert.equal(reports.length,again+1)
})



test('Mac glass widgets accept the initial click, preserve pin/size and stay independent',async t=>{
 const {start,wins,visits,moveScreen}=setup(t)
 const c=start({platform:'darwin'})
 await c.invoke({...data,action:'open',mode:'vertical'})
 await c.invoke({...data,action:'open',mode:'site',ids:[S2]})
 const [group,site]=wins
 for(const w of wins){
   assert.equal(w.opts.acceptFirstMouse,true)
   assert.equal(w.opts.roundedCorners,false)
   assert.equal(w.opts.transparent,true)
   assert.equal(w.opts.backgroundColor,'#00000000')
   assert.equal(w.opts.show,false)
   assert.equal(w.showing,true)
   assert.equal(w.listenerCount('move'),1)
   assert.equal(w.listenerCount('moved'),0)
 }
 group.send('settings')
 assert.deepEqual(visits,['main','settings'])
 site.send('pin')
 site.send('size')
 assert.equal(site.top,false)
 assert.equal(group.top,true)
 assert.equal(site.rect.width,365)
 site.setBounds({...site.rect,x:-712,y:260})
 site.emit('move')
 moveScreen()
 assert.equal(site.rect.x,0)
 assert.equal(site.rect.y,260)
 site.send('close')
 assert.deepEqual(c.status().detached,[])
 assert.equal(c.status().open,true)
 assert.equal(group.isDestroyed(),false)
})

test('Windows retains the existing glass host and native move completion',async t=>{
 const {start,wins}=setup(t)
 const c=start({platform:'win32'})
 await c.invoke({...data,action:'open',mode:'vertical'})
 const [group]=wins
 assert.equal(group.opts.acceptFirstMouse,undefined)
 assert.equal(group.opts.roundedCorners,undefined)
 assert.equal(group.listenerCount('moved'),1)
})

test('Mac capsule tracks the primary work area independently of every site and group',async t=>{
 const {start,wins,visits,moveScreen,file}=setup(t)
 const c=start({platform:'darwin'})
 const source={...data,snapshot:{...data.snapshot,points:[75,74,75],today:501,rpm:3300,at:1500}}
 assert.equal((await c.invoke({...source,action:'sync'})).capsule,undefined)
 assert.equal(wins.length,0)
 await c.invoke({...source,action:'open',mode:'overview',ids:[S2]})
 await c.invoke({...source,action:'open',mode:'site',ids:[S4]})
 const result=await c.invoke({...source,action:'capsule',enabled:true})
 const [overview,site,cap]=wins
 assert.equal(result.capsule,true)
 assert.equal(result.open,true)
 assert.deepEqual(result.detached,[S4])
 assert.deepEqual(result.ids,[S2])
 assert.equal(cap.opts.movable,false)
 assert.equal(cap.opts.alwaysOnTop,true)
 assert.equal(cap.opts.x,-678)
 assert.equal(cap.opts.y,6)
 assert.deepEqual(bounds({mode:'capsule',size:1},{x:0,y:37,width:1440,height:850}),{x:532,y:43,width:376,height:54})
 assert.equal(cap.last.mode,'capsule')
 assert.equal(cap.last.snapshot.users,75)
 assert.deepEqual(cap.last.sites,[])
 assert.deepEqual(cap.last.snapshot.points,[75,74,75])
 for(const privateKey of ['name','today','codes','e429','limits','url'])assert(!(privateKey in cap.last.snapshot))
 cap.send('restore')
 assert.deepEqual(visits,['main'])
 cap.send('pin')
 assert.equal(cap.top,true)
 moveScreen()
 assert.equal(cap.rect.x,412)
 assert.equal(cap.rect.y,6)
 await c.invoke({...source,action:'close'})
 assert.equal(overview.isDestroyed(),true)
 assert.equal(site.isDestroyed(),false)
 assert.equal(cap.isDestroyed(),false)
 c.dispose()
 assert.equal(JSON.parse(fs.readFileSync(file)).capsule,true)
 const next=start({platform:'darwin'})
 await next.invoke({...source,action:'sync'})
 assert.equal(next.status().capsule,true)
 const restored=wins.find(w=>w.alive&&w.last.mode==='capsule')
 restored.send('close')
 assert.equal(restored.isDestroyed(),true)
 assert.equal(next.status().capsule,undefined)
 assert.deepEqual(next.status().detached,[S4])
 next.dispose()
 assert.equal(JSON.parse(fs.readFileSync(file)).capsule,false)
})

test('Windows ignores a saved capsule preference and rejects direct capsule action',async t=>{
 const {start,wins,file}=setup(t)
 fs.writeFileSync(file,JSON.stringify({capsule:true}))
 const c=start({platform:'win32'})
 await c.invoke({...data,action:'sync'})
 await assert.rejects(c.invoke({...data,action:'capsule',enabled:true}))
 assert.equal(wins.length,0)
})

test('Mac removal during a drag forgets the site but refreshes and restores the all-site capsule',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const {start,file,wins}=setup(t),c=start({platform:'darwin'})
 await c.invoke({...data,action:'capsule',enabled:true})
 await c.invoke({...data,action:'open',mode:'overview',ids:[S2]})
 await c.invoke({...data,action:'open',mode:'site',ids:[S2]})
 const [capsule,group,site]=wins
 site.setBounds({...site.rect,x:-812,y:190})
 site.emit('move') // macOS uses the timer, not a separate moved event.
 c.forgetPosition(S2)
 assert(site.isDestroyed())
 assert.deepEqual(JSON.parse(fs.readFileSync(file)).detached,[])
 const remaining={action:'sync',sites:data.sites.slice(1),snapshot:{total:2,online:2,users:82,points:[75,82]}}
 await c.invoke(remaining)
 t.mock.timers.tick(500)
 assert(group.isDestroyed())
 assert(!capsule.isDestroyed())
 assert.deepEqual(capsule.last.snapshot.points,[75,82])
 const saved=JSON.parse(fs.readFileSync(file))
 assert.deepEqual(saved.detached,[])
 assert.deepEqual(saved.ids,[])
 assert.equal(saved.capsule,true)
 c.dispose()
 const next=start({platform:'darwin'})
 await next.invoke(remaining)
 assert.deepEqual(wins.filter(w=>w.alive).map(w=>w.last.mode),['capsule'])
 assert.equal(wins.at(-1).last.snapshot.users,82)
})

test('only committed removal forgets detached positions; stale move and preview cannot restore them',async t=>{
 const {start,file,wins}=setup(t),c=start()
 await c.invoke({...data,action:'open',mode:'site',ids:[S2,S4]})
 wins[0].rect.x=-834;wins[0].emit('move')
 await c.invoke({...data,action:'sync',sites:data.sites.slice(1)})
 await c.invoke({...data,action:'open',mode:'site',ids:[S2]})
 assert.equal(wins.at(-1).rect.x,-834)
 const old=wins[1]
 old.emit('move')
 c.forgetPosition(S4)
 old.emit('moved')
 assert(old.isDestroyed())
 assert.deepEqual(c.status().detached,[S2])
 c.forgetPosition(S4)
 await c.invoke({preview:true,action:'sync',sites:[],snapshot:{}})
 c.dispose()
 const saved=JSON.parse(fs.readFileSync(file,'utf8'))
 assert.deepEqual(saved.detached.map(e=>[e.id,e.x]),[[S2,-834]])
})
test('removing queued site cancels the pending launch without clearing other windows',async t=>{
 const {start,wins}=setup(t),c=start()
 const ready=c.invoke({...data,action:'open',mode:'site',ids:[S2,S4]})
 c.forgetPosition(S4)
 await ready
 assert.equal(wins.length,1)
 assert.deepEqual(c.status().detached,[S2])
})
