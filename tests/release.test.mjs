import test from 'node:test'
import assert from 'node:assert/strict'
import {createService} from '../src/core/service.mjs'
import {takeNotice} from '../src/ui/notices.mjs'
import {newer,project,createUpdater} from '../src/desktop/updates.cjs'
import {sanitize} from '../src/desktop/glass.cjs'

test('release config: stable semver, exact public GitHub host, latest only',async()=>{
 assert.equal(project('https://github.com/demo-owner/Sub2Monitor.git'),'demo-owner/Sub2Monitor')
 for(const s of ['https://github.com.xx/b/c','https://example.test/demo/a','admin/..','demo/x?foo=1','a/b/c','a@/url','https://user:pass@github.com/x/y'])assert.equal(project(s),'')
 assert(newer('v0.10.0','0.4.0'));assert(!newer('v0.4.0-beta','0.3.0'));assert(!newer('0.4.0','0.4.0'))
 let url,opened,requests=0
 const api=createUpdater('0.4.0',async(x,opts)=>{
  url=x;requests++;assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit')
  assert(!opts.headers.Authorization);assert(!opts.headers['x-api-key'])
  return Response.json({tag_name:'v0.4.1',draft:false,prerelease:false,html_url:'https://invalid.test/not-github'})
 },x=>{opened=x})
 assert((await api('update',{repo:''})).issue);assert.equal(requests,0)
 assert((await api('update',{repo:'owner/monitor'})).newer)
 assert.equal(url,'https://api.github.com/repos/owner/monitor/releases/latest')
 await api('update',{repo:'owner/monitor'});assert.equal(requests,1)
 await api('release',{repo:'owner/else'});assert.equal(opened,undefined)
 await api('release',{repo:'owner/monitor'});assert.equal(opened,'https://github.com/owner/monitor/releases/tag/v0.4.1')
})
test('release errors do not open a URL',async()=>{
 for(const data of [{draft:true,prerelease:false,tag_name:'v8.1.0'},{prerelease:true,draft:false,tag_name:'v3.0.0'},{draft:false,prerelease:false,tag_name:'v3.0.0/path'}]){
  const api=createUpdater('0.4.0',async()=>Response.json(data),()=>assert.fail())
  assert((await api('update',{repo:'test/project'})).issue)
 }
})
test('merge and cooldown per station / type; no old event replay or account data',()=>{
 const f={},now=Date.now(),e=i=>({at:now,id:i,account:'private@example.invalid',code:429})
 assert.deepEqual(takeNotice(f,'remote',[e(1)],now,60),[])
 const a=takeNotice(f,'remote',[e(2),e(3),e(1)],now+20,60)
 assert.equal(a.length,1);assert(a[0].message.includes('2 条'));assert(!JSON.stringify(a).includes('@'))
 assert.deepEqual(takeNotice(f,'remote',[e(4)],now+120,60),[])
 assert.equal(takeNotice(f,'remote',[{...e(5),code:529}],now+140,60).length,1)
 assert.deepEqual(takeNotice(f,'remote',[e(6)],now+60500,-1),[])
 assert.equal(takeNotice(f,'local',[{at:now+60900,id:3,code:'容量',label:'可用账号不足：0 / 2'}],now+60900,60).length,1)
 assert.deepEqual(sanitize([{site:'bad',code:'429',message:'x@example.org'}]),[])
})
test('v1 schema from 0.1, 0.2 or 0.3, with ID/order, paused, per, color preserved',async()=>{
 const first={id:'1'.repeat(32),name:'One',url:'https://one.invalid',key:'adm_sc_fixture_only_test',color:'#00b978',interval:15,per:20,enabled:false}
 const admin={id:'2'.repeat(32),name:'Two',url:'https://two.invalid',authMode:'admin',color:'#00b978',interval:30,per:12,enabled:true}
 for(const version of [1,2,3]){
  const profile={version:1,sites:version===1?[first]:[first,{...admin,remember:version===3}]}
  let writes=0
  const client=createService({load:async()=>structuredClone(profile),save:async()=>writes++})
  const sites=await client('list')
  assert.equal(writes,0);assert.equal(sites[0].authMode,'key');assert.equal(sites[0].enabled,false)
  assert.equal(sites[0].color,first.color);assert(!('key' in sites[0]))
  if(version>1){assert.equal(sites[1].remember,version===3);assert.equal(sites[1].per,12);assert.equal(sites[1].id,admin.id)}
 }
})
test('future schema or damaged settings never overwritten on load',async()=>{
 for(const data of [{version:9,sites:[]},{version:1,sites:[{name:'broken'}]}]){
  let writes=0;const api=createService({load:async()=>data,save:async()=>writes++})
  await assert.rejects(api('list'));assert.equal(writes,0)
 }
})
import {aggregateFallback} from '../src/ui/notices.mjs'
test('empty detail sheet: never invent individual incidents, only rising counters notify',()=>{
 const f={checked:true,rows:[]}, stamp=Date.now(),frame={minutes:5,at:stamp,e429:41,e529:0}
 takeNotice(f,'remote',[],stamp,60)
 assert.equal(aggregateFallback(f,frame,stamp,60).length,0)
 assert(f.rows[0].aggregate&&f.rows[0].account==='')
 assert.equal(aggregateFallback(f,{...frame,at:stamp+12000,e429:48},stamp+12000,60).length,1)
 assert.equal(aggregateFallback(f,{...frame,at:stamp+22000,e429:56},stamp+22000,60).length,0)
 assert.equal(aggregateFallback(f,{...frame,at:stamp+77000,minutes:15,e429:400},stamp+77000,60).length,0)
 f.rows.push({id:'real',at:stamp+78000,code:429,account:'fixture'})
 aggregateFallback(f,{...frame,at:stamp+87000,e429:60},stamp+87000,60)
 assert.equal(f.rows.length,1);assert.equal(f.rows[0].id,'real')
})
