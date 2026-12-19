import test from 'node:test'
import assert from 'node:assert/strict'
import {createService} from '../src/core/service.mjs'
import {groupListPath,groupPricing,groupSummaryPath} from '../src/core/group-cost.mjs'
import {readOnlyRequest,rendererResult} from '../src/desktop/platform.cjs'
import {webService} from '../src/web/pwa.mjs'

const origin='https://monitor.invalid'
const site={name:'Example',url:origin,key:'adm_sc_fixture_only',interval:10}
const ok=data=>({status:200,data:{code:0,data}})
const catalogue=ok([
 {id:7,name:' One ',rate_multiplier:1.5,description:'hidden',accounts:[1,2]},
 {id:9,name:'Two'}, {id:11,name:'<unsafe>',rate_multiplier:0}
])
const expected=[
 {id:7,name:'One',rateMultiplier:1.5},{id:9,name:'Two',rateMultiplier:null},
 {id:11,name:'分组 #11',rateMultiplier:0}
]
const service=(request,authRequest)=>createService({load:async()=>null,save:async()=>{},request,authRequest})

test('groups is a fixed, on-demand GET; no arbitrary metadata crosses IPC',async()=>{
 const calls=[]
 const read=readOnlyRequest(async (url,options)=>{
  calls.push([url,options.method])
  return Response.json(catalogue.data)
 })
 const api=service(read)
 const [{id}]=await api('save',site)
 assert.equal(calls.length,0)
 const result=await api('groups',{id,url:'https://other.invalid',include_inactive:true,platform:'extra'})
 assert.deepEqual(result,expected)
 assert.deepEqual(rendererResult('groups',result.map(x=>({...x,secret:'private'}))),expected)
 for(const suffix of ['?include_inactive=true','#frag','/','?'])
  await assert.rejects(read(origin+groupListPath+suffix,site.key))
 await api('toggle',{id,enabled:false})
 await assert.rejects(api('groups',{id}),/暂停/)
 await assert.rejects(api('groups',{id:'missing'}),/不存在/)
 assert.deepEqual(calls,[['https://monitor.invalid/api/v1/admin/groups/all','GET']])
})

test('permission failure or malformed rows leave the existing rule intact',async()=>{
 let response
 const api=service(async()=>response)
 const [{id}]=await api('save',site)
 await api('setCostRule',{id,billingGroup:17,billingFactor:.22})
 for(const bad of [{status:403},{status:200,data:{code:403,message:'private'}}]){
  response=bad
  await assert.rejects(api('groups',{id}),/无权读取分组列表，已保留原配置。$/)
 }
 for(const bad of [null,{},[{id:-1}],[{id:1},{id:1}]]){
  response=ok(bad)
  await assert.rejects(api('groups',{id}),/列表暂不可用/)
 }
 const [after]=await api('list')
 assert.equal(after.billingGroup,17)
 assert.equal(after.billingFactor,.22)
})

test('group choices share an active admin read, never a draft or logged-out response',async()=>{
 const wait=Promise.withResolvers(),calls=[]
 const api=service(async (url,header)=>{calls.push([url,header]);return wait.promise},
  async()=>ok({access_token:'mock-access',token_type:'Bearer',expires_in:3600,user:{role:'admin',status:'active'}}))
 await api('login',{url:origin,email:'owner@example.invalid',password:'mock-only'})
 const [{id}]=await api('save',{url:origin,authMode:'admin',name:'Test'})
 const a=api('groups',{id}),b=api('groups',{id})
 await new Promise(resolve=>setImmediate(resolve))
 await api('logout',{id})
 wait.resolve(catalogue)
 await Promise.all([a,b].map(call=>assert.rejects(call,/站点状态已变更/)))
 await assert.rejects(api('groups',{id}),/授权已失效/)
 assert.deepEqual(calls,[[origin+groupListPath,{bearer:'mock-access'}]])
})

test('browser group picker uses its saved site and returns the same minimal choices',async t=>{
 const old=globalThis.window
 t.after(()=>{if(old===undefined)delete globalThis.window;else globalThis.window=old})
 const page=globalThis.window={origin:'https://web.invalid',location:new URL('https://web.invalid'),isSecureContext:true}
 page.top=page
 const seen=[]
 page.fetch=async (url,options)=>{seen.push([url,options.method,options.credentials]);return Response.json(catalogue.data)}
 const api=webService()
 const [{id}]=await api('save',site)
 assert.deepEqual(await api('groups',{id,url:'https://other.invalid'}),expected)
 assert.deepEqual(seen,[[origin+groupListPath,'GET','omit']])
})

const quote=()=>ok([{group_id:7,today_cost:10,total_cost:100}])
const base=Date.UTC(2026,11,19,2)
test('successful group reads follow the configured clock, not the arrival time; errors keep cooldown',async t=>{
 let now=base
 t.mock.method(Date,'now',()=>now)
 for(const interval of [10,15,30,60]){
  const s={...site,billingGroup:7,billingFactor:.5,interval}
  const cost=groupPricing()
  const calls=[]
  const read=async()=>{calls.push(now-base);now+=715;return calls.length===4?{status:403}:quote()}
  const run=(ms,manual=false)=>{
   now=base+ms
   return cost(s,s,read,{at:now,today:10,total:100,issues:[]},{manual})
  }
  const period=interval*1000
  await run(0)
  await run(period-1)
  const second=await run(period)
  assert.equal(second.billingAt,base+period+715)
  await run(period+3000,true)
  await run(period+6000,true)
  await run(period+9000,true)
  assert.deepEqual(calls,[0,period,period+3000,period+6000])
 }
})

test('a delayed 1h range cannot starve same-cycle billing or the next fast frame', {timeout:1500},async t=>{
 let now=base
 t.mock.method(Date,'now',()=>now)
 const range=Promise.withResolvers()
 let invoices=0
 const api=service(async raw=>{
  const url=new URL(raw)
  if(url.pathname===groupSummaryPath){invoices++;return quote()}
  if(url.pathname.endsWith('/stats'))return ok({today_actual_cost:10,total_actual_cost:100,rpm:1,tpm:2,today_tokens:3})
  if(url.pathname.endsWith('/user-concurrency'))return ok({enabled:true,user:{x:{current_in_use:4}}})
  if(url.pathname.endsWith('/account-availability'))return ok({enabled:true,account:{}})
  if(url.searchParams.get('time_range')==='1h')return range.promise
  return ok({request_count_sla:1,sla:1,upstream_429_count:0,upstream_529_count:0,ttft:{avg_ms:1}})
 })
 const [{id}]=await api('save',site)
 await api('setCostRule',{id,billingGroup:7,billingFactor:.5})
 const poll=()=>api('poll',{id,split:true,minutes:60})
 const first=await poll()
 assert.equal(first.users,4)
 const stale=api('supplements',{id,supplementId:first.supplementId})
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(invoices,1)
 now+=10000
 const next=await poll()
 assert.equal(next.today,5)
 assert.equal(next.total,50)
 assert.equal(next.billingAt,base)
 range.resolve(ok({upstream_429_count:20,upstream_529_count:1}))
 assert.equal(await stale,null)
 const final=await api('supplements',{id,supplementId:next.supplementId})
 assert.equal(final.e429,20)
 assert.equal(final.billingAt,now)
 assert.equal(invoices,2)
})
