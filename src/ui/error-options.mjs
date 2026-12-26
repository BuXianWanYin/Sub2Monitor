import {glassControls} from './controls.mjs'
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
const caption={pair:'卡片常显',list:'告警列表',popup:'弹窗提醒',limits:'标红阈值'}
const intro={pair:'卡片和挂件按勾选顺序显示，至少选 1 个。',list:'仅筛选告警列表，不影响弹窗',popup:'开启桌面通知后提醒，不影响统计。',limits:'达到次数时标红，留空保持灰色'}
const ordered=[429,529,502,503,...allowed.filter(c=>![429,529,502,503].includes(c))]
function previewCodes(tab,draft){
 const codes=draft[tab]
 const empty=tab==='pair'?'请至少选 1 个错误码。':'仅保留并发和容量告警。'
 const example=codes.map((c,i)=>{
  const n=[18,3,1,2][i]??0
  return tab==='pair'?'<span data-hot="'+hasAlarm(n,draft.limits[c])+'">'+c+' <b>'+n+'</b></span>':
      '<span>'+c+' '+labels[c]+'</span>'
 }).join('')
 return '<div class="ep-example"><b>'+caption[tab]+'预览 · 示例</b><div>'+(example||empty)+'</div></div>'
}
export function errorOptions({open,head,modal,host,dismiss,apply},initial='pair'){
 const draft=normalize(choices)
 let tab=initial
 const sections=Object.keys(caption).filter(k=>host||k!=='popup')
 open(head('错误码设置')+'<div id="errPrefs"><div class="ep-tabs" role="group" aria-label="应用位置">'+sections.map(k=>'<button type="button" data-tab="'+k+'">'+caption[k]+'</button>').join('')+'</div><p id="epHint"></p><div id="epInner"></div><div id="epStatus" role="status"></div><div class="actions"><button class="ep-reset" title="仅恢复当前页" type="button">恢复默认</button><div class="grow"></div><button class="big soft ep-cancel" type="button">取消</button><button class="big primary ep-save" type="button">保存规则</button></div></div>')
 const el=modal.querySelector('#errPrefs')
 const $=s=>el.querySelector(s)
 const message=v=>{$('#epStatus').textContent=v}
 const draw=()=>{
  message('')
  for(const b of el.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab))
  $('#epHint').textContent=intro[tab]
  if(tab==='limits'){
   $('#epInner').innerHTML='<div class="ep-limits">'+ordered.map(c=>'<label><b>'+c+'</b><input data-limit="'+c+'" type="number" placeholder="关闭" aria-label="'+c+' 标红次数" inputmode="numeric" min="1" max="999999999" value="'+(draft.limits[c]||'')+'"></label>').join('')+'</div><button type="button" class="ep-link" data-clear>清空阈值</button>'
   glassControls($('#epInner'))
   return
  }
  const opts=draft[tab]
  $('#epInner').innerHTML='<div class="ep-grid">'+ordered.map(c=>'<button type="button" data-choice="'+c+'" aria-pressed="'+opts.includes(c)+'"><b>'+c+'</b><span>'+labels[c]+'</span><i aria-hidden="true">' + (opts.includes(c)&&tab==='pair'?opts.indexOf(c)+1:'')+'</i></button>').join('')+'</div>'+
  '<div class="ep-row"><span aria-live="polite">已选 '+opts.length+' 项</span>'+
  (tab==='pair'?'<button class="ep-link" data-reverse type="button" '+(opts.length<2?'disabled':'')+'>倒序</button>':'')+
  '<button class="ep-link" data-all type="button" '+(opts.length===allowed.length?'disabled':'')+'>全选</button>'+
  '<button class="ep-link" data-clear type="button" '+(!opts.length?'disabled':'')+'>清空</button></div>'+
  previewCodes(tab,draft)+
  (tab==='pair'?'<details class="more-info"><summary>统计范围</summary><p>卡片和挂件跟随趋势范围。429、529 取自运维概览，其他码约 30 秒更新。无权限或数据不全时显示 —。</p></details>':
   '')

  glassControls($('#epInner'))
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
  if(b.classList.contains('ep-cancel')){dismiss();return}
  if(b.classList.contains('ep-reset')){draft[tab]=normalize()[tab];draw();return}
  if(b.hasAttribute('data-clear')){draft[tab]=tab==='limits'?{}:[];draw();return}
  if(!keepLimits())return
  if(b.classList.contains('ep-save')){
   if(!draft.pair.length){tab='pair';draw();message('请至少选择一个常显码。');return}
   apply(normalize(draft));return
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
