import test from 'node:test'
import assert from 'node:assert/strict'
import {createService} from '../src/core/service.mjs'
import {groupAmounts,groupPricing,adjustCosts,groupSummaryPath,validRate} from '../src/core/group-cost.mjs'
import {readOnlyRequest,rendererResult} from '../src/desktop/platform.cjs'
import {summarize} from '../src/ui/stats.mjs'
import {makeWidget} from '../src/ui/layout.mjs'
const ok=data=>({status:200,data:{code:0,data}})
const site={billingGroup:17,billingFactor:.22,url:'https://example.invalid',enabled:true,per:20}
const reply=ok([{group_id:17,today_cost:2168.79,total_cost:5040.36},{group_id:15,today_cost:331.21,total_cost:500}])
const frame={today:2500,total:10500,users:50,at:Date.now(),issues:[]}
const rounded=n=>+n.toFixed(2)
test('subtract selected group actual once; leave other groups unchanged',()=>{
 const amounts=groupAmounts(reply,17)
 const f=adjustCosts(frame,amounts,.22)
 assert.equal(rounded(f.today),808.34)
 assert.equal(rounded(f.total),6568.52)
 assert.equal(rounded(f.groupToday*.22),477.13)
 assert.equal(f.rawToday,2500)
 assert.equal(f.rawTotal,10500)
 assert.equal(frame.today,2500)
 assert.equal(rounded(adjustCosts(frame,amounts,1).today),2500)
})
test('wrong group, duplicate, unavailable, conflicting snapshot or bad factor => not guessed',()=>{
 for(const g of [0,-1,1.2,'17'])assert(!validRate(g,.22))
 for(const r of [0,-1,2,NaN,'0.22'])assert(!validRate(17,r))
 for(const r of [null,{status:403},ok([]),ok([reply.data.data[0],reply.data.data[0]]),ok([{group_id:17,today_cost:null,total_cost:45}])])assert.equal(groupAmounts(r,17),null)
 assert.equal(groupAmounts(reply,23),null)
 assert.equal(adjustCosts(frame,{today:2600,total:4000},.22),null)
})
test('one authorized group summary per concurrent batch; no extra GET for any other site',async()=>{
 let count=0
 const read=async url=>{assert.equal(url,site.url+groupSummaryPath);count++;return reply}
 const calculate=groupPricing()
 const [a,b]=await Promise.all([calculate(site,site,read,frame),calculate(site,site,read,frame)])
 assert.equal(count,1);assert.deepEqual(a,b)
 const c=await calculate(site,{url:site.url},read,frame)
 assert.equal(c,frame);assert.equal(count,1)
 const d=await calculate({},site,async()=>({status:403}),frame)
 assert.equal(d.today,null);assert.equal(d.total,null);assert.equal(d.users,50)
 assert.match(d.issues[0],/未授权/)
})
test('client: rule is scoped to saved ID and origin, survives relaunch, applies to widget and summary, clear restores',async()=>{
 let saved=null,requests=0
 const start=()=>createService({load:async()=>structuredClone(saved),save:async v=>{saved=structuredClone(v)},request:async url=>{
   if(url.endsWith(groupSummaryPath)){requests++;assert.equal(url,'https://second.invalid'+groupSummaryPath);return reply}
   return ok({enabled:true,user:{},account:{},today_actual_cost:2500,total_actual_cost:10500,rpm:0,tpm:0,today_tokens:0,upstream_429_count:0,upstream_529_count:0})
 }})
 const api=start()
 const first={name:'A',url:'https://first.invalid',key:'adm_sc_example_fixture'}
 const [x]=await api('save',first)
 const [,y]=await api('save',{...first,name:'B',url:'https://second.invalid'})
 await assert.rejects(api('setCostRule',{id:y.id,billingGroup:0,billingFactor:1}))
 await api('setCostRule',{id:y.id,billingGroup:17,billingFactor:.22})
 await api('save',{id:y.id,name:'B2'})
 const restart=start()
 const sites=rendererResult('list',await restart('list'))
 assert.equal(sites[1].billingFactor,.22);assert.equal(sites[0].billingGroup,undefined)
 const frames=await Promise.all(sites.map(async s=>rendererResult('poll',await restart('poll',{id:s.id}))))
 assert.equal(requests,1)
 assert.equal(frames[0].today,2500);assert.equal(rounded(frames[1].today),808.34)
 const entries=sites.map((site,i)=>({site,frame:frames[i]}))
 const sums=summarize(sites,new Map(entries.map(r=>[r.site.id,r])))
 assert.equal(rounded(sums.today),3308.34);assert.equal(rounded(sums.total),17068.52)
 assert.equal(makeWidget(entries,5,true).today,sums.today)
 assert.equal(makeWidget(entries,5,false).today,null)
 await restart('setCostRule',{id:y.id,clear:true})
 assert.equal((await restart('poll',y)).today,2500)
 await restart('setCostRule',{id:y.id,billingGroup:17,billingFactor:.22})
 const result=await restart('save',{id:y.id,url:'https://third.invalid',key:'adm_sc_other_fixture'})
 assert.equal(result[1].billingFactor,undefined);assert.equal(result[0].id,x.id)
})
test('only fixed group summary GET accepted, no raw metadata over IPC', async()=>{
 const read=readOnlyRequest(async (u,o)=>{assert.equal(o.method,'GET');return Response.json(reply.data)})
 const valid=site.url+groupSummaryPath
 await read(valid,'adm_sc_example_fixture')
 for (const u of [valid+'?id=1',valid+'/1',valid.replace('https','http')])await assert.rejects(read(u,'adm_sc_example_fixture'))
 assert(!('groupName' in rendererResult('poll',{groupName:'private',groupToday:12})))
})

test('single group batch: live group surpasses cached dashboard; closed days include the historical discount once',async()=>{
 const now=Date.now()
 const read=async()=>ok([{group_id:17,today_cost:400,total_cost:500},
  {group_id:0,today_cost:'30',total_cost:500},{group_id:'25',today_cost:'10.25',total_cost:20}])
 const f=await groupPricing()(site,site,read,{today:320,total:1320,at:now,statsAt:now,issues:[]})
 assert.equal(f.rawToday,440.25);assert.equal(f.rawTotal,1440.25)
 assert.equal(f.today,128.25);assert.equal(f.total,1050.25)
 assert.equal(f.billingStatsAt,now);assert.ok(f.billingAt>=now)
})
test('a lower, incomplete or malformed group rollup never masquerades as the station total',async()=>{
 const [group,rest]=reply.data.data
 for(const data of [[group],[group,{...rest,today_cost:-1}],[group,rest,{...rest,group_id:'15'}],
   [group,{...rest,total_cost:0}],{groups:[group,rest],total:3},
   [{...group,total_cost:15000},rest]]){
  const f=await groupPricing()(site,site,async()=>ok(data),frame)
  assert.equal(f.today,null);assert.equal(f.total,null)
  assert(!f.billingAt);assert.ok(f.issues.length)
 }
 const calculator=groupPricing()
 const first=await calculator(site,site,async()=>reply,frame)
 assert.equal(first.rawToday,2500)
 const missing=await calculator(site,site,async()=>ok([{...group,today_cost:2600}]),frame,{manual:true})
 assert.equal(missing.today,null)
})
test('old dashboard and an in-flight response crossing UTC+8 midnight cannot overwrite a fresh day',async t=>{
 const midnight=Date.parse('2026-04-06T00:00:00+08:00')
 let now=midnight-1000,calls=0
 t.mock.method(Date,'now',()=>now)
 const calc=groupPricing()
 let finish
 const old={...frame,at:now,statsAt:now}
 const late=calc(site,site,()=>new Promise(resolve=>{finish=resolve}),old)
 now=midnight+1000
 const daily={...frame,today:10,total:10510,statsAt:now,at:now}
 const read=async()=>{calls++;return ok([{group_id:17,today_cost:10,total_cost:2010}])}
 const stale=await calc(site,site,read,{...old,at:now})
 assert.equal(stale.today,null);assert.equal(calls,0)
 assert.equal(calc.peek(site,site,daily).today,null)
 const fresh=await calc(site,site,read,daily)
 assert.equal(fresh.today,2.2);assert.equal(fresh.total,8942.2)
 finish(reply)
 assert.equal((await late).today,null)
 assert.equal(calc.peek(site,site,daily).total,fresh.total)
 assert.equal(calls,1)
})
test('cache preserves the original timestamps, isolates a new rule, and refuses stale or failed snapshots',async t=>{
 let now=Date.parse('2026-04-06T10:00:00+08:00'),calls=0
 t.mock.method(Date,'now',()=>now)
 const calc=groupPricing()
 const f=()=>({...frame,at:now,statsAt:now-17000})
 const read=async()=>{calls++;return reply}
 const first=await calc(site,site,read,f())
 now+=30000
 const still=await calc(site,site,read,f())
 assert.equal(first.billingAt,still.billingAt);assert.equal(first.billingStatsAt,still.billingStatsAt)
 assert.notEqual(first.statsAt,still.statsAt)
 assert.equal(calc.peek(site,{...site,billingFactor:.8},f()).today,null)
 now+=91000
 assert.equal(calc.peek(site,site,f()).today,null)
 const fail=async()=>{calls++;return {status:403}}
 assert.equal((await calc(site,site,fail,f())).today,null)
 assert.equal((await calc(site,site,read,f(),{manual:true})).today,null)
 assert.equal(calls,2)
})

test('a pre-midnight group cache cannot be applied to a new dashboard day',async t=>{
 const midnight=Date.parse('2026-04-06T00:00:00+08:00')
 let now=midnight-5000
 t.mock.method(Date,'now',()=>now)
 const calc=groupPricing()
 const live=()=>({at:now,statsAt:now,today:300,total:1200,issues:[]})
 const read=async()=>ok([{group_id:17,today_cost:300,total_cost:1000}])
 const last=await calc(site,site,read,live())
 assert.equal(last.today,66)
 now=midnight+1000
 const fresh=()=>({...live(),today:10,total:1210})
 const stale=await calc(site,site,read,fresh())
 assert.equal(stale.today,null);assert.match(stale.issues[0],/跨日/)
 now+=61000
 const next=await calc(site,site,async()=>ok([{group_id:17,today_cost:10,total_cost:1010}]),fresh())
 assert.equal(next.today,2.2)
 assert.equal(next.total,422.2)
 const late=await calc(site,site,read,{...fresh(),at:now-2000},{manual:true})
 assert.equal(late.today,next.today)
})
