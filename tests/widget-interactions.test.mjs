import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {allowed,allowedCode,limitOf,slotsFor} from '../src/core/codes.mjs'
import {createHomeSnapshot} from '../src/mobile/widget-snapshot.mjs'
import {refreshResult} from '../src/mobile/widget-panel.mjs'
import {readable} from '../src/ui/stats.mjs'
const file=f=>readFile(new URL('../src/'+f,import.meta.url),'utf8')
const source=await file('ui/app.mjs')
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)))
const bridge=(await file('mobile/android-widget.mjs')).replace(/^import .*$/gm,'').replaceAll('export ','')
const now=1800000000000
function fixture(n){
 const sites=[1,2].map(i=>({id:String(i).padStart(32,'0'),name:'S'+i,enabled:true,per:20,interval:10}))
 const rows=sites.map((site,i)=>({site,history:[],frame:{users:5+i,at:now-(i<n?0:210000)},startedAt:now}))
 const writes=[],opened=[],snapshot=createHomeSnapshot({exactSites:true})
 const testEnv={allowed,allowedCode,limitOf,slotsFor,readable,refreshResult,Date:{now:()=>now},
  active:()=>sites,dataFor:s=>rows[sites.indexOf(s)],itemFor:s=>rows[sites.indexOf(s)],
  mobileSnapshot:(list,minutes,costs)=>snapshot(list,minutes,costs,now),widgetControl:{apple:true,state:{ready:true,shared:true}},
  canMonitor:()=>true,job:0,epoch:0,sequence:0,rangeMin:5,costs:false,widgetTimer:0,clearTimeout,widgetReady:false,
  Capacitor:{isNativePlatform:()=>true,getPlatform:()=>'ios',isPluginAvailable:()=>true},
  registerPlugin:()=>({publish:async p=>writes.push(p)}),document:{hidden:false},menuReturn:null,
  locked:false,offline:false,preview:false,host:null,web:false,modal:{open:false,querySelector:()=>null},
  inform(){},details:s=>opened.push(s.id),poll(){throw Error('unexpected duplicate poll')}}
 const actions=runInNewContext('const syncHomeWidget=(()=>{'+bridge+'\nreturn syncHomeWidget})()\n'+section('async function refreshFromHome','function initWidgets')+
   section('function publishWidget','let dirty=')+'\n;({refreshFromHome,openWidgetSite})',testEnv)
 return {actions,writes,rows,sites,opened,testEnv}
}
test('Native publication and feedback agree for 0/2, 1/2 and 2/2 effective samples',async()=>{
 for(const n of [0,1,2]){
  const {actions,writes}=fixture(n)
  const message=await actions.refreshFromHome()
  assert.equal(writes[0].online??0,n)
  assert.equal(message,['数据已过期，等待新采样','已提交 1 站更新 · 1 站已过期','已提交 2 站更新'][n])
 }
})
test('Foreground refresh joins the in-flight sample before reporting',async()=>{
 const {actions,rows,writes}=fixture(1)
 let finish
 rows[1].busy=true;rows[1].sampling=new Promise(done=>finish=done)
 const request=actions.refreshFromHome()
 await Promise.resolve();assert.equal(writes.length,0)
 rows[1].frame.at=now;rows[1].busy=false;finish()
 assert.equal(await request,'已提交 2 站更新')
 assert.equal(writes.length,1)
})
test('Site details require a current site, do not interrupt forms or open after removal',async()=>{
 const {actions,rows,opened,sites,testEnv}=fixture(2)
 const id=sites[1].id
 await actions.openWidgetSite(id);assert.deepEqual(opened,[id])
 testEnv.modal.open=true;await actions.openWidgetSite(sites[0].id)
 testEnv.modal.open=false;rows[0].halt=true;await actions.openWidgetSite(sites[0].id)
 await actions.openWidgetSite('c'.repeat(32))
 rows[1].busy=true;rows[1].frame=null;rows[1].sampling=Promise.resolve()
 const pending=actions.openWidgetSite(id);testEnv.epoch++
 await pending;assert.deepEqual(opened,[id])
})
