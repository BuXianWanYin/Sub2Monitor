import { billingDay } from '../core/group-cost.mjs'
import { cachedBill } from './render-cache.mjs'

const selected = new WeakMap()
const validFactor = text => /^(?:0?\.\d{1,8}|1(?:\.0{1,8})?)$/.test(text) && +text > 0
const money = n => Number.isFinite(n) && n >= 0
const usd = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'})

// An ID is accepted only from the most recent catalogue for this open editor.
// A missing saved group remains a hint, never a selectable synthetic option.
export function validBillingSelection(modal, site) {
  const input = modal.querySelector('#costGroup')
  const choice = selected.get(input)
  return !!(modal.open && choice && choice.site === site && input.value === String(choice.id))
}

// groupToday belongs to the *saved* rule. It is not a price for every option
// returned by /groups/all. Never infer a debit from the advertised multiplier.
export function billingEstimate(site, frame, id, text, now = Date.now()) {
  if (!id || id !== site.billingGroup || !frame || frame.authFailed || cachedBill(frame) ||
      !Number.isFinite(frame.billingAt) || now < frame.billingAt || now - frame.billingAt >= 120000 ||
      billingDay(now) !== billingDay(frame.billingAt) || !money(frame.groupToday)) return null
  const raw = frame.groupToday
  const converted = validFactor(text) ? raw * Number(text) : null
  const station = converted != null && money(frame.rawToday) && frame.rawToday >= raw
    ? frame.rawToday - raw + converted : null
  return {raw, converted, station}
}

export async function showBillingPicker({site, call, open, head, btn, esc, modal, frame, costs}) {
  open(head(site.name + ' · 分组折算') +
    '<div class="panel bp" data-id="' + esc(site.id) + '">' +
    '<div class="bp-field"><span id="bpTitle">计费分组</span>' +
    '<input type="hidden" id="costGroup">' +
    '<button type="button" class="bp-trigger" aria-labelledby="bpTitle bpName bpRate" aria-controls="bpList" aria-expanded="false" aria-haspopup="listbox" disabled>' +
    '<span id="bpName">正在读取分组…</span><span class="bp-rate" id="bpRate" hidden></span><i aria-hidden="true"></i></button>' +
    '<div class="bp-drop" hidden><input type="search" placeholder="搜索分组名称" aria-label="搜索分组名称" autocomplete="off" autocapitalize="off" spellcheck="false">' +
    '<div id="bpList" role="listbox" aria-labelledby="bpTitle"></div></div>' +
    '<p class="bp-status" role="status" hidden></p></div>' +
    '<div class="bp-field"><label for="costFactor">实扣折算系数</label><div class="bp-factors">' +
    '<input id="costFactor" type="text" inputmode="decimal" maxlength="10" placeholder="0 ～ 1" autocomplete="off" aria-describedby="bpHint" value="' +
    esc(site.billingFactor ?? '') + '">' +
    ['0.22','0.5','1'].map(v => '<button type="button" data-factor="' + v + '">' + v + '</button>').join('') +
    '</div></div><div class="bp-estimate" aria-live="polite">' +
    '<div>该组今日实扣<b></b></div><div>该组折算后<b></b></div><div>本站今日消费<b></b></div></div>' +
    '<p id="bpHint"></p><div class="actions">' +
    (site.billingGroup ? btn('clear-cost-rule','取消折算',null,'big soft') : '') +
    '<div class="grow"></div>' + btn('detail','返回',null,'big soft') +
    btn('save-cost-rule','保存',null,'big primary') + '</div></div>')

  const panel = modal.querySelector('.bp')
  const get = selector => panel.querySelector(selector)
  const field = get('#costGroup'), factor = get('#costFactor')
  const trigger = get('.bp-trigger'), drop = get('.bp-drop'), list = get('#bpList')
  const search = get('input[type=search]'), status = get('.bp-status')
  const save = get('[data-act=save-cost-rule]')
  const presets = panel.querySelectorAll('[data-factor]')
  const amounts = panel.querySelectorAll('.bp-estimate b')
  let groups = [], chosen = null
  const rate = group => group.rateMultiplier == null ? '倍率未知' : group.rateMultiplier + '×'
  const identity = g => JSON.stringify([g.name,g.rateMultiplier])
  const aliases = new Map()
  const name = g => aliases.get(g.id) || g.name
  function quoteOnly() {
    const text = factor.value.trim()
    const visible = (typeof costs === 'function' ? costs() : costs) === true
    const quote = visible && billingEstimate(site, typeof frame === 'function' ? frame() : frame, chosen?.id, text)
    const values = [quote?.raw,quote?.converted,quote?.station]
    amounts.forEach((b,i) => {
      const next = !visible ? '••••' : money(values[i]) ? usd.format(values[i]) : '—'
      if (b.textContent !== next) b.textContent = next
    })
    const hint = text && !validFactor(text) ? '请输入大于 0 且不超过 1 的系数。'
      : visible && chosen && !quote ? '保存后读取该组实扣。' : '仅调整显示，不改变后台扣费。'
    if (get('#bpHint').textContent !== hint) get('#bpHint').textContent = hint
  }
  panel.addEventListener('bill-change',quoteOnly)
  function update() {
    const text = factor.value.trim()
    const valid = validFactor(text)
    save.disabled = !valid || !validBillingSelection(modal,site)
    factor.setAttribute('aria-invalid',String(!!text && !valid))
    presets.forEach(b => b.setAttribute('aria-pressed', String(valid && +b.dataset.factor === +text)))
    quoteOnly()
  }
  function choose(group) {
    chosen = group
    field.value = group ? String(group.id) : ''
    if (group) selected.set(field,{site,id:group.id})
    else selected.delete(field)
    get('#bpName').textContent = group ? name(group) : '请选择分组'
    get('#bpRate').hidden = !group
    get('#bpRate').textContent = group ? rate(group) : ''
    update()
  }
  function render() {
    const query = search.value.trim().toLowerCase()
    list.innerHTML = groups.map((g,i) => {
      if (!g.name.toLowerCase().includes(query)) return ''
      return '<button type="button" role="option" tabindex="-1" data-index="' + i +
        '" aria-selected="' + (chosen === g) + '"><span class="bp-check" aria-hidden="true">' +
        (chosen === g ? '✓' : '') + '</span><span class="bp-label">' + esc(name(g)) +
        '</span><span class="bp-rate">' + esc(rate(g)) + '</span></button>'
    }).join('') || '<p>没有匹配分组</p>'
    list.scrollTop = 0
  }
  function toggle(show, focus = true) {
    drop.hidden = !show
    trigger.setAttribute('aria-expanded', String(show))
    if (show) {
      search.value = ''
      render()
      search.focus()
    } else if (focus) trigger.focus({preventScroll:true})
  }
  trigger.onclick = () => toggle(drop.hidden)
  search.oninput = render
  list.onclick = event => {
    const item = event.target.closest('[data-index]')
    if (!item || !Object.hasOwn(groups,item.dataset.index) || !Number.isSafeInteger(groups[item.dataset.index]?.id)) return
    choose(groups[item.dataset.index])
    toggle(false)
  }
  panel.onkeydown = event => {
    if (event.isComposing) return
    if (event.target === trigger && event.key === 'ArrowDown') {
      event.preventDefault(); toggle(true); return
    }
    if (drop.hidden) return
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); toggle(false); return
    }
    if (!drop.contains(event.target)) return
    const options = [...list.querySelectorAll('button')]
    const index = options.indexOf(event.target)
    if (event.key === 'Enter' && index === -1) {
      event.preventDefault(); options[0]?.click()
    } else if (['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const next = index + (event.key === 'ArrowDown' ? 1 : -1)
      if (next < 0) search.focus()
      else options[next]?.focus()
    }
  }
  panel.onfocusin = event => {
    if (!drop.hidden && !drop.contains(event.target) && event.target !== trigger) toggle(false,false)
  }
  panel.addEventListener('click', event => {
    if (!drop.hidden && !drop.contains(event.target) && !trigger.contains(event.target)) toggle(false,false)
    if (save.contains(event.target) && (!validBillingSelection(modal,site) || !validFactor(factor.value.trim()))) {
      event.preventDefault(); event.stopPropagation(); update()
    }
  },true)
  factor.oninput = update
  presets.forEach(b => { b.onclick = () => { factor.value = b.dataset.factor; update() } })
  update()

  let message = ''
  try {
    const items = await call('groups',{id:site.id})
    if (!modal.open || !modal.contains(panel)) return
    groups = items.filter(g => Number.isSafeInteger(g?.id) && g.id > 0 && typeof g.name === 'string')
    const totals=new Map(), ranks=new Map()
    for(const g of groups)totals.set(identity(g),(totals.get(identity(g))||0)+1)
    for(const g of groups){
      const k=identity(g)
      if(totals.get(k)<2)continue
      const n=(ranks.get(k)||0)+1
      ranks.set(k,n)
      aliases.set(g.id,g.name+' · 同名组 '+n)
    }
    if (!groups.length) message = '本站暂无可选分组。'
    else if (site.billingGroup && !groups.some(g=>g.id===site.billingGroup))
      message = '原分组不在当前列表，未更改折算规则。'
  } catch (error) {
    if (!modal.open || !modal.contains(panel)) return
    groups = []
    message = error?.message || '分组列表暂不可用。'
  }
  trigger.disabled = !groups.length
  choose(groups.find(g=>g.id===site.billingGroup) ?? null)
  if (!groups.length) get('#bpName').textContent = site.billingGroup ? '保留原分组' : '暂无可选分组'
  status.textContent = message
  status.hidden = !message
}
