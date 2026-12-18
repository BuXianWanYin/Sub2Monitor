'use strict'
// Local Windows/macOS keychain round-trip with ephemeral made-up data only.
// This never opens the runtime profile and never makes a network request.
const {app,safeStorage}=require('electron')
const {makeVault}=require('../src/desktop/platform.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const tmp=require('node:fs').mkdtempSync(path.join(os.tmpdir(),'s2m-check-'))
app.setPath('userData',tmp)
app.setPath('sessionData',tmp)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-background-networking')
const result=path.resolve('artifacts','local-vault.log')
async function main(){
 const vault=makeVault(tmp,safeStorage)
 const {createService}=await import('../src/core/service.mjs')
 const key='adm_sc_'+randomUUID().replaceAll('-','')
 const mock=async(url,k)=>{
  assert.equal(key,k)
  assert.equal(new URL(url).host,'demo.invalid')
  let data
  if(url.includes('user-concurrency'))data={enabled:true,user:{a:{current_in_use:41}}}
  else if(url.includes('availability'))data={enabled:true,platform:{a:{available_count:4}}}
  else if(url.includes('stats'))data={today_actual_cost:12.01,total_actual_cost:123.9,today_tokens:1000,tpm:20,rpm:34}
  else data={request_count_sla:13,sla:0.988,ttft:{avg_ms:135},upstream_429_count:2,upstream_529_count:0}
  return {status:200,data:{code:0,data}}
 }
 const start=()=>createService({...vault,request:mock})
 const first=start()
 assert.deepEqual(await first('list'),[])
 const [site]=await first('save',{name:'Test',url:'https://demo.invalid',key})
 assert(!('key' in site))
 const bytes=await fs.readFile(path.join(tmp,'sites.v1.bin'))
 assert(!bytes.includes(key)&&!bytes.includes('demo.invalid'))
 const fresh=start()
 const [restored]=await fresh('list')
 assert.deepEqual(restored,site)
 const f=await fresh('poll',{id:restored.id,minutes:15})
 assert.equal(f.users,41);assert.equal(f.e429,2);assert.equal(f.rpm,34)
 await fresh('toggle',{id:site.id,enabled:false})
 assert.equal((await start()('list'))[0].enabled,false)
 await fresh('remove',{id:site.id})
 assert.deepEqual(await start()('list'),[])
 await fs.unlink(path.join(tmp,'sites.v1.bin'))
}
app.whenReady().then(main).then(async()=>{
 await fs.writeFile(result,'PASS '+process.platform+' Electron safeStorage: temporary create, encrypted file, reload, mock poll, pause, remove, no network.\n')
 app.exit(0)
}).catch(async e=>{
 await fs.writeFile(result,'FAIL '+e.name+'\n')
 app.exit(1)
})
