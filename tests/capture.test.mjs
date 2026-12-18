import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {createMainLayout} from '../src/desktop/main-layout.cjs'
test('resize bursts do not query the OS per native event; close flushes latest coordinates',async()=>{
 const screen=new EventEmitter(),win=new EventEmitter()
 let reads=0,x=0,last
 screen.getDisplayMatching=b=>{last=b.x;return {workArea:{x:0,y:0,width:1920,height:1080}}}
 for(const m of ['isDestroyed','isMaximized','isFullScreen','isMinimized'])win[m]=()=>false
 win.getBounds=()=>{reads++;return {x,y:0,width:480,height:650}}
 const c=createMainLayout({screen,folder:'.',disabled:true})
 c.attach(win)
 for(x=1;x<=240;x++){win.emit('move');win.emit('resize')}
 x=240
 assert.equal(reads,0)
 await new Promise(resolve=>setTimeout(resolve,90))
 assert.equal(last,240);assert.equal(reads,1)
 x=241;win.emit('move');win.emit('close');assert.equal(last,241)
 c.dispose()
 const end=reads
 await new Promise(resolve=>setTimeout(resolve,90))
 assert.equal(reads,end)
})

