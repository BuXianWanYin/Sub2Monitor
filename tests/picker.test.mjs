import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {makeWidget} from '../src/ui/layout.mjs'
import {createPicker,widgetPacket} from '../src/ui/widget-picker.mjs'
const sample=[650,1070,0].map((users,i)=>({
 site:{id:'demo'+i,name:'示例'+i,interval:10,per:20,color:'#0788ff',url:'ignored',group:'ignored'},
 frame:{users,at:5000000,minutes:60,rpm:10,tpm:25,today:6,available:40,e429:4,e529:1,feed:'ignored'},
 history:Array.from({length:361},(_,j)=>({v:users+j,t:1400000+j*10000}))
}))
test('widget sync: sum per-station ceilings, retain entire hour, no private metadata',()=>{
 const p=widgetPacket(sample,60,true,false,{ids:['demo0','demo2']})
 assert.equal(p.snapshot.users,1720)
 assert.equal(p.combined.users,650)
 assert.equal(p.snapshot.need,33+54)
 assert.equal(p.combined.need,33)
 assert.equal(p.sites[2].users,0)
 assert.equal(p.sites[2].online,1)
 assert.equal(p.sites[0].points.length,361)
 assert.equal(p.sites[0].points.at(-1),650)
 assert(!JSON.stringify(p).includes('ignored'))
})
test('independent request keeps existing combined selection, privacy and time range',()=>{
 const p=widgetPacket(sample,5,false,false,{ids:['demo2']},{action:'open',mode:'site',ids:['demo0','demo1']})
 assert.equal(p.combined.users,0)
 assert.deepEqual(p.ids,['demo0','demo1'])
 for(const x of [p.snapshot,p.combined,...p.sites]){
  assert.equal(x.today,null);assert.equal(x.e429,null);assert.equal(x.e529,null)
 }
})
test('empty / disabled groups do not fall back to the complete data',()=>{
 const p=widgetPacket(sample,60,true,false,{ids:['gone']})
 assert.equal(p.combined.total,0)
 assert.equal(p.combined.today,null)
 assert.equal(p.snapshot.today,18)
})
test('no native select in dashboard/editor/picker; both build targets include custom styles', async()=>{
 for(const file of ['app.mjs','index.html','widget-picker.mjs','glass-select.mjs']){
  assert.doesNotMatch(await readFile(new URL('../src/ui/'+file,import.meta.url),'utf8'),/<select\b|<option\b/i)
 }
 for(const file of ['build.mjs','build-web.mjs']){
  const src=await readFile(new URL('../tools/'+file,import.meta.url),'utf8')
  for(const css of ['glass-select','widget-picker'])assert(src.includes(css))
 }
})
test('partial snapshots keep all cards and omit only disconnected sites from sums',()=>{
 const items=structuredClone(sample)
 items[2].frame.authFailed=true
 const packet=widgetPacket(items,60,true,false,{ids:['demo0','demo2']})
 assert.equal(packet.sites.length,3)
 assert.equal(packet.sites[2].online,0)
 assert.equal(packet.sites[2].users,null)
 assert.equal(packet.snapshot.online,2)
 assert.equal(packet.snapshot.total,3)
 assert.equal(packet.snapshot.users,1720)
 assert.equal(packet.snapshot.today,12)
 assert.equal(packet.combined.total,2)
 assert.equal(packet.combined.online,1)
 assert.equal(packet.combined.today,6)
 assert.equal(packet.combined.users,650)
 assert.deepEqual(packet.combined.points,packet.sites[0].points)
})
test('one history walk per site serves all three views even with mixed cadences',()=>{
 const list=structuredClone(sample)
 list[1].site.interval=60
 list[2].frame.at-=5000
 const subset=[list[0],list[2]]
 const full=makeWidget(list,60,true), group=makeWidget(subset,60,true)
 const singles=list.map(x=>({id:x.site.id,...makeWidget([x],60,true,x.site.id)}))
 const scans=[0,0,0]
 list.forEach((x,i)=>{
  const history=x.history
  x.history={*[Symbol.iterator](){scans[i]++;yield* history}}
 })
 const data=widgetPacket(list,60,true,false,{ids:subset.map(x=>x.site.id)})
 assert.deepEqual(data.snapshot,full)
 assert.deepEqual(data.combined,group)
 assert.deepEqual(data.sites,singles)
 assert.deepEqual(scans,[1,1,1])
})
test('no background frame for idle desktop; roster, startup, tray request and reopening are fresh',async()=>{
 let status,request
 const received=[],idle={open:false,mode:'vertical',ids:[],detached:[]}
 const input={list:structuredClone(sample),minutes:60,costs:true,preview:false}
 const host={
  onWidget(cb){status=cb},onWidgetFrameRequest(cb){request=cb},
  async invoke(op,args){if(args.action==='sync')received.push(args);return idle}
 }
 const picker=createPicker({host,modal:{open:false},read:()=>input})
 await picker.init()
 const flush=()=>new Promise(resolve=>setImmediate(resolve))
 request()
 assert.equal(received.length,0)
 picker.sync();await flush()
 assert.equal(received.length,1)
 input.list[0].frame.users=16
 picker.sync();await flush()
 assert.equal(received.length,1)
 request();await flush()
 assert.equal(received.at(-1).sites[0].users,16)
 assert.equal(received.length,2)
 status({...idle,open:true})
 picker.sync();await flush()
 status({...idle,detached:['demo1']})
 picker.sync();await flush()
 assert.equal(received.length,4)
 status(idle)
 picker.sync();await flush()
 assert.equal(received.length,4)
 input.list.pop()
 picker.sync();await flush()
 assert.equal(received.at(-1).sites.length,2)
 input.preview=true
 picker.sync();await flush()
 input.preview=false
 picker.sync();await flush()
 input.costs=false
 picker.sync();await flush()
 assert.equal(received.length,8)
 assert.equal(received.at(-1).snapshot.today,null)
})

test('Mac capsule alone keeps aggregate frames active, without enabling regular windows',async()=>{
 const sent=[]
 let status={open:false,mode:'overview',ids:[],detached:[]}
 const host={platform:'darwin',async invoke(_,args){
   if(args.action==='capsule')status={...status,capsule:args.enabled}
   sent.push(args)
   return status
 }}
 const picker=createPicker({host,modal:{open:false},read:()=>({list:sample,costs:true,minutes:5,preview:false})})
 await picker.init()
 await picker.toggleCapsule()
 assert.equal(picker.capsule,true)
 picker.sync();await new Promise(resolve=>setImmediate(resolve))
 assert.equal(sent.at(-1).action,'sync')
 assert.equal(sent.at(-1).snapshot.total,sample.length)
 await picker.toggleCapsule()
 assert.equal(sent.at(-1).enabled,false)
 const count=sent.length
 picker.sync();await new Promise(resolve=>setImmediate(resolve))
 assert.equal(sent.length,count)
})
