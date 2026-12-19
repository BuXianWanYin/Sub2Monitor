import {slotsFor,allowed,labels,normalize,hasAlarm,readCodes} from '../core/codes.mjs'
export let choices=normalize()
export let slots=slotsFor(choices.pair)
export function setChoices(next){choices=normalize(next);slots=slotsFor(choices.pair)}
export const slotCode=slot=>choices.pair[slots.indexOf(slot)]
export const hot=(code,n)=>hasAlarm(n,choices.limits[code])
export const codesForRequest=notify=>readCodes(choices,notify)
// Keep old DTO aliases but derive every selected slot from actual counts
// independently so reordering never relabels an old number or stale history.
export function projectErrors(frame,config=choices){
 if(!frame)return frame
 const counts=frame.counts??{429:frame.e429,529:frame.e529,...frame.extraCounts}
 const result={...frame,counts,e429:null,e529:null}
 for(const k of Object.keys(result))if(/^ex[0-9]+$/.test(k))delete result[k]
 slotsFor(config.pair).forEach((k,i)=>{result['e'+k]=counts[config.pair[i]]??null})
 return result
}
export function widgetOptions(){
 return {codes:[...choices.pair],limits:choices.pair.map(c=>choices.limits[c]??null)}
}
export const codeName=c=>labels[c]||'上游错误'
export const popupItems=(rows,config=choices)=>rows.filter(x=>typeof x.code==='string'||config.popup.includes(x.code))
const caption={pair:'常显',list:'告警列表',popup:'弹窗',limits:'颜色'}
const intro={pair:'按选择顺序显示，最多 12 项',list:'仅筛选告警列表，不影响弹窗',popup:'受通知开关和提醒间隔控制',limits:'达到次数时标红，留空保持灰色'}
export function errorOptions({open,head,modal,host,dismiss,apply},initial='pair'){
 let draft=normalize(choices),tab=initial
 const sections=Object.keys(caption).filter(k=>host||k!=='popup')
 open(head('错误码设置')+'<div id="errPrefs"><div class="ep-tabs">'+sections.map(k=>'<button type="button" data-tab="'+k+'">'+caption[k]+'</button>').join('')+'</div><p id="epHint"></p><div id="epInner"></div><div id="epStatus" role="status"></div><div class="actions"><button class="ep-reset" type="button">恢复默认</button><div class="grow"></div><button class="big soft" data-act="dismiss" type="button">取消</button><button class="big primary ep-save" type="button">保存</button></div></div>')
 const el=modal.querySelector('#errPrefs')
 const $=s=>el.querySelector(s)
 const message=v=>{$('#epStatus').textContent=v}
 const draw=()=>{
  message('')
  for(const b of el.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab))
  $('#epHint').textContent=intro[tab]
  if(tab==='limits'){
   $('#epInner').innerHTML='<div class="ep-limits">'+allowed.map(c=>'<label><b>'+c+'</b><input data-limit="'+c+'" type="number" placeholder="关闭" aria-label="'+c+' 标红次数" inputmode="numeric" min="1" max="999999999" value="'+(draft.limits[c]||'')+'"></label>').join('')+'</div><button type="button" class="ep-link" data-clear>全部恢复灰色</button>'
   return
  }
  const opts=draft[tab]
  $('#epInner').innerHTML='<div class="ep-grid">'+allowed.map(c=>'<button type="button" data-choice="'+c+'" aria-pressed="'+opts.includes(c)+'"><b>'+c+'</b><span>'+labels[c]+'</span><i>'+(opts.includes(c)?tab==='pair'?opts.indexOf(c)+1:'✓':'')+'</i></button>').join('')+'</div>'+
  '<div class="ep-row"><span aria-live="polite">已选 '+opts.length+' 项</span>'+
  (tab==='pair'?'<button class="ep-link" data-reverse type="button" '+(opts.length<2?'disabled':'')+'>倒序</button>':'')+
  '<button class="ep-link" data-all type="button" '+(opts.length===allowed.length?'disabled':'')+'>全选</button>'+
  '<button class="ep-link" data-clear type="button" '+(!opts.length?'disabled':'')+'>清空</button></div>'+
  (tab==='pair'?'<details class="more-info"><summary>统计范围</summary><p>卡片和挂件跟随趋势范围。429、529 取自运维概览，其他码约 30 秒更新。无权限或数据不全时显示 —。</p></details>':
   tab==='list'?'<p>每站仅列近一小时最新 50 条。</p>':'')

 }
 function keepLimits(){
  if(tab!=='limits')return true
  for(const input of el.querySelectorAll('[data-limit]')){
   if(!input.validity.valid||input.value!==''&&!Number.isSafeInteger(input.valueAsNumber)){
    message('阈值请填写 1 到 999999999 的整数，或留空。');input.focus();return false
   }
   if(input.value==='')delete draft.limits[input.dataset.limit]
   else draft.limits[input.dataset.limit]=input.valueAsNumber
  }
  return true
 }
 el.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.dataset.act)return
  if(b.classList.contains('ep-reset')){draft=normalize();draw();return}
  if(b.hasAttribute('data-clear')){draft[tab]=tab==='limits'?{}:[];draw();return}
  if(!keepLimits())return
  if(b.classList.contains('ep-save')){
   if(!draft.pair.length){tab='pair';draw();message('请至少选择一个常显码。');return}
   dismiss();apply(normalize(draft));return
  }
  if(b.dataset.tab===tab)return
  if(b.dataset.tab)tab=b.dataset.tab
  else if(b.dataset.choice){
   const code=+b.dataset.choice
   if(draft[tab].includes(code))draft[tab]=draft[tab].filter(c=>c!==code)
   else draft[tab].push(code)
  }else if(b.hasAttribute('data-all'))draft[tab]=[...allowed]
  else if(b.hasAttribute('data-reverse'))draft.pair.reverse()
  const expanded=$('#epInner details')?.open
  draw()
  if(expanded&&$('#epInner details'))$('#epInner details').open=true
  if(b.dataset.choice)$('[data-choice="'+b.dataset.choice+'"]')?.focus({preventScroll:true})
 })
 draw()
}
