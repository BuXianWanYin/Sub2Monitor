import test from 'node:test'
import assert from 'node:assert/strict'
import {latestButton} from '../src/ui/virtual-events.mjs'
import {bindAlertStats} from '../src/ui/alert-stats.mjs'

function list(restore){
 const root=new EventTarget(),button=new EventTarget()
 root.scrollTop=0
 root.focus=()=>{root.focused=true}
 button.hidden=true
 return {root,button,...latestButton(root,button,restore)}
}
const event=(at,site='one',code=429)=>({at,id:at,site:{id:site},code})

test('new alerts at the cap count by identity; duplicates, copy ref renewals and backfill do not inflate the count',()=>{
 const {root,button,update}=list()
 const rows=Array.from({length:150},(_,i)=>event(200-i))
 update(rows)
 root.scrollTop=250
 const next=[event(201),event(200,'two'),event(200,'one',529),...rows.slice(0,147)]
 update(next)
 assert.equal(button.hidden,false)
 assert.equal(button.textContent,'新增 3 条')
 update([...next.slice(0,149).map(e=>({...e,copyRef:'renewed'})),event(1)])
 assert.equal(button.textContent,'新增 3 条')
 update(next.slice(1))
 assert.equal(button.textContent,'新增 2 条')
 button.dispatchEvent(new Event('click'))
 assert.equal(root.scrollTop,0)
 assert.equal(root.focused,true)
 assert.equal(button.hidden,true)
})

test('a slower site inserting above the reading position counts even behind a newer site',()=>{
 const a=list()
 a.update([event(8),event(3),event(2)])
 a.root.scrollTop=60
 a.update([event(8),event(6,'two'),event(3),event(2),event(1,'two')],false,i=>i<2)
 assert.equal(a.button.textContent,'新增 1 条')
})

test('returning from statistics includes arrivals during navigation; scrolling home or changing filters clears pending alerts',()=>{
 const a=list()
 a.update([event(2),event(1)])
 a.root.scrollTop=40
 a.update([event(3),event(2),event(1)])
 const b=list(a.snapshot())
 b.root.scrollTop=100
 b.update([event(4),event(3),event(2),event(1)])
 assert.equal(b.button.textContent,'新增 2 条')
 b.root.scrollTop=0
 b.root.dispatchEvent(new Event('scroll'))
 assert.equal(b.button.hidden,true)
 b.root.scrollTop=40
 b.update([event(5),event(4)])
 assert.equal(b.button.textContent,'新增 1 条')
 b.update([event(6)],true)
 assert.equal(b.button.hidden,true)
})

test('live statistics update values, coverage and source status in place without rewriting unchanged fields',()=>{
 let writes=0
 function cell(){
  let text=''
  return {get textContent(){return text},set textContent(v){writes++;text=String(v)},
   classList:{toggle(key,value){this[key]=value}}}
 }
 const totals=[429,529].map(()=>({children:[cell(),cell(),cell()]}))
 const headings=[cell(),cell()]
 const sources={children:[],get childElementCount(){return this.children.length},
  insertAdjacentHTML(){this.children.push({children:[cell(),cell()]})}}
 const pane={querySelector:()=>sources,querySelectorAll:s=>s==='h3'?headings:totals,scrollTop:90}
 const update=bindAlertStats(pane)
 const map=new Map([['a',{role:'front'}],['b',{role:'pool'}]])
 const row=id=>({site:{id,name:id},frame:{minutes:5,e429:5,e529:1000},feed:{checked:true}})
 const a=row('a'),b=row('b')
 const refresh=()=>update([a,b],5,map,'',false,'5 分钟')
 refresh()
 assert.equal(headings[0].textContent,'近 5 分钟 · 前端合计')
 assert.equal(totals[0].children[1].textContent,'5')
 assert.equal(totals[1].children[1].textContent,'1,000')
 const source=sources.children[1]
 writes=0;refresh()
 assert.equal(writes,0)
 a.frame={minutes:5,e429:null,e529:0}
 b.feed.issue='同步异常'
 refresh()
 assert.equal(writes,4)
 assert.equal(totals[0].children[1].textContent,'—')
 assert.equal(totals[0].children[2].textContent,'0/1 在线站点')
 assert.equal(totals[1].children[1].textContent,'0')
 assert.equal(source,sources.children[1])
 assert.equal(source.children[1].textContent,'同步异常')
 assert.equal(source.children[1].classList.bad,true)
 assert.equal(pane.scrollTop,90)
})
