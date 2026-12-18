import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {makeWidget,createWidgetFrames} from '../src/ui/layout.mjs'
import {widgetData} from '../src/desktop/widget.cjs'

const now=Date.UTC(2026,11,18,13,1,7)
const cachedBillAt=now-30000
const stamp=at=>({billingAt:at,issues:['分组消费汇总：请求超时。显示上次账单 test-private']})
function item(id,value,extra={}){
 return {site:{id,name:id,per:20,interval:10},history:[{t:now,v:30}],frame:{users:30,at:now,today:value,...extra}}
}
test('bill marker follows included online sites; no matter how trends are reused, privacy and missing data win',t=>{
 t.mock.method(Date,'now',()=>now)
 const a=item('A',50,stamp(cachedBillAt))
 const b=item('B',25,stamp(now-10000))
 const c=item('C',40)
 const d=item('D',30,{...stamp(now-80000),authFailed:true})
 const list=[a,b,c,d],build=createWidgetFrames()
 const {snapshot,combined,sites}=build(list,[b,c],5,true,false)
 assert.equal(snapshot.today,115)
 assert.equal(snapshot.cachedBillAt,cachedBillAt)
 assert.equal(combined.today,65)
 assert.equal(combined.cachedBillAt,now-10000)
 assert.deepEqual(sites.map(s=>s.cachedBillAt),[cachedBillAt,now-10000,undefined,undefined])
 assert.doesNotMatch(JSON.stringify(snapshot),/test-private|超时/)
 assert.equal(makeWidget(list,5,false).cachedBillAt,undefined)
 assert.equal(makeWidget(list,5,false).today,null)
 const partial=makeWidget([...list,item('No report',null)],5,true)
 assert.equal(partial.today,null);assert.equal(partial.cachedBillAt,undefined)
 const late=makeWidget([item('X',34,stamp(now-120000))],5,true)
 assert.equal(late.today,null);assert.equal(late.cachedBillAt,undefined)
 a.frame.issues=[];b.frame.issues=[]
 const fresh=build(list,[b,c],5,true,false)
 assert.equal(fresh.snapshot.today,115)
 assert.equal(fresh.snapshot.cachedBillAt,undefined)
 assert.deepEqual(fresh.snapshot.points,snapshot.points)
})
test('bridge whitelists only current-day, finite, non-future, unexpired cachedBillAt and only with a visible amount',t=>{
 let clock=now
 t.mock.method(Date,'now',()=>clock)
 const dto={today:25,online:1,total:1,cachedBillAt,issues:['test-private']}
 const safe=widgetData('site',dto)
 assert.equal(safe.cachedBillAt,cachedBillAt)
 assert.doesNotMatch(JSON.stringify(safe),/test-private/)
 for(const extra of [{today:null},{online:0},{cachedBillAt:now-120000},{cachedBillAt:now+1},{cachedBillAt:'untrusted'}]){
  const f=widgetData('overview',{...dto,...extra})
  assert.equal(f.today,null)
  assert.equal(f.cachedBillAt,undefined)
 }
 clock=Date.UTC(2026,11,18,16)
 assert.equal(widgetData('overview',{...dto,cachedBillAt:clock-1}).today,null)
})
const source=readFileSync(new URL('../src/ui/widget.js',import.meta.url),'utf8')
function overview(){
 const nodes=new Map()
 const lookup=id=>{
  if(!nodes.has(id))nodes.set(id,{style:{setProperty(){}},dataset:{},classList:{toggle(){},contains(){}},
   getAttribute(key){return this[key]},setAttribute(key,val){this[key]=val},addEventListener(){},replaceChildren(){}})
  return nodes.get(id)
 }
 let tick=now,emit,callback=null
 class FakeDate extends Date {static now(){return tick}}
 const window={sub2Widget:{listen(fn){emit=fn}},addEventListener(){},setTimeout(fn,delay){callback={fn,delay};return 1},clearTimeout(){callback=null}}
 const document={getElementById:lookup,body:lookup('body'),documentElement:lookup('html'),querySelectorAll(){return []}}
 runInNewContext(source,{window,document,Date:FakeDate})
 return {paint:s=>emit({mode:'overview',size:1,snapshot:s}),lookup,callback:()=>callback,advance:ms=>{tick+=ms;callback.fn()}}
}
test('on a cache hit, stamp, amount and title change even if value stays equal; expiry is local and cancellable',()=>{
 const v=overview()
 const base={name:'All',at:now,today:67,points:[],total:1,online:1,minutes:5}
 const refresh={...base,cachedBillAt}
 const title=()=>v.lookup('restore').title,display=()=>v.lookup('today').textContent
 v.paint(base)
 assert.equal(display(),'$67.00')
 v.paint(refresh)
 assert.equal(display(),'≈$67.00')
 assert.match(title(),/含上次账单 21:00:37/)
 assert.equal(v.callback().delay,90000)
 v.paint(base)
 assert.equal(v.callback(),null)
 assert.equal(display(),'$67.00')
 assert.doesNotMatch(title(),/上次账单/)
 v.paint(refresh)
 v.advance(90000)
 assert.equal(display(),'—')
 assert.doesNotMatch(title(),/上次账单/)
 assert.doesNotMatch(v.lookup('restore')['aria-label'],/67/)
})

import {EventEmitter} from 'node:events'
import {pathToFileURL} from 'node:url'
import {createWidget} from '../src/desktop/widget.cjs'
import {createPicker,widgetPacket} from '../src/ui/widget-picker.mjs'

test('closing two independent windows keeps S4 and overview live through partial frames and recovery',async t=>{
 t.mock.method(Date,'now',()=>now)
 const ipcMain=new EventEmitter(),screen=new EventEmitter(),wins=[]
 screen.getDisplayMatching=screen.getDisplayNearestPoint=()=>({workArea:{x:0,y:0,width:1920,height:1080}})
 screen.getCursorScreenPoint=()=>({x:42,y:42})
 class Win extends EventEmitter{
  constructor(opts){
   super();wins.push(this);this.bounds=opts;this.webContents=new EventEmitter()
   this.webContents.setWindowOpenHandler=()=>{}
   this.webContents.send=(_,data)=>{this.last=data.snapshot}
  }
  getBounds(){return this.bounds}
  setBounds(b){this.bounds=b}
  isDestroyed(){return this.closed}
  isMinimized(){return false}
  async loadFile(file){this.webContents.mainFrame={url:pathToFileURL(file).href}}
  destroy(){this.closed=true;this.emit('closed')}
  close(){ipcMain.emit('widget:intent',{sender:this.webContents,senderFrame:this.webContents.mainFrame},'close')}
 }
 let listener
 const sites=[item('demo0',12),item('demo1',50),item('demo2',16)]
 const ids=sites.map(r=>r.site.id)
 const api=createWidget({BrowserWindow:Win,ipcMain,screen,dist:'.',folder:'.',source:'.',smoke:true,
  changed:s=>listener(s)})
 t.after(()=>api.dispose())
 const host={onWidget:cb=>listener=cb,invoke:(op,args)=>api.invoke(args)}
 const picker=createPicker({host,modal:{open:false},read:()=>({list:sites,costs:true,minutes:5,preview:false})})
 await picker.init()
 const open=mode=>api.invoke(widgetPacket(sites,5,true,false,api.status(),{action:'open',mode,ids:mode==='site'?ids:[]}))
 await open('overview');await open('site')
 assert.equal(wins.length,4)
 wins[1].close();wins[3].close()
 assert.deepEqual(api.status().detached,['demo1'])
 for(const stale of [true,false]){
  for(const {frame} of sites)frame.at+=10000
  Object.assign(sites[1].frame,stale?stamp(cachedBillAt):{issues:[],billingAt:now})
  picker.sync()
  assert.equal(wins[0].last.at,sites[1].frame.at)
  assert.equal(wins[2].last.at,sites[1].frame.at)
  assert.equal(wins[0].last.today,78)
  assert.equal(wins[2].last.today,50)
  for(const w of [wins[0],wins[2]])assert.equal(w.last.cachedBillAt,stale?cachedBillAt:undefined)
 }
})
