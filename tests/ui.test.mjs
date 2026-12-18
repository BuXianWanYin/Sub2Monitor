import test from 'node:test'
import assert from 'node:assert/strict'
import {summarize,appendPoint,minAccounts,format} from '../src/ui/stats.mjs'
test('station ceiling, zero and missing',()=>{
 assert.equal(minAccounts(0,20),0);assert.equal(minAccounts(401,20),21)
 assert.equal(minAccounts(null,20),null);assert.equal(minAccounts(80,0),null)
 const s=[{id:'a',per:20},{id:'b',per:20}],map=new Map([['a',{frame:{users:1,today:2}}],['b',{frame:{users:2}}]])
 const total=summarize(s,map)
 assert.equal(total.need,2);assert.equal(total.today,null);assert.equal(total.users,3)
 assert.equal(format(null),'—');assert.equal(format(3600,true),'3.6k')
})
test('rolling hour, monotone and bounded',()=>{
 const a=[];for(let i=0;i<600;i++)appendPoint(a,10000*i,i)
 assert.equal(a.length,361);appendPoint(a,0,50);assert.equal(a.at(-1).v,599)
})
test('dashboard sums connected sites and recovers without including stale offline values',()=>{
 const enabled=['s2','s4','p1'].map(id=>({id,per:20}))
 const sites=[...enabled,{id:'disabled',per:20,enabled:false}]
 const frame=(users,available,today)=>({users,available,today,rpm:100,tpm:200,tokens:300,total:400})
 const p1=frame(9000,40,3000)
 p1.authFailed=true
 const rows=new Map([['s2',{frame:frame(495,129,40989.01)}],['s4',{frame:frame(771,143,221165.84)}],['p1',{frame:p1}],['disabled',{frame:frame(200,10,300)}]])
 const online=summarize(sites,rows)
 assert.deepEqual(online,{users:1266,available:272,need:64,rpm:200,tpm:400,tokens:600,today:40989.01+221165.84,total:800})
 rows.set('p1',{frame:frame(0,0,0)})
 assert.equal(summarize(sites,rows).rpm,300)
 rows.set('p1',{frame:{issues:['timeout']}})
 assert.deepEqual(summarize(sites,rows),online)
 rows.clear()
 for(const n of Object.values(summarize(sites,rows)))assert.equal(n,null)
})
