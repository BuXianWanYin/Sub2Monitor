import test from 'node:test'
import assert from 'node:assert/strict'
import {trendColors,trendColor,nextColor,colorPicker} from '../src/ui/trend-colors.mjs'
test('16 named choices in the cool spectrum, one active selection',()=>{
 assert.equal(trendColors.length,16)
 assert.equal(new Set(trendColors.map(([c])=>c)).size,16)
 assert.equal(new Set(trendColors.map(([,label])=>label)).size,16)
 for(const [c,name] of trendColors){
  const [r,g,b]=c.slice(1).match(/../g).map(v=>parseInt(v,16))
  assert.ok(b>r||g>r&&b>r)
  assert.equal(trendColor(c),c)
  const html=colorPicker(c)
  assert.equal(html.match(/aria-pressed="true"/g)?.length,1)
  assert.ok(html.includes('aria-label="'+name+'"'))
  assert.equal(html.match(/data-act="color"/g)?.length,16)
 }
})
test('automatic colour uses every unused hue before recycling',()=>{
 const sites=[]
 for(let i=0;i<16;i++){
  const color=nextColor(sites)
  assert.ok(!sites.some(s=>s.color===color));sites.push({color})
 }
 assert.notEqual(nextColor(sites),undefined)
})
test('old warm swatches and uppercase defaults map to non-warning colours',()=>{
 assert.equal(trendColor('#EF8B20'),'#5265ec')
 assert.equal(trendColor('#ee5776'),'#087a78')
 assert.equal(trendColor('#087CFF'),'#087dff')
 assert.equal(trendColor('#286BCA'),'#286bca')
 assert.equal(colorPicker('#286BCA').match(/aria-pressed="true"/g).length,1)
 assert.ok(!colorPicker('red;" onclick="').includes('onclick'))
})
