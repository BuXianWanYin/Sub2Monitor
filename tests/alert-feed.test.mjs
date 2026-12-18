import test from 'node:test'
import assert from 'node:assert/strict'
import {createFeed,merge,localEvents,filteredRows,totals,coverageText} from '../src/ui/alert-feed.mjs'
const state=(id,enabled=true)=>({site:{id,enabled},feed:createFeed(),frame:{minutes:5,e429:2000,e529:390}})
test('hour horizon, duplicate IDs do not collide across sites; most recent 150',()=>{
 const a=state('a'),b=state('b'),now=4e6
 const row={id:'1',code:429,at:now}
 for(const st of [a,b])merge(st.feed,[row,row,{...row,id:'2',at:now-3600001}],now)
 assert.equal(filteredRows([a,b],'','all',now).length,2)
 assert.equal(filteredRows([a,b],'a','429',now).length,1)
 assert.equal(filteredRows([a,b],'','529',now).length,0)
 merge(a.feed,Array.from({length:190},(_,i)=>({...row,id:String(i+10),at:now-i*100})),now)
 assert.equal(a.feed.rows.length,150)
 assert.equal(filteredRows([a,b],'','all',now).length,150)
 assert.equal(filteredRows([a,b],'','all',now+3600001).length,0)
})
test('summary is from the API, separate from list; paused/expired/range mismatch not zero',()=>{
 const a=state('a'),b=state('b'),c=state('c',false)
 b.frame=null
 assert.deepEqual(totals([a,b,c],5),{count:2,ok:1,e429:2000,e529:390})
 assert.equal(totals([a],60).ok,0)
 assert.equal(totals([b,c],5).ok,0)
})
test('local shortage and spike onsets, cooldown and recovery, idle samples',()=>{
 const s=state('x'),f=s.feed
 const push=(at,users,available)=>localEvents(f,{users,available,at},[{t:at-30000,v:50},{t:at,v:users}],20)
 push(30000,0,0);assert.equal(f.rows.length,0)
 push(40000,160,2);assert.equal(f.rows.length,2)
 push(50000,170,3);assert.equal(f.rows.length,2)
 push(60000,0,0);push(70000,20,0);assert.equal(f.rows.length,3)
 push(71000,null,1);assert.equal(f.rows.length,3)
 push(250000,20,0);assert.equal(filteredRows([s],'','local',250000).length,4)
 s.site.enabled=false
 assert.equal(filteredRows([s],'','local',250000).length,0)
})

test('per-slot coverage never substitutes partial counts, including zero, expired and empty',()=>{
 const a=state('a'),b=state('b'),offline=state('offline'),paused=state('paused',false)
 offline.frame.authFailed=true
 a.frame.e529=null;b.frame.e429=null
 const list=[a,b,offline,paused]
 const t=totals(list,5,true)
 assert.deepEqual(t,{ok:0,online:2,count:3,coverage:[1,1],e429:null,e529:null})
 assert.equal(coverageText(t,429),'1/2 在线站点')
 assert.equal(coverageText(t,529),'1/2 在线站点')
 b.frame.e429=0
 a.frame.e429=0
 const partial=totals(list,5,true)
 assert.equal(partial.e429,0)
 assert.equal(partial.e529,null)
 assert.equal(coverageText(partial,429),'2/2 在线站点')
 assert.equal(coverageText(partial,529),'1/2 在线站点')
 b.frame.minutes=60
 assert.deepEqual(totals(list,5,true).coverage,[1,0])
 assert.deepEqual(totals([offline,paused],5,true),{ok:0,count:1,online:0,coverage:[0,0],e429:null,e529:null})
 assert.equal(coverageText(totals([],5,true),429),'无在线站点')
})
