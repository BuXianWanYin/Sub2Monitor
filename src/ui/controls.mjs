// Static artwork only; never insert a site's label or settings into icon markup.
const icons={
 save:'M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h8V3M7 21v-7h10v7',
 edit:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4',
 pulse:'M2 12h5l3-8 4 16 3-10 2 2h3',
 user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2',
 swap:'M3 7h17l-4-4m5 14H4l4 4',
 trash:'M3 6h18M5.5 6l1 13q0 2 2 2h7q2 0 2-2l1-13M9 6V3h6v3m-5 4v7m4-7v7',
 key:'M16 3a6 6 0 1 1-2.5 11.5L11 17H8v3H3v-4l7.5-7.5A6 6 0 0 1 16 3Zm1.6 4.4h.1',
 close:'M6 6l12 12M6 18 18 6', undo:'M3 4v6h6M4 9a9 9 0 1 1 0 7',
 pause:'M9 5v14M15 5v14',play:'M7 4l12 8-12 8z',copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM16 5V4q0-2-2-2H5Q3 2 3 4v10q0 2 2 2h.1',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',bell:'M4 17h16l-2-4V9A6 6 0 0 0 6 9v4ZM10 21h4',
 screen:'M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM12 18v3M8 21h8',
 list:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
 grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
 table:'M3 4h18v16H3ZM3 10h18M10 10v10',
 columns:'M4 4h16v16H4ZM12 4v16',panel:'M3 4h18v16H3ZM3 12h18',
 layers:'M2 8l10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5',
 settings:'M3 7h5m4 0h9M3 17h10m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 arrow:'M5 12h14M13 6l6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',
 tray:'M3 13l3-9h12l3 9v7H3ZM3 13h5l1 3h6l1-3h5',power:'M12 2v10M6 5a9 9 0 1 0 12 0',
 star:'M12 2l2.8 6.4L22 10l-5.2 4.6L18 22l-6-3.5L6 22l1-7L2 10l7-1.4Z',
 refresh:'M4 10a8 8 0 0 1 14-4l2 3M20 3v6h-6M20 14a8 8 0 0 1-14 4l-2-3m0 6v-6h6',
 wallet:'M3 7V5c0-1.1.9-2 2-2h13v4H5a2 2 0 0 1-2-2v14c0 1 .9 2 2 2h15V7h-3M21 11h-5a3 3 0 0 0 0 6h5z',
 lock:'M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 moon:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
 all:'M3 6h12v14H3ZM8 3h12v14h-2M6 10h6m-6 4h6',
 exit:'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5'
}
export function glyph(key,n=16){
 if(!Object.hasOwn(icons,key))return ''
 return '<svg aria-hidden="true" class="glyph" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+icons[key]+'"/></svg>'
}
const verbs={'auth-key':'key','auth-admin':'user','auth-reset':'swap','auth-login':'arrow','auth-verify':'lock',
 remove:'trash',test:'pulse',save:'save',edit:'edit',toggle:'pause','cancel-remove':'close',confirm:'trash',
 'popup-save':'save','ax-cancel':'close','ax-copy':'copy','ax-reset':'undo','ax-rules':'settings',
 'view-reset':'undo','view-apply':'grid','view-clear':'undo','save-repo':'save','check-version':'refresh',
 'download-version':'arrow','clear-cost-rule':'undo','save-cost-rule':'save','return-billing':'back',
 'logout-now':'exit',logout:'exit','quit-now':'power','close-tray':'tray',cancel:'close',apply:'user',preset:'layers',
 'undo-listen':'undo','copy-full':'copy',preview:'play',real:'back',reload:'refresh',dismiss:'back',detail:'back',
 'settings-back':'close',sites:'list','mw-refresh':'refresh','mw-access':'key','mw-start':'play','mw-stop':'pause',
 'grant-back':'back','grant-revoke':'trash','grant-save':'save','login':'user','siteStar':'star'}
const tabs={pair:'panel',list:'list',popup:'bell',limits:'settings'}
const layouts={pools:'layers',prism:'panel','prism-compact':'list',stations:'list',auto:'star',classic:'screen',grid:'grid',compact:'columns',table:'table',vertical:'panel',horizontal:'columns',site:'grid',overview:'screen',bar:'list'}
function keyFor(b){
 const d=b.dataset
 if(d.tab)return tabs[d.tab]
 if(d.layout||d.mode)return layouts[d.layout||d.mode]
 if(b.matches('.ep-reset'))return 'undo'
 if(b.matches('.ep-cancel,[data-clear]'))return 'close'
 if(b.matches('.ep-save'))return 'save'
 if(b.matches('[data-reverse]'))return 'swap'
 if(b.matches('[data-all]'))return 'all'
 if(d.act==='toggle'&&b.textContent.includes('恢复'))return 'play'
 if(b.textContent.trim()==='取消')return 'close'
 return verbs[d.act||d.mg]
}
// Only decorate new controls, not every poll or chart redraw.
export function glassControls(root){
 const buttons=root.querySelectorAll('button')
 for(const b of buttons){
  if(b.matches('.option,.mg-chip,.mg-row,.swatch,.glass-select,.mg-toggle,.ax-event,[data-choice]'))continue
  if(b.matches('.ico,.big,.soft,.mg-link,.mg-edit,.mg-move,.mg-listen,.ax-link,.ax-copy,.ep-link,.ep-reset,.wp-actions button,.ax-chips button')){
   b.classList.add('gctl')
   if(b.matches('.primary,.ep-save'))b.classList.add('main')
   if(b.matches('.danger'))b.classList.add('hazard')
  }
  if(b.querySelector('svg')||b.matches('.ico'))continue
  const k=keyFor(b)
  if(k)b.insertAdjacentHTML('afterbegin',glyph(k,b.matches('.big,.ep-reset,.wp-actions button')?16:14))
 }
}
export function actionLabel(b,key,text){
 if(!b.querySelector('svg.glyph')){
  b.textContent=''
  b.insertAdjacentHTML('afterbegin',glyph(key))
  b.append(b.ownerDocument.createTextNode(text))
 }else if(b.lastChild.nodeValue!==text)b.lastChild.nodeValue=text
}
export function themePicker(){
 return '<div class="ui-theme" role="group" aria-label="外观">'+[['system','screen','跟随系统'],['light','sun','浅色'],['dark','moon','深色']].map(([id,icon,name])=>
  '<button type="button" data-act="set-theme" data-theme-choice="'+id+'" aria-pressed="'+(document.documentElement.dataset.preference===id)+'">'+glyph(icon,15)+name+'</button>'
 ).join('')+'</div>'
}
