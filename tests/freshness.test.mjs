import assert from 'node:assert/strict'
import test from 'node:test'
import {sourceAge,patchText,markLate,createFreshness} from '../src/ui/freshness.mjs'
const time=Date.UTC(2026,11,23,12),site={id:'f',interval:10}
test('source clocks age independently, with room for the slower reporting backends',()=>{
 const f={at:time,systemAt:time-190000,statsAt:time-80000,sampleAt:time-1000,billingAt:time-5000}
 for(const [key,delta] of [['users',29000],['tpm',100000],['tokens',100000],['ram',-10000],['sla',90000]])assert.equal(sourceAge(key,f,site).until-time,delta)
 assert.equal(sourceAge('today',f,{...site,billingGroup:7}).until-time,115000)
 assert.equal(sourceAge('users',f,{...site,interval:60}).until-time,179000)
 assert.equal(sourceAge(502,{...f,extraAt:{502:time-89000}},site).until-time,1000)
 assert.equal(sourceAge('users',{},site),null)
})
test('show and clear stale appearance without changing data or existing hints',()=>{
 const el={dataset:{},textContent:'4K',title:'RPM 4,000'}
 const age={until:time,at:time-180000}
 assert.equal(markLate(el,age,time-1,String),time)
 assert.equal(el.dataset.late,undefined)
 assert.equal(markLate(el,age,time,String),Infinity)
 assert.match(el.dataset.late,/更新于/)
 assert.equal(el.title,'RPM 4,000')
 markLate(el,null,time,String)
 assert.equal(el.dataset.late,undefined)
 assert.equal(el.textContent,'4K')
})
test('dialog updates preserve existing elements and skip identical cells',()=>{
 const a={textContent:'unchanged'},b={textContent:'was'},nodes=[a,b]
 assert.equal(patchText(nodes,['unchanged','now']),1)
 assert.equal(patchText(nodes,['unchanged','now']),0)
 assert.equal(nodes[1],b)
})
test('an idle tick before the nearest deadline does not scan the board',()=>{
 let visits=0
 const refresh=createFreshness({addEventListener(){},querySelectorAll(){visits++;return []}},String)
 refresh([],new Map())
 for(let i=0;i<10;i++)refresh([],new Map(),null,true)
 assert.equal(visits,1)
})
