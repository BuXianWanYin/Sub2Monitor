import test from 'node:test'
import assert from 'node:assert/strict'
import {summarySnapshot,summaryDelta,graphKey,graphReusable} from '../src/ui/render-cache.mjs'
import {summarize} from '../src/ui/stats.mjs'

const site={id:'a',enabled:true,interval:10,per:20}
const f={at:100,users:201,rpm:80,available:16,today:4,total:100,tpm:300,tokens:10000}
const before=[{site,frame:f}]
const after=delta=>[{site,frame:{...f,...delta}}]

test('only changed supplement amounts refresh, including missing and time-only bills',()=>{
 assert.deepEqual(summaryDelta(before,after({e429:12,ttft:70})),{stamp:false,totals:{}})
 assert.deepEqual(summaryDelta(before,after({rpm:0,tokens:125})),{stamp:false,totals:{rpm:0,tokens:125}})
 assert.deepEqual(summaryDelta(before,after({statsAt:99})),{stamp:true,totals:{}})
 assert.deepEqual(summaryDelta(before,after({today:null,total:123})),{stamp:true,totals:{today:null,total:123}})
})
test('different population, sample, connectivity or authentication requires full summary',()=>{
 for(const next of [[],[{site:{...site,per:5},frame:f}],after({at:200}),after({authFailed:true}),[{site,frame:{at:f.at}}]]){
  assert.equal(summaryDelta(before,next),null)
 }
})
test('partial totals track full precision and keep deficit operands paired',()=>{
 const sites=[site,{...site,id:'b',per:7}]
 const rows=new Map(sites.map(s=>[s.id,{frame:{...f}}]))
 let prev=summarySnapshot(sites,rows),total=summarize(sites,rows)
 for(const patch of [{today:4.891234},{available:2},{users:1},{available:null},{rpm:null},{users:null},{users:204,rpm:39}]){
  const r=rows.get('b')
  r.frame={...r.frame,...patch}
  const next=summarySnapshot(sites,rows)
  const {totals}=summaryDelta(prev,next)
  assert.equal('available' in totals,'need' in totals)
  Object.assign(total,totals)
  assert.deepEqual(total,summarize(sites,rows))
  prev=next
 }
})
test('same sample reuses geometry until time range, point, expiry, auth or layout changes',()=>{
 const row={history:[{t:1,v:1},{t:298000,v:201}],frame:f,xy:[{t:1}]}
 const key=graphKey(site,row,5,'prism',299000)
 const reuse=(t=300000,m=5,mode='prism')=>graphReusable(key,site,row,m,mode,t)
 row.frame={...f,tpm:900}
 assert.ok(reuse())
 assert.ok(!reuse(298900))
 assert.ok(!reuse(300001))
 assert.ok(!reuse(300000,60))
 assert.ok(!reuse(300000,5,'prism-compact'))
 row.frame={...f,authFailed:true}
 assert.ok(!reuse())
 row.frame=f
 row.history.shift();row.history.push({t:300000,v:201})
 assert.ok(!reuse())
})
test('moving right edge and pending state do not reuse stale geometry',()=>{
 const row={history:[{t:20000,v:201}],frame:f,xy:[{t:20000}]}
 const key=graphKey(site,row,5,'prism',20000)
 const reuse=t=>graphReusable(key,site,row,5,'prism',t)
 assert.ok(reuse(39000))
 assert.ok(!reuse(39001))
 row.frame={...f,users:null}
 assert.ok(!reuse(25000))
})
