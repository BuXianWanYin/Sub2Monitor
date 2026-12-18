import test from 'node:test'
import assert from 'node:assert/strict'
import {readBudget,requestFailure} from '../src/core/transport-budget.mjs'
import {groupSummaryPath} from '../src/core/group-cost.mjs'
import {webService} from '../src/web/pwa.mjs'
test('only the canonical HTTPS group rollup gets 30s; never change live and login budgets',()=>{
 const origin='https://demo.invalid',u=new URL(origin+groupSummaryPath)
 for(const normal of [8500,10000]){
  assert.equal(readBudget(u,normal),30000)
  for(const suffix of ['?x=1','#notice','/'])assert.equal(readBudget(new URL(u+suffix),normal),normal)
  assert.equal(readBudget(new URL(origin+'/api/v1/admin/dashboard/stats'),normal),normal)
  assert.equal(readBudget(u,normal,'POST'),normal)
 }
 for(const e of [{code:-1001},{name:'TimeoutError'},{code:'ETIMEDOUT'},{message:'java.net.SocketTimeoutException: synthetic'}]){
  const failure=requestFailure(e)
  assert.equal(failure.name,'TimeoutError')
  assert.doesNotMatch(failure.message,/synthetic/)
 }
 assert.notEqual(requestFailure({message:'invalid'}).name,'TimeoutError')
})
test('web group rollup uses the extended timer and recovers via the ordinary next poll',async t=>{
 const state=globalThis.window
 t.after(()=>{if(state===undefined)delete globalThis.window;else globalThis.window=state})
 const origin='https://dashboard.invalid'
 const page=globalThis.window={origin,isSecureContext:true,location:new URL(origin)}
 page.top=page
 const start=Date.UTC(2026,11,18,3)
 let now=start,n=0
 const budgets=[]
 t.mock.method(Date,'now',()=>now)
 const schedule=globalThis.setTimeout
 t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>{budgets.push(ms);return schedule(fn,ms,...args)})
 const ok=data=>Response.json({code:0,data})
 page.fetch=async url=>{
  if(url.endsWith(groupSummaryPath)){
   assert.equal(budgets.at(-1),30000)
   if(++n===2)throw new DOMException('synthetic','TimeoutError')
   return ok([{group_id:17,today_cost:80,total_cost:80},{group_id:2,today_cost:20,total_cost:1020}])
  }
  if(url.endsWith('/stats'))return ok({today_actual_cost:100,total_actual_cost:1100,rpm:1,tpm:2,today_tokens:3})
  if(url.endsWith('/user-concurrency'))return ok({enabled:true,user:{a:{current_in_use:1}}})
  if(url.endsWith('/account-availability'))return ok({enabled:true,account:{}})
  return ok({request_count_sla:1,sla:1,upstream_429_count:0,upstream_529_count:0,ttft:{avg_ms:1}})
 }
 const api=webService()
 const [{id}]=await api('save',{name:'A',url:'https://example.invalid',key:'adm_sc_key_fixture_only'})
 await api('setCostRule',{id,billingGroup:17,billingFactor:.22})
 const poll=()=>api('poll',{id,minutes:5})
 const first=await poll()
 assert.equal(first.today,37.6)
 assert.equal(first.total,1037.6)
 assert.ok(budgets.includes(10000))
 now+=61000
 const old=await poll()
 assert.equal(old.today,37.6);assert.equal(old.billingAt,start)
 assert.match(old.issues.join(''),/请求超时.*上次账单/)
 now+=10000
 const latest=await poll()
 assert.equal(latest.billingAt,now);assert.equal(n,3)
})
