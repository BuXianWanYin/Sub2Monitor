import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {renderStations} from '../src/ui/stations.mjs'

// Tiny offline DOM to check identity, ordering and which subtrees are written.
class Node {
  constructor(tag){
    this.tag=tag
    this.children=[]
    this.attrs={}
    this.dataset={}
    this.style={setProperty(k,v){this[k]=v}}
    this.content=''
    this.paints=0
  }
  set innerHTML(s){this.content=s;this.paints++}
  get textContent(){return [this.content,...this.children.map(n=>n.textContent)].join('')}
  set textContent(s){this.content=s}
  get firstElementChild(){return this.children[0]}
  getAttribute(k){return this.attrs[k]}
  setAttribute(k,v){this.attrs[k]=v}
  contains(el){return this===el||this.children.some(c=>c.contains(el))}
  append(el){el.parentElement=this;this.children.push(el)}
  insertBefore(el,at){
    el.remove();el.parentElement=this
    this.children.splice(at?this.children.indexOf(at):this.children.length,0,el)
  }
  remove(){const list=this.parentElement.children;list.splice(list.indexOf(this),1)}
  replaceChildren(){this.children=[]}
  all(){return [this,...this.children.flatMap(el=>el.all())]}
}
function mount(t){
  const saved=globalThis.document
  globalThis.document={createElement:tag=>new Node(tag),activeElement:null}
  t.after(()=>{if(saved)globalThis.document=saved;else delete globalThis.document})
  return new Node('section')
}
function station(id){
  return {
    site:{id,name:id,enabled:true,per:20,color:'#0088ff'},
    frame:{users:199,rpm:1200,available:9,ram:84,cpu:90,ttft:532,tpm:4e5,e429:12,e529:0,minutes:5,today:74.3,total:583.42,tokens:4500},
    chart:'<svg></svg>'
  }
}
test('ledger reuses articles, trend nodes and controls through polling, reordering and removal',t=>{
  const cards=mount(t),a=station('A'),b=station('B')
  renderStations(cards,[a,b])
  const [head,row,other]=cards.children
  const graph=row.children.find(n=>n.className==='plot st-plot')
  assert.equal(graph.paints,1)
  assert.equal(row.dataset.tone,'low')
  assert.match(row.textContent,/最低 10/)
  assert.equal(row.all().filter(n=>n.dataset.act==='detail').length,2)
  const updated={...a,frame:{...a.frame,users:111},chart:'<svg>1</svg>'}
  renderStations(cards,[b,updated],{sort:'users',ascending:false})
  assert.equal(head.children[1].dataset.order,'desc')
  assert.equal(cards.children[1],other)
  assert.equal(cards.children[2],row)
  assert.equal(graph.paints,2)
  assert.equal(other.children.find(n=>n.className==='plot st-plot').paints,1)
  assert.equal(row.dataset.tone,'normal')
  renderStations(cards,[updated])
  assert.equal(cards.children[1],row)
  assert.equal(cards.children.length,2)
  assert.equal(graph.paints,2)
})
test('ledger respects amount privacy and current range, distinguishes HTTP 423 and authentication',t=>{
  const cards=mount(t),a=station('A')
  const strings=()=>cards.all().map(n=>[n.textContent,n.title]).flat().join(' ')
  const codes=()=>cards.all().filter(n=>n.dataset.act==='related').map(b=>b.children[1].textContent)
  renderStations(cards,[a],{usage:true})
  assert.match(strings(),/\$74\.30/)
  assert.deepEqual(codes(),['12','0'])
  renderStations(cards,[a],{usage:true,costs:false,minutes:30})
  assert.deepEqual(codes(),['—','—'])
  assert.doesNotMatch(strings(),/74\.30|583\.42/)
  renderStations(cards,[a],{usage:false})
  assert.doesNotMatch(strings(),/74\.30|583\.42/)
  renderStations(cards,[{...a,frame:{issues:['并发：HTTP 423']}}])
  assert.match(strings(),/受限 423/)
  renderStations(cards,[{...a,frame:{authFailed:true}}])
  assert.match(strings(),/需登录/)
})
test('unchanged station snapshots do not rewrite attributes; gauge and title changes still propagate',t=>{
 const cards=mount(t),a=station('A'),opts={usage:true}
 renderStations(cards,[a],opts)
 const writes=[]
 for(const el of cards.all()){
  for(const key of ['style','dataset','attrs'])el[key]=new Proxy(el[key],{
   set(obj,k,v){writes.push(key+'.'+String(k));obj[k]=v;return true}
  })
  for(const k of ['className','hidden','title']){
   let value=el[k]
   Object.defineProperty(el,k,{get(){return value},set(v){writes.push(k);value=v}})
  }
 }
 renderStations(cards,[{...a,frame:{...a.frame}}],opts)
 assert.deepEqual(writes,[])
 renderStations(cards,[{...a,frame:{...a.frame,cpu:32,available:20}}],opts)
 assert.ok(writes.includes('title'))
 assert.ok(writes.includes('className'))
 assert.ok(writes.includes('style.width'))
 assert.equal(cards.children[1].dataset.tone,'normal')
})
