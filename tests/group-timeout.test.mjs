import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as settle} from 'node:timers/promises'
import {readOnlyRequest,authRequest,rendererResult} from '../src/desktop/platform.cjs'
import {createService} from '../src/core/service.mjs'
import {groupSummaryPath} from '../src/core/group-cost.mjs'

const origin='https://fixture.invalid'
const site={url:origin,name:'Fixture',key:'adm_sc_offline_fixture'}
const success=data=>Response.json({code:0,data})
const quote=()=>success([{group_id:17,today_cost:80,total_cost:80},{group_id:2,today_cost:20,total_cost:1020}])
const base=Date.parse('2026-12-18T14:00:00+08:00')

test('only the canonical group GET has 30s, with unchanged normal and auth deadlines',async t=>{
 const deadlines=[]
 t.mock.method(AbortSignal,'timeout',ms=>{
  deadlines.push(ms)
  return new AbortController().signal
 })
 const fake=async()=>success({})
 const get=readOnlyRequest(fake)
 await get(origin+groupSummaryPath,site.key)
 await get(origin+'/api/v1/admin/dashboard/stats',site.key)
 await get(origin+'/api/v1/admin/ops/user-concurrency',site.key)
 await authRequest(fake)(origin+'/api/v1/auth/refresh',{refresh_token:'test.only'})
 await assert.rejects(get(origin+groupSummaryPath+'?page=1',site.key))
 assert.deepEqual(deadlines,[30000,10000,10000,10000])
})

test('response-body timeout is sanitized and different from ordinary fetch errors',async t=>{
 let controller
 t.mock.method(AbortSignal,'timeout',()=>{
  controller=new AbortController()
  return controller.signal
 })
 for(const fault of ['body','timeout','network']){
  const get=readOnlyRequest(async()=>{
   if(fault==='network')throw Error('private upstream detail')
   if(fault==='timeout')throw new DOMException('private before body','TimeoutError')
   return new Response(new ReadableStream({
    pull(){controller.abort();throw new DOMException('private body detail','AbortError')}
   }))
  })
  await assert.rejects(get(origin+groupSummaryPath,site.key),e=>{
   assert.equal(e.message,'Network request failed')
   assert.equal(e.name,fault==='network'?'Error':'TimeoutError')
   assert.equal(e.cause,undefined)
   assert.doesNotMatch(e.stack,/private|fixture\.invalid|adm_sc_/)
   return true
  })
 }
})

async function fixture(t,handle,counter){
 let elapsed=0
 const hits=[]
 t.mock.method(Date,'now',()=>base+elapsed*1000)
 const request=readOnlyRequest(async raw=>{
  const path=new URL(raw).pathname
  if(path===groupSummaryPath){hits.push(elapsed);return handle(hits.length)}
  if(path.endsWith('/upstream-errors'))return counter()
  if(path.endsWith('/user-concurrency'))return success({enabled:true,user:{x:{current_in_use:40+elapsed}}})
  if(path.endsWith('/account-availability'))return success({enabled:true,account:{x:{is_available:true}}})
  if(path.endsWith('/overview'))return success({request_count_sla:1,sla:1,upstream_429_count:0,upstream_529_count:0})
  if(path.endsWith('/stats'))return success({today_actual_cost:100,total_actual_cost:1100,today_tokens:800,rpm:100,tpm:1000})
  throw Error('unexpected offline request')
 })
 const api=createService({load:async()=>null,save:async()=>{},request})
 const [{id}]=await api('save',site)
 await api('setCostRule',{id,billingGroup:17,billingFactor:.22})
 return {
  hits,at:seconds=>{elapsed=seconds},
  poll:async(seconds,pair=[429,529])=>{
   elapsed=seconds
   const fast=await api('poll',{id,split:true,minutes:5,pair})
   assert.equal(fast.users,40+seconds)
   const result=api('supplements',{id,supplementId:fast.supplementId})
   await settle()
   return {fast,result}
  }
 }
}

test('a 24s group response crosses two live ticks without a duplicate request or replay',async t=>{
 const delayed=Promise.withResolvers()
 const f=await fixture(t,()=>delayed.promise)
 const a=await f.poll(0),b=await f.poll(10),c=await f.poll(20)
 f.at(24)
 delayed.resolve(quote())
 assert.equal(await a.result,null)
 assert.equal(await b.result,null)
 const last=await c.result
 assert.equal(last.users,60)
 assert.equal(last.today,37.6)
 assert.equal(last.total,1037.6)
 assert.equal(last.billingAt,base+24000)
 assert.deepEqual(f.hits,[0])
})

test('expired cached quote is withheld if another supplement finishes at its cutoff',async t=>{
 const delayed=Promise.withResolvers()
 const f=await fixture(t,n=>n===2?new Response(null,{status:503}):quote(),()=>delayed.promise)
 assert.equal((await (await f.poll(0)).result).today,37.6)
 const stale=await f.poll(115,[502,429])
 f.at(120)
 delayed.resolve(success({total:0,items:[]}))
 const late=rendererResult('supplements',await stale.result)
 assert.equal(late.today,null)
 assert.equal(late.total,null)
 assert.equal(late.groupToday,undefined)
 assert.equal(late.billingAt,undefined)
 assert.equal(late.tokens,800)
 assert.match(late.issues.join(),/503.*过期/)
 assert.doesNotMatch(late.issues.join(),/显示上次账单/)
 assert.equal((await (await f.poll(125)).result).today,37.6)
 assert.deepEqual(f.hits,[0,115,125])
})

test('missing group permission never serves cached amounts and respects the full cooldown',async t=>{
 const f=await fixture(t,n=>n===2?new Response(new ReadableStream({
  cancel(){throw Error('discarded body')}
 }),{status:403}):quote())
 await (await f.poll(0)).result
 assert.equal((await (await f.poll(60)).result).today,null)
 const mid=await f.poll(70)
 assert.equal(mid.fast.today,null)
 assert.match((await mid.result).issues.join(),/403/)
 assert.equal((await (await f.poll(120)).result).today,37.6)
 assert.deepEqual(f.hits,[0,60,120])
})
