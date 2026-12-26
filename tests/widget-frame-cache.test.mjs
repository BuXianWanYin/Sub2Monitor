import test from 'node:test'
import assert from 'node:assert/strict'
import {createWidgetFrames,widgetFrames} from '../src/ui/layout.mjs'
import {createPicker} from '../src/ui/widget-picker.mjs'
import {setChoices} from '../src/ui/error-options.mjs'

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

test('front minima follow traffic, not shared capacity, even when trends are cached',()=>{
 const build=createWidgetFrames(),list=fixtures(),[a,b,pool]=list
 Object.assign(a,{role:'front',own:false})
 Object.assign(b,{role:'front',own:true})
 Object.assign(pool,{role:'pool',parents:[a.site.id,b.site.id]})
 a.frame.available=99;b.frame.available=11;pool.frame.available=24
 a.frame.users=41;b.frame.users=21;pool.frame.users=400
 const first=build(list,[a,pool],60,true)
 assert.deepEqual([first.snapshot.available,first.snapshot.need],[35,3+2])
 assert.deepEqual([first.combined.available,first.combined.need],[24,3])
 assert.deepEqual(first.sites.map(x=>[x.available,x.need]),[[99,3],[11,2],[24,20]])
 for(const entry of list){
  entry.includeTraffic=entry.role==='front'
  entry.includeCapacity=entry!==a
 }
 a.site.per=10
 pool.site.per=1
 const next=build(list,[a],60,true)
 assert.deepEqual(next.snapshot.points,first.snapshot.points)
 assert.deepEqual([next.snapshot.available,next.snapshot.need],[35,5+2])
 assert.deepEqual([next.combined.available,next.combined.need],[24,5])
 const backend=build(list,[pool],60,true).combined
 assert.deepEqual([backend.available,backend.need],[24,400])
})

test('summary coverage tracks selected fronts independently of cached trends and pool details',t=>{
 setChoices({pair:[503,429,502,529]});t.after(()=>setChoices({}))
 const build=createWidgetFrames(),list=fixtures(),[a,b,pool]=list
 a.role=b.role='front';pool.role='pool'
 Object.assign(a.frame,{e429:1,ex2:0,ex3:3})
 Object.assign(b.frame,{e429:2,ex2:null,ex3:4})
 Object.assign(pool.frame,{e429:50,e529:null,ex2:22,ex3:30})
 const counts=f=>[f.online,f.errorOnline,f.coverage,f.e429,f.e529,f.ex2,f.ex3]
 const first=build(list,[a,pool],60,true)
 assert.deepEqual(counts(first.snapshot),[3,2,[2,2,1,2],3,6,null,7])
 assert.deepEqual(counts(first.combined),[2,1,[1,1,1,1],1,3,0,3])
 assert.deepEqual(counts(first.sites[2]),[1,1,[1,0,1,1],50,null,22,30])
 b.frame.ex2=6
 const next=build(list,[pool],60,true)
 assert.deepEqual(next.snapshot.points,first.snapshot.points)
 assert.deepEqual(counts(next.snapshot),[3,2,[2,2,2,2],3,6,6,7])
 assert.deepEqual(counts(next.combined),[1,0,[0,0,0,0],null,null,null,null])
 a.frame.authFailed=true;b.frame.minutes=5
 assert.deepEqual(counts(build(list,list,60,true).snapshot),[2,1,[0,0,0,0],null,null,null,null])
 b.site.enabled=false
 assert.deepEqual(counts(build(list,list,60,true).snapshot),[1,0,[0,0,0,0],null,null,null,null])
})

test('large lists and arbitrary iterables fall back without retaining obsolete trends',()=>{
 const build=createWidgetFrames(),list=fixtures()
 const large=Array.from({length:65},(_,i)=>({...list[0],site:{...list[0].site,id:'s'+i}}))
 assert.deepEqual(build(large,large,60,false),widgetFrames(large,large,60,false))
 let v=5
 list[0].history={*[Symbol.iterator](){yield {t:7800000,v};yield {t:8000000,v:1}}}
 for(v of [5,10])assert.deepEqual(build(list,list,60,false),widgetFrames(list,list,60,false))
})
