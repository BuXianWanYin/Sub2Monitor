import test from 'node:test'
import assert from 'node:assert/strict'
import {desktopFrames,expandFrame} from '../src/core/frame-delta.mjs'
import {rendererResult} from '../src/desktop/platform.cjs'
const fast=rendererResult('poll',{users:10,at:1,minutes:5,supplementId:7,extraAt:{502:5},extraCounts:{502:2},groupToday:4,today:42,issues:['test'],privateField:'excluded'})
const args={id:'a',supplementId:7}
test('delta rebuilds fresh DTO, not projected counts; clear removed and null fields',()=>{
 const wire=desktopFrames()
 wire('poll',args,fast)
 const full=rendererResult('supplements',{...fast,groupToday:null,today:null,extraCounts:{502:0},e429:5,extraAt:undefined,issues:[],privateField:'excluded'})
 const d=wire('supplements',args,full)
 assert.equal(d.delta,7)
 assert.equal(Object.hasOwn(d,'users'),false)
 assert.equal(Object.hasOwn(d,'privateField'),false)
 assert.deepEqual(expandFrame(fast,d),full)
 assert.equal(expandFrame({...fast,at:2},d),null)
 assert.equal(expandFrame({...fast,supplementId:6},d),null)
 assert.equal(fast.groupToday,4)
 assert.equal(wire('supplements',args,full),full)
})
test('fallback after invalidation or auth failure; old reads do not clear later frame',()=>{
 const wire=desktopFrames(),full=rendererResult('supplements',fast)
 wire('poll',args,fast)
 assert.equal(wire('supplements',{id:'a',supplementId:2},full),full)
 const d=wire('supplements',args,full)
 assert.deepEqual(d,{delta:7,at:1,minutes:5})
 assert.deepEqual(expandFrame(fast,d),full)
 wire('poll',args,fast)
 wire('toggle',args,[])
 assert.equal(wire('supplements',args,full),full)
 wire('poll',args,fast)
 const failed={...full,authFailed:true}
 assert.equal(wire('supplements',args,failed),failed)
 assert.equal(expandFrame(fast,null),null)
 assert.equal(expandFrame(fast,full),full)
})

