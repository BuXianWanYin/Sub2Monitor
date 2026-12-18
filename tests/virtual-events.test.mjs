import {test} from 'node:test'
import assert from 'node:assert/strict'
import {eventRange,eventOffset} from '../src/ui/virtual-events.mjs'

test('virtual alert list renders viewport, two guards on each edge and at most one focused row',()=>{
 const range=eventRange(150,37*70+4,388,37)
 assert.equal(range.length,15)
 assert.equal(range[0],68)
 assert.equal(range.at(-1),82)
 assert.deepEqual(eventRange(150,37*70+4,388,37,3),[3,...range])
 assert.deepEqual(eventRange(150,37*70+4,388,37,77),range)
 assert.deepEqual(eventRange(150,37*70+4,388,37,149),[...range,149])
 assert.deepEqual(eventRange(3,0,388,37),[0,1,2])
 assert.equal(eventRange(150,6450-135,135,43).at(-1),149)
 assert.equal(eventRange(150,0,135,43).length,6)
})
test('anchor uses full event identity and preserves fractional row through insertion, expiry and zoom',()=>{
 const old=Array.from({length:150},(_,id)=>({id,site:{id:'A'},code:429}))
 const added=[{id:70,site:{id:'B'},code:429},{id:70,site:{id:'A'},code:529},...old]
 const top=70*37+4
 assert.equal(eventOffset(old,added,0,37,37),0)
 assert.equal(eventOffset(old,added,top,37,37),top+74)
 assert.equal(eventOffset(old,old.slice(4),top,37,37),top-148)
 assert.equal(eventOffset(old,old,74,37,43),86)
})
