import test from 'node:test'
import assert from 'node:assert/strict'
import {startupRoster,deadline} from '../src/ui/startup.mjs'
import {createService} from '../src/core/service.mjs'

const example={version:1,sites:[{id:'1'.repeat(32),authMode:'admin',name:'Demo',url:'https://example.org',enabled:true,color:'#098765',per:20,interval:10,remember:true}]}
const immediate=async()=>{}
test('A first empty roster cannot poison later lists and no credentials are needed to read the roster',async()=>{
 let n=0
 const service=createService({load:async()=>++n<3?null:example,save:async()=>assert.fail('no write')})
 const rows=await startupRoster(()=>service('list'),immediate)
 assert.equal(n,3)
 assert.equal(rows[0].name,'Demo')
 assert.equal(rows[0].remember,true)
 await service('list')
 assert.equal(n,3)
})
test('A late existing profile wins over first-run setup, without writing changes',async()=>{
 let persisted=null,writes=0
 const service=createService({load:async()=>persisted,save:async()=>{writes++}})
 assert.deepEqual(await service('list'),[])
 persisted=example
 await assert.rejects(service('save',{}),/原有站点已恢复/)
 assert.equal(writes,0)
 assert.equal((await service('list'))[0].id,example.sites[0].id)
})
test('Permanent storage failures and invalid replies never become a successful first run',async()=>{
 for(const fn of [async()=>{throw new Error('locked')},async()=>undefined]){
  await assert.rejects(startupRoster(fn,immediate))
 }
 assert.deepEqual(await startupRoster(async()=>[],immediate),[])
})
test('deadline rejects stalled startup and passes through fast results',async()=>{
 assert.equal(await deadline(Promise.resolve(1),50),1)
 await assert.rejects(deadline(new Promise(()=>{}),15),/启动超时/)
})
