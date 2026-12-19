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

test('Android manual refresh only shares display metadata, never credentials; iOS payload stays compact',()=>{
 const fields={minutes:15,codes:[429,502,529],limits:[null,15,0]}
 const config=refreshConfig([{...s,name:'甲站',color:'#1fbc96'}],false,false,fields)
 assert.deepEqual(config,{suspend:false,showAmounts:false,minutes:15,codes:[429,502,529],limits:[null,15,null],
  sites:[{id:s.id,url:s.url,name:'甲站',color:'#1fbc96',per:20,billingGroup:17,billingFactor:0.22}]})
 const hidden=refreshConfig([{...s,name:'user@example.invalid',color:'untrusted'}],true,false,fields)
 assert.equal(hidden.sites[0].name,'站点 1')
 assert.equal(hidden.sites[0].color,'#087dff')
 assert(!JSON.stringify(config).includes('DO-NOT-PASS'))
 assert.deepEqual(refreshConfig([s],true,true,fields),{suspend:true,showAmounts:false,sites:[]})
 assert(!('codes' in refreshConfig([s],true)))
})

test('Android refresh sync follows display changes and logout without needing high frequency or iOS trend access',async()=>{
 const sent=[]
 let minutes=5,disabled=false,preview=false
 const plugin={syncRefreshSites:async cfg=>{sent.push(cfg);return {ids:[s.id]}}}
 const ctrl=makeWidgetAccess({nativeWidget:()=>({platform:'android',plugin}),roster:()=>disabled?[]:[s],
  androidOptions:()=>({minutes,codes:[429,529],limits:[5,null]}),costs:()=>true,suspended:()=>preview})
 await ctrl.resume()
 await ctrl.sync()
 assert.equal(sent.length,1)
 minutes=60;await ctrl.sync()
 assert.equal(sent[1].minutes,60)
 disabled=true;await ctrl.resume()
 assert.deepEqual(sent[2].sites,[])
 preview=true;await ctrl.sync()
 assert.deepEqual(sent[3],{suspend:true,showAmounts:false,sites:[]})
})
