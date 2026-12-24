import test from 'node:test'
import assert from 'node:assert/strict'
import {billingPreview,changeRole,mergeManagement} from '../src/ui/manage.mjs'
import {preset,snapshot,topology} from '../src/ui/pool-groups.mjs'

function sample(){
 const sites=['S2','S4','P1','P2','P3'].map(name=>({id:name,name,enabled:true}))
 const map=topology(sites)
 preset(sites,map)
 return {sites,map,copy:()=>topology(sites,snapshot(map))}
}
test('pool and scope saves merge only fields owned by the active tab',()=>{
 const {sites,map,copy}=sample()
 const pools=copy(),billing=copy()
 pools.get('P1').parents.push('S4')
 pools.get('S2').own=true
 billing.get('S4').bill=false
 map.get('S2').open=true
 const apply=(current,draft,scope)=>mergeManagement(sites,current,draft,scope).next
 const a=apply(apply(map,pools,false),billing,true)
 const b=apply(apply(map,billing,true),pools,false)
 assert.deepEqual(a,b)
 assert.equal(a.get('S2').own,true)
 assert.equal(a.get('S2').open,true)
 assert.equal(a.get('S4').bill,false)
 assert.deepEqual(a.get('P1').parents,['S2','S4'])
 assert.deepEqual(map.get('P1').parents,['S2'])
 assert.equal(map.get('S4').bill,true)
})
test('applying the pool preset does not re-enable an excluded billing front',()=>{
 const {sites,map,copy}=sample()
 map.get('S4').bill=false
 const draft=copy()
 preset(sites,draft)
 assert.equal(mergeManagement(sites,map,draft,false).next.get('S4').bill,false)
})
test('role changes prune invalid links, require parent selection and do not persist on cancel',()=>{
 const {sites,map,copy}=sample()
 const draft=copy()
 changeRole(draft,'S2','solo')
 assert.match(mergeManagement(sites,map,draft,false).error,/P1/)
 assert.deepEqual(map.get('P1').parents,['S2'])
 for(const id of ['P1','P2','P3'])draft.get(id).parents.push('S4')
 const result=mergeManagement(sites,map,draft,false).next
 assert.deepEqual(result.get('P1').parents,['S4'])
 assert.equal(result.get('S2').bill,false)
 assert.equal(result.get('S4').bill,true)
})
test('billing preview follows current selection, pause, cached and missing data; empty selection is rejected',()=>{
 const {sites,map,copy}=sample()
 const draft=copy()
 const rows=new Map(sites.map(({id},i)=>[id,{frame:{today:i+1,total:(i+1)*10}}]))
 const preview=()=>billingPreview(sites,draft,rows)
 assert.equal(preview().today,3)
 sites[1].enabled=false
 assert.equal(preview().today,1)
 sites[1].enabled=true
 draft.get('S4').bill=false
 assert.equal(preview().total,10)
 Object.assign(rows.get('S2').frame,{billingAt:1,issues:['上次账单']})
 assert.equal(preview().cached,true)
 rows.get('S2').frame=null
 assert.equal(preview().missing,true)
 assert.equal(preview().today,null)
 draft.get('S2').bill=false
 assert.match(mergeManagement(sites,map,draft,true).error,/至少选择一个/)
 assert.ok(map.get('S2').bill)
})
