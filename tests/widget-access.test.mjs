import {test} from 'node:test'
import assert from 'node:assert/strict'
import {refreshConfig,makeWidgetAccess} from '../src/mobile/widget-access.mjs'
const s={id:'1'.repeat(32),url:'https://example.invalid',per:20,enabled:true,remember:true,authMode:'admin',
 name:'private',billingGroup:17,billingFactor:0.22,key:'DO-NOT-PASS',password:'DO-NOT-PASS',session:'DO-NOT-PASS'}
test('Widget access passes only the station scope and privacy preferences, never stored authorization',()=>{
 const cfg=refreshConfig([s,{...s,id:'2'.repeat(32),enabled:false}],true)
 assert.deepEqual(cfg,{sites:[{id:s.id,url:s.url,per:20,billingGroup:17,billingFactor:0.22}],showAmounts:true,suspend:false})
 assert(!JSON.stringify(cfg).includes('DO-NOT-PASS'))
 assert.deepEqual(refreshConfig([s],true,true),{sites:[],showAmounts:false,suspend:true})
})
test('Widget access deduplicates syncs, limits history to configured sites, updates when privacy changes',async()=>{
 const calls=[],saved=[]
 let show=true
 const plugin={syncRefreshSites:async cfg=>{calls.push(cfg);return {ids:[s.id]}},
  widgetTrendCache:async()=>({samples:[{id:s.id,at:123,v:5},{id:'f'.repeat(32),at:124,v:1}]})}
 const ctrl=makeWidgetAccess({nativeWidget:()=>({plugin}),roster:()=>[s],costs:()=>show,suspended:()=>false,
  history:{record:(...v)=>saved.push(v)}})
 await ctrl.sync()
 await ctrl.resume()
 assert.equal(calls.length,1);assert.deepEqual(saved,[[s,{users:5,at:123}]])
 show=false;await ctrl.sync();assert.equal(calls[1].showAmounts,false)
})
