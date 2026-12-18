import test from 'node:test'
import assert from 'node:assert/strict'
import {selectHTML, selectBounds, installSelects} from '../src/ui/glass-select.mjs'

test('glass select: immediate value, native disabled support and no select element',()=>{
  const choices = [[10,'10 秒'],[15,'15 秒'],[30,'30 秒']]
  const html = selectHTML('interval',choices,'15','刷新间隔')
  assert.match(html,/^<button type="button" role="combobox"/)
  assert.match(html,/aria-label="刷新间隔".*aria-expanded="false" value="15"/)
  assert.match(html,/<span>15 秒<\/span>/)
  assert.doesNotMatch(html,/<select|<option/)
  assert.match(selectHTML('interval',choices,'removed'),/ value="10"/)
  assert.match(selectHTML('interval',[],null),/ disabled><span>暂无选项/)
  assert.match(selectHTML('sort',[['','默认'],['tpm','TPM']],'','排序'),/ value=""/)
})

test('glass select: arbitrary group names are text, never tags or attributes',()=>{
  const group = '"><img src=x onerror="x">&'
  const html = selectHTML('selectGroup',[[group,group]],group,group)
  assert.doesNotMatch(html,/<img|onerror="x"|<script/i)
  assert.match(html,/&lt;img/)
  assert.match(html,/&amp;/)
})

test('glass select: below when it fits, above near the bottom, clip right edge',()=>{
  const bounds={left:20,top:30,right:370,bottom:420}
  const field={left:225,top:90,bottom:128,width:132}
  assert.deepEqual(selectBounds(field,bounds,114),{left:218,top:134,width:152,maxHeight:114})
  const bottom={...field,top:360,bottom:398}
  assert.deepEqual(selectBounds(bottom,bounds,114),{left:218,top:240,width:152,maxHeight:114})
})

test('glass select: narrow and keyboard-reduced viewport limits height and width',()=>{
  const bounds={left:10,top:50,right:150,bottom:260}
  const box=selectBounds({left:8,top:122,bottom:166,width:188},bounds,272)
  assert.deepEqual(box,{left:10,top:172,width:140,maxHeight:88})
})

test('glass select: repeated installation does not add duplicate listeners',()=>{
  const listeners = []
  const doc = {addEventListener:(type,fn,capture)=>listeners.push({type,fn,capture})}
  installSelects(doc)
  const count = listeners.length
  installSelects(doc)
  assert.equal(listeners.length,count)
  for (const name of ['keydown','cancel','pointerdown','click','focusin']) {
    assert.equal(listeners.filter(l=>l.type===name && l.capture).length,1)
  }
})
