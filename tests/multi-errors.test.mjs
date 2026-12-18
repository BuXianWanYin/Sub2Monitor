import test from 'node:test'
import assert from 'node:assert/strict'
import {allowed,normalize,defaults,slotsFor,validErrorRoute,listPath} from '../src/core/codes.mjs'
import {createService} from '../src/core/service.mjs'
import {setChoices,choices,projectErrors,slots,slotCode} from '../src/ui/error-options.mjs'
import {totals} from '../src/ui/alert-feed.mjs'
import {widgetPacket} from '../src/ui/widget-picker.mjs'
import {widgetData} from '../src/desktop/widget.cjs'
import {aggregateFallback} from '../src/ui/notices.mjs'
import {order} from '../src/ui/layout.mjs'
import {slaTone} from '../src/ui/stats.mjs'
import {boardTable} from '../src/ui/board.mjs'

test('SLA is a 5-minute percentage; exactly 95 is healthy and exactly 90 amber',()=>{
 for(const [input,expected] of [[null,'normal'],[NaN,'normal'],[0,'critical'],[89.99,'critical'],[90,'warning'],[94.99,'warning'],[95,'normal'],[100,'normal']])assert.equal(slaTone(input),expected)
})
test('legacy and 1–12 selections survive, reordering does not relabel stored data',t=>{
 t.after(()=>setChoices({}))
 assert.deepEqual(normalize({pair:[502,503]}).pair,[502,503])
 for(const bad of [[500,500],[200],['502'],[]])assert.deepEqual(normalize({pair:bad}).pair,defaults)
 for(let count=1;count<=allowed.length;count++){
  const pair=allowed.slice(0,count)
  setChoices({pair,list:[500],popup:[401]})
  assert.deepEqual(slots.map(k=>slotCode(k)),pair)
  assert.deepEqual(choices.list,[500])
  assert.deepEqual(choices.popup,[401])
  assert(validErrorRoute(listPath(pair)))
 }
 const raw={minutes:5,users:20,e429:9,e529:0,extraCounts:{503:12,502:5}}
 setChoices({pair:[503,502,429,529]})
 let f=projectErrors(raw)
 assert.deepEqual([f.e429,f.e529,f.ex2,f.ex3],[12,5,9,0])
 setChoices({pair:[529,429,503,500]})
 f=projectErrors(f)
 assert.deepEqual([f.e429,f.e529,f.ex2,f.ex3],[0,9,12,null])
 setChoices({pair:[503]})
 f=projectErrors(f)
 assert.deepEqual([f.e429,f.e529,f.ex2],[12,null,undefined])
})
test('coverage, per-code totals, sort, fallback and desktop widget obey all slots',t=>{
 t.after(()=>setChoices({}))
 setChoices({pair:[502,429,529,503],limits:{529:2},popup:[]})
 const station=(id,minutes,n,x)=>({site:{name:id,id,enabled:true,interval:10,per:20},minutes:5,history:[],frame:projectErrors({at:1000,minutes,users:50,e429:8,e529:n,extraCounts:{502:0,503:x}})})
 const rows=[station('A',5,5,99),station('B',5,3,null)]
 const t1=totals(rows,5,true)
 assert.deepEqual(t1.coverage,[2,2,2,1])
 assert.deepEqual([t1.e429,t1.e529,t1.ex2,t1.ex3],[0,16,8,null])
 assert.deepEqual(order(rows,{sort:'ex2'}).map(i=>i.site.id),['B','A'])
 const html=boardTable({items:rows,minutes:5})
 assert.equal((html.match(/data-act="related"/g)||[]).length,8)
 const pkt=widgetPacket(rows,5,true,false)
 const w=widgetData('vertical',pkt.snapshot)
 assert.deepEqual(w.codes,choices.pair)
 assert.deepEqual(w.coverage,[2,2,2,1])
 assert.deepEqual(w.limits,[null,null,2,null])
 assert.deepEqual([w.e429,w.e529,w.ex2,w.ex3],[0,16,8,null])
 const feed={checked:true,rows:[]}
 aggregateFallback(feed,rows[0].frame,1000,0)
 assert.deepEqual(feed.rows.map(r=>r.code),[429,529,503])
 assert.deepEqual(totals(rows,15,true).coverage,[0,0,0,0])
})
test('additional filtered counts are bounded, cached and preserve every value',async()=>{
 let active=0,peak=0,requests=0
 const ok=data=>({status:200,data:{code:0,data}})
 const api=createService({load:async()=>null,save:async()=>{},request:async raw=>{
  const path=new URL(raw)
  if(path.pathname.endsWith('upstream-errors')){
   const code=Number(path.searchParams.get('status_codes'))
   active++;peak=Math.max(peak,active);requests++
   await new Promise(r=>setTimeout(r,3));active--
   return ok({total:code,items:[{status_code:code}]})
  }
  return ok({enabled:true,user:{},account:{},upstream_429_count:429,upstream_529_count:529})
 }})
 const [site]=await api('save',{name:'Fixture',url:'https://fixture.invalid',key:'adm_sc_testing_only'})
 const frame=await api('poll',{id:site.id,pair:allowed})
 const f=projectErrors(frame,{pair:allowed})
 assert.deepEqual(slotsFor(allowed).map(k=>f['e'+k]),allowed)
 assert(peak<=3);assert.equal(requests,allowed.length-2)
 await api('poll',{id:site.id,pair:allowed})
 assert.equal(requests,allowed.length-2)
})
