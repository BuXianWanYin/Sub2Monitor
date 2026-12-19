import test from 'node:test'
import assert from 'node:assert/strict'
import {iosTrends} from '../src/mobile/ios-trends.mjs'
import {createHomeSnapshot} from '../src/mobile/widget-snapshot.mjs'
const at=1800000000000
function store(){
 const data=new Map()
 return {data,get length(){return data.size},key(i){return [...data.keys()][i]},
  getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
}
const station={id:'a'.repeat(32),authMode:'admin',authenticated:true,remember:true,interval:10,per:20,enabled:true,name:'private-test-name',color:'#00b978'}
const frame=(t,v)=>({at:t,users:v,available:100,today:125.12,total:43899.34,issues:[]})
const read=(cache,t,v,minutes=5)=>{
 const row={frame:frame(t,v),history:[]}
 cache.record(station,row.frame,t)
 const history=cache.history(station,row)
 assert.deepEqual(row.history,[])
 const packet=createHomeSnapshot({exactSites:true})([{site:station,frame:row.frame,history}],minutes,false,t)
 assert.deepEqual(packet.points,packet.sites[0].points)
 return packet.points
}
test('iOS widget: two actual samples survive the same 10s bucket and a restart',()=>{
 const db=store(),cache=iosTrends(db)
 assert.deepEqual(read(cache,at,370),[370])
 assert.deepEqual(read(cache,at+1800,367),[370,367])
 assert.deepEqual(read(cache,at+1800,367),[370,367])
 const restored=iosTrends(db)
 restored.reconcile([station],'list',null,at+9000)
 assert.deepEqual(restored.history(station,{frame:null,history:[]}),[])
 assert.deepEqual(read(restored,at+10000,332),[370,367,332])
 assert.deepEqual(JSON.parse([...db.data.values()][0]),[[at,370],[at+1800,367],[at+10000,332]])
})
test('iOS widget: one hour rolling window, selected range, equal counts, zero, no fake samples',()=>{
 const db=store(),a=iosTrends(db)
 read(a,at,2)
 read(a,at+400000,0)
 const b=iosTrends(db)
 assert.deepEqual(read(b,at+3600200,0,60),[0,0])
 assert.deepEqual(read(b,at+3600200,0,5),[0])
 b.reconcile([station],'list',null,at+7201000)
 assert.equal(db.length,0)
})
test('iOS widget: edits, logout, pause, removal, auth loss and temporary login isolate history',()=>{
 for(const op of ['save','logout','toggle','remove','expired','temporary','pause','missing']){
  const db=store(),a=iosTrends(db);read(a,at,10)
  db.setItem('other','keep')
  if(op==='expired')a.record(station,{authFailed:true},at)
  else if(op==='temporary'||op==='pause')a.reconcile([{...station,enabled:op!=='pause',remember:op!=='temporary'}],'list',null,at)
  else a.reconcile(op==='missing'?[]:[station],op,station.id,at)
  assert.equal(db.length,1)
  assert.equal(db.getItem('other'),'keep')
  assert.deepEqual(read(iosTrends(db),at+20000,9),[9])
 }
})
test('iOS widget: corrupted or unavailable storage falls back to session samples',()=>{
 for(const payload of ['{','{}','[[0,1]]',JSON.stringify([[at+1,5],[at-10,-1],[at-5,null],[at-9,2,3]])]){
  const db=store();db.setItem('s2m:ios-trend:v1:'+station.id,payload)
  assert.deepEqual(read(iosTrends(db),at,25),[25])
 }
 const a=iosTrends({getItem(){throw Error()},setItem(){throw Error()}})
 assert.deepEqual(read(a,at,2),[2])
 assert.deepEqual(read(a,at+2000,2),[2,2])
})
test('iOS widget: multi-site total never substitutes a station value for a missing sample',()=>{
 const t=at+10000
 const input=[{site:station,frame:frame(t,3),history:[{t:at,v:5},{t,v:3}]},
  {site:{...station,id:'b'.repeat(32)},frame:frame(t,10),history:[{t,v:10}]}]
 const packet=createHomeSnapshot({exactSites:true})(input,5,false,t)
 assert.deepEqual(packet.points,[13])
 assert.deepEqual(packet.sites.map(r=>r.points),[[5,3],[10]])
})
