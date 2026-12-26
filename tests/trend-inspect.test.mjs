import test from 'node:test'
import assert from 'node:assert/strict'
import {hoverPoint,nearest,sampleAt,visibleTrends,updateComparison} from '../src/ui/trend-inspect.mjs'
import {renderPools} from '../src/ui/pool-cards.mjs'

const site=id=>({id,name:id,interval:10,per:20})
test('hover snaps by X but comparisons use timestamps, not X or the latest frame',()=>{
 const points=[{x:4,t:10000,v:5},{x:250,t:20000,v:0},{x:496,t:30000,v:7}]
 assert.equal(nearest(points,248,'x'),points[1])
 assert.equal(nearest(points,500,'x'),points[2])
 assert.equal(sampleAt(points,19000,10),points[1])
 assert.equal(sampleAt(points,25000,10),points[2])
 assert.equal(sampleAt(points,35001,10),null)
 assert.equal(sampleAt(points,35001,15),points[2])
 for(const xy of [null,[],[points[0],points[2]],[{v:null,t:20000}],[{v:-1,t:20000}]]){
  assert.equal(sampleAt(xy,20000,10),null)
 }
})
test('hover respects the plot inset and avoids selecting across a long gap',()=>{
 const xy=[{x:4,t:0,v:0},{x:496,t:3600000,v:9}]
 const row={xy,msPerX:3600000/492,graphKey:{site:site('A')}}
 assert.equal(hoverPoint(row,0,true),xy[0])
 assert.equal(hoverPoint(row,500,true),xy[1])
 assert.equal(hoverPoint(row,250,true),null)
 assert.equal(hoverPoint({...row,xy:[]},250,true),null)
})

test('current first, shared pools once, no folded, filtered or disabled sites',()=>{
 const sites=['pool','front','hidden','paused'].map(site)
 sites.at(-1).enabled=false
 assert.deepEqual(visibleTrends(sites,['pool','front','paused','pool'],'front'),[sites[1],sites[0]])
})

class Node {
 children=[];dataset={};style={setProperty(){}}
 classList={add(){},remove(){},toggle(){},contains:cls=>this.className?.split(' ').includes(cls)}
 setAttribute(){}
 removeAttribute(){}
 replaceChildren(){this.children=[]}
 append(child){child.parentNode=this;this.children.push(child)}
 get firstElementChild(){return this.children[0]}
}
function mock(t){
 const prev=globalThis.document
 globalThis.document={createElement:()=>new Node()}
 t.after(()=>{if(prev)globalThis.document=prev;else delete globalThis.document})
}

test('missing samples stay unknown and the same label nodes survive scrubbing',t=>{
 mock(t)
 const sites=['A','<B>','C'].map(site),hint=new Node()
 const rows=new Map([['<B>',{xy:[{t:8000,v:9}],frame:{users:88}}],['C',{xy:[]}]])
 updateComparison(hint,sites,rows,{t:10000,v:0},'00:00:10')
 assert.deepEqual(hint.lines.map(line=>line.value.textContent),['0','≈ 9','—'])
 const label=hint.children[2].firstElementChild
 assert.equal(label.textContent,'<B>')
 updateComparison(hint,sites,rows,{t:20000,v:15},'00:00:20')
 assert.equal(hint.children[2].firstElementChild,label)
 assert.deepEqual(hint.lines.map(line=>line.value.textContent),['15','—','—'])
})

test('front title follows distinct capacity sources even when hidden or total is unchanged',t=>{
 mock(t)
 const cards=new Node()
 const front={site:site('A'),frame:{available:3,users:20},key:'A',role:'front',own:true,need:1,chart:''}
 const b={site:site('B'),frame:{available:7}}
 const c={site:site('C'),frame:null}
 front.capacity=[front,b,b,c]
 const read=()=>{
  renderPools(cards,[front],{minutes:5})
  return cards.firstElementChild.children[1].children[3].title
 }
 assert.match(read(),/2\/3 在线.*最低仅按前端并发计算.*\n自有 · A：3\n关联 · B：7\n关联 · C：离线/)
 b.frame.available=0;c.frame={users:3,available:7}
 assert.match(read(),/关联 · B：0\n关联 · C：7/)
 c.frame.available=null
 assert.match(read(),/关联 · C：—（暂无可用数）/)
})
