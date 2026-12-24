import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../src/ui/app.mjs',import.meta.url),'utf8')
const code=source.slice(source.indexOf('function sizePoolRows('),source.indexOf('function resizeFeed('))
function board(count,bills,extra=0){
 const heights=Array.from({length:count},()=>[28,38,19]).flat()
 heights.push(...Array(bills).fill(29))
 heights[0]+=extra
 const cards={dataset:{},childElementCount:count,classList:{contains:name=>name==='board-pools'},
  querySelectorAll:()=>heights.map(height=>({getBoundingClientRect:()=>({height})})),
  querySelector:()=>count>2?{}:null}
 const update=runInNewContext(code+';sizePoolRows',{cards})
 return {cards,size:h=>({...update(h),density:cards.dataset.density})}
}
test('divider keeps the full chart and all six-pixel seams when switching density',()=>{
 const {cards,size}=board(2,2)
 const expected={minimum:326,preferred:586}
 assert.deepEqual(size(586),{...expected,density:'full'})
 assert.deepEqual(size(467),{...expected,density:'compact'})
 assert.deepEqual(size(326),{...expected,density:'dense'})
 assert.deepEqual(size(586),{...expected,density:'full'})
 assert.deepEqual(size(0),{density:'full'})
 cards.childElementCount=0
 assert.deepEqual(size(467),{density:'full'})
})
test('inline pool sizing charges text height once per actual line and bill',()=>{
 const {size}=board(5,2)
 const expected={minimum:737,preferred:872}
 assert.deepEqual(size(872),{...expected,density:'compact'})
 assert.deepEqual(size(737),{...expected,density:'dense'})
 assert.deepEqual(size(488),{...expected,density:'dense'})
 assert.equal(board(5,2,21).size(872).minimum,expected.minimum+21)
 assert.equal(board(5,0).size(872).preferred,expected.preferred-58)
 assert.equal(board(6,2).size(872).minimum,expected.minimum+6+85+46)
})
