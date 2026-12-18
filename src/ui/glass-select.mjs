// Select-only combobox. The value is on the button so form code can read it
// immediately after rendering a dialog, before any event handlers run.
const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c])

const arrow = '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg>'
export function selectHTML(id, pairs, value, label) {
  const options = pairs.map(([k,text]) => [String(k),String(text)])
  const [current, caption] = options.find(([k]) => k === String(value)) ?? options[0] ?? ['', '暂无选项']
  return '<button type="button" role="combobox" class="glass-select" id="'+escape(id)+
    '" aria-label="'+escape(label || id)+'" aria-haspopup="listbox" aria-expanded="false" value="'+escape(current)+
    '" data-choices="'+escape(JSON.stringify(options))+'" title="'+escape(caption)+'"'+(options.length ? '' : ' disabled')+
    '><span>'+escape(caption)+'</span>'+arrow+'</button>'
}

// Coordinates are viewport-relative; convert to the scrollable dialog's local
// coordinates when the popup is inside a modal top layer.
export function selectBounds(anchor, clip, height) {
  const gap = 6
  const above = Math.max(0,anchor.top - clip.top - gap)
  const below = Math.max(0,clip.bottom - anchor.bottom - gap)
  const flip = height > below && above > below
  const width = Math.min(Math.max(anchor.width,152),Math.max(0,clip.right - clip.left))
  const maxHeight = Math.min(height,flip ? above : below)
  return {
    width, maxHeight,
    left:Math.max(clip.left,Math.min(anchor.left,clip.right-width)),
    top:flip ? anchor.top-gap-maxHeight : anchor.bottom+gap
  }
}

const installed = new WeakSet()
let counter = 0

export function installSelects(doc = document) {
  if (installed.has(doc)) return
  installed.add(doc)
  const win = doc.defaultView
  let active
  const trigger = el => el?.closest?.('button.glass-select')
  function close(focus = false) {
    if (!active) return
    const {button, menu, cleanup} = active
    active = null
    cleanup()
    menu.remove()
    button.setAttribute('aria-expanded','false')
    button.removeAttribute('aria-controls')
    button.removeAttribute('aria-activedescendant')
    if (focus && button.isConnected && !button.disabled) button.focus({preventScroll:true})
  }
  function highlight(index) {
    const a = active
    a.rows[a.index]?.classList.remove('highlighted')
    a.index = Math.min(a.rows.length-1,Math.max(0,index))
    const row = a.rows[a.index]
    row.classList.add('highlighted')
    a.button.setAttribute('aria-activedescendant',row.id)
    const y = row.offsetTop, box = a.menu
    if (y < box.scrollTop + 5) box.scrollTop = y - 5
    else if (y + row.offsetHeight > box.clientHeight + box.scrollTop - 5)
      box.scrollTop = y + row.offsetHeight - box.clientHeight + 5
  }
  function choose(index) {
    const {button, pairs} = active
    const [value,text] = pairs[index]
    close(true)
    if (button.disabled || button.value === value) return
    button.value = value
    button.title = text
    button.firstElementChild.textContent = text
    for (const type of ['input','change']) button.dispatchEvent(new win.Event(type,{bubbles:true}))
  }
  function open(button) {
    close()
    if (button.disabled) return
    const pairs = JSON.parse(button.dataset.choices)
    if (!pairs.length) return
    const dialog = button.closest('dialog')
    const menu = doc.createElement('div')
    menu.className = 'glass-select-menu'
    menu.id = 'glass-list-'+(++counter)
    menu.setAttribute('role','listbox')
    menu.setAttribute('aria-label',button.getAttribute('aria-label'))
    if (!dialog) menu.style.position = 'fixed'
    const rows = pairs.map(([value,name],i) => {
      const row = doc.createElement('div')
      row.id = menu.id+'-'+i
      row.dataset.value = value
      row.setAttribute('role','option')
      row.setAttribute('aria-selected',String(button.value === value))
      row.title = name
      const span = doc.createElement('span')
      span.textContent = name
      row.append(span)
      menu.append(row)
      return row
    })
    button.focus({preventScroll:true})
    button.setAttribute('aria-expanded','true')
    button.setAttribute('aria-controls',menu.id)
    const parent = dialog || doc.body
    parent.append(menu)
    const controller = new AbortController()
    const {signal} = controller
    const viewport = win.visualViewport
    function place() {
      if (active?.menu !== menu) return
      if (!button.isConnected || !menu.isConnected || button.disabled || (dialog && !dialog.open)) return close()
      const anchor = button.getBoundingClientRect()
      const rect = dialog?.getBoundingClientRect()
      const x = rect ? rect.left + dialog.clientLeft : 0
      const y = rect ? rect.top + dialog.clientTop : 0
      const vx = viewport?.offsetLeft ?? 0, vy = viewport?.offsetTop ?? 0
      const clip = {
        left:Math.max(vx,x)+9,
        top:Math.max(vy,y)+9,
        right:Math.min(vx+(viewport?.width ?? win.innerWidth),rect ? x+dialog.clientWidth : win.innerWidth)-9,
        bottom:Math.min(vy+(viewport?.height ?? win.innerHeight),rect ? y+dialog.clientHeight : win.innerHeight)-9
      }
      if (!anchor.width || anchor.bottom < clip.top || anchor.top > clip.bottom) return close()
      const size = selectBounds(anchor,clip,Math.min(272,menu.scrollHeight))
      if (size.maxHeight < 38) return close()
      Object.assign(menu.style,{
        left:(size.left-x+(dialog?.scrollLeft || 0))+'px',
        top:(size.top-y+(dialog?.scrollTop || 0))+'px',
        width:size.width+'px',maxHeight:size.maxHeight+'px'
      })
    }
    const changes = new MutationObserver(place)
    changes.observe(button,{attributes:true,attributeFilter:['disabled','hidden']})
    changes.observe(parent,{childList:true})
    const resize = new ResizeObserver(place)
    resize.observe(button)
    if (dialog) resize.observe(dialog)
    active = {button,menu,pairs,rows,index:-1,typed:'',last:0,cleanup(){
      controller.abort()
      changes.disconnect()
      resize.disconnect()
    }}
    for (const target of [win,viewport]) {
      target?.addEventListener('resize',place,{signal})
      target?.addEventListener('scroll',place,{signal})
    }
    dialog?.addEventListener('scroll',place,{signal})
    dialog?.addEventListener('close',()=>close(),{signal})
    win.addEventListener('blur',()=>close(),{signal})
    menu.addEventListener('pointerdown',event=>{
      if (event.pointerType === 'mouse') event.preventDefault()
    })
    menu.addEventListener('click',event=>{
      const row = event.target.closest('[role=option]')
      if (row && menu === active?.menu) choose(rows.indexOf(row))
    })
    place()
    if (active) highlight(pairs.findIndex(([key])=>key===button.value))
  }
  function outside(event) {
    if (active && !active.menu.contains(event.target) && !active.button.contains(event.target)) close()
  }
  doc.addEventListener('pointerdown',outside,true)
  doc.addEventListener('focusin',outside,true)
  doc.addEventListener('cancel',event=>{
    if (active && event.target.contains(active.button)){
      event.stopPropagation()
      event.preventDefault()
      close(true)
    }
  },true)
  doc.addEventListener('click',event=>{
    const button = trigger(event.target)
    if (!button) return
    event.preventDefault()
    event.stopPropagation()
    if (active?.button === button) close(true)
    else open(button)
  },true)
  doc.addEventListener('keydown',event=>{
    if (event.isComposing || event.metaKey || event.ctrlKey) return
    const {key} = event
    const button = trigger(event.target)
    if (key==='Escape' && active) {
      event.stopPropagation()
      event.preventDefault()
      return close(true)
    }
    if (!button || button.disabled) return
    if (key==='Tab') return close()
    const typed = key.length === 1 && key !== ' ' && !event.altKey
    if (!typed && !['ArrowDown','ArrowUp','Enter',' ','Home','End','PageDown','PageUp'].includes(key)) return
    event.preventDefault()
    event.stopPropagation()
    if (active?.button !== button) {
      open(button)
      if (!active || (!typed && key !== 'Home' && key !== 'End')) return
    }
    const a = active
    if (key === 'Enter' || key === ' ') return choose(a.index)
    if (typed) {
      const now = Date.now()
      a.typed = (now - a.last < 650 ? a.typed : '') + key.toLocaleLowerCase()
      a.last = now
      const i = a.pairs.findIndex(([,name])=>name.toLocaleLowerCase().startsWith(a.typed))
      if (i !== -1) highlight(i)
      return
    }
    if (key==='Home') return highlight(0)
    if (key==='End') return highlight(a.rows.length-1)
    const step = key.startsWith('Page') ? Math.max(1,Math.floor(a.menu.clientHeight / a.rows[0].offsetHeight)) : 1
    highlight(a.index + (key.endsWith('Down') ? step : -step))
  },true)
}

