import test from 'node:test'
import assert from 'node:assert/strict'
import {eventView,patchEvents} from '../src/ui/event-patch.mjs'

const site={id:'s',name:'Demo',color:'blue'}
const event=(id,extra={})=>({id,site,code:502,at:1000,account:'demo-'+id+' [workspace]',copyRef:'ref-'+id,...extra})

test('supplement does not rerun event sort; expiry, filter and renewed records invalidate cached view',()=>{
 const chosen=[{site,feed:{rows:[event(1)]}}]
 let prev,n=0
 const run=(at=1000,filter='all')=>prev=eventView(prev,chosen,filter,at,()=>{n++;return chosen[0].feed.rows})
 run()
 chosen[0].feed.rows=chosen[0].feed.rows.slice()
 run(3601000);assert.equal(n,1)
 run(3601001);assert.equal(n,2)
 run(1000,'502');assert.equal(n,3)
 chosen[0].feed.rows[0]=event(1,{copyRef:'new'})
 run(1001,'502');assert.equal(n,4)
})

function list(){
 let state,created=0
 const root={
  children:[],scrollTop:0,ownerDocument:{createElement:()=>({})},
  get childElementCount(){return this.children.length},
  getBoundingClientRect(){return {top:50}},
  replaceChildren(...nodes){this.children=nodes},
  insertBefore(node,ref){
   node.remove()
   this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,node)
  }
 }
 function make(e,index,alarm){
  created++
  const tag={dataset:{alarm}}
  return {index,tag,dataset:{event:e.site.id+'-'+e.code+'-'+e.id},querySelector:()=>tag,
   remove(){const pos=root.children.indexOf(this);if(pos>=0)root.children.splice(pos,1)},
   getBoundingClientRect(){
    const top=50+root.children.indexOf(this)*24-root.scrollTop
    return {top,bottom:top+24}
   }}
 }
 const paint=(events,{hot=false,reset=false}={})=>state=patchEvents(root,state,events,'empty',reset,()=>hot,make)
 return {root,paint,get created(){return created}}
}

test('prepend retains scroll anchor and buttons, renews copy ref, updates alarm tags without rebuilding rows',()=>{
 const listUI=list(),{paint,root}=listUI
 paint([event(2),event(1)])
 const node=root.children[1]
 root.scrollTop=32
 const next=paint([event(3),event(2),event(1,{copyRef:'renewed'})],{hot:true})
 assert.equal(root.scrollTop,56)
 assert.equal(listUI.created,3)
 assert.equal(root.children[2],node)
 assert.equal(node.tag.dataset.alarm,true)
 assert.deepEqual(next.targets[node.index],{name:'demo-1 [workspace]',copyRef:'renewed'})
 const empty=paint([],{reset:true})
 assert.equal(root.scrollTop,0)
 assert.equal(root.children[0].textContent,'empty')
 assert.equal(empty.targets.length,0)
 assert.equal(empty.rows.size,0)
})

test('slots stay bounded and follow the source when hundreds of events rotate or accounts change',()=>{
 const {root,paint}=list()
 for(let i=1;i<360;i++){
  const events=[event(i),event(i-1),event(i,{site:{...site,id:'t'},account:'other'})]
  const state=paint(events)
  assert.equal(state.targets.length,3)
  assert.deepEqual(root.children.map(node=>state.targets[node.index].name),events.map(e=>e.account))
 }
 const old=root.children[0]
 const state=paint([event(359,{account:'changed'})])
 assert.notEqual(old,root.children[0])
 assert.equal(state.targets[root.children[0].index].name,'changed')
})
