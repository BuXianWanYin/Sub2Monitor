import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHomeSnapshot} from '../src/mobile/widget-snapshot.mjs'
import {makeWidgetAccess,refreshConfig} from '../src/mobile/widget-access.mjs'

const at=Date.now()
const id=n=>String(n).padStart(32,'0')
function sample(index){
 const users=[912,515,310,352,250][index],front=index<2
 return {
  site:{id:id(index),name:['S2','S4','P1','P2','P3'][index],enabled:true,interval:10,per:20},
  frame:{
   at,statsAt:at,minutes:5,users,rpm:users*2,tpm:users*4,tokens:users*8,available:[134,131,54,48,32][index],
   today:[20,80,1000,1000,1000][index],total:[500,700,1200,1200,1200][index],
   cpu:34,ram:42,sla:99.2,ttft:520,e429:1,e529:0
  },
  history:[{t:at-10000,v:users-4},{t:at,v:users}],
  role:front?'front':'pool',billable:front,own:index===1,
  parents:front?[]:index===3?[id(0),id(1)]:[id(0)],
  includeBilling:front,includeCapacity:index!==0,includeTraffic:front
 }
}
const roster=()=>[0,1,2,3,4].map(sample)
for(const exactSites of [false,true]){
 const target=exactSites?'Apple':'Android'
 test(target+' grouped: front-only traffic, shared capacity once, private pool amounts',()=>{
  const list=roster(),project=createHomeSnapshot({exactSites})
  const summary=project([...list,list[3]],5,true,at)
  assert.equal(summary.online,5);assert.equal(summary.total,5)
  assert.equal(summary.users,1427);assert.equal(summary.rpm,2854)
  assert.equal(summary.tpm,5708);assert.equal(summary.tokens,11416)
  assert.equal(summary.today,100);assert.equal(summary.lifetime,1200)
  assert.equal(summary.available,265);assert.equal(summary.need,46+26)
  assert.deepEqual(summary.sites.map(s=>s.need),[46,26,16,18,13])
  assert.deepEqual(summary.sites.map(s=>s.available),[134,131,54,48,32])
  assert.deepEqual(summary.points,[1419,1427])
  assert.equal(summary.sites.length,5)
  const p=summary.sites[3]
  assert.deepEqual(p.points,[348,352]);assert.equal(p.tokens,2816)
  assert.equal(p.users,352);assert.equal(p.rpm,704);assert.equal(p.ttft,520)
  assert.equal(p.today,null);assert.equal(p.lifetime,null)
  assert.equal(summary.sites[0].today,20);assert.equal(summary.sites[0].lifetime,500)
  const hidden=project(list,5,false,at)
  assert.equal(hidden.today,null);assert.equal(hidden.lifetime,null)
  assert(hidden.sites.every(s=>s.today===null&&s.lifetime===null))
  list[0].includeBilling=false
  const filtered=project(list,5,true,at)
  assert.equal(filtered.users,1427)
  assert.equal(filtered.today,80);assert.equal(filtered.lifetime,700)
  assert.equal(filtered.sites[0].today,null);assert.equal(filtered.sites[0].lifetime,null)
  list[0].site.per=30
  const resized=project(list,5,true,at)
  assert.equal(resized.need,31+26)
  assert.equal(resized.sites[0].need,31)
  assert.deepEqual(resized.points,summary.points)
 })
 test(target+' grouped: fresh backend alone must not masquerade as a front, or lose detail',()=>{
  const project=createHomeSnapshot({exactSites}),list=roster()
  list[0].frame=null
  list[1].frame.authFailed=true
  const output=project(list,5,true,at)
  assert.equal(output.at,at)
  assert.equal(output.users,null);assert.equal(output.rpm,null)
  assert.equal(output.need,null)
  assert.equal(output.today,null);assert.equal(output.lifetime,null)
  assert.equal(output.tokens,null);assert.deepEqual(output.points,[])
  assert.equal(output.sites.find(s=>s.id===id(3)).users,352)
  const poolsOnly=project(list.slice(2),5,true,at)
  assert.equal(poolsOnly.users,null)
  assert.deepEqual(poolsOnly.points,[])
  assert.equal(poolsOnly.available,134)
  assert.equal(poolsOnly.need,null)
  list[0]=sample(0)
  const one=project(list,5,true,at)
  assert.equal(one.users,912)
  assert.equal(one.need,46)
  assert.equal(one.tokens,7296)
  assert.deepEqual(one.points,[908,912])
  assert.equal(one.today,20)
  assert.equal(one.lifetime,500)
 })
}
test('Native refresh roster is an explicit projection; backend affiliations are filtered and de-duplicated',()=>{
 const sites=roster().map(({site,frame,history,...flags})=>({...site,...flags,url:'https://example.invalid',session:'do-not-copy'}))
 sites[3].parents.push(id(1),id(3),id(9),'do-not-copy')
 for(const android of [null,{minutes:5,codes:[429,529]}]){
  const config=refreshConfig([...sites,sites[3]],true,false,android)
  assert.equal(config.sites.length,5)
  assert.equal(config.sites[0].includeCapacity,false)
  assert.equal(config.sites[1].includeCapacity,true)
  assert.equal(config.sites[1].own,true)
  assert.equal(config.sites[2].includeBilling,false)
  assert.equal(config.sites[2].includeTraffic,false)
  assert.equal(config.sites[0].billable,true)
  assert.equal(config.sites[0].role,'front')
  assert.deepEqual(config.sites[3].parents,[id(0),id(1)])
  assert(!JSON.stringify(config).includes('do-not-copy'))
 }
 sites[0].enabled=false
 assert.deepEqual(refreshConfig(sites,true).sites.find(x=>x.id===id(3)).parents,[id(1)])
})
test('A grouping change syncs once without waiting for a new network sample',async()=>{
 const sent=[],sites=roster().map(({site,frame,history,...flags})=>({...site,...flags,url:'https://example.invalid'}))
 const plugin={syncRefreshSites:async cfg=>{sent.push(cfg);return {ids:[]}}}
 const access=makeWidgetAccess({nativeWidget:()=>({plugin}),roster:()=>sites,costs:()=>true,suspended:()=>false})
 await access.sync();await access.sync()
 sites[1].includeCapacity=sites[1].own=false
 await access.sync()
 assert.equal(sent.length,2)
 assert.equal(sent[1].sites[1].includeCapacity,false)
 sites[0].per=30
 await access.sync();await access.sync()
 assert.equal(sent.length,3)
 assert.equal(sent[2].sites[0].per,30)
})
