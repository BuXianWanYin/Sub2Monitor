import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {preset,topology,snapshot,projection,groupBoard,groupTotals,poolCapacity,frontAvailable} from '../src/ui/pool-groups.mjs'
import {renderPools} from '../src/ui/pool-cards.mjs'
import {renderPrism} from '../src/ui/prism.mjs'
import {renderStations} from '../src/ui/stations.mjs'
import {choices,setChoices} from '../src/ui/error-options.mjs'
import {order,widgetFrames} from '../src/ui/layout.mjs'

function fixture(){
 const sites=['S2','S4','P1','P2','P3'].map((name,i)=>({id:'id'+i,name,enabled:true,interval:10,per:20}))
 const [a,b,c,d,e]=sites.map(s=>s.id)
 const map=topology(sites)
 for(const id of [c,d,e])map.set(id,{id,role:'pool',own:false,bill:false,parents:[a],open:false})
 map.get(a).own=false
 const rows=new Map(sites.map(({id},i)=>[id,{frame:{at:100000,users:[912,515,310,352,250][i],
   today:[20,80,500,500,500][i],total:[100,300,900,900,900][i],
   tokens:[32,28,7,8,9][i],available:[134,131,54,48,32][i],rpm:40,tpm:510,minutes:5}}]))
 const items=()=>sites.filter(s=>s.enabled).map(site=>({site,frame:rows.get(site.id).frame,
   need:Math.ceil(rows.get(site.id).frame.users/site.per),history:[],...map.get(site.id),billable:map.get(site.id).bill}))
 return {a,b,c,d,e,sites,rows,map,items}
}
test('default S2/S4 only: do not infer any backend assignments',()=>{
 const {sites}=fixture(),m=topology(sites)
 assert.deepEqual(projection(sites,m).billing.map(s=>s.name),['S2','S4'])
 assert.equal(m.get('id3').role,'solo')
 assert.equal(m.get('id0').open,false)
})
test('only fronts at rest; expand all children without extra billing',()=>{
 const {sites,map,items,a,rows}=fixture()
 assert.deepEqual(groupBoard(items(),map).map(i=>i.site.name),['S2','S4'])
 const before=groupTotals(sites,map,rows)
 map.get(a).open=true
 const cards=groupBoard(items(),map)
 assert.deepEqual(cards.map(i=>i.site.name),['S2','P1','P2','P3','S4'])
 assert.equal(cards.filter(s=>s.bill).length,2)
 assert.deepEqual(poolCapacity(cards[0].capacity),{online:3,available:134})
 assert.equal(cards[0].need,46);assert.equal(before.need,72)
 assert.deepEqual(groupTotals(sites,map,rows),before)
 assert.equal(before.total,400);assert.equal(before.today,100);assert.equal(before.users,1427)
 assert.equal(before.tokens,60);assert.equal(before.tpm,1020);assert.equal(before.available,265)
})
test('shared + own renders twice, but capacity and widget totals only count each site once',()=>{
 const {sites,a,b,d,map,items,rows}=fixture()
 map.get(d).parents.push(b)
 map.get(a).open=map.get(b).open=true
 const cards=groupBoard(items(),map)
 assert.equal(cards.length,6); assert.equal(new Set(cards.map(x=>x.key)).size,6)
 assert.equal(cards.filter(x=>x.shared).length,2)
 assert.equal(groupTotals(sites,map,rows).available,265)
 const group=items()
 const w=widgetFrames(group,group,5,true)
 assert.equal(w.snapshot.today,100);assert.equal(w.snapshot.users,1427)
 assert.equal(w.snapshot.available,265);assert.equal(w.sites.find(x=>x.id===d).today,null)
 const sub=widgetFrames(group,[group[0]],5,true)
 assert.equal(sub.combined.today,20);assert.equal(sub.combined.available,134)
 assert.equal(widgetFrames(group,group,5,false).snapshot.today,null)
})
test('disabled sites cannot leak into billing or orphan a still-active shared pool',()=>{
 const {sites,b,d,map,items,rows}=fixture()
 map.get(d).parents.push(b)
 sites[0].enabled=false
 const total=groupTotals(sites,map,rows)
 assert.equal(total.today,80);assert.equal(total.available,179)
 assert.equal(total.users,515);assert.equal(total.tokens,28)
 assert.deepEqual(groupBoard(items(),map).map(x=>x.site.name),['S4','P1','P3'])
})
test('unavailable billing fields do not get replaced with backend costs or zero',()=>{
 const {sites,map,rows,a,b}=fixture()
 rows.get(a).frame.today=null
 assert.equal(groupTotals(sites,map,rows).today,null)
 rows.get(a).frame=null
 assert.equal(groupTotals(sites,map,rows).today,80)
 rows.get(b).frame=null
 assert.equal(groupTotals(sites,map,rows).today,null)
 assert.equal(groupTotals(sites,map,rows).users,null)
})
test('saved topology uses stable ids and never serializes credentials; links cannot form cycles',()=>{
 const {sites,map,a,d}=fixture()
 map.get(a).open=true
 map.get(a).url='https://example.invalid'
 map.get(d).parents.push(a,d,'gone')
 const config=snapshot(map)
 assert.ok(!JSON.stringify(config).includes('https:'))
 sites[0].name='Renamed'
 const restored=topology(sites,config)
 assert.equal(restored.get(a).bill,true);assert.equal(restored.get(a).open,true)
 assert.deepEqual(restored.get(d).parents,[a])
 assert.equal(topology(sites.slice(1),config).get(d).role,'solo')
})

test('preset is opt-in, unambiguous and matches the S2 pool/S4 self deployment',()=>{
 const {sites,a,b,c,d,e}=fixture()
 const map=topology(sites)
 assert.equal(preset(sites),true)
 assert.equal(map.get(c).role,'solo')
 assert.equal(preset([...sites,{id:'new',name:'p1'}],map),false)
 assert.equal(preset(sites.slice(1),map),false)
 assert.equal(preset(sites,map),true)
 assert.deepEqual([map.get(a).own,map.get(b).own],[false,true])
 assert.deepEqual([c,d,e].map(id=>map.get(id).parents),[[a],[a],[a]])
 assert.deepEqual(projection(sites,map).resources.map(s=>s.id),[b,c,d,e])
 assert.deepEqual(projection(sites,map).billing.map(s=>s.id),[a,b])
})

test('own capacity contributes to S4 without making a foldable child',()=>{
 const {items,map,b,d}=fixture()
 const s4=()=>groupBoard(items(),map).find(x=>x.site.id===b)
 assert.equal(s4().children.length,0)
 assert.equal(s4().capacity.length,1)
 assert.equal(s4().show,false)
 map.get(d).parents.push(b)
 assert.equal(s4().children.length,1)
 map.get(b).open=true
 assert.equal(s4().show,true)
 map.get(d).parents=map.get(d).parents.filter(id=>id!==b)
 assert.equal(s4().show,false)
 assert.equal(s4().children.length,0)
})

// Minimal offline DOM: preserve node identity when a front inserts siblings.
class Part {
 children=[];attrs={};dataset={};style={setProperty(){}};className='';textContent=''
 classList={
  contains:key=>this.className.split(' ').includes(key),
  toggle:(key,on)=>{
   const names=new Set(this.className.split(' '))
   if(on)names.add(key);else names.delete(key)
   this.className=[...names].join(' ')
  }
 }
 get firstElementChild(){return this.children[0]}
 get parentElement(){return this.parentNode}
 getAttribute(k){return this.attrs[k]}
 contains(node){return this===node||this.children.some(n=>n.contains(node))}
 querySelector(){return null}
 set innerHTML(value){this.replaceChildren();this.content=value}
 setAttribute(k,v){this.attrs[k]=v}
 removeAttribute(k){delete this.attrs[k]}
 replaceChildren(){this.children=[]}
 append(n){this.insertBefore(n,null)}
 insertBefore(n,at){
  n.remove();n.parentNode=this
  this.children.splice(at?this.children.indexOf(at):this.children.length,0,n)
 }
 remove(){
  if(this.parentNode){
   const group=this.parentNode.children
   group.splice(group.indexOf(this),1)
   this.parentNode=null
  }
 }
 find(key){
  if(this.classList.contains(key))return this
  for(const c of this.children){const match=c.find(key);if(match)return match}
 }
}

function boardDOM(t){
 const prev=globalThis.document
 t.after(()=>{if(prev)globalThis.document=prev;else delete globalThis.document})
 globalThis.document={createElement:()=>new Part(),activeElement:null}
 return new Part()
}

test('the board keeps active rows but releases renderer caches on switch, filter-empty and loading',t=>{
 const cards=boardDOM(t),{sites,rows,map}=fixture()
 const noop=()=>{},view={layout:'pools'}
 const ctx={cards,view,sites,groupMap:map,groupBoard,renderPools,renderPrism,renderStations,
  dashboardVisible:true,loadingRoster:false,active:()=>sites,dataFor:s=>rows.get(s.id),
  localItem:site=>({site,frame:rows.get(site.id).frame}),order:items=>items,scope:()=>({frontMode:true}),
  trend:(_,r)=>r.graph='<svg/>',rangeMin:5,usageOpen:false,costs:true,amt:String,slots:[429,529],
  prismLayout:mode=>mode==='prism'||mode==='pools',app:new Part(),$:()=>new Part(),actionLabel:noop,
  clearHints:noop,scheduleFit:noop,resizeFeed:noop,sizePoolRows:noop,btn:noop,glassControls:noop}
 const src=readFileSync(new URL('../src/ui/app.mjs',import.meta.url),'utf8')
 const draw=runInNewContext(src.slice(src.indexOf('function releaseBoardRows('),src.indexOf('async function recheckEmpty('))+';renderBoard',ctx)
 let previous
 for(const [mode,renderer] of [['pools',renderPools],['prism',renderPrism],['stations',renderStations],['pools',renderPools]]){
  view.layout=mode
  draw()
  if(previous)assert.equal(previous.release(cards),false)
  const mounted=[...cards.children]
  assert.ok(mounted.length)
  draw()
  mounted.forEach((row,i)=>assert.equal(cards.children[i],row))
  previous=renderer
 }
 ctx.order=()=>[]
 draw()
 assert.equal(renderPools.release(cards),false)
 ctx.order=items=>items
 draw()
 ctx.loadingRoster=true
 draw()
 assert.equal(renderPools.release(cards),false)
 ctx.loadingRoster=false
 draw()
 assert.equal(renderPools.release(cards),true)
})

test('unchanged pool inputs skip breakdown formatting; equal sums, labels, order and online state stay current',t=>{
 const cards=boardDOM(t),{items,map,rows,c,d,sites}=fixture()
 const draw=()=>{
  const front=groupBoard(items(),map)[0]
  renderPools(cards,[{...front,chart:''}],{minutes:5})
  return cards.firstElementChild.find('pg-avail').title
 }
 const format=t.mock.getter(Intl.NumberFormat.prototype,'format')
 const initial=draw()
 assert.match(initial,/P1：54\n关联 · P2：48/)
 assert.ok(format.mock.callCount()>0)
 format.mock.resetCalls()
 rows.get(c).frame={...rows.get(c).frame,at:120000,rpm:999}
 assert.equal(draw(),initial)
 assert.equal(format.mock.callCount(),0)
 rows.get(c).frame.available++
 rows.get(d).frame.available--
 assert.match(draw(),/P1：55\n关联 · P2：47/)
 sites[2].name='Renamed'
 assert.match(draw(),/Renamed：55/)
 ;[sites[2],sites[3]]=[sites[3],sites[2]]
 assert.match(draw(),/P2：47\n关联 · Renamed：55/)
 rows.get(c).frame.authFailed=true
 assert.match(draw(),/2\/3 在线.*\n关联 · P2：47\n关联 · Renamed：离线/)
})

test('inline controls, selected codes, detail targets and charges survive a round-trip',t=>{
 const {a,b,c,d,e,items,map,rows,sites}=fixture()
 const cards=boardDOM(t),config=choices
 t.after(()=>setChoices(config))
 setChoices({pair:[429,529,502,503]})
 Object.assign(rows.get(a).frame,{e429:18,e529:3,ex2:1,ex3:2})
 const draw=(costs=true)=>renderPools(cards,groupBoard(items(),map).map(i=>({...i,chart:'<svg/>'})),
  {usage:true,minutes:5,costs,amt:n=>costs?'$'+n:'••••'})
 draw()
 const [s2,s4]=cards.children
 const control=s2.find('pg-fold'),title=s2.find('pg-name')
 assert.equal(s2.find('pg-avail').children[2].textContent,' / 46')
 assert.equal(control.textContent,'展开 3 个号池')
 assert.equal(control.dataset.act,'pool-fold')
 assert.equal(title.dataset.act,'pool-fold')
 assert.equal(title.attrs['aria-expanded'],'false')
 assert.equal(s4.find('pg-fold').hidden,true)
 assert.equal(s4.find('pg-name').dataset.act,'detail')
 assert.equal(s4.find('pg-name').attrs['aria-expanded'],undefined)
 const errors=s2.find('pg-head').find('pg-errors')
 assert.deepEqual(errors.children.map(n=>[n.dataset.code,n.children[1].textContent]),
  [['429','18'],['529','3'],['502','1'],['503','2']])
 assert.equal(s2.find('pg-today').children[1].textContent,'$20')
 map.get(a).open=true
 draw()
 assert.deepEqual(cards.children.map(r=>r.dataset.id),[a,c,d,e,b])
 assert.equal(cards.children[0],s2)
 assert.equal(cards.children[4],s4)
 assert.equal(s2.find('pg-avail').children[2].textContent,' / 46')
 assert.equal(cards.children[1].find('pg-avail').children[2].textContent,' / 16')
 assert.equal(control.textContent,'收起 3 个号池')
 assert.equal(title.attrs['aria-expanded'],'true')
 assert.equal(title.attrs['aria-controls'],cards.children.slice(1,4).map(n=>n.id).join(' '))
 for(const child of cards.children.slice(1,4)){
  assert.equal(child.find('pg-role').textContent,'S2 号池')
  assert.equal(child.find('pg-name').dataset.act,'detail')
  assert.equal(child.find('pg-money').hidden,true)
  assert.equal(child.find('pg-fold').hidden,true)
 }
 let clicked=0
 const more=s2.find('pg-more')
 assert.equal(more.dataset.act,'detail')
 more.click=()=>clicked++
 s2.find('pg-chart').onclick()
 assert.equal(clicked,1)
 assert.equal(cards.children[3].classList.contains('pg-last'),true)
 map.get(a).open=false
 draw(false)
 assert.equal(cards.children.length,2)
 assert.equal(cards.children[1],s4)
 assert.equal(control.attrs['aria-expanded'],'false')
 assert.equal(control.attrs['aria-controls'],undefined)
 assert.equal(s2.find('pg-today').children[1].textContent,'••••')
 sites.slice(2).forEach(s=>{s.enabled=false})
 draw()
 assert.equal(title.dataset.act,'detail')
 assert.equal(control.hidden,true)
 assert.equal(control.attrs['aria-expanded'],undefined)
})

test('S2 owns stock, dispatches to three pools: minimum counts only incoming users',()=>{
 const {a,b,sites,map,items,rows}=fixture()
 for(const [i,site] of sites.entries()){
  Object.assign(rows.get(site.id).frame,{users:[228,202,61,46,45][i],available:[89,79,87,88,84][i]})
 }
 const group=()=>groupBoard(items(),map).find(x=>x.site.id===a)
 for(const own of [true,false])for(const open of [true,false]){
  Object.assign(map.get(a),{own,open})
  const rollup=groupTotals(sites,map,rows)
  assert.equal(rollup.available,own?427:338)
  assert.equal(rollup.need,23)
  assert.equal(rollup.users,430)
  assert.equal(group().need,12)
  assert.equal(poolCapacity(group().capacity).available,own?348:259)
  assert.equal(frontAvailable(sites[0],sites,map,rows),own?348:259)
  assert.equal(groupBoard(items(),map).find(x=>x.site.id===b).need,11)
 }
 assert.equal(groupTotals([...sites,sites[2]],map,rows).available,338)
 map.get(a).own=true
 sites[0].per=10
 rows.get(sites[3].id).frame.users=1000
 assert.equal(groupTotals(sites,map,rows).need,34)
 rows.get(a).frame.users=0
 assert.equal(groupTotals(sites,map,rows).need,11)
 rows.get(a).frame.users=null
 assert.equal(groupTotals(sites,map,rows).need,null)
 rows.get(a).frame=null
 assert.equal(groupTotals(sites,map,rows).need,11)
 rows.get(b).frame=null
 assert.equal(groupTotals(sites,map,rows).need,null)
})

test('deficit filter uses group stock when viewing fronts, without changing single-site frames',()=>{
 const {items}=fixture()
 const item=items()[0]
 item.frame.available=1
 assert.equal(order([item],{problems:true}).length,1)
 assert.equal(order([{...item,groupAvailable:134}],{problems:true}).length,0)
 assert.equal(order([{...item,groupAvailable:0}],{problems:true}).length,1)
 assert.equal(order([{...item,groupAvailable:null}],{problems:true}).length,0)
})
