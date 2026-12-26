import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {glyph,glassControls} from '../src/ui/controls.mjs'
const read=f=>readFileSync(new URL('../src/ui/'+f,import.meta.url),'utf8')
test('desktop and auxiliary windows initialize theme before paint and follow changes',()=>{
 for(const f of ['index.html','notice.html','widget.html']){
  const html=read(f)
  assert.ok(html.includes('src="theme.js"')&&html.indexOf('src="theme.js"')<html.indexOf('<body'))
 }
 const data={},events={},media={matches:true,addEventListener:(type,fn)=>events.media=fn}
 let persisted=null
 const window={matchMedia:()=>media,addEventListener:(name,fn)=>events[name]=fn}
 runInNewContext(read('theme.js'),{window,document:{documentElement:{dataset:data}},localStorage:{getItem:()=>persisted,setItem:(k,v)=>persisted=v}})
 assert.equal(data.theme,'dark')
 events['s2m-appearance']({detail:'light'})
 assert.equal(data.theme,'light')
 assert.equal(persisted,'light')
 events.media()
 assert.equal(data.theme,'light')
 events.storage({key:'s2m:appearance-v1',newValue:'dark'})
 assert.equal(data.theme,'dark')
 events.storage({key:'s2m:appearance-v1',newValue:'system'})
 media.matches=false;events.media()
 assert.equal(data.theme,'light')
})
test('rendering a button twice keeps a single icon and its action',()=>{
 const added=[],classes=new Set()
 const b={dataset:{act:'save'},textContent:'保存站点',matches:selector=>selector.includes('.big')||selector.includes('.primary'),classList:{add:s=>classes.add(s)},querySelector:()=>added[0],insertAdjacentHTML:(pos,html)=>added.push(html)}
 const root={querySelectorAll:()=>[b]}
 glassControls(root);glassControls(root)
 assert.deepEqual(added,[glyph('save',16)])
 assert.equal(b.dataset.act,'save')
 assert.ok(classes.has('gctl')&&classes.has('main'))
 assert.equal(glyph('unknown'),'')
})
test('selected swatches, sites, billing groups, tags and menus use no check glyphs',()=>{
 for(const f of ['widget-picker.mjs','billing-picker.mjs','manage.mjs','error-options.mjs','glass-select.css','trend-colors.mjs'])
  assert.doesNotMatch(read(f),/[✓✔☑]|icon\('ok'|rotate\(-45deg\)/)
 assert.doesNotMatch(read('styles.css'),/\.swatch\[aria-pressed=true\]::after/)
 assert.match(read('dialog-glass.css'),/\.remember-choice input:checked/)
})
