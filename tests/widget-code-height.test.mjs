import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {bounds,createWidget,dimensions} from '../src/desktop/widget.cjs'

test('counter rows add height only to site and overview across all zoom levels',()=>{
 for(const size of [0,1,2]){
  const scale=[.88,1,1.12][size]
  for(const n of [1,2,3,4,5,8,9,12]){
   const rows=n<=2?0:Math.ceil(n/4)
   assert.deepEqual(dimensions({mode:'site',size},1,n),
    [Math.round(326*scale),Math.round((179+22*rows)*scale)])
   assert.deepEqual(dimensions({mode:'overview',size},3,n),
    [[286,330,392][size],[172,188,214][size]+rows*[22,23,25][size]])
   for(const mode of ['bar','vertical','compact','horizontal']){
    assert.deepEqual(dimensions({mode,size},3,n),dimensions({mode,size},3))
   }
  }
 }
})

test('larger counter grids are clamped to the current display including negative coordinates',()=>{
 const work={x:-1920,y:-240,width:1920,height:1040}
 const pos={mode:'site',size:1,x:-380,y:620}
 assert.deepEqual(bounds(pos,work,1,4),{x:-380,y:599,width:326,height:201})
 assert.deepEqual(bounds(pos,{x:0,y:0,width:250,height:150},1,12),{x:0,y:0,width:250,height:150})
})

test('first paint uses actual selected count and syncing reflows once only when rows change',async t=>{
 const wins=[],screen=new EventEmitter()
 const workArea={x:0,y:0,width:1920,height:1080}
 screen.getDisplayNearestPoint=screen.getDisplayMatching=()=>({workArea})
 screen.getCursorScreenPoint=()=>({x:20,y:30})
 class Window extends EventEmitter{
  constructor(o){
   super()
   this.box=o;this.writes=0;wins.push(this)
   this.webContents=Object.assign(new EventEmitter(),{send(){},setWindowOpenHandler(){}})
  }
  isMinimized(){return false}
  isDestroyed(){return this.closed}
  getBounds(){return this.box}
  setBounds(b){this.box=b;this.writes++}
  dragTo(x,y){this.box={...this.box,x,y};this.emit('move')}
  async loadFile(){}
  destroy(){this.closed=true;this.emit('closed')}
 }
 const controller=createWidget({BrowserWindow:Window,screen,ipcMain:new EventEmitter(),folder:'.',source:'.',dist:'.',smoke:true})
 t.after(()=>controller.dispose())
 const update=(codes,mode)=>controller.invoke({
  action:mode?'open':'sync',mode,ids:mode==='site'?['demo0']:[],
  sites:[{id:'demo0',name:'S2',codes}],snapshot:{codes}
 })
 const four=[429,529,502,503]
 await update(four,'overview')
 await update(four,'site')
 const state=()=>wins.map(w=>[w.box.width,w.box.height,w.writes])
 assert.deepEqual(state(),[[330,211,0],[326,201,0]])
 // Use user-selected coordinates with enough space for the taller grid.
 wins[0].dragTo(20,100)
 wins[1].dragTo(470,100)
 const locations=wins.map(w=>[w.box.x,w.box.y])
 await update(four.slice(0,3))
 await update([...four].reverse())
 assert.deepEqual(state(),[[330,211,0],[326,201,0]])
 await update([...four,500])
 assert.deepEqual(state(),[[330,234,1],[326,223,1]])
 await update([429,529])
 assert.deepEqual(state(),[[330,188,2],[326,179,2]])
 await update(four,'compact')
 assert.deepEqual(state(),[[349,155,3],[326,201,3]])
 await update(four,'overview')
 assert.deepEqual(state(),[[330,211,4],[326,201,3]])
 assert.deepEqual(wins.map(w=>[w.box.x,w.box.y]),locations)
})
