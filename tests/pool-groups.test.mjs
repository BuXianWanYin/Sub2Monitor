import test from 'node:test'
import assert from 'node:assert/strict'
import {preset,topology,snapshot,projection,groupBoard,groupTotals,poolCapacity} from '../src/ui/pool-groups.mjs'
import {widgetFrames} from '../src/ui/layout.mjs'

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
 assert.deepEqual(poolCapacity(cards[0].capacity),{online:3,available:134,need:47})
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
