import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {allowed,allowedCode,limitOf,slotsFor} from '../src/core/codes.mjs'
import {createHomeSnapshot,trend} from '../src/mobile/widget-snapshot.mjs'
import {setChoices,projectErrors} from '../src/ui/error-options.mjs'

const at=Date.now()
const project=createHomeSnapshot()
const read=f=>readFile(new URL('../'+f,import.meta.url),'utf8')
const code=(await read('src/mobile/android-widget.mjs')).replace(/^import .*$/gm,'').replaceAll('export function ','function ').replace('export async function','async function')
function native(platform){
 const writes=[]
 const send=runInNewContext(code+'\nsyncHomeWidget',{
  allowed,allowedCode,limitOf,slotsFor,Date:{now:()=>at},
  Capacitor:{getPlatform:()=>platform,isNativePlatform:()=>true,isPluginAvailable:n=>n==='Sub2HomeWidget'},
  registerPlugin:()=>({publish:async data=>writes.push(JSON.parse(JSON.stringify(data)))})
 })
 return {writes,send}
}
function station(n,options={}){
 const site={id:n.toString(16).padStart(32,'0'),name:'S'+n,color:'#00b978',enabled:true,interval:10,per:20,
  authMode:'admin',authenticated:true,url:'https://private.invalid',group:'secret-group',key:'not-for-widget'}
 const frame=projectErrors({at,statsAt:at,minutes:5,users:n,available:n+2,rpm:3600.4,tpm:8888,tokens:9,today:7.11,
  cpu:56,ram:80,sla:98.32,ttft:611,counts:{429:1,529:0,502:3,503:0},issues:[],accountName:'admin@private.invalid',...options})
 return {site,frame,history:[{t:at-20000,v:n+2},{t:at-10000,v:n+1},{t:at,v:n}]}
}

test('Native widgets share the same bounded, credential-free DTO, including zero, trend and four-code ordering',async t=>{
 setChoices({pair:[503,429,502,529]});t.after(()=>setChoices({}))
 const list=[station(20),station(21),station(3,{at:at-181000})]
 const sample=project(list,5,true,at)
 assert.equal(sample.online,2);assert.equal(sample.total,3);assert.equal(sample.need,3)
 for(const platform of ['ios','android']){
  const {send,writes}=native(platform)
  await send(sample);await send(sample);assert.equal(writes.length,1)
  const packet=writes[0]
  assert.deepEqual(packet.points,[45,43,41]);assert.equal(packet.today,14.22)
  assert.equal(packet.tokens,18);assert.equal(packet.sites[0].rpm,3600)
  assert.deepEqual(packet.sites[1].points,[23,22,21]);assert.equal(packet.sites[2].online,0)
  assert.equal(packet.sites[2].at,null);assert.deepEqual(packet.sites[2].points,[])
  assert.equal(packet.sites[2].today,null);assert.equal(packet.sites[0].sla,98.32)
  assert.deepEqual(packet.codes,[503,429,502,529]);assert.deepEqual(packet.values,[0,2,6,0])
  for(const k of ['name','url','id','color'])assert(!(k in packet))
  assert.doesNotMatch(JSON.stringify(packet),/private|secret-group|not-for-widget|accountName|authMode|bearer|session/)
  await send(project(list,5,false,at))
  assert.equal(writes[1].today,null);assert(writes[1].sites.every(s=>s.today===null))
  await send(project([],5,false,at));assert.deepEqual(writes[2],{})
 }
})
test('both native bridges preserve front-only totals and independent pool counters',async()=>{
 for(const platform of ['ios','android']){
  const {send,writes}=native(platform)
  const front={...station(1),role:'front',includeTraffic:true}
  const pool={...station(2),role:'pool',includeTraffic:false}
  pool.frame.e429=77
  await send(project([front,pool],5,true,at))
  const p=writes[0]
  assert.deepEqual([p.online,p.errorOnline,p.coverage,p.values],[2,1,[1,1],[1,0]])
  assert.equal(p.sites[1].e429,77)
  front.frame.authFailed=true
  await send(project([front,pool],5,true,at))
  const q=writes[1]
  assert.deepEqual([q.online,q.errorOnline,q.coverage,q.values],[1,0,[0,0],[null,null]])
  assert.equal(q.sites[0].e429,77)
 }
})

test('Auth loss, pauses, old samples and sensitive site aliases fail closed',async()=>{
 const list=[station(1),station(2),station(3,{authFailed:true}),station(4,{at:at+6000})]
 list[0].site.name='ops@example.invalid'
 list[1].site.enabled=false
 const {send,writes}=native('ios')
 await send(project(list,5,true,at))
 assert.equal(writes[0].users,1);assert.equal(writes[0].sites[0].name,'站点 1')
 assert.equal(writes[0].sites.length,2);assert.equal(writes[0].sites[1].users,null)
 list[0].site.authenticated=false
 await send(project(list,5,true,at));assert.deepEqual(writes.at(-1),{})
})
test('Historical trend compression keeps endpoints, highs and lows without fabricating missing samples',()=>{
 const values=Array.from({length:361},(_,i)=>i+8)
 values[34]=0;values[288]=9900
 const points=trend(values)
 assert.equal(points.length,72);assert.equal(points[0],8);assert.equal(points.at(-1),368)
 assert(points.includes(9900)&&points.includes(0))
 for(const seq of [[],[0],[0,2,0]])assert.deepEqual(trend(seq),seq)
 assert.deepEqual(trend([5,null,4]),[])
})
test('Picker cap does not truncate totals; cached, partial and old bills are never published as fresh',()=>{
 const list=Array.from({length:68},(_,i)=>station(i+1))
 const p=project(list,5,true,at)
 assert.equal(p.sites.length,64);assert.equal(p.total,68);assert.equal(p.users,2346)
 const stale=station(5,{statsAt:at-184000})
 const cached=station(9,{issues:['上次账单'],billingAt:at})
 for(const b of [stale,cached,station(2,{today:null})]){
  const p=project([b,station(20)],5,true,at)
  assert.equal(p.today,null);assert.equal(p.sites[0].today,null);assert.equal(p.sites[1].today,7.11)
 }
})

test('Lifetime = adjusted cost, independent of site count, privacy-safe on both bridges',async()=>{
 const list=[station(5,{total:0}),station(6,{total:101.75,rawTotal:127.4,groupTotal:32.9}),station(7,{total:50,at:at-181000})]
 const frame=project(list,5,true,at)
 assert.equal(frame.total,3)
 assert.equal(frame.lifetime,101.75)
 for(const platform of ['ios','android']){
  const {send,writes}=native(platform)
  await send(frame)
  assert.equal(writes[0].total,3)
  assert.deepEqual(writes[0].sites.map(x=>x.lifetime),[0,101.75,null])
  assert.equal(writes[0].lifetime,101.75)
  assert.equal(writes[0].sites[1].tpm,8888)
  assert.equal(writes[0].sites[1].cpu,56)
  assert.equal(writes[0].sites[1].ram,80)
  assert.equal(writes[0].sites[1].sla,98.32)
  assert.equal(writes[0].sites[1].ttft,611)
  assert(!JSON.stringify(writes[0]).includes('rawTotal'))
  await send(project(list,5,false,at))
  assert.equal(writes[1].lifetime,null)
  assert(writes[1].sites.every(s=>s.lifetime===null&&s.today===null))
 }
})
test('Lifetime does not disclose cached bills, stale reports or partial sums',()=>{
 for(const extra of [{total:null},{total:-1},{statsAt:at-182000},{billingAt:at,issues:['上次账单']},{billingAt:at-125000,groupToday:1}]){
  const frame=project([station(1,{total:100,...extra}),station(2,{total:200})],5,true,at)
  assert.equal(frame.lifetime,null)
  assert.equal(frame.sites[0].lifetime,null)
  assert.equal(frame.sites[1].lifetime,200)
 }
})
