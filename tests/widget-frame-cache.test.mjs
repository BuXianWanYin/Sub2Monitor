import test from 'node:test'
import assert from 'node:assert/strict'
import {createWidgetFrames,widgetFrames} from '../src/ui/layout.mjs'
import {createPicker} from '../src/ui/widget-picker.mjs'

function fixtures(){
 return [10,10,10].map((interval,n)=>({
  site:{id:'demo'+n,name:'Station '+n,interval,per:20},
  frame:{minutes:60,at:8000000,users:70+n,rpm:1200,tpm:89000,today:10,e429:0,e529:3},
  history:Array.from({length:361},(_,i)=>({t:4400000+i*10000,v:i+n}))
 }))
}

test('a billing supplement updates the packet without rebucketing the three station histories',async()=>{
 const list=fixtures(),scans=[0,0,0]
 list.forEach(({history},i)=>{
  history[Symbol.iterator]=function*(){scans[i]++;yield* Array.prototype.values.call(this)}
 })
 const events=[],active={open:true,mode:'overview',ids:['demo0','demo1'],detached:list.map(r=>r.site.id)}
 let status
 const picker=createPicker({modal:{open:false},
  read:()=>({list:list.map(x=>({...x})),minutes:60,costs:true,preview:false}),
  host:{onWidget(cb){status=cb},async invoke(op,p){if(p.action==='sync')events.push(p);return active}}})
 await picker.init()
 const send=async()=>{picker.sync();await new Promise(done=>setImmediate(done))}
 await send()
 assert.deepEqual(scans,[1,1,1])
 const first=events.at(-1)
 first.snapshot.points[0]=-500 // never let an outbound mutation affect future frames
 list[1].frame={...list[1].frame,rpm:50,today:20,e429:19}
 await send()
 const latest=events.at(-1)
 assert.deepEqual(scans,[1,1,1])
 assert.equal(latest.snapshot.points[0],3)
 assert.equal(latest.snapshot.points.length,361)
 assert.equal(latest.combined.today,30)
 assert.equal(latest.sites[1].e429,19)
 assert.equal(latest.snapshot.rpm,2450)
 status({...active,open:false,detached:[]})
 status(active)
 await send()
 assert.deepEqual(scans,[2,2,2])
})

test('cached trends equal a cold rebuild for gaps, edits, rollover, cadence, privacy and roster changes',()=>{
 const build=createWidgetFrames(),list=fixtures(),[a,b,c]=list
 function compare(subset=list,minutes=60,costs=true,preview=false){
  const cold=widgetFrames(list,subset,minutes,costs)
  assert.deepEqual(build(list,subset,minutes,costs,preview),cold)
  assert.deepEqual(build(list,subset,minutes,costs,preview),cold)
 }
 compare()
 a.history[102].v=9090
 compare([a,c])
 b.history[87].t-=11000
 compare([a,b])
 b.history.splice(16,3)
 c.site.interval=60
 compare()
 a.history=Array.from({length:721},(_,i)=>({t:8000000-5000*(720-i),v:i}))
 compare([a,b],15)
 a.history.shift();a.history.push({t:8005000,v:43})
 compare([a,b],15)
 a.frame.at+=5000
 b.frame.users=0
 compare([a,b],30)
 a.frame.authFailed=true
 compare([a,c],5,false)
 a.frame.authFailed=false
 b.site.enabled=false
 compare()
 b.site.enabled=true
 c.frame.users=null
 compare()
 c.frame.users=72
 compare([c],60,true,true)
 list.reverse()
 compare([a,b])
 list.pop()
 compare([])
 list.length=0
 compare()
})

test('large lists and arbitrary iterables fall back without retaining obsolete trends',()=>{
 const build=createWidgetFrames(),list=fixtures()
 const large=Array.from({length:65},(_,i)=>({...list[0],site:{...list[0].site,id:'s'+i}}))
 assert.deepEqual(build(large,large,60,false),widgetFrames(large,large,60,false))
 let v=5
 list[0].history={*[Symbol.iterator](){yield {t:7800000,v};yield {t:8000000,v:1}}}
 for(v of [5,10])assert.deepEqual(build(list,list,60,false),widgetFrames(list,list,60,false))
})
