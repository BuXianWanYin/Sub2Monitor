import test from 'node:test'
import assert from 'node:assert/strict'
import { boardCard, boardTable } from '../src/ui/board.mjs'

const site = {id:'north', name:'北区', enabled:true, color:'#00bb7a', per:20}
const frame = {
  at:Date.now(), minutes:5, issues:[], users:401, available:20, rpm:3600, tpm:1200000,
  sla:99.75, ttft:1140, cpu:80,ram:90,tokens:408000, today:12.30,total:1234567.89,
  e429:0,e529:17
}
const chart = '<svg class="trend-test"></svg>'
const item = {site,frame,chart,minutes:5,costs:true,compact:true}
const table = x => boardTable({items:[x], costs:x.costs, minutes:x.minutes})
const row = x => table(x).split('<tbody>')[1]
const grid = x => boardCard(x)

test('compact and table share site detail, capacity, chart and filter actions', () => {
  for(const render of [grid, row]) {
    const html=render(item)
    assert.match(html,/data-act="detail"/)
    assert.match(html,/缺 1 个/)
    assert.ok(html.includes('bd-shortage">20</b>'))
    assert.ok(html.includes('<em>21</em>'))
    assert.ok(html.includes('class="plot"') && html.includes(chart))
    assert.equal(html.match(/data-act="related"/g).length,2)
    assert.match(html,/data-code="429"[^>]*>.*?<b>0<\/b>/)
    assert.match(html,/data-code="529"[^>]*>.*?<b>17<\/b>/)
    assert.ok(html.includes('3.6K') && html.includes('RPM 3,600') && html.includes('1.2M'))
    assert.ok(html.includes('$12.30') && html.includes('$1,234,567.89'))
  }
  assert.match(row(item),/data-id="north"/)
  assert.match(row(item),/99\.75%/)
  assert.match(row(item),/1,140 ms/)
  assert.match(row(item),/bd-gold/)
  assert.match(row(item),/bd-red/)
  assert.match(row(item),/>408k</)
})

test('zero remains zero, missing stays missing and a stale error range is hidden', () => {
  for(const render of [grid, row]) {
    const idle = render({...item,frame:{users:0,available:0,e429:0,e529:0,minutes:5,today:0,total:0}})
    assert.match(idle,/已连接/)
    assert.ok(idle.includes('$0.00')&&idle.includes('<em>0</em>'))
    assert.doesNotMatch(idle,/缺 [0-9]+ 个/)
    assert.match(render({...item,frame:null}),/连接中/)
    assert.match(render({...item,frame:{authFailed:true}}),/需登录/)
    assert.match(render({...item,frame:{issues:['暂不可用']}}),/未连接/)
    assert.match(render({...item,frame:{...frame,issues:['暂不可用']}}),/部分可用/)
    const stale = render({...item,minutes:60,need:27})
    assert.ok(stale.includes('近 1 小时')&&stale.includes('<em>27</em>'))
    assert.match(stale,/data-code="529"[^>]*>.*?<b>—<\/b>/)
    assert.doesNotMatch(stale,/NaN|undefined|>null</)
  }
})

test('private money never appears in any visible or tooltip attribute; title and id are escaped', () => {
  const bad = {...item,costs:false,status:'<svg onload="bad()">',site:{...site,name:'"><img> & A',color:'url(http://bad)',id:'" data-hidden="evil'}}
  for(const render of [grid,table]) {
    const html=render(bad)
    assert.doesNotMatch(html,/12\.30|1,234,567|1234567|<img>|<svg onload|data-hidden="evil"|http:\/\/bad/)
    assert.match(html,/&lt;img&gt; &amp; A/)
    assert.match(html,/&lt;svg onload=/)
    assert.match(html,/••••/)
    assert.doesNotMatch(html,/data-sort="(today|total)"/)
  }
})

test('table preserves caller order and emits accessible numeric sort controls', () => {
  const second={...item,site:{...site,id:'east',name:'东区'}}
  const html=boardTable({items:[second,item],sort:'ttft',ascending:false,minutes:5,costs:true})
  assert.ok(html.indexOf('data-id="east"')<html.indexOf('data-id="north"'))
  assert.match(html,/aria-sort="descending"><button[^>]+data-sort="ttft"/)
  assert.equal(html.match(/data-act="sort-column"/g).length,14)
  assert.equal(html.match(/scope="row"/g).length,2)
  assert.equal(html.match(/class="trend-test"/g).length,2)
  assert.match(boardTable({items:[],minutes:15}),/近 15 分钟/)
})

