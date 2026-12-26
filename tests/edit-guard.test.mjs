import test from 'node:test'
import assert from 'node:assert/strict'
import {protectSiteEdits} from '../src/ui/edit-guard.mjs'

// A mounted editor and minimal dialog adapter. No bridge, storage or network.
function editor(mode='key'){
 const state={mode,stage:'form',login:0,remember:true,color:'blue'}
 const inputs={siteStar:{checked:true,defaultChecked:true},interval:{value:'10'}}
 for(const [id,value] of Object.entries({name:'A',siteGroup:'',url:'https://example.com',per:'20'}))
  inputs[id]={value,defaultValue:value,focus(){doc.activeElement=this}}
 const doc={activeElement:inputs.name,createElement(){
  const prompt={querySelectorAll:()=>[],querySelector:()=>prompt.keep,
   addEventListener(name,fn){this[name]=fn},remove(){modal.children.pop()}}
  for(const [key,act] of [['keep','keep-editing'],['discard','discard-edits']])
   prompt[key]={dataset:{act},closest(){return this},focus(){doc.activeElement=this},setAttribute(){},
    click(){prompt.click({target:this,stopPropagation(){}})}}
  return prompt
 }}
 const form={hidden:false},modal={ownerDocument:doc,children:[form],scrollTop:42,
  querySelector(key){return inputs[key.slice(1)]||this.children.find(el=>'#'+el.id===key)},
  contains:el=>Object.values(inputs).includes(el),append(el){this.children.push(el);this.scrollTop=0},
  setAttribute(key,value){this[key]=value}}
 const request=protectSiteEdits(modal,()=>({...state}))
 const left=[]
 return {form,inputs,state,doc,modal,left,exit:(dest='close')=>request(()=>left.push(dest)),
  prompt:()=>modal.querySelector('#discardPrompt')}
}

test('unchanged or restored site leaves immediately; checkboxes, palette and custom interval count',()=>{
 const ui=editor()
 ui.exit()
 for(const [object,key,next] of [
  [ui.inputs.name,'value','B'],[ui.inputs.url,'value','https://example.org'],[ui.inputs.per,'value',''],
  [ui.inputs.siteGroup,'value','group'],[ui.inputs.siteStar,'checked',false],[ui.inputs.interval,'value','60'],
  [ui.state,'color','green'],[ui.state,'mode','admin']
 ]){
  const original=object[key]
  object[key]=next
  ui.exit()
  assert.ok(ui.prompt(),key)
  ui.prompt().keep.click()
  object[key]=original
 }
 ui.exit('sites')
 assert.deepEqual(ui.left,['close','sites'])
})

test('a second cancel keeps mounted edits, scroll and focus; discard honors the latest destination',()=>{
 const ui=editor()
 ui.inputs.name.value='Edited'
 ui.exit()
 assert.equal(ui.form.hidden,true)
 assert.equal(ui.doc.activeElement,ui.prompt().keep)
 ui.exit()
 assert.equal(ui.form.hidden,false)
 assert.equal(ui.modal.scrollTop,42)
 assert.equal(ui.doc.activeElement,ui.inputs.name)
 assert.equal(ui.inputs.name.value,'Edited')
 assert.equal(ui.modal['aria-labelledby'],'panelTitle')
 ui.exit('sites')
 ui.prompt().discard.click()
 assert.deepEqual(ui.left,['sites'])
})

test('credentials only count when populated, and are never rendered in confirmation',()=>{
 for(const id of ['key','email','password','code']){
  const ui=editor(id==='key'?'key':'admin')
  ui.inputs[id]={value:'dummy-input'}
  ui.exit()
  assert.doesNotMatch(ui.prompt().innerHTML,/dummy-input/)
  ui.prompt().keep.click()
  assert.equal(ui.inputs[id].value,'dummy-input')
  ui.inputs[id].value=''
  ui.exit()
  assert.deepEqual(ui.left,['close'])
 }
})

test('admin remember changes, pending verification and re-login remain guarded',()=>{
 for(const [key,value] of [['remember',false],['stage','otp'],['login',1]]){
  const ui=editor('admin')
  ui.state[key]=value
  ui.exit()
  assert.ok(ui.prompt())
  assert.deepEqual(ui.left,[])
 }
})
