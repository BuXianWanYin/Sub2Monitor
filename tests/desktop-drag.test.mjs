import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createPanelDrag} from '../src/desktop/panel-drag.cjs'

const setup=()=>{
 let position={x:100,y:110,width:530,height:1010}
 const calls=[]
 const win={getBounds:()=>position,isDestroyed:()=>false,isVisible:()=>true,
  isMinimized:()=>false,isFullScreen:()=>false,isMaximized:()=>false,
  setPosition(x,y,animate){calls.push([x,y,animate]);position={...position,x,y}}}
 const screen={getDisplayNearestPoint:({x})=>({workArea:{x:x<0?-1920:0,y:0,width:1920,height:1080}})}
 return {win,calls,drag:createPanelDrag(win,screen)}
}
test('panel drag uses screen coordinates and never resizes or animates',()=>{
 const {drag,calls}=setup()
 drag('down',196,544);drag('move',197,545)
 assert.equal(calls.length,0)
 drag('move',284,594);drag('up',284,594);drag('move',314,500)
 assert.deepEqual(calls,[[188,160,false]])
})
test('panel drag rejects off-window starts, cancels and ignores a minimized window',()=>{
 const {drag,calls,win}=setup()
 drag('down',0,0);drag('up',400,400)
 drag('down',140,160);drag('cancel');drag('up',400,400)
 drag('down',140,160);win.isMinimized=()=>true;drag('move',300,300)
 win.isMinimized=()=>false;drag('up',300,300)
 assert.deepEqual(calls,[])
})
test('panel drag allows negative-X displays while keeping the title reachable',()=>{
 const {drag,calls}=setup()
 drag('down',120,250);drag('up',-180,45)
 assert.deepEqual(calls,[[-200,0,false]])
})
test('native clients use persisted monitor toggle for both visibility entry points',()=>{
 const source=readFileSync(new URL('../src/ui/app.mjs',import.meta.url),'utf8')
 assert.match(source,/data-act="toggle" aria-label=/)
 assert.match(source,/btn\('toggle',site.enabled\?'暂停监听':'恢复监听'/)
 assert.match(source,/const active=\(\)=>sites\.filter\(s=>s.enabled\)/)
 assert.doesNotMatch(source,/hidden-cards-v1/)
})
