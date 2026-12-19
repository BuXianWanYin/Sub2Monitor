// Decorative wave is generated once. It never animates or participates in polling.
export function wave(){
 let lines=''
 for(let n=0;n<=23;n++){
  const a=n/23, b=1-a
  const d='M0 19 C60 '+(14+a*38)+' 88 '+(80-a*54)+' 166 '+(42-a*24)+' S260 '+(20+b*56)+' 338 '+(33+18*a)+' S415 '+(5+30*a)+' 457 '+(10+19*a)+' Q494 '+(4+6*a)+' 530 '+(23-2*a)
  lines+='<path d="'+d+'" stroke="url(#ink)" stroke-opacity="'+(.6-.28*a)+'" stroke-width=".78"/>'
 }
 return '<svg class="tide" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 530 68"><defs>'+
 '<linearGradient id="ink"><stop stop-color="#13dced" stop-opacity="0"/><stop offset=".35" stop-color="#39ebfa"/><stop offset=".57" stop-color="#19f8ff"/><stop offset=".74" stop-color="#23c0ef"/><stop offset=".86" stop-color="#34fff2"/><stop offset="1" stop-color="#0cc4ee" stop-opacity=".4"/></linearGradient>'+
 '<linearGradient id="ray"><stop stop-color="#04abf4" stop-opacity="0"/><stop offset=".35" stop-color="#0bbbe9" stop-opacity=".4"/><stop offset=".52" stop-color="#abffff"/><stop offset=".67" stop-color="#11eaff"/><stop offset=".88" stop-color="#4dfff7"/><stop offset="1" stop-color="#0fcded" stop-opacity=".4"/></linearGradient>'+
 '<filter id="lum" x="-15%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="3.2"/></filter>'+
 '<path id="thread" d="M0 22 C82 12 92 65 188 38 S287 35 339 43 S415 9 460 8 Q492 5 530 22"/></defs>'+
 '<g fill="none">'+lines+'<use href="#thread" stroke="url(#ray)" stroke-width="5" filter="url(#lum)"/><use href="#thread" stroke="url(#ray)" stroke-width="1.15"/></g></svg>'
}
export const mark='<svg class="brandmark" aria-hidden="true" viewBox="0 0 36 21"><defs><linearGradient id="flow" x2=".85" y2=".6"><stop stop-color="#04c1c3"/><stop offset=".54" stop-color="#00ffe0"/><stop offset="1" stop-color="#00b2b5"/></linearGradient></defs><path fill="url(#flow)" d="M0 14C5 19 7 3 14 3Q18 3 20 8L23 14C20 20 17 20 14 13L12 9C9 15 6 22 0 14"/><path fill="#05f4d6" d="M13 13C18 20 21 3 28 3Q32 3 35 8C28 3 26 19 19 18Q15 18 13 13"/></svg>'

export function buildSummary(desktop=!!globalThis.window?.sub2){
 // Desktop uses the compact disclosure in the upper corner instead of
 // constructing a decorative SVG. The mobile header is unchanged.
 const minimum=desktop?'/':'最低'
 const disclosure=desktop?' aria-label="用量与费用" title="展开或收起用量与费用"':''
 return '<div id="primaryStats">'+
 '<div><span id="scope">全站并发</span><div class="number-line"><strong id="users">—</strong></div></div>'+
 '<div><span>RPM</span><div class="number-line"><strong id="allRpm">—</strong></div></div>'+
 '<div><span>可用账号</span><div id="supply" class="number-line"><strong id="allAccounts">—</strong><em>'+minimum+' <b id="minimum">—</b></em></div></div></div>'+
 '<div class="tide-row">'+(desktop?'':wave())+'<button type="button" id="usage" aria-controls="billing" aria-expanded="false"'+disclosure+'>'+(desktop?'':'用量与费用')+'<svg width="15" height="15" viewBox="0 0 20 20" fill="none"><path d="m4 7 6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>'+
 '<div id="billing" hidden>'+[['todayCost','今日消费'],['allCost','累计消费'],['tokenCount','今日 Token'],['allTpm','TPM']].map(([id,label])=>'<div><span>'+label+'</span><b id="'+id+'">—</b></div>').join('')+'</div>'
}
export function textValue(selector,value){
 const el=document.getElementById(selector)
 const s=String(value)
 if(el.textContent!==s){
  el.textContent=s
  const length=String(Math.min(10,s.length))
  if(el.dataset.length!==length&&el.closest('#primaryStats,#billing'))el.dataset.length=length
 }
}


// Present a reading as one labeled object, not several partial words. Never
// aggregate the usage toggle or any other interactive element. Read from
// the rendered text so masking and missing values cannot leak old amounts.
export function bindReadings(root){
 const primary=Array.from(root.querySelector('#primaryStats').children)
 const billing=Array.from(root.querySelector('#billing').children)
 const compact=(cell,read)=>{
  if(!cell||cell.querySelector('button,a,input,[tabindex]'))return ()=>{}
  cell.setAttribute('role','group')
  const update=visible=>{
   const label=visible?read():''
   if(cell.getAttribute('aria-label')!==label)cell.setAttribute('aria-label',label)
  }
  update(true)
  for(const node of cell.children)node.setAttribute('aria-hidden','true')
  return update
 }
 const text=id=>root.querySelector('#'+id).textContent
 const main=[
  compact(primary[0],()=>text('scope')+' '+text('users')),
  compact(primary[1],()=>root.querySelector('#allRpm').title||'RPM '+text('allRpm')),
  compact(primary[2],()=>'可用账号 '+text('allAccounts')+' · 最低 '+text('minimum'))
 ]
 const more=billing.map(cell=>{
  const value=cell.querySelector('b')
  return compact(cell,()=>{
   const name=cell.firstElementChild.textContent
   if(value.textContent==='••••')return name+' 已隐藏'
   const raw=value.id==='allTpm'||value.id==='tokenCount'
   return name+' '+(raw&&value.title?value.title:value.textContent)
  })
 })
 return expanded=>{
  for(const sync of main)sync(true)
  for(const sync of more)sync(expanded)
 }
}
