import test from 'node:test'
import assert from 'node:assert/strict'
import {errorSummary,filteredRows,merge,createFeed} from '../src/ui/alert-feed.mjs'
import {setChoices,projectErrors,slots,choices} from '../src/ui/error-options.mjs'
import {topology,preset} from '../src/ui/pool-groups.mjs'
import {widgetFrames} from '../src/ui/layout.mjs'

const ids=['S2','S4','P1','P2','P3']
function data(t){
 const previous=choices
 t.after(()=>setChoices(previous))
 setChoices({pair:[429,529,502,503]})
 const sites=ids.map(id=>({id,name:id,enabled:true,per:20,interval:10}))
 const map=topology(sites)
 preset(sites,map); map.get('S2').own=true
 const rows=sites.map((site,i)=>{
  const feed=createFeed()
  merge(feed,[{id:'same-id',code:502,at:1000}],1000)
  const counts={429:2+i,529:i,502:[221,6,8,2,5][i],503:[116,0,5,4,3][i]}
  return {site,feed,frame:projectErrors({at:1000,minutes:5,users:10,available:7,counts}),...map.get(site.id),history:[]}
 })
 return {rows,map}
}
const numbers=s=>slots.map(k=>s['e'+k])
test('aggregate only the front API counters, not the individual pool events',t=>{
 const {rows,map}=data(t)
 const a=errorSummary(rows,5,map)
 assert.deepEqual(numbers(a),[5,1,227,116])
 assert.equal(a.online,2);assert.deepEqual(a.coverage,[2,2,2,2])
 assert.equal(filteredRows(rows,'','all',1000).length,5)
 assert.deepEqual(numbers(errorSummary(rows,5,map,'P1')),[4,2,8,5])
 const group=rows.filter(r=>r.site.id!=='S4')
 assert.deepEqual(numbers(errorSummary(group,5,map)),[2,0,221,116])
 assert.equal(filteredRows(group,'','all',1000).length,4)
 const frames=widgetFrames(rows,group,5,false)
 assert.deepEqual(numbers(frames.snapshot),numbers(a))
 assert.deepEqual(numbers(frames.combined),[2,0,221,116])
 assert.deepEqual(numbers(frames.sites[2]),[4,2,8,5])
})
test('fold, own, billing and shared membership are not error sources',t=>{
 const {rows,map}=data(t)
 map.get('P1').parents.push('S4')
 Object.assign(map.get('S2'),{bill:false,own:false,open:true})
 rows[3].frame=null
 assert.deepEqual(numbers(errorSummary([...rows,rows[0],rows[2]],5,map)),[5,1,227,116])
 assert.deepEqual(numbers(errorSummary(rows,15,map)),[null,null,null,null])
 rows[0].frame.ex2=null
 assert.deepEqual(numbers(errorSummary(rows,5,map)),[5,1,null,116])
 assert.deepEqual(errorSummary(rows,5,map).coverage,[2,2,1,2])
})
test('no fall-through to pools when a front is offline or paused',t=>{
 const {rows,map}=data(t)
 rows[1].site.enabled=false
 assert.deepEqual(numbers(errorSummary(rows,5,map)),[2,0,221,116])
 rows[0].frame.authFailed=true
 assert.deepEqual(numbers(errorSummary(rows,5,map)),[null,null,null,null])
 assert.equal(errorSummary(rows,5,map).online,0)
 assert.equal(errorSummary(rows,5,map,'P2').ex2,2)
 assert.equal(filteredRows(rows,'P2','502',1000).length,1)
})
test('ungrouped setup still includes each enabled station and follows configured order',t=>{
 const {rows}=data(t)
 const all=new Map()
 assert.equal(errorSummary(rows,5,all).ex2,242)
 setChoices({pair:[503,502,529,429]})
 rows.forEach(r=>{r.frame=projectErrors(r.frame)})
 assert.deepEqual(numbers(errorSummary(rows,5,all)),[128,242,10,20])
})
