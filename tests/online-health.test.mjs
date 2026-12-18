import test from 'node:test'
import assert from 'node:assert/strict'
import {health,feedFailure} from '../src/ui/health.mjs'
import {RESTORE_LOCKED,RESTORE_PENDING} from '../src/core/alerts.mjs'
import {rendererResult,readOnlyRequest} from '../src/desktop/platform.cjs'
import {totals} from '../src/ui/alert-feed.mjs'
import {boardCard,boardTable} from '../src/ui/board.mjs'
const site={id:'demo0',name:'站点',authMode:'admin',authenticated:false,remember:true,enabled:true,per:20}
test('profile authentication flag never overrides the observed sampling result',()=>{
 const limited={at:1,authenticated:true,authFailed:false,issues:['并发：HTTP 423','仪表盘：HTTP 423']}
 assert.equal(health(site,null),'恢复中')
 assert.equal(health(site,limited),'受限 423')
 assert.equal(health(site,{users:0,issues:[]}), '')
 assert.equal(health(site,{authFailed:true}),'需登录')
 assert.equal(health(site,{issues:[RESTORE_PENDING]}),'恢复中')
 assert.equal(health(site,{issues:[RESTORE_LOCKED]}),'受限 423')
 assert.match(feedFailure(site,{issues:[RESTORE_LOCKED]}),/手动刷新/)
 assert.match(feedFailure(site,limited),/自动重试/)
 const item={site,frame:limited,minutes:5,costs:true}
 for(const doc of [boardCard(item),boardTable({items:[item],minutes:5,costs:true})]){
  assert.match(doc,/受限 423/)
  assert.doesNotMatch(doc,/需登录/)
 }
})
test('IPC forwards only the verified boolean and allows recovery status instead of silently dropping it',()=>{
 for(const issue of [RESTORE_LOCKED,RESTORE_PENDING]){
  assert.equal(rendererResult('alerts',{issue}).issue,issue)
 }
 assert.equal(rendererResult('poll',{authenticated:true}).authenticated,true)
 assert.equal(rendererResult('poll',{authenticated:true,authFailed:true}).authenticated,false)
 assert.equal(rendererResult('poll',{authenticated:'not a boolean'}).authenticated,undefined)
})
test('desktop role check retains only transient code from HTTP 200 envelope',async()=>{
 for(const code of [423,429,502]){
  const get=readOnlyRequest(async()=>Response.json({code,data:{role:'admin',message:'not forwarded'}}))
  assert.deepEqual(await get('https://example.invalid/api/v1/auth/me',{bearer:'fixture'}),{status:code,data:null})
 }
})
test('stale counters after authentication failure are not added',()=>{
 const frame={minutes:5,e429:5,e529:2}
 assert.deepEqual(totals([{site,frame},{site,frame:{...frame,authFailed:true}}],5),{ok:1,count:2,e429:5,e529:2})
})

