import test from 'node:test'
import assert from 'node:assert/strict'
import {groupPricing,groupSummaryPath} from '../src/core/group-cost.mjs'
import {rendererResult} from '../src/desktop/platform.cjs'

const site={url:'https://fixture.invalid',enabled:true,billingGroup:17,billingFactor:.22}
const ok=(today=200,other=50,past=100)=>({status:200,data:{code:0,data:[
 {group_id:17,today_cost:today,total_cost:today+past},
 {group_id:20,today_cost:other,total_cost:other+900},
]}})
function fixture(t,start='2026-12-18T21:00:00+08:00'){
 const base=Date.parse(start),calc=groupPricing(),identity={}
 let at=base
 t.mock.method(Date,'now',()=>at)
 const frame=(seconds,overrides={})=>{
  at=base+seconds*1000
  return {at,statsAt:at-5000,users:40,today:240,total:1240,issues:[],...overrides}
 }
 return {calc,identity,frame,base}
}

test('network or 503 retains only an entire same-day quote with explicit expiry and original timestamps',async t=>{
 const {base,calc,identity,frame}=fixture(t)
 let tries=0
 const read=async url=>{
  tries++
  assert.equal(url,site.url+groupSummaryPath)
  if(tries===1)return ok()
  if(tries===2)throw Object.assign(Error('do not echo'),{name:'TimeoutError'})
  if(tries===3)return {status:503,data:{message:'do not echo'}}
  return ok(300)
 }
 const first=await calc(identity,site,read,frame(0))
 assert.equal(first.today,94)
 assert.equal(first.total,1016)
 const later=sec=>frame(sec,{users:57,today:310,total:1310,issues:['other']})
 const dropped=await calc(identity,site,read,later(61))
 assert.equal(dropped.users,57)
 assert.equal(dropped.issues[0],'other')
 assert.match(dropped.issues[1],/超时.*上次账单 21:00:00.*21:02:00.*过期/)
 assert.equal(dropped.billingStatsAt,base-5000)
 assert.equal(dropped.statsAt,base+56000)
 assert.equal(dropped.billingAt,base)
 assert.equal(dropped.today,94)
 assert.equal(dropped.total,1016)
 assert.equal(dropped.rawToday,250)
 assert.equal(dropped.rawTotal,1250)
 const quick=calc.peek(identity,site,later(62))
 assert.equal(quick.billingAt,base)
 assert.match(quick.issues[1],/上次账单/)
 for(const sec of [63,67,70]){
  const cached=await calc(identity,site,read,later(sec),{manual:true})
  assert.equal(cached.today,94)
 }
 assert.equal(tries,2)
 const retry=await calc(identity,site,read,later(71))
 assert.match(retry.issues[1],/HTTP 503.*上次账单/)
 assert.doesNotMatch(JSON.stringify(rendererResult('supplements',retry)),/do not echo/)
 await calc(identity,site,read,later(90))
 assert.equal(tries,3)
 const recovered=await calc(identity,site,read,later(91))
 assert.equal(tries,4)
 assert.equal(recovered.billingAt,base+91000)
 assert.equal(recovered.today,116)
 assert.equal(recovered.total,1038)
 assert.deepEqual(recovered.issues,['other'])
 await calc(identity,site,read,later(150))
 assert.equal(tries,4)
})
test('retries via the poll clock coalesce and stop accelerating; cache expires even during cooldown',async t=>{
 const {calc,identity,frame}=fixture(t)
 const calls=[]
 const read=async()=>{
  calls.push(Date.now())
  if(calls.length===1)return ok()
  throw Error('private transport detail')
 }
 const poll=s=>calc(identity,site,read,frame(s))
 await poll(0)
 const first=await poll(60)
 assert.match(first.issues[0],/网络连接失败/)
 assert.doesNotMatch(first.issues[0],/private/)
 for(const s of [70,90])await Promise.all([poll(s),poll(s),poll(s)])
 assert.equal((await poll(119)).today,94)
 for(const quote of [calc.peek(identity,site,frame(120)),await poll(120),await poll(149)]){
  assert.equal(quote.today,null)
  assert.equal(quote.total,null)
  assert.equal(quote.billingAt,null)
  assert.equal(quote.groupToday,null)
  assert.equal(quote.rawTotal,null)
  assert.match(quote.issues[0],/过期/)
  assert.doesNotMatch(quote.issues[0],/上次账单/)
 }
 await poll(150)
 assert.deepEqual(calls.map(n=>(n-calls[0])/1000),[0,60,70,90,150])
})
test('forbidden, restricted, stale or invalid replies clear cached amounts, not only the warning',async t=>{
 const {calc,frame}=fixture(t)
 for(const [reply,pattern] of [
   [{status:403},/HTTP 403.*未授权/],[{status:401},/HTTP 401/],
   [{status:429},/HTTP 429/],[{status:423},/HTTP 423/],[{status:404},/HTTP 404/],
   [{status:200,data:{code:403,message:'forbidden text'}},/业务码 403/],
   [{status:200,data:null},/格式无效/],[ok(10),/口径不一致/],[ok(200,-10),/不完整/]
 ]){
  const identity={}
  let hits=0
  const read=async()=>++hits===1?ok():reply
  await calc(identity,site,read,frame(0))
  const failure=await calc(identity,site,read,frame(60))
  const quick=calc.peek(identity,site,frame(61))
  const manual=await calc(identity,site,read,frame(71),{manual:true})
  for(const view of [failure,quick,manual]){
   assert.equal(view.today,null)
   assert.equal(view.total,null)
   assert.equal(view.billingAt,null)
   assert.match(view.issues[0],pattern)
   assert.doesNotMatch(view.issues[0],/上次账单|forbidden text/)
  }
  assert.equal(hits,2)
 }
})
test('a stale quote cannot cross rule, origin, authorization or UTC+8 day boundaries',async t=>{
 const {calc,identity,frame}=fixture(t,'2026-12-18T23:58:30+08:00')
 const read=async()=>({status:502})
 await calc(identity,site,async()=>ok(),frame(0))
 const failure=await calc(identity,site,read,frame(60))
 assert.match(failure.issues[0],/24:00:00 过期/)
 assert.equal(calc.peek({},site,frame(61)).today,null)
 assert.equal(calc.peek(identity,{...site,billingFactor:.5},frame(61)).today,null)
 assert.equal(calc.peek(identity,{...site,url:'https://other.invalid'},frame(61)).today,null)
 assert.equal(calc.peek(identity,site,frame(97)).today,null)
 assert.equal((await calc(identity,site,read,frame(98))).today,null)
 await calc(identity,site,async()=>ok(200,50,300),frame(110))
 assert.equal(calc.peek(identity,site,frame(111)).today,94)
 assert.equal(calc.peek(identity,site,frame(111,{authFailed:true})).today,null)
 assert.equal(calc.peek(identity,site,frame(112)).today,null)
})
