import test from 'node:test'
import assert from 'node:assert/strict'
import {createService} from '../src/core/service.mjs'
import {rendererResult} from '../src/desktop/platform.cjs'

const ok=data=>({status:200,data:{code:0,data}})
const response={today_actual_cost:51,total_actual_cost:501,rpm:321,tpm:1234,today_tokens:45}
const group=ok([{group_id:20,today_cost:30,total_cost:50},{group_id:30,today_cost:25,total_cost:60}])
const entry={name:'A',key:'adm_sc_demo_only_135',url:'https://app.invalid'}
const rejected={status:429,data:null}
function deferred(){
 let resolve
 const promise=new Promise(done=>{resolve=done})
 return {promise,resolve}
}
async function fixture({stats,summary,counter,priced=false}={}){
 const hits={dashboard:0,groups:0,extra:0}
 const api=createService({
  load:async()=>null,save:async()=>{},
  request:async raw=>{
   const url=new URL(raw)
   if(url.pathname.endsWith('/user-concurrency'))return ok({enabled:true,user:{x:{current_in_use:42}}})
   if(url.pathname.endsWith('/account-availability'))return ok({enabled:true,account:{x:{is_available:true}}})
   if(url.pathname.endsWith('/overview'))return ok({request_count_sla:10,sla:1,upstream_429_count:1,upstream_529_count:3})
   if(url.pathname.endsWith('/stats')){hits.dashboard++;return stats?stats():ok(response)}
   if(url.pathname.endsWith('/usage-summary')){hits.groups++;return summary?summary():group}
   if(url.pathname.endsWith('/upstream-errors')){
    hits.extra++
    const code=+url.searchParams.get('status_codes')
    return counter?counter(code,hits.extra):ok({total:20,items:[{status_code:code}]})
   }
   throw Error('Unexpected URL')
  }
 })
 const [site]=await api('save',entry)
 if(priced)await api('setCostRule',{id:site.id,billingGroup:20,billingFactor:.22})
 const poll=(input={})=>api('poll',{id:site.id,split:true,...input})
 const complete=first=>api('supplements',{id:site.id,supplementId:first.supplementId})
 return {site,api,poll,complete,hits}
}

test('manual 502 and 503 skip only successful cached reads; throttled code does not retry',async()=>{
 const {hits,poll,complete}=await fixture({counter:(code,n)=>code===503?rejected:ok({total:n,items:[{status_code:code}]})})
 const pair=[502,503]
 const first=await complete(await poll({pair}))
 assert.equal(first.extraCounts[502],1)
 assert.equal(first.extraCounts[503],null)
 assert.ok(first.extraAt[502]>0)
 const automatic=await complete(await poll({pair}))
 assert.equal(hits.extra,2)
 assert.deepEqual(automatic.extraCounts,first.extraCounts)
 const manual=await complete(await poll({pair,manual:true}))
 assert.equal(hits.extra,3)
 assert.equal(manual.extraCounts[502],3)
 assert.equal(manual.extraCounts[503],null)
 const dto=rendererResult('supplements',manual)
 assert.equal(dto.extraCounts[503],undefined)
 assert.equal(dto.extraAt[502],manual.extraAt[502])
})

test('split poll does not block on dashboard, group or errors, including when a subsequent poll overlaps', {timeout:1500},async()=>{
 const bill=deferred(),price=deferred(),errors=deferred()
 const {api,poll,complete,hits}=await fixture({priced:true,stats:()=>bill.promise,summary:()=>price.promise,counter:()=>errors.promise})
 const args={minutes:15,pair:[502,429]}
 const fast=await poll(args)
 assert.equal(fast.users,42)
 assert.equal(fast.available,1)
 assert.equal(fast.today,null)
 assert.equal(fast.total,null)
 assert.equal(fast.minutes,15)
 assert.ok(fast.supplementId>0)
 const late=complete(fast)
 assert.equal((await api('list')).length,1)
 const next=await poll(args)
 assert.ok(next.supplementId!==fast.supplementId)
 assert.equal(hits.dashboard,1)
 assert.equal(hits.extra,1)
 bill.resolve(ok(response))
 await new Promise(r=>setImmediate(r))
 assert.equal(hits.groups,1)
 assert.equal(next.today,null)
 const final=complete(next)
 price.resolve(group)
 errors.resolve(ok({total:8,items:[{status_code:502}]}))
 assert.equal(await late,null)
 const second=await final
 assert.equal(second.at,next.at)
 assert.equal(second.extraCounts[502],8)
 assert.equal(second.minutes,15)
 assert.equal(second.today,31.6)
 assert.equal(second.total,466)
 assert.equal(second.rawToday,55)
 assert.notEqual(second.today,response.today_actual_cost)
 const immediate=await poll(args)
 assert.equal(immediate.today,second.today)
 assert.equal(immediate.extraCounts[502],8)
 assert.equal((await complete(immediate)).billingAt,second.billingAt)
 assert.equal(hits.groups,1)
})

test('split delivery is dropped after site changes and missing ids cannot read another result',async()=>{
 const bill=deferred()
 const {site,api,poll,complete}=await fixture({stats:()=>bill.promise})
 const fast=await poll()
 const late=complete(fast)
 assert.equal(await api('supplements',{id:site.id,supplementId:0}),null)
 assert.equal(await api('supplements',{id:'missing',supplementId:fast.supplementId}),null)
 await api('remove',{id:site.id})
 bill.resolve(ok(response))
 assert.equal(await late,null)
 assert.equal(await complete(fast),null)
})

test('old-day dashboard is withheld for ordinary and adjusted accounts, including a response crossing midnight',async()=>{
 const old=Date.UTC(2026,11,18,15,59,58)
 const initial=Date.now
 let now=old
 Date.now=()=>now
 try{
  for(const priced of [true,false]){
   now=old
   const {poll,complete}=await fixture({priced,stats:()=>ok({...response,stats_updated_at:new Date(old).toISOString()})})
   const first=await poll()
   const snapshot=await complete(first)
   assert.equal(snapshot.statsAt,old)
   assert.ok(snapshot.billingAt)
   if(priced)assert.equal(rendererResult('supplements',snapshot).billingStatsAt,old)
   now+=5000
   const next=await poll()
   for(const r of [next,await complete(next)]){
    assert.equal(r.today,null)
    assert.equal(r.total,null)
    assert.equal(r.tokens,null)
    assert.equal(r.users,42)
   }
  }
  const fallback=await fixture()
  const result=await fallback.complete(await fallback.poll())
  assert.equal(result.statsAt,null)
  assert.equal(result.billingAt,now)
  const bill=deferred()
  now=old
  const slow=await fixture({stats:()=>bill.promise})
  const first=await slow.poll()
  now+=5000
  bill.resolve(ok(response))
  assert.equal((await slow.complete(first)).today,null)
 }finally{Date.now=initial}
})

test('desktop narrow transport: only numeric timestamps, codes and poll delivery ids',()=>{
 const sample={supplementId:3,extraAt:{502:55,503:60,junk:4},billingAt:50,billingStatsAt:40,unknown:'private'}
 const dto=rendererResult('poll',sample)
 assert.equal(dto.supplementId,3)
 assert.deepEqual(dto.extraAt,{502:55,503:60})
 assert.equal(dto.billingAt,50)
 assert.equal(dto.billingStatsAt,40)
 assert.equal(rendererResult('supplements',dto).supplementId,undefined)
 assert.equal(rendererResult('supplements',null),null)
 assert.equal(rendererResult('poll',{supplementId:'unknown'}).supplementId,undefined)
 assert.equal(dto.unknown,undefined)
})

