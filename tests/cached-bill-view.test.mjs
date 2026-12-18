import test from 'node:test'
import assert from 'node:assert/strict'
import {cachedBill,expireGroupBill,groupNotice,summaryDelta} from '../src/ui/render-cache.mjs'

const t=1797520000000
const current={billingAt:t,groupToday:20,groupTotal:30,rawToday:100,rawTotal:900,today:84.4,total:876.6,
  users:44,rpm:120,tokens:555,minutes:5,at:t+90000,billingStatsAt:t-35000,statsAt:t+50000,issues:[]}
const warning='分组消费汇总：请求超时。显示上次账单 15:06:40，15:08:40 过期（北京时间）。'
const cached={...current,issues:['指标未提供',warning]}
test('a failure or recovery must update the footer even if the monetary values and timestamps are unchanged',()=>{
 const site={enabled:true}
 const snap=frame=>[{site,frame}]
 assert.ok(cachedBill(cached))
 assert.equal(groupNotice(cached),warning)
 assert.equal(cachedBill(current),false)
 assert.deepEqual(summaryDelta(snap(current),snap(cached)),{stamp:true,totals:{}})
 assert.deepEqual(summaryDelta(snap(cached),snap(current)),{stamp:true,totals:{}})
 assert.deepEqual(summaryDelta(snap(cached),snap({...cached,issues:[warning]})),{stamp:false,totals:{}})
})
test('render expiry uses the original group fetch, not the real-time measurements or TTL of another station',()=>{
 assert.equal(expireGroupBill(cached,t+119999),cached)
 for(const dt of [-1,120000,130000]){
  const expired=expireGroupBill(cached,t+dt)
  for(const key of ['today','total','rawToday','rawTotal','billingAt','billingStatsAt','groupToday','groupTotal'])assert.equal(expired[key],null)
  for(const key of ['tokens','users','rpm','at','statsAt'])assert.equal(expired[key],cached[key])
  assert.ok(expired.issues.includes('指标未提供'))
  assert.match(groupNotice(expired),/过期/)
  assert.ok(!cachedBill(expired))
  assert.equal(expireGroupBill(expired,t+dt+10),expired)
 }
 const unpriced={billingAt:t,today:1,total:10,issues:[]}
 assert.equal(expireGroupBill(unpriced,t+180000),unpriced)
 assert.equal(cached.today,current.today)
})
