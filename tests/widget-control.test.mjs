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
