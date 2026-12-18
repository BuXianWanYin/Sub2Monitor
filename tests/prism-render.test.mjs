import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {renderPrism} from '../src/ui/prism.mjs'

// Offline mini-DOM. Detect writes to the chart instead of relying on screenshots.
class Node {
  constructor(tag) {
    this.tag=tag
    this.children=[]
    this.dataset={}
    this.attrs={}
    this.className=''
    this.content=''
    this.style={setProperty(k,v){this[k]=v}}
    this.paints=0
  }
  get textContent(){return this.content+this.children.map(n=>n.textContent).join('')}
  set textContent(s){this.content=String(s)}
  set innerHTML(s){this.content=s;this.paints++}
  get firstElementChild(){return this.children[0]??null}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]??null}
  contains(el){return this===el||this.children.some(n=>n.contains(el))}
  append(...nodes){nodes.forEach(n=>this.insertBefore(n,null))}
  insertBefore(n,at){
    if(n===at)return
    n.remove()
    n.parentElement=this
    this.children.splice(at?this.children.indexOf(at):this.children.length,0,n)
  }
  remove(){
    if(!this.parentElement)return
    const siblings=this.parentElement.children
    siblings.splice(siblings.indexOf(this),1)
    this.parentElement=null
  }
  replaceChildren(...nodes){for(const n of [...this.children])n.remove();this.append(...nodes)}
  all(){return [this,...this.children.flatMap(n=>n.all())]}
  find(name){return this.all().find(n=>n.className.split(' ').includes(name))}
}
function mount(t){
  const saved=globalThis.document
  globalThis.document={createElement:tag=>new Node(tag),activeElement:null}
  t.after(()=>{if(saved)globalThis.document=saved;else delete globalThis.document})
  return new Node('section')
}
function station(id,extra={}){
  return {
    site:{id,name:id,color:'#167bfc',enabled:true,per:20},
    frame:{at:123000,users:199,available:9,rpm:1250,tpm:960000,cpu:46,ram:89,sla:99.97,ttft:742,
      minutes:5,e429:12,e529:0,today:74.3,total:583.42,tokens:4560,issues:[],...extra},
    chart:'<svg data-sample="'+id+'"></svg>'
  }
}
const codes=row=>row.all().filter(n=>n.dataset.act==='related').map(b=>[String(b.dataset.code),b.children.at(-1).textContent])
const strings=row=>row.all().flatMap(n=>[n.textContent,n.title,...Object.values(n.attrs)]).join(' ')

test('Prism readouts retain full accessible values without duplicate visual fragments',t=>{
 const cards=mount(t),s=station('S2')
 s.site.starred=true
 const when=new Date(2026,9,19,15,43,18).getTime()
 const draw=(changes={},options={})=>renderPrism(cards,[{...s,frame:{...s.frame,users:10021,
   rpm:2811.5,tokens:42800,sampleAt:when,statsAt:when,systemAt:when,...changes}}],{usage:true,...options})
 draw()
 const row=cards.firstElementChild
 const field=k=>row.find('pr-'+k).getAttribute('aria-label')
 const groups=row.all().filter(n=>n.getAttribute('role')==='group')
 assert.equal(groups.length,11)
 for(const n of groups){
  assert.ok(n.getAttribute('aria-label'))
  assert.ok(n.children.every(c=>c.getAttribute('aria-hidden')==='true'))
 }
 for(const el of row.all().filter(n=>n.tag==='button'||n.className==='plot pr-plot')){
  assert.ok(el.getAttribute('aria-label'))
  for(let n=el;n;n=n.parentElement)assert.notEqual(n.getAttribute('aria-hidden'),'true')
 }
 assert.match(field('name'),/已星标.*S2.*缺 493.*查看详情/)
 assert.match(field('users'),/实时并发 10,021.*15:43:18/)
 assert.match(field('rpm'),/RPM 2,811.5.*TPM 960,000.*15:43:18/)
 assert.match(field('available'),/可用 9 .*最低 502.*每号 20 并发/)
 assert.match(field('cpu'),/CPU 46.0%.*15:43:18/)
 assert.match(field('ram'),/RAM 89.0%.*15:43:18/)
 assert.match(field('sla'),/SLA .*99.97%/)
 assert.match(field('ttft'),/TTFT .*742 毫秒/)
 assert.match(field('tokens'),/今日 Token 42,800.*15:43:18/)
 assert.match(field('tpm'),/TPM .*960,000/)
 assert.match(field('today'),/今日消费 .*74.30.*15:43:18/)
 assert.match(field('total'),/累计消费 .*583.42.*15:43:18/)
 draw({ttft:null,available:678},{compact:true,costs:false})
 assert.doesNotMatch(field('ttft'),/742|毫秒/)
 assert.match(field('available'),/可用 678/)
 assert.equal(field('today'),'今日消费 已隐藏')
 assert.doesNotMatch(strings(row),/74\.30|583\.42/)
 draw({},{usage:false})
 assert.equal(field('today'),'')
 assert.equal(field('tokens'),'')
})

test('prism keeps station identity and changes only the affected curve',t=>{
  const cards=mount(t), a=station('S2'), b=station('S4')
  renderPrism(cards,[a,b],{minutes:5})
  const [row,other]=cards.children,graph=row.find('plot')
  assert.equal(row.tag,'article')
  assert.equal(row.dataset.id,a.site.id)
  assert.equal(row.dataset.tone,'low')
  assert.equal(row.all().filter(n=>n.dataset.act==='detail').length,2)
  assert.deepEqual(codes(row),[['429','12'],['529','0']])
  assert.equal(graph.paints,1)
  const updated={...a,frame:{...a.frame,at:133000,users:111},chart:'<svg>next</svg>'}
  renderPrism(cards,[b,updated],{minutes:5})
  assert.equal(cards.children[0],other)
  assert.equal(cards.children[1],row)
  assert.equal(row.dataset.tone,'normal')
  assert.equal(row.find('plot'),graph)
  assert.equal(graph.paints,2)
  assert.equal(other.find('plot').paints,1)
  renderPrism(cards,[{...updated,frame:{...updated.frame,at:143000}}],{minutes:5})
  assert.equal(cards.children.length,1)
  assert.equal(cards.children[0],row)
  assert.equal(graph.paints,2)
  renderPrism(cards,[],{minutes:5})
  assert.equal(cards.children.length,0)
  renderPrism(cards,[b],{minutes:5})
  assert.equal(cards.firstElementChild.dataset.id,b.site.id)
})
test('incremental Prism fields retain exact values, fresh timestamps and usage privacy',t=>{
 const cards=mount(t),a=station('S2',{sampleAt:123000,systemAt:123000,statsAt:123000})
 const draw=(extra={},costs=true)=>renderPrism(cards,[{...a,frame:{...a.frame,...extra}}],{usage:true,costs})
 draw()
 const row=cards.firstElementChild
 const fields=['pr-users','pr-cpu','pr-rpm','pr-today'].map(c=>row.find(c))
 const old=fields.map(el=>el.title)
 draw({sampleAt:130000,systemAt:130000,statsAt:130000})
 for(const [i,el] of fields.entries())assert.notEqual(el.title,old[i])
 draw({rpm:2188,cpu:91,available:13},false)
 assert.match(row.find('pr-rpm').title,/2,188/)
 assert.equal(row.find('pr-available').dataset.low,'false')
 assert.equal(row.find('pr-cpu').find('pr-ring').dataset.level,'hot')
 assert.doesNotMatch(strings(row),/74\.30|583\.42/)
 draw()
 assert.match(row.find('pr-today').title,/74\.30/)
})

for(const compact of [false,true]){
  const mode=compact?'compact':'hybrid'
  test('prism '+mode+' guards amounts, recomputes range and keeps hidden fields off tooltips',t=>{
    const cards=mount(t), a=station('A')
    const draw=(usage,costs,minutes=5)=>{
      renderPrism(cards,[a],{usage,costs,minutes,compact})
      return cards.firstElementChild
    }
    const row=draw(true,true)
    assert.equal(String(row.dataset.compact),String(compact))
    assert.match(strings(row),/\$74\.30/)
    assert.match(strings(row),/\$583\.42/)
    assert.match(row.find('pr-usage').textContent,/Token/)
    assert.match(row.find('pr-usage').textContent,/TPM/)
    const hidden=draw(true,false,30)
    assert.doesNotMatch(strings(hidden),/74\.30|583\.42/)
    assert.match(hidden.textContent,/••••/)
    assert.deepEqual(codes(hidden),[['429','—'],['529','—']])
    const folded=draw(false,true)
    assert.ok(folded.find('pr-usage').hidden)
    assert.doesNotMatch(strings(folded),/74\.30|583\.42/)
    assert.deepEqual(codes(folded),[['429','12'],['529','0']])
    assert.match(draw(true,true).textContent,/\$74\.30/)
  })
  test('prism '+mode+' distinguishes load boundaries, missing data and HTTP 423',t=>{
    const cards=mount(t)
    const draw=frame=>{
      renderPrism(cards,[{...station('A'),frame}],{minutes:5,compact})
      return cards.firstElementChild
    }
    for(const [cpu,ram,cpuLevel,ramLevel] of [[79,80,'normal','warm'],[89,90,'warm','hot'],[0,null,'normal','none']]){
      const row=draw({users:10,cpu,ram})
      for(const [which,level] of [['pr-cpu',cpuLevel],['pr-ram',ramLevel]]){
        assert.equal(row.find(which).all().find(n=>n.tag==='i').dataset.level,level)
      }
    }
    const locked=draw({issues:['并发：HTTP 423']})
    assert.match(strings(locked),/受限 423/)
    assert.doesNotMatch(strings(locked),/需登录/)
    assert.match(strings(draw({authFailed:true})),/需登录/)
    assert.doesNotMatch(strings(draw({users:0,available:0})),/需登录|未连接|受限 423/)
  })
}

test('prism remounts after a different layout and keeps a long name as literal label text',t=>{
  const cards=mount(t), a=station('S4')
  a.site.name='<b>云层：东区及备用</b>'
  a.site.starred=true
  renderPrism(cards,[a],{usage:true})
  const old=cards.firstElementChild
  assert.equal(old.find('pr-alias').textContent,'★ '+a.site.name)
  assert.equal(old.find('pr-alias').paints,0)
  const foreign=new Node('article')
  foreign.dataset.id=a.site.id
  cards.replaceChildren(foreign)
  renderPrism(cards,[a],{usage:false,compact:true})
  const current=cards.firstElementChild
  assert.notEqual(current,old)
  assert.notEqual(current,foreign)
  assert.equal(current.dataset.id,a.site.id)
  assert.equal(current.dataset.compact,'true')
  assert.equal(current.find('plot').paints,1)
  assert.doesNotMatch(strings(current),/74\.30|583\.42/)
  renderPrism(cards,[a],{usage:true,compact:false})
  assert.equal(current.dataset.compact,'false')
  assert.equal(current.find('plot').paints,1)
})
