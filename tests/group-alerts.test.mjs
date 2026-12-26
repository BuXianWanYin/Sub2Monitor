import test from 'node:test'
import assert from 'node:assert/strict'
import {createFeed,sampleEvents} from '../src/ui/alert-feed.mjs'
import {topology} from '../src/ui/pool-groups.mjs'

function setup(){
 const sites=['f','p','q','solo'].map(id=>({id,name:id,enabled:true,per:20}))
 const map=topology(sites,{v:1,nodes:[
  {id:'f',role:'front',own:false},
  {id:'p',role:'pool',parents:['f','f']},
  {id:'q',role:'pool',parents:['f']}
 ]})
 const rows=new Map(sites.map(site=>[site.id,{history:[],feed:createFeed(),frame:null}]))
 let at=100000
 const put=(id,users,available)=>{rows.get(id).frame={at:++at,users,available}}
 const sample=id=>sampleEvents(sites.find(s=>s.id===id),sites,map,rows)
    .flatMap(b=>b.items.map(item=>[b.site.id,item.label]))
 put('p',0,3);put('q',0,2);put('f',101,99)
 return {sites,map,rows,put,sample}
}

test('front demand is rounded once, pool stock counts once, own stock is opt-in',()=>{
 const {sites,map,put,sample}=setup()
 sites.push({...sites[1]})
 assert.deepEqual(sample('f'),[['f','可用账号不足：5 / 6']])
 map.get('f').own=true
 put('f',101,1)
 assert.deepEqual(sample('f'),[])
 put('p',801,3)
 assert.deepEqual(sample('p'),[['p','可用账号不足：3 / 41']])
 put('f',101,0)
 assert.deepEqual(sample('f'),[['f','可用账号不足：5 / 6']])
})

test('wait for all enabled pools; a late sample finishes the check without replaying the spike',()=>{
 const {rows,put,sample}=setup()
 rows.get('q').frame=null
 rows.get('f').history.push({t:90000,v:1})
 assert.deepEqual(sample('f'),[['f','并发突增：1 → 101']])
 put('q',0,null)
 assert.deepEqual(sample('q'),[])
 rows.get('p').busy=true
 put('q',0,2)
 assert.deepEqual(sample('q'),[])
 rows.get('p').busy=false
 assert.deepEqual(sample('p'),[['f','可用账号不足：5 / 6']])
 assert.deepEqual(sample('q'),[])
 assert.deepEqual(sample('f'),[])
 assert.equal(rows.get('f').feed.rows.length,2)
})

test('exclude disabled or offline stock; unavailable front and empty stock stay unknown',()=>{
 const {sites,rows,put,sample}=setup()
 sites[2].enabled=false
 rows.get('q').frame=null
 rows.get('p').frame.authFailed=true
 assert.deepEqual(sample('f'),[])
 put('p',0,3)
 rows.get('f').frame.authFailed=true
 assert.deepEqual(sample('p'),[])
 put('f',101,99)
 assert.deepEqual(sample('f'),[['f','可用账号不足：3 / 6']])
 sites[2].enabled=true
 put('q',0,100)
 rows.get('q').frame.authFailed=true
 put('f',101,99)
 assert.deepEqual(sample('f'),[['f','可用账号不足：3 / 6']])
})

test('a shared pool updates each front once, using the respective front demand',()=>{
 const {map,put,sample}=setup()
 map.get('solo').role='front'
 map.get('p').parents=['f','solo','f']
 put('solo',61,20)
 put('p',0,3)
 assert.deepEqual(sample('p'),[['f','可用账号不足：5 / 6'],['solo','可用账号不足：3 / 4']])
 assert.deepEqual(sample('p'),[])
})

test('a changed group gets its own cooldown; ordinary stations keep independent events',()=>{
 const {map,put,sample,rows}=setup()
 assert.equal(sample('f').length,1)
 put('f',101,0)
 assert.deepEqual(sample('f'),[])
 map.get('q').parents=[]
 put('f',101,0)
 assert.deepEqual(sample('f'),[['f','可用账号不足：3 / 6']])
 put('solo',41,2)
 assert.deepEqual(sample('solo'),[['solo','可用账号不足：2 / 3']])
 assert.deepEqual(sample('solo'),[])
 rows.get('f').frame.at+=180000
 assert.deepEqual(sample('f'),[['f','可用账号不足：3 / 6']])
})
