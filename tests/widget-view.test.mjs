import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source=readFileSync(new URL('../src/ui/widget.js',import.meta.url),'utf8')
// Minimal in-memory surface. Never open a desktop window or a real site.
class Part {
 constructor(tag='div'){
  this.tag=tag
  this.children=[]
  this.dataset={}
  this.style={setProperty(k,v){this[k]=v}}
  this.classList={
   contains:key=>this.className?.split(' ').includes(key),
   toggle:()=>{}
  }
 }
 get firstElementChild(){return this.children[0]}
 get lastElementChild(){return this.children.at(-1)}
 get textContent(){return this.children.map(c=>c.textContent??c).join('')}
 set textContent(value){this.replaceChildren(value)}
 append(...parts){for(const part of parts){if(typeof part==='object')part.parent=this;this.children.push(part)}}
 replaceChildren(...parts){this.children=[];this.append(...parts)}
 remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
 setAttribute(key,value){this.attrWrites=(this.attrWrites||0)+1;this[key]=value}
 getAttribute(key){return this[key]??null}
 addEventListener(){}
}
function scenario(instrument){
 const nodes=new Map()
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,new Part())
  return nodes.get(id)
 }
 const document={body:get('body'),documentElement:get('html'),getElementById:get,createElement:t=>new Part(t),createElementNS:(_,t)=>new Part(t),querySelectorAll:()=>[]}
 let send
 const actions=[]
 const window={addEventListener(){},sub2Widget:{listen(cb){send=cb},act(action){actions.push(action)}}}
 const context={window,document}
 instrument?.(context,get)
 vm.runInNewContext(source,context)
 return {get,actions,render:send}
}
const frame={name:'S2',total:1,online:1,color:'#00b67b',minutes:5,users:1234,today:50.32,rpm:5500,tpm:1300000,e429:0,e529:1,need:62,available:70,points:[1,5,7,null,9,11,2]}
const data={size:1,pinned:true,snapshot:frame,sites:[frame,{...frame,name:'S4'},{...frame,name:'P1'}]}
test('classic remeasures changed digit shapes only; resizing, font and mode invalidate the cache',()=>{
 const width=90
 const reads=[],triggers={}
 const {render}=scenario(({window,document},lookup)=>{
  const fields=['users','supply','today'].map(id=>{
   const el=lookup(id)
   Object.defineProperties(el,{
    clientWidth:{get(){reads.push(id);return width}},
    scrollWidth:{get(){return el.textContent.length*10}}
   })
   return el
  })
  fields[1].append(lookup('available'),lookup('need'))
  document.querySelectorAll=()=>fields
  window.addEventListener=(name,cb)=>triggers[name]=cb
  document.fonts={addEventListener:(name,cb)=>triggers[name]=cb}
 })
 const push=(values={},mode='overview',size=1)=>render({mode,size,snapshot:{...frame,...values}})
 push()
 assert.equal(new Set(reads).size,3)
 reads.length=0
 for(let i=0;i<16;i++)push({users:1300+i,available:72+i,need:64+i,today:51+i/100})
 assert.deepEqual(reads,[])
 push({users:985})
 assert.deepEqual(reads.splice(0),['users'])
 push({users:997,available:101})
 assert.deepEqual(reads.splice(0),['supply'])
 push({users:996,available:105,today:null})
 assert.deepEqual(reads.splice(0),['today'])
 for(const run of [()=>push({},'bar'),()=>push({},'overview'),()=>push({},'overview',2),triggers.resize,triggers.loadingdone]){
  run()
  assert.deepEqual(reads.splice(0),['users','supply','today'])
 }
 push({},'site')
 triggers.resize()
 assert.deepEqual(reads,[])
})
test('long numbers keep their fitted size across digit-only updates and recover on resize',()=>{
 let width=60
 const {get,render}=scenario((scope,lookup)=>{
  const today=lookup('today')
  Object.defineProperties(today,{
   clientWidth:{get(){return width}},
   scrollWidth:{get(){return today.textContent.length*8}}
  })
  scope.getComputedStyle=()=>({fontSize:'18px'})
  scope.document.querySelectorAll=()=>[today]
 })
 const push=(today,size=1)=>render({mode:'overview',size,snapshot:{...frame,today}})
 push(345678.22)
 assert.equal(get('today').style.fontSize,'12px')
 push(123456.78)
 assert.equal(get('today').style.fontSize,'12px')
 width=114
 push(123456.78,2)
 assert.equal(get('today').style.fontSize,'')
 width=60
 push(123456.78,1)
 assert.equal(get('today').style.fontSize,'12px')
 push(null)
 assert.equal(get('today').style.fontSize,'')
 assert.equal(get('today').textContent,'—')
})
for(const mode of ['site','overview'])test(mode+' skips unchanged error formatting, but updates exact totals, limits and coverage',()=>{
 const formats=[]
 const {get,render}=scenario(scope=>{
  scope.Intl={DateTimeFormat:Intl.DateTimeFormat,NumberFormat:class extends Intl.NumberFormat{
   get format(){
    const format=super.format
    return n=>{formats.push(n);return format(n)}
   }
  }}
 })
 const push=(values={})=>render({mode,size:1,snapshot:{
   ...frame,codes:[429,529,502,503],e429:1001,e529:2002,ex2:3003,ex3:4004,
   limits:[null,null,3003,null],coverage:[1,1,1,1],...values
 }})
 push({at:1000})
 const parent=mode==='overview'?get('restore'):get('rows').firstElementChild
 const strip=mode==='overview'?get('classicErrors'):parent.children.flatMap(c=>c.children).find(c=>c.classList?.contains('errors'))
 const third=strip.children[4]
 const title=parent.title
 assert.equal(third.dataset.alarm,'true')
 formats.length=0
 push({at:11000})
 assert.notEqual(parent.title,title)
 assert.deepEqual(formats,[])
 push({at:11000,limits:[null,null,3004,null]})
 assert.equal(third.dataset.alarm,'false')
 assert.ok(formats.every(n=>n===3003))
 formats.length=0
 push({at:21000,coverage:[1,1,0,1],ex2:null})
 assert.match(parent.title,/502 × —（0\/1 在线站点）/)
 assert.match(third.title,/502 × —（0\/1 在线站点）/)
 assert.ok(!formats.some(n=>[1001,2002,4004].includes(n)))
 push({minutes:15,at:21000,ex2:123456})
 assert.match(parent.title,/近 15 分钟.*502 × 123,456/)
 assert.match(third.title,/502 × 123,456/)
 assert.equal(third.dataset.alarm,'true')
})
test('combined modes render the selected sites and remove obsolete cards and totals',()=>{
 const {render,get}=scenario()
 for(const mode of ['vertical','compact','horizontal']){
  render({...data,mode})
  assert.equal(get('rows').children.length,3)
  assert.match(get('rows').textContent,/S2.*S4.*P1/)
  assert.equal(get('settings').hidden,false)
  assert.equal(get('restore').hidden,true)
  const first=get('rows').children[0],child=first.firstElementChild
  render({...data,mode,sites:[frame],filtered:true})
  assert.equal(get('name').textContent,'所选站点')
  assert.equal(get('rows').children.length,1)
  assert.equal(first.firstElementChild,child)
  render({...data,mode,sites:[],snapshot:{name:'全站监控',total:0,points:[]}})
  assert.doesNotMatch(get('rows').textContent,/S2|S4|P1/)
  assert.doesNotMatch(get('overall').textContent,/50.32/)
 }
})
test('single widget preserves null gaps, labels, zero / missing and privacy; legacy modes still restore',()=>{
 const {render,get,actions}=scenario()
 render({...data,mode:'site'})
 const row=get('rows').firstElementChild
 const graph=row.children.find(c=>c.tag==='svg')
 assert.equal(graph.children[2].d.split('M').length-1,2)
 assert.doesNotMatch(graph.children[2].d,/NaN|Infinity/)
 assert.equal(get('settings').hidden,true)
 assert.match(row.textContent,/1,234.*\$50\.32/)
 render({...data,mode:'site',snapshot:{...frame,today:null,users:0,points:[0]}})
 assert.doesNotMatch(row.textContent+row.title,/\$50\.32/)
 assert.match(row.textContent,/并发0/)
 render({...data,mode:'site',snapshot:{...frame,users:null,points:[]}})
 assert.match(row.textContent,/并发—.*等待采样/)
 for(const mode of ['overview','bar']){
  render({...data,mode})
  assert.equal(get('restore').hidden,false)
  assert.equal(get('deck').hidden,true)
  assert.equal(get('users').textContent,'1,234')
 }
 for(const action of ['size','pin','close','settings','restore'])get(action).onclick()
 assert.deepEqual(actions,['size','pin','close','settings','restore'])
})
test('a new timestamp reuses DOM, SVG and cached flat paths; actual changes update in place',()=>{
 const {render,get}=scenario()
 const send=(points,at=1,users=24)=>{
  const site={...frame,points,at,users}
  render({...data,mode:'vertical',sites:[site],snapshot:site})
 }
 send([7,7,7],5000)
 const row=get('rows').firstElementChild
 const graph=row.children.find(c=>c.tag==='svg')
 const path=graph.children[2], oldTitle=row.title, count=path.attrWrites
 const stat=get('overall').firstElementChild
 const children=[...row.children]
 send([7,7,7,7],7000)
 assert.notEqual(row.title,oldTitle)
 assert.equal(get('overall').firstElementChild,stat)
 assert.equal(path.attrWrites,count)
 children.forEach((node,i)=>assert.equal(node,row.children[i]))
 send([7,7,12],8000,112)
 assert.equal(path.attrWrites,count+1)
 assert.equal(graph.children[2],path)
 assert.match(row.textContent,/并发112/)
 assert.match(stat.textContent,/112/)
 send([7,7,null],9000,0)
 assert.equal(graph.children[3].d,'')
 send([],10000,0)
 assert.equal(graph.style.display,'none')
 send([2,0],11000,0)
 assert.equal(graph.style.display,'')
 assert.doesNotMatch(row.textContent,/等待采样/)
 assert.equal(graph.children[2],path)
})
test('classic overview reuses its path on a time-only update',()=>{
 const {render,get}=scenario()
 render({...data,mode:'overview'})
 const trace=get('trace')
 const count=trace.attrWrites
 render({...data,mode:'overview',snapshot:{...frame,at:5000,points:frame.points.slice()}})
 assert.equal(trace.attrWrites,count)
 render({...data,mode:'overview',snapshot:{...frame,at:8000,points:[2,6,9]}})
 assert.equal(trace.attrWrites,count+1)
})
test('vertically translated measurements keep normalized spark paths and update values',()=>{
 const {render,get}=scenario()
 const push=(users,points)=>render({...data,mode:'site',snapshot:{...frame,users,points}})
 push(8,[1,4,8])
 const row=get('rows').firstElementChild
 const graph=row.children.find(n=>n.tag==='svg')
 const writes=()=>graph.children.map(n=>n.attrWrites)
 const before=writes()
 push(18,[11,14,18])
 assert.deepEqual(writes(),before)
 assert.match(row.title,/并发 18/)
 push(18,[11,18,18])
 assert.notDeepEqual(writes(),before)
})

test('coverage is in the tooltip per configured code, without affecting threshold color',()=>{
 const {render,get}=scenario()
 const p={...frame,online:2,total:3,codes:[502,503],limits:[1,1],coverage:[2,1],e429:0,e529:null}
 render({...data,mode:'vertical',snapshot:p})
 const badge=get('totals').firstElementChild
 assert.match(get('totals').title,/502 × 0（2\/2 在线站点）.*503 × —（1\/2 在线站点）/)
 assert.equal(badge.children[2].dataset.alarm,'false')
 assert.match(badge.children[2].title,/503 × —（1\/2 在线站点）/)
 render({...data,mode:'vertical',snapshot:{...p,e529:1,coverage:[2,2]}})
 assert.equal(badge.children[2].dataset.alarm,'true')
 assert.match(badge.children[2].title,/503 × 1（2\/2 在线站点）/)
 render({...data,mode:'vertical',snapshot:{...p,coverage:[1,0]}})
 assert.match(get('totals').title,/502 × 0（1\/2 在线站点）/)
 render({...data,mode:'vertical',snapshot:{...p,coverage:[1,0],errorOnline:1}})
 assert.match(get('totals').title,/502 × 0（1\/1 在线站点）.*503 × —（0\/1 在线站点）/)
 render({...data,mode:'bar',snapshot:p})
 assert.match(get('restore').title,/1\/2 在线站点/)
 render({...data,mode:'site',snapshot:{...p,total:1,online:0,e429:null,e529:null,coverage:[0,0]}})
 assert.match(get('rows').firstElementChild.title,/无在线站点/)
})

test('widget RPM uses uppercase K in every visible readout while tooltips retain exact numbers',()=>{
 const {render,get}=scenario()
 for(const mode of ['vertical','horizontal','site','overview','bar']){
  for(const [rpm,label,exact] of [[999,'999','999'],[1000,'1K','1,000'],[2810,'2.81K','2,810'],[3600.5,'3.6K','3,600.5'],[null,'—','—']]){
   const snapshot={...frame,rpm}
   render({...data,mode,snapshot,sites:[snapshot]})
   const legacy=mode==='overview'||mode==='bar'
   const node=legacy?get('restore'):mode==='vertical'?get('totals'):get('rows').firstElementChild
   if(legacy)assert.equal(get('rpm').textContent,label)
   else assert.ok(node.textContent.includes('RPM'+label),mode+': '+node.textContent)
   assert.ok(node.title.includes('RPM '+exact+' · TPM'),mode+': '+node.title)
  }
 }
})

// Keep slot order and per-code status intact when the number of rows changes.
// Pixel bounds and wrapping are covered separately in an actual browser.
for(const mode of ['site','overview'])test(mode+' updates 2 → 4 → 1 → 12 → 4 codes with counts, coverage and thresholds',()=>{
 const {render,get}=scenario()
 const strip=()=>mode==='overview'?get('classicErrors'):get('rows').firstElementChild.children
  .flatMap(child=>child.children).find(n=>n.classList?.contains('errors'))
 const four=[429,529,502,503], all=[400,401,403,404,422,423,429,500,502,503,504,529]
 const online=mode==='site'?1:2
 for(const codes of [[502,503],four,[529],all,[...four].reverse(),four]){
  const snapshot={...frame,codes,online,total:mode==='site'?1:3,coverage:[],limits:[]}
  const expected=codes.map((code,i)=>{
   const key=i===0?'e429':i===1?'e529':'ex'+i
   const n=code===429?12500:code===529?0:code===502?null:code+2
   snapshot[key]=n
   snapshot.coverage[i]=n===null?online-1:online
   snapshot.limits[i]=code===429?12500:code===503?506:1
   const exact=n===null?'—':n.toLocaleString('en-US')
   return {label:String(code),count:code===429?'12.5k':exact,
    alarm:String(n!==null&&n>=snapshot.limits[i]),
    title:code+' × '+exact+'（'+snapshot.coverage[i]+'/'+online+' 在线站点）'}
  })
  render({...data,mode,snapshot})
  const group=strip()
  assert.equal(group.children.length,codes.length*2)
  const parent=mode==='site'?get('rows').firstElementChild:get('restore')
  assert.ok(parent.title.includes(expected.map(e=>e.title).join('，')))
  for(const [i,e] of expected.entries()){
   const badge=group.children[2*i], number=group.children[2*i+1]
   assert.equal(badge.textContent,e.label)
   assert.equal(number.textContent,e.count)
   assert.equal(badge.title,e.title)
   assert.equal(badge.dataset.alarm,e.alarm)
  }
  if(mode==='overview'){
   assert.equal(group.children[0],get('codeA'))
   if(codes.length>1)assert.equal(group.children[2],get('codeB'))
  }
 }
})

test('Mac capsule displays total, online count, real sparkline and RPM; no expense or site label',()=>{
 const {render,get,actions}=scenario()
 render({...data,mode:'capsule'})
 const card=get('restore')
 assert.equal(get('body').dataset.mode,'capsule')
 assert.match(card.textContent,/1,234/)
 assert.match(card.textContent,/1\/1/)
 assert.match(card.textContent,/5.5K/)
 assert.doesNotMatch(card.textContent,/S2|消费|\$/)
 const graph=card.children.find(x=>x.tag==='svg')
 assert.ok(graph.children.some(c=>c.tag==='path'&&c.d?.includes('M')))
 render({...data,mode:'capsule',snapshot:{...frame,users:null,points:[]}})
 assert.match(card.textContent,/等待采样/)
 card.onclick()
 get('close').onclick()
 assert.deepEqual(actions,['restore','close'])
})
