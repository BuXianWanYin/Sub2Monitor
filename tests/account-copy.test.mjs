import assert from 'node:assert/strict'
import {test} from 'node:test'
import {accountCopies} from '../src/desktop/account-copy.cjs'
import {rendererResult} from '../src/desktop/platform.cjs'
const full='example+worker@example.invalid [00000000-0000-4000-8000-000000000001]'
function setup(){
 const t=Date.now(),out=[]
 let clock=t
 const c=accountCopies({writeText:name=>out.push(name)},()=>clock)
 const insert=(id,index=1,name=full,at=t,code=429)=>{
  const reply=rendererResult('alerts',{items:[{id:String(index),code,at,account:name}],issue:'',authFailed:false,limited:false})
  return c.observe('alerts',{id},reply).items[0]?.copyRef
 }
 return {out,c,t,insert,advance:ms=>clock=t+ms}
}
test('main copy: keep full name, plus and bracket suffix; reject arbitrary input',()=>{
 const {c,insert,out}=setup()
 const ref=insert('x')
 assert.equal(typeof ref,'string')
 assert.equal(c.write(full),false)
 assert.equal(c.write({ref}),false)
 assert.equal(c.write(ref),true)
 assert.deepEqual(out,[full])
})
test('older list page and open details retain correct identity; cross-site IDs never collide',()=>{
 const {c,insert,out,t}=setup()
 const x=insert('x'),y=insert('y',1,'second')
 assert.notEqual(x,y)
 for(let i=2;i<103;i++)insert('x',i,'item'+i,t+i)
 assert(c.write(x)&&c.write(y))
 assert.deepEqual(out,[full,'second'])
 for(let i=103;i<161;i++)insert('x',i,'item'+i,t+i)
 assert(!c.write(x));assert(c.write(y))
})
test('expiry, editing, remove, pause, logout and permission loss clear old copy refs',()=>{
 for(const op of ['save','remove','toggle','logout','alerts','poll','expiry']){
  const {c,insert,advance}=setup()
  const ref=insert('x')
  if(op==='expiry')advance(3600001)
  else c.observe(op,{id:'x'},op==='alerts'?{items:[],issue:'未授权'}:op==='poll'?{authFailed:true}:[])
  assert(!c.write(ref),op)
 }
})
test('never copy unknown identities and report OS failures',()=>{
 const {insert}=setup()
 assert.equal(insert('x',1,''),undefined)
 assert.equal(insert('x',1,'Bearer sample'),undefined)
 const c=accountCopies({writeText(){throw Error('clipboard busy')}})
 const f=c.observe('alerts',{id:'x'},{items:[{id:'1',code:529,at:Date.now(),account:full}]})
 assert.equal(c.write(f.items[0].copyRef),false)
})
