import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveMode, order, siteProblem, makeWidget} from '../src/ui/layout.mjs'

const item=(id,users,available=4,per=20)=>({
 site:{id,name:'站点 '+id.toUpperCase(),interval:10,per,group:'一区',color:'#087dff',url:'not-in-widget'},
 frame:{at:600000,minutes:5,users,available,rpm:8,tpm:2000,e429:1,e529:0,today:26.75},
 history:[{t:570000,v:1},{t:590000,v:3},{t:600000,v:users}],
 minutes:5,need:users==null?null:Math.ceil(users/per)
})
const ids=(rows,options)=>order(rows,options).map(r=>r.site.id)
test('auto layout depends on available board width, explicit picks override it',()=>{
 assert.equal(resolveMode('auto',3,390),'classic')
 assert.equal(resolveMode('auto',4,390),'compact')
 assert.equal(resolveMode('auto',6,950),'grid')
 assert.equal(resolveMode('auto',12,820),'compact')
 assert.equal(resolveMode('auto',13,785),'table')
 assert.equal(resolveMode('auto',25,390),'compact')
 assert.equal(resolveMode('classic',21,1100),'classic')
 assert.equal(resolveMode('invalid',1,390),'classic')
})
test('filters intersect, starred and abnormal priority are stable without mutating source order',()=>{
 const a=item('a',0),b=item('b',19,0),c=item('c',null)
 a.site.group='二区'
 c.site.starred=true
 const rows=[a,b,c]
 assert.deepEqual(ids(rows,{query:' 站点 b ',group:'一区'}),['b'])
 assert.deepEqual(ids(rows,{group:'一区',onlyStarred:true}),['c'])
 assert.deepEqual(ids(rows,{problems:true}),['b'])
 assert.deepEqual(ids(rows,{priority:true}),['b','c','a'])
 assert.deepEqual(ids(rows,{focus:'a'}),['a'])
 assert.deepEqual(rows.map(r=>r.site.id),['a','b','c'])
 c.site.authMode='admin';c.site.authenticated=false
 assert.equal(siteProblem(c),true)
})
test('sort missing numbers last, including old range counts during refresh',()=>{
 const a=item('a',0),b=item('b',22),c=item('c',null)
 a.frame.e429=20;a.frame.minutes=60
 const rows=[c,b,a]
 assert.deepEqual(ids(rows,{sort:'users'}),['a','b','c'])
 assert.deepEqual(ids(rows,{sort:'users',ascending:false}),['b','a','c'])
 assert.deepEqual(ids(rows,{sort:'e429',ascending:false}),['c','b','a'])
})
test('widget sums per-site minima, masks amounts, only combines matching history buckets',()=>{
 const a=item('a',21),b=item('b',12,6,10)
 b.history.splice(1,1)
 const combined=makeWidget([a,b],5,false)
 assert.deepEqual(combined.points,[2,33])
 assert.equal(combined.total,2)
 assert.equal(combined.need,4)
 assert.equal(combined.users,33)
 assert.equal(combined.today,null)
 assert.equal(combined.e429,2)
 assert.ok(!JSON.stringify(combined).includes('not-in-widget'))
 const single=makeWidget([a,b],5,true,'a')
 assert.equal(single.name,'站点 A')
 assert.equal(single.today,26.75)
 assert.equal(single.users,21)
 assert.equal(makeWidget([a,b],60,true).e429,null)
})
test('partial, signed-out and empty widget data do not turn missing values into zeros',()=>{
 const a=item('a',0),b=item('b',21)
 b.frame.authFailed=true
 const partial=makeWidget([a,b],5,true)
 assert.equal(partial.online,1)
 assert.equal(partial.total,2)
 assert.equal(partial.users,0)
 assert.equal(partial.need,0)
 assert.deepEqual(partial.points,[1,3,0])
 assert.equal(makeWidget([a,b],5,true,'b').users,null)
 assert.equal(makeWidget([a],5,true).users,0)
 assert.equal(makeWidget([],5,true).users,null)
})
test('only connected frames define the trend, timestamp and error-count window',()=>{
 const a=item('a',495,129),b=item('b',771,143),c=item('c',999,0)
 Object.assign(c.frame,{at:1000,authFailed:true,minutes:60})
 c.history=[]
 const group=makeWidget([a,b,c],5,true)
 assert.deepEqual([group.online,group.total,group.users,group.available,group.need,group.today],[2,3,1266,272,64,53.5])
 assert.deepEqual(group.points,[2,6,1266])
 assert.equal(group.at,600000)
 assert.equal(group.e429,2)
 b.frame.minutes=15
 assert.equal(makeWidget([a,b,c],5,true).e429,null)
 b.frame.users=null
 const partial=makeWidget([a,b,c],5,true)
 assert.equal(partial.online,2)
 assert.equal(partial.users,null)
 assert.equal(partial.need,null)
 assert.equal(partial.available,272)
 assert.deepEqual(partial.points,[])
 a.frame=null;b.frame={}
 const none=makeWidget([a,b,c],5,true)
 assert.equal(none.online,0);assert.equal(none.total,3)
 for(const key of ['at','users','need','rpm','tpm','e429','e529','available','today'])assert.equal(none[key],null)
 assert.deepEqual(none.points,[])
})

test('all, subset and independent widgets have the same per-code denominator as the feed',async()=>{
 const {totals}=await import('../src/ui/alert-feed.mjs')
 const {widgetFrames}=await import('../src/ui/layout.mjs')
 const a=item('a',1),b=item('b',2),c=item('c',3)
 a.frame.e529=null
 c.frame.authFailed=true
 const all=[a,b,c]
 const bundle=widgetFrames(all,[a,c],5,true)
 for(const [frame,rows] of [[bundle.snapshot,all],[bundle.combined,[a,c]],[bundle.sites[0],[a]],[bundle.sites[2],[c]]]){
  const t=totals(rows,5,true)
  assert.deepEqual(frame.coverage,t.coverage)
  assert.equal(frame.online,t.online)
  assert.equal(frame.e429,t.e429)
  assert.equal(frame.e529,t.e529)
 }
 assert.deepEqual(bundle.snapshot.coverage,[2,1])
 assert.equal(bundle.snapshot.e429,2)
 assert.equal(bundle.snapshot.e529,null)
 assert.equal(bundle.sites[1].e529,0)
})
