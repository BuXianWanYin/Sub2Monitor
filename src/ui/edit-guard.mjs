import {glassControls,glyph} from './controls.mjs'

// Compare on exit, not on every keystroke. Ordinary inputs already carry
// their defaults in the DOM. Never copy credentials into a draft or snapshot.
export function protectSiteEdits(modal,state){
 const field=id=>modal.querySelector('#'+id)
 const initial=state(), interval=field('interval').value
 function changed(){
  const now=state()
  if(now.color!==initial.color||now.mode!==initial.mode||now.stage!==initial.stage)return true
  if(now.mode==='admin'&&(now.remember!==initial.remember||now.login!==initial.login))return true
  if(field('interval').value!==interval||field('siteStar').checked!==field('siteStar').defaultChecked)return true
  for(const id of ['name','url','siteGroup','per']){
   const input=field(id)
   if(input.value.trim()!==input.defaultValue.trim())return true
  }
  return ['key','email','password','code'].some(id=>!!field(id)?.value)
 }
 return function requestLeave(leave){
  const active=field('discardPrompt')
  if(active)return active.querySelector('[data-act=keep-editing]').click()
  if(!changed())return leave()

  // Keep the actual form mounted, including login progress and browser undo.
  const doc=modal.ownerDocument,previous=doc.activeElement,top=modal.scrollTop
  const prompt=doc.createElement('section')
  prompt.id='discardPrompt'
  prompt.className='panel ux-confirm'
  prompt.innerHTML='<h2 id="discardTitle">站点更改尚未保存</h2>'+
   '<p id="discardNote">离开后，本次更改将丢失。</p><div class="row ux-controls">'+
   '<button type="button" class="big primary" data-act="keep-editing">'+glyph('edit')+'继续编辑</button>'+
   '<span class="grow"></span><button type="button" class="big danger" data-act="discard-edits">'+glyph('undo')+'放弃更改</button></div>'
  glassControls(prompt)
  const sections=[...modal.children].filter(el=>!el.hidden)
  for(const el of sections)el.hidden=true
  modal.append(prompt)
  modal.setAttribute('aria-labelledby','discardTitle')
  const keep=prompt.querySelector('[data-act=keep-editing]')
  keep.setAttribute('aria-describedby','discardTitle discardNote')
  prompt.addEventListener('click',e=>{
   const button=e.target.closest('button')
   if(!button)return
   e.stopPropagation()
   if(button.dataset.act==='discard-edits')return leave()
   prompt.remove()
   for(const el of sections)el.hidden=false
   modal.setAttribute('aria-labelledby','panelTitle')
   modal.scrollTop=top
   const target=modal.contains(previous)&&previous!==modal&&!previous.disabled?previous:field('name')
   target.focus({preventScroll:true})
  })
  keep.focus()
 }
}
