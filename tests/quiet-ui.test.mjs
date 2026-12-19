import assert from 'node:assert/strict'
import test from 'node:test'
import {widgetPanel,refreshResult} from '../src/mobile/widget-panel.mjs'
const state={ready:true,shared:true,supported:true,running:false,interval:30}
const render=(settings={})=>widgetPanel({apple:true,state,ready:true,chosen:30,...settings})
test('widget instructions are opt-in but live controls and failures remain visible',()=>{
 const ok=render(), missing=render({state:{...state,shared:false}})
 assert.match(ok,/<details class="more-info"><summary>添加与编辑小组件/)
 assert.doesNotMatch(ok,/<details[^>]* open/)
 assert.match(ok,/立即刷新/)
 assert.match(ok,/主面板隐藏金额/)
 assert.match(missing.split('<details')[0],/未检测到小组件共享空间/)
 assert.match(missing,/data-act="mw-start">开启实时活动/)
 assert.doesNotMatch(ok,/未检测到小组件共享空间/)
})
test('app refresh and widget publication are not confused',()=>{
 assert.match(refreshResult(true,3,true,state),/已提交 3 站/)
 for(const bad of [{...state,ready:false},{...state,shared:false},null]){
   assert.doesNotMatch(refreshResult(true,3,true,bad),/已提交/)
 }
 assert.match(refreshResult(false,1,false,state),/组件暂不可用/)
 assert.match(refreshResult(true,2,false,{}),/已提交 2 站/)
})
test('Android retains every interval, warns on failure and distinguishes apply vs stop',()=>{
 const panel=render({apple:false,state:{...state,running:true},chosen:10,widgetReady:false})
 for(const n of [10,30,60])assert.ok(panel.includes('data-seconds="'+n+'"'))
 assert.match(panel,/停止高频刷新/)
 assert.match(panel,/应用间隔/)
 assert.match(panel.split('<details')[0],/快照写入失败/)
 assert.match(render({apple:false,preview:true}),/请先退出演示/)
 assert.match(render({ready:false}),/请先登录并启用站点/)
})

test('No refresh success for cleared, loading, stale, failed or unchanged samples',()=>{
 const state={ready:true,shared:true}
 assert.match(refreshResult(true,0,true,state,{total:2,busy:2}),/采样/)
 assert.match(refreshResult(true,0,true,state,{total:2,expired:2}),/数据已过期/)
 assert.match(refreshResult(true,1,true,state,{total:2,expired:1}),/已提交 1 站更新 · 1 站已过期/)
 assert.match(refreshResult(true,2,true,state,{total:2,unchanged:true}),/数据未变/)
 assert.doesNotMatch(refreshResult(false,2,true,state,{total:2}),/提交|已更新/)
 assert.match(widgetPanel({apple:true,ready:true,state,busy:true,refreshing:true}),/采样中…/)
})
