import test from 'node:test'
import assert from 'node:assert/strict'
import {allowed,defaults,codeList,countPath,listPath,readTotal,validErrorRoute,normalize,readCodes} from '../src/core/codes.mjs'
import {createService} from '../src/core/service.mjs'
import {setChoices,projectErrors,hot,popupItems,slotCode} from '../src/ui/error-options.mjs'
import {filteredRows,totals} from '../src/ui/alert-feed.mjs'
import {widgetData} from '../src/desktop/widget.cjs'
import {widgetPacket} from '../src/ui/widget-picker.mjs'
import {readOnlyRequest,rendererResult} from '../src/desktop/platform.cjs'
import {aggregateFallback} from '../src/ui/notices.mjs'
const raw={at:Date.now(),minutes:5,users:10,e429:40,e529:8,extraCounts:{503:20,500:0}}
test('default is gray at any count; threshold is opt-in, inclusive and per code',()=>{
 assert.equal(hot(529,8),false)
 assert.equal(hot(529,99999),false)
 setChoices({pair:[529,503],limits:{529:9,503:20}})
 assert.equal(hot(529,8),false)
 assert.equal(hot(529,9),true)
 assert.equal(hot(503,20),true)
 assert.equal(hot(503,null),false)
 assert.equal(slotCode(429),529)
 const f=projectErrors(raw)
 assert.deepEqual([f.e429,f.e529],[8,20])
 setChoices({pair:[500,504]})
 const swap=projectErrors(f)
 assert.deepEqual([swap.e429,swap.e529],[0,null])
 setChoices({})
 assert.deepEqual([projectErrors(swap).e429,projectErrors(swap).e529],[40,8])
})
test('fixed routes only: exact filtered totals, legacy comma order and valid time windows',async()=>{
 const seen=[]
 const send=readOnlyRequest(async (url,opts)=>{seen.push(url);assert.equal(opts.method,'GET');return Response.json({code:0,data:{}})})
 for(const n of [5,15,30,60]){
  const path=countPath(503,n,Date.now())
  assert(validErrorRoute(path))
  await send('https://example.invalid'+path,'adm_sc_testing_only')
  for(const x of [path+'&view=all',path.replace('page=1','page=5'),path.replace('503','200'),path.replace('size=1','size=100')])assert(!validErrorRoute(x))
 }
 assert.equal(seen.length,4)
 const list=listPath([529,503,429])
 assert.match(list,/status_codes=429,503,529&/)
 assert(validErrorRoute(list))
 assert(!validErrorRoute(list.replace('429,503','503,429')))
 assert(!validErrorRoute(list.replace('429,503','429%2C503')))
 assert.deepEqual(codeList([400,400,503]),[400,503])
 assert.deepEqual(normalize({pair:[500,500]}).pair,defaults)
 assert.deepEqual(normalize({pair:['404',529]}).pair,defaults)
 assert.equal(normalize({limits:{503:-1}}).limits[503],undefined)
 assert(!validErrorRoute(countPath(503,15,0).replace('1970','1971')))
})
test('counts do not use page length; unavailable or unsupported response stays missing',()=>{
 const total=(n,items)=>readTotal({code:0,data:{total:n,items}},503)
 assert.equal(total(41,[{upstream_status_code:503}]),41)
 assert.equal(total(41,[{upstream_status_code:429}]),null)
 assert.equal(total(10,[]),null)
 assert.equal(total(0,[]),0)
 assert.equal(total(null,[]),null)
 assert.equal(readTotal({code:403,data:{}},503),null)
 const t=totals([{site:{enabled:true},frame:{...raw,e429:null}}],5,true)
 assert.equal(t.e429,null)
 assert.equal(t.e529,8)
})
test('alert filter, popup and badge preferences are independent; local alerts stay enabled',()=>{
 const settings=normalize({pair:[429,529],list:[502,503],popup:[500]})
 assert.deepEqual(readCodes(settings),[429,500,502,503,529])
 assert.deepEqual(readCodes(settings,false),[429,502,503,529])
 const rows=[500,502,503,529,'容量'].map(code=>({code,at:raw.at}))
 const stations=[{site:{id:'demo0',enabled:true},feed:{rows}}]
 assert.deepEqual(filteredRows(stations,'','all',raw.at,settings.list).map(e=>e.code),[502,503,'容量'])
 assert.deepEqual(filteredRows(stations,'','selected',raw.at,settings.list).map(e=>e.code),[502,503])
 assert.deepEqual(filteredRows(stations,'','529',raw.at,settings.list).map(e=>e.code),[529])
 assert.deepEqual(popupItems(rows,settings).map(e=>e.code),[500,'容量'])
 setChoices({pair:[503,500],popup:[503]})
 const feed={checked:true,rows:[],notice:{cool:new Map()},rollup:{at:raw.at-1000,minutes:5,e429:3,e529:1}}
 const notices=aggregateFallback(feed,{...raw,e429:10,e529:8},raw.at,60)
 assert.deepEqual(notices.map(x=>x.code),['503'])
 setChoices({})
})
test('selected counts reach widget and IPC without site links or arbitrary fields',()=>{
 setChoices({pair:[529,503],limits:{503:20}})
 const {snapshot,sites}=widgetPacket([{site:{id:'demo0',interval:10,per:20,name:'S2'},frame:projectErrors(raw),history:[]}],5,true,false)
 const ui=widgetData('vertical',snapshot)
 assert.deepEqual(ui.codes,[529,503]);assert.deepEqual(ui.limits,[null,20])
 assert.equal(ui.e429,8);assert.equal(ui.e529,20)
 assert.deepEqual(sites[0].codes,[529,503])
 assert.deepEqual(rendererResult('poll',{extraCounts:{503:5,private:'omit',402:6}}).extraCounts,{503:5})
 const {items}=rendererResult('alerts',{items:allowed.map((code,i)=>({code,id:String(i+1),account:'node',at:raw.at}))})
 assert.equal(items.length,allowed.length)
 setChoices({})
})
test('service uses cached filtered total for custom counts; default sampling adds no requests',async()=>{
 const log=[]
 const ok=data=>({status:200,data:{code:0,data}})
 const api=createService({load:async()=>null,save:async()=>{},request:async path=>{
  const u=new URL(path)
  log.push(u)
  if(u.pathname.endsWith('upstream-errors')){
   if(u.searchParams.get('page_size')==='1')return ok({items:[{status_code:503}],total:874})
   return ok({items:[{id:'1',created_at:new Date().toISOString(),status_code:503,account_name:'server-A'}],total:1})
  }
  return ok({enabled:true,user:{},account:{},upstream_429_count:8,upstream_529_count:1})
 }})
 const [site]=await api('save',{name:'测试',url:'https://example.invalid',key:'adm_sc_example_fixture'})
 const base=await api('poll',site)
 assert.equal(log.length,4); assert.equal(base.e429,8)
 const poll=()=>api('poll',{...site,pair:[503,429]})
 assert.equal((await poll()).extraCounts[503],874)
 await poll()
 assert.equal(log.filter(u=>u.pathname.endsWith('upstream-errors')).length,1)
 const details=await api('alerts',{id:site.id,selectedCodes:[503,529]})
 assert.equal(details.items[0].code,503)
 assert.equal(log.at(-1).searchParams.get('status_codes'),'503,529')
})

