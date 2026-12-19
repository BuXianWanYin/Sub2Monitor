import test from 'node:test'
import assert from 'node:assert/strict'
import {billingEstimate, showBillingPicker, validBillingSelection} from '../src/ui/billing-picker.mjs'

const site = {id:'a'.repeat(32),name:'Demo',billingGroup:17,billingFactor:.22}
const now = Date.UTC(2026,11,19,4)
const frame = {billingAt:now,groupToday:80,rawToday:100}
test('billing estimate uses only matching fresh actual cost, preserves true zero and never applies the backend rate',()=>{
  assert.deepEqual(billingEstimate(site,frame,17,'0.22',now),{raw:80,converted:17.6,station:37.6})
  assert.deepEqual(billingEstimate(site,{...frame,groupToday:0},17,'1',now),{raw:0,converted:0,station:100})
  assert.deepEqual(billingEstimate(site,{...frame,rawToday:null},17,'.5',now),{raw:80,converted:40,station:null})
  assert.equal(billingEstimate(site,frame,9,'1',now),null)
  assert.equal(billingEstimate(site,frame,17,'1',now+120000),null)
  for(const change of [{authFailed:true},{groupToday:null},{issues:['显示上次账单']},{billingAt:now+1}])
    assert.equal(billingEstimate(site,{...frame,...change},17,'1',now),null)
  for(const input of ['','1.3','0','.000000001','NaN','1e-4'])
    assert.deepEqual(billingEstimate(site,frame,17,input,now),{raw:80,converted:null,station:null})
})

// A small DOM adapter exercises the actual callbacks without a launcher or network.
function editor(call) {
  const fields = new Map()
  const field = selector => {
    if (!fields.has(selector)) fields.set(selector,{
      hidden:true, value:selector==='#costFactor'?'0.22':'', dataset:{}, textContent:'',
      setAttribute(k,v){this[k]=v}, focus(){}, contains(){return false}
    })
    return fields.get(selector)
  }
  const amounts = [{},{},{}], presets = ['0.22','0.5','1'].map(factor=>({dataset:{factor},setAttribute(k,v){this[k]=v}}))
  const panel = {querySelector:field,querySelectorAll:key=>key==='[data-factor]'?presets:amounts,
    addEventListener(key,fn){this[key]=fn}}
  const modal = {open:true,contains:n=>n===panel,querySelector:key=>key==='.bp'?panel:field(key)}
  const state = {amounts,modal,field,panel,presets,visible:true}
  state.done=showBillingPicker({site,modal,call,head:()=>'',btn:()=>'',esc:String,
    open:html=>{state.html=html},frame:()=>({...frame,billingAt:Date.now()}),costs:()=>state.visible})
  return state
}
test('only the currently selected catalogue entry can be saved, even if a hidden field is changed',async()=>{
  const ui=editor(async()=>[{id:17,name:'First',rateMultiplier:2},{id:21,name:'Other',rateMultiplier:null}])
  const {modal,field,panel,amounts,presets}=ui
  assert.equal(validBillingSelection(modal,site),false)
  await ui.done
  assert.match(ui.html,/type="hidden" id="costGroup"/)
  assert.doesNotMatch(ui.html,/<select\b/)
  assert.equal(validBillingSelection(modal,site),true)
  assert.equal(validBillingSelection(modal,{...site}),false)
  assert.equal(field('#bpRate').textContent,'2×')
  assert.equal(amounts[2].textContent,'$37.60')
  presets[1].onclick()
  assert.equal(amounts[2].textContent,'$60.00')
  ui.visible=false
  panel['bill-change']()
  assert.deepEqual(amounts.map(b=>b.textContent),['••••','••••','••••'])
  ui.visible=true
  field('#costGroup').value='21'
  assert.equal(validBillingSelection(modal,site),false)
  field('.bp-trigger').onclick()
  const search=field('input[type=search]')
  search.value='othe'
  search.oninput()
  assert.doesNotMatch(field('#bpList').innerHTML,/First/)
  field('#bpList').onclick({target:{closest:()=>({dataset:{index:'1'}})}})
  assert.equal(validBillingSelection(modal,site),true)
  assert.equal(field('#bpRate').textContent,'倍率未知')
  assert.deepEqual(amounts.map(b=>b.textContent),['—','—','—'])
  modal.open=false
  assert.equal(validBillingSelection(modal,site),false)
})
test('failure, late response, empty or missing saved group never silently choose a replacement',async()=>{
  for(const call of [async()=>{throw Error('未授权')},async()=>[],async()=>[{id:1,name:'Another'}]]){
    const ui=editor(call)
    await ui.done
    assert.equal(ui.field('#costGroup').value,'')
    assert.equal(ui.field('[data-act=save-cost-rule]').disabled,true)
    assert.equal(validBillingSelection(ui.modal,site),false)
    assert.equal(site.billingGroup,17)
  }
  const deferred=Promise.withResolvers()
  const ui=editor(()=>deferred.promise)
  ui.modal.contains=()=>false
  deferred.resolve([{id:17,name:'Late'}])
  await ui.done
  assert.equal(validBillingSelection(ui.modal,site),false)
})

test('Same-name groups with different multipliers display names and rates without internal identifiers',async()=>{
 const view=editor(async()=>[{id:14,name:'同名组',rateMultiplier:0.22},{id:17,name:'同名组',rateMultiplier:1}])
 await view.done
 assert.equal(view.field('#bpName').textContent,'同名组')
 assert.equal(view.field('#bpRate').textContent,'1×')
 assert.equal(view.field('#costGroup').value,'17')
})
