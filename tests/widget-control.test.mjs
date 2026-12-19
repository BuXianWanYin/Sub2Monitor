import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWidgetControl,dueForBackground} from '../src/mobile/widget-control.mjs'
import {widgetPanel} from '../src/mobile/widget-panel.mjs'
function setup(platform='android'){
 const handlers={},events=[]
 const native={running:false,interval:30,supported:true,shared:false}
 const env={hidden:false,allowed:true,now:10000}
 const plugin={
  async addListener(key,fn){handlers[key]=fn;return {remove(){delete handlers[key]}}},
  async startMonitor({interval}){native.running=true;native.interval=interval;return native},
  async stopMonitor(){native.running=false;return native},
  async monitorStatus(){return native},
  async liveStatus(){return native},
  async startLive(){native.running=true;return native},
  async stopLive(){native.running=false;return native}
 }
 const ctrl=createWidgetControl({native:{platform,plugin},hidden:()=>env.hidden,allowed:()=>env.allowed,
   now:()=>env.now,changed:()=>{},tick:sec=>events.push(sec),refresh:()=>events.push('refresh')})
 return {ctrl,events,env,handlers,plugin}
}
test('Visible poll is unique; the native clock only drives background when explicitly enabled',async()=>{
 const {ctrl,events,handlers,env}=setup()
 await ctrl.attach()
 assert(!ctrl.state.running)
 await assert.rejects(ctrl.setRunning(true,1))
 await ctrl.setRunning(true,10)
 handlers.monitorTick({interval:10})
 env.hidden=true
 handlers.monitorTick({interval:1})
 handlers.monitorTick({interval:10})
 handlers.monitorTick({interval:60})
 handlers.monitorState({interval:10,running:false})
 handlers.monitorTick({interval:10})
 assert.deepEqual(events,['refresh',10,60])
 await ctrl.detach()
 assert.deepEqual(Object.keys(handlers),[])
})
test('Manual refresh waits until foreground, coalesces repeats, and drops requests on logout',async()=>{
 const {ctrl,events,handlers,env}=setup('ios')
 await ctrl.attach()
 assert.deepEqual(Object.keys(handlers),['manualRefresh'])
 env.hidden=true;handlers.manualRefresh();handlers.manualRefresh()
 assert.equal(events.length,0)
 env.hidden=false;ctrl.resume();handlers.manualRefresh()
 await Promise.resolve()
 assert.deepEqual(events,['refresh'])
 env.now+=4000;handlers.manualRefresh()
 await Promise.resolve()
 assert.deepEqual(events,['refresh','refresh'])
 env.hidden=true;handlers.manualRefresh();env.allowed=false
 ctrl.invalidate();env.hidden=false;ctrl.resume()
 await Promise.resolve()
 assert.equal(events.length,2)
})
test('Local Live Activity does not require App Groups; logout stops it, no silent relaunch',async()=>{
 const {ctrl,env}=setup('ios')
 await ctrl.attach()
 assert.equal(ctrl.state.shared,false)
 await ctrl.setRunning(true)
 assert(ctrl.state.running)
 env.allowed=false;ctrl.invalidate()
 await new Promise(resolve=>setImmediate(resolve))
 assert(!ctrl.state.running)
 await assert.rejects(ctrl.setRunning(true))
})
test('Monitor cadence respects single-flight, stop, auth failures, backoff and stalled samples',()=>{
 const r={startedAt:1000}
 for(const flags of [{busy:true},{halt:true},{manualOnly:true},{failures:1}]){
   assert(!dueForBackground({...r,...flags},10,11000))
 }
 assert(dueForBackground(r,10,11000))
 assert(!dueForBackground(r,60,11000))
 assert(!dueForBackground(r,1,11000))
 assert(dueForBackground({...r,failures:20},10,121000))
})
test('Configuration distinguishes unavailable entitlement, disabled and active service states',()=>{
 const state={ready:true,supported:true,running:true,interval:30}
 assert.match(widgetPanel({apple:true,state,ready:true}),/未检测到小组件共享空间/)
 assert.match(widgetPanel({apple:false,state,chosen:10,ready:true}),/应用间隔/)
 assert.match(widgetPanel({apple:false,state,chosen:30,ready:true}),/停止刷新|停止高频刷新/)
 assert.match(widgetPanel({apple:false,state:{},ready:false}),/data-act="mw-start" disabled/)
})
test('Rejected service or permission returns to off without echoing native errors', async()=>{
 const {ctrl,plugin}=setup()
 await ctrl.attach()
 plugin.startMonitor=()=>Promise.reject(new Error('private device error'))
 await assert.rejects(ctrl.setRunning(true,30),e=>!e.message.includes('private')&&e.message.includes('通知'))
 assert(!ctrl.state.running)
})

test('Apple widget site links are separate from manual refresh, deferred until visible, discarded on logout',async()=>{
 const handlers={},opened=[],samples=[]
 let hidden=true,allowed=true
 const plugin={async addListener(k,fn){handlers[k]=fn;return {remove(){delete handlers[k]}}},async liveStatus(){return {supported:true,shared:true}}}
 const ctrl=createWidgetControl({native:{platform:'ios',plugin},tick(){},refresh:()=>samples.push(1),openSite:id=>opened.push(id),hidden:()=>hidden,allowed:()=>allowed,changed(){}})
 await ctrl.attach()
 const id='a'.repeat(32), second='b'.repeat(32)
 for(const bad of ['bad',id.toUpperCase(),id+'?q=1',id+'/edit','https://example.invalid',null])handlers.openSite({id:bad})
 hidden=false;ctrl.resume()
 assert.deepEqual(opened,[])
 hidden=true;handlers.openSite({id});handlers.openSite({id:second})
 assert.deepEqual(opened,[])
 hidden=false;ctrl.resume()
 assert.deepEqual(opened,[second])
 assert.equal(samples.length,0)
 handlers.manualRefresh();handlers.openSite({id})
 await Promise.resolve()
 assert.equal(samples.length,1)
 assert.deepEqual(opened,[second,id])
 hidden=true;handlers.openSite({id:second});allowed=false;ctrl.invalidate()
 hidden=false;allowed=true;ctrl.resume()
 assert.deepEqual(opened,[second,id])
 await ctrl.detach()
 assert.deepEqual(Object.keys(handlers),[])
})

test('One-shot iOS inbox: launch before bridge, foreground resume, separate refresh, no repeats',async()=>{
 const opened=[],listeners={},id='1'.repeat(32)
 let hidden=false,inbox={action:'site',id}
 const plugin={
  async liveStatus(){return {ready:true,supported:true,shared:true}},
  async addListener(k,handler){listeners[k]=handler;return {remove(){delete listeners[k]}}},
  async takeWidgetTap(){const result=inbox;inbox=null;return result}
 }
 const ctrl=createWidgetControl({native:{platform:'ios',plugin},hidden:()=>hidden,allowed:()=>true,
  changed(){},tick(){},refresh:()=>opened.push('refresh'),openSite:v=>opened.push(v)})
 await ctrl.attach()
 assert.deepEqual(opened,[id])
 hidden=true;inbox={action:'site',id}
 await listeners.widgetTap()
 assert.deepEqual(opened,[id])
 hidden=false;ctrl.resume();await listeners.widgetTap()
 assert.deepEqual(opened,[id,id])
 inbox={action:'refresh'};await listeners.widgetTap();await Promise.resolve()
 assert.deepEqual(opened,[id,id,'refresh'])
 await ctrl.detach()
})

test('Android in-place tap requires an active native foreground clock, not just a background app',async()=>{
 const {ctrl,events,handlers,env}=setup('android')
 await ctrl.attach()
 env.hidden=true
 handlers.manualRefresh({inPlace:true})
 await Promise.resolve()
 assert.deepEqual(events,[])
 handlers.monitorState({running:true,interval:30})
 handlers.manualRefresh({inPlace:true})
 await Promise.resolve()
 assert.deepEqual(events,['refresh'])
 env.allowed=false;env.now+=10000
 handlers.manualRefresh({inPlace:true});await Promise.resolve()
 assert.deepEqual(events,['refresh'])
 await ctrl.detach()
})

test('Android station taps are independent of the native refresh action and respect visibility',async()=>{
 const {plugin,handlers,env}=setup()
 const opened=[],id='3'.repeat(32)
 const ctrl=createWidgetControl({native:{platform:'android',plugin},tick(){},refresh:()=>opened.push('refresh'),
   openSite:id=>opened.push(id),hidden:()=>env.hidden,allowed:()=>env.allowed,changed(){}})
 await ctrl.attach()
 assert(!ctrl.state.running)
 handlers.openSite({id:'short'})
 handlers.openSite({id})
 env.hidden=true;handlers.openSite({id})
 assert.deepEqual(opened,[id])
 env.hidden=false;ctrl.resume()
 assert.deepEqual(opened,[id,id])
 await ctrl.detach()
 assert.deepEqual(Object.keys(handlers),[])
 const panel=widgetPanel({apple:false,state:{ready:true,supported:true},chosen:30,ready:true})
 assert.match(panel,/data-act="mw-access"/)
 assert.match(panel,/不必开启高频刷新/)
 assert.doesNotMatch(widgetPanel({apple:false,state:{},preview:true}),/data-act="mw-access"/)
})
