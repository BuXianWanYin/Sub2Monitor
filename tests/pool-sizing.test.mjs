import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../src/ui/app.mjs',import.meta.url),'utf8')
const code=source.slice(source.indexOf('function sizePoolRows('),source.indexOf('function resizeFeed('))
test('divider shares all available height between visible rows, preserving 6px seams',()=>{
 const props=new Map()
 const cards={dataset:{},childElementCount:2,classList:{contains:name=>name==='board-pools'},
  style:{setProperty:(key,value)=>props.set(key,value),getPropertyValue:key=>props.get(key)}}
 const update=runInNewContext(code+';sizePoolRows',{cards})
 const size=height=>{update(height);return [props.get('--pool-slot'),cards.dataset.density]}
 assert.deepEqual(size(627),['310.50px','full'])
 assert.deepEqual(size(467),['230.50px','compact'])
 assert.deepEqual(size(627),['310.50px','full'])
 cards.childElementCount=5
 assert.deepEqual(size(654),['126.00px','dense'])
 assert.deepEqual(size(800),['155.20px','dense'])
 assert.deepEqual(size(0),['155.20px','dense'])
 cards.childElementCount=0
 assert.deepEqual(size(650),['155.20px','dense'])
})
