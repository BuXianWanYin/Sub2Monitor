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
