'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {app,safeStorage}=require('electron')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {makeVault,makeSessions,rendererResult}=require('../src/desktop/platform.cjs')
const folder=require('node:fs').mkdtempSync(path.join(os.tmpdir(),'sub2monitor-session-check-'))
app.setPath('userData',folder)
app.setPath('sessionData',folder)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-background-networking')
async function test(){
 const {createService}=await import('../src/core/service.mjs')
 const ok=data=>({status:200,data:{code:0,data}})
 const addr='https://app.invalid',first=randomUUID(),second=randomUUID(),pwd=randomUUID()
 const user={role:'admin',status:'active'}
 let rotation=0
 const newService=()=>createService({...makeVault(folder,safeStorage),sessions:makeSessions(folder,safeStorage),
  async authRequest(url,args){
   if(url.endsWith('/login'))return ok({requires_2fa:true,temp_token:'mock-challenge'})
   if(url.endsWith('/login/2fa'))return ok({user,refresh_token:first,access_token:'mock-short-a',expires_in:3600})
   assert(url.endsWith('/auth/refresh'));assert.equal(args.refresh_token,first);rotation++
   return ok({access_token:'mock-short-b',refresh_token:second,expires_in:3600})
  },
  async request(url,auth){
   assert.equal(auth.bearer,'mock-short-b')
   if(url.endsWith('/auth/me'))return ok(user)
   if(url.includes('upstream-errors'))return ok({items:[{id:421,account_name:'demo@example.invalid',created_at:new Date().toISOString(),status_code:529,request_id:'not-exported'}],total:1})
   if(url.includes('user-concurrency'))return ok({enabled:true,user:{1:{current_in_use:777}}})
   if(url.includes('availability'))return ok({enabled:true,platform:{a:{available_count:4}}})
   if(url.includes('dashboard/stats'))return ok({today_actual_cost:9,total_actual_cost:10,rpm:12,tpm:13,today_tokens:23})
   return ok({sla:0.999,ttft:{avg_ms:1100},upstream_429_count:100,upstream_529_count:222})
  }})
 const a=newService()
 assert((await a('login',{url:addr,email:'operator@example.invalid',password:pwd})).requires2FA)
 assert((await a('verify2fa',{url:addr,code:'123456'})).authenticated)
 const [s]=await a('save',{name:'Lab',url:addr,authMode:'admin',remember:true})
 const checkFiles=async()=>{
   const results=[]
   for(const f of await fs.readdir(folder)){
    if(!f.endsWith('.v1.bin'))continue
    const buf=await fs.readFile(path.join(folder,f))
    assert(![pwd,first,second,'mock-short','operator@','123456','app.invalid'].some(x=>buf.includes(x)))
    results.push(f)
   }
   return results.length
 }
 assert.equal(await checkFiles(),2)
 const b=newService()
 const [f,r]=await Promise.all([b('poll',{id:s.id}),b('alerts',{id:s.id})])
 assert.equal(f.users,777);assert.equal(rotation,1);assert.equal(f.e529,222)
 const list=rendererResult('alerts',r)
 assert.equal(list.items.length,1);assert.equal(list.items[0].code,529)
 assert(!JSON.stringify(list).includes('not-exported'))
 assert.equal(await checkFiles(),2)
 await b('logout',{id:s.id});assert.equal(await checkFiles(),1)
 assert((await newService()('poll',{id:s.id})).authFailed)
 await b('remove',{id:s.id})
 await fs.unlink(path.join(folder,'sites.v1.bin'))
}
app.whenReady().then(test).then(async()=>{
 await fs.writeFile('artifacts/session-check.log','PASS Windows safeStorage + simulated TOTP, encrypted save, new service, single refresh, role check, simultaneous poll and alert fetch, rotation, logout, revoked on restart. No real data or networking.\n')
 app.exit(0)
}).catch(async e=>{await fs.writeFile('artifacts/session-check.log','FAIL '+e.name+' '+e.stack.split('\n').find(s=>s.includes('check-persist.cjs')));app.exit(1)})
