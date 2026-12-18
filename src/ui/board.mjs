import {slaTone,slaHint} from './stats.mjs'
import {slotCode,hot,slots} from './error-options.mjs'
import {health as siteHealth} from './health.mjs'
import { format, formatRPM, exactRPM, minAccounts } from './stats.mjs'

// Pure view functions. The caller supplies pre-ordered rows and a locally
// generated chart fragment. No host, credential, storage or network access.
const html = text => String(text ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))
const valid = Number.isFinite
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const percent = (x, p = 0) => valid(x) ? x.toFixed(p) + '%' : '—'
const amount = (x, show) => !show ? '••••' : valid(x) ? money.format(x) : '—'
const duration = x => valid(x) ? format(x) + ' ms' : '—'
const range = minutes => minutes === 60 ? '1 小时' : minutes + ' 分钟'
const clock = ms => valid(ms) && ms > 0 && ms < 8640000000000000 ? new Date(ms).toTimeString().slice(0, 8) : ''
const source = ms => clock(ms) ? ' · ' + clock(ms) : ''
const colorOf = site => /^#[a-f0-9]{6}$/i.test(site.color) ? site.color : '#2873ef'

function describe({ site, frame, status, need, minutes }) {
  const f = frame ?? {}
  const required = valid(need) ? need : minAccounts(f.users, site.per)
  const low = valid(f.available) && valid(required) && f.available < required
  const missing = low ? '缺 ' + format(required - f.available) + ' 个' : ''
  const health = siteHealth(site,frame)
  const label = (typeof status === 'string' ? status : status?.label) || health || missing || '已连接'
  const tone = low ? 'shortage' : health || /断开|异常|中断|离线|未连接|登录|部分|连接中/.test(label) ? 'wait' : 'good'
  const tip = [site.name, label, missing && label !== missing ? missing : '', clock(f.at)].filter(Boolean).join(' · ')
  const windowMatches = f.minutes === minutes
  return {
    f, label, tone, tip, low, required,
    ...Object.fromEntries(slots.map(k=>['e'+k,windowMatches?f['e'+k]:null])),
  }
}

function station(site, d) {
  const name = (site.starred ? '★ ' : '') + html(site.name)
  const label = html(d.label)
  return '<button type="button" class="bd-station" data-act="detail" title="' + html(d.tip) +
    '" aria-label="' + name + '，' + label + '，查看详情"><i aria-hidden="true"></i>' +
    '<b dir="auto">' + name + '</b><small class="bd-' + d.tone + '">' + label + '</small></button>'
}

function graph(chart, minutes) {
  return '<div class="plot" role="img" aria-label="近 ' + range(minutes) + '并发趋势">' + (chart || '') + '</div>'
}

function counts(slot, value, minutes, compact = false) {
  const code=slotCode(slot)
  const number = format(value)
  const title = '近 ' + range(minutes) + ' · ' + code + ' × ' + number + '，筛选告警'
  return '<button type="button" data-alarm="'+hot(code,value)+'" class="bd-count bd-' + code + '" data-act="related" data-code="' + code +
    '" title="' + title + '" aria-label="' + title + '">' +
    (compact ? '<span>' + code + '</span>' : '') +
    '<b>' + (compact && value >= 1000 ? format(value, true) : number) + '</b></button>'
}

function capacity(d) {
  return '<b class="' + (d.low ? 'bd-shortage' : '') + '">' + format(d.f.available) +
    '</b><span class="bd-divider"> / </span><em>' + format(d.required) + '</em>'
}

function pair(label, text, hint = label) {
  return '<span title="' + html(hint) + '"><small>' + label + '</small><strong>' + text + '</strong></span>'
}

export function boardCard(item) {
  const { site, minutes = 5, chart, costs = true } = item
  const d = describe({ ...item, minutes })
  const { f } = d
  const usd = amount(f.today, costs)
  const moneyLabel = costs && valid(f.today) && f.today >= 1000 ? '$' + format(f.today, true) : usd
  const rateTime = source(f.statsAt)
  const heading = costs ? '今日 ' + usd + ' · 累计 ' + amount(f.total, true) : '消费已隐藏'
  return '<div class="bd-content" style="--color:' + colorOf(site) + '">' +
    station(site, d) +
    '<div class="bd-readout">' +
    pair('并发', format(f.users), '实时用户并发' + source(f.sampleAt)) +
    pair('RPM', formatRPM(f.rpm), 'RPM ' + exactRPM(f.rpm) + rateTime) +
    pair('TPM', format(f.tpm, true), 'TPM ' + format(f.tpm) + rateTime) +
    pair('可用 / 最低', capacity(d), '每号 ' + format(site.per) + ' 并发') +
    '</div>' +
    graph(chart, minutes) +
    '<div class="bd-bottom">' +
    slots.map(k=>counts(k,d['e'+k],minutes,true)).join('') +
    '<button type="button" data-act="detail" class="bd-today" title="' + heading +
    '" aria-label="' + heading + '">' + moneyLabel + '</button></div></div>'
}

const columns = ()=>[
  ['name', '站点'], ['users', '并发'], ['available', '可用 / 最低'], ['', '趋势'],
  ['rpm', 'RPM'], ['tpm', 'TPM'], ...slots.map(k=>['e'+k,String(slotCode(k))]),
  ['cpu', 'CPU'], ['ram', 'RAM'], ['sla', 'SLA'], ['ttft', 'TTFT'],
  ['today', '今日消费'], ['total', '累计消费'], ['tokens', '今日 Token']
]

function header(sort, ascending, minutes, costs) {
  return columns().map(([key, name]) => {

    if (!key || (!costs && (key === 'today' || key === 'total')))
      return '<th scope="col">' + (key ? name : '近 ' + range(minutes)) + '</th>'
    const selected = key === sort
    const order = !selected ? 'none' : ascending ? 'ascending' : 'descending'
    const next = selected && ascending ? '降序' : '升序'
    const full = key.startsWith('e') ? '近 ' + range(minutes) + ' · ' + name : name
    return '<th scope="col" aria-sort="' + order + '"><button type="button" data-act="sort-column" data-sort="' +
      key + '" title="' + full + ' · ' + next + '">' + name + '<svg aria-hidden="true" width="8" height="12" viewBox="0 0 8 12">' +
      '<path class="bd-up" d="M4 1 8 5H0Z"/><path class="bd-down" d="M4 11 8 7H0Z"/></svg></button></th>'
  }).join('')
}

function load(value) {
  const level = valid(value) ? value >= 90 ? 'red' : value >= 80 ? 'gold' : 'green' : 'unknown'
  const angle = valid(value) ? Math.max(0, Math.min(100, value)) : 0
  return '<span class="bd-load bd-' + level + '"><i style="--load:' + angle + '%"></i>' + percent(value) + '</span>'
}

function cell(body, hint) {
  return '<td' + (hint ? ' title="' + html(hint) + '"' : '') + '>' + body + '</td>'
}

function tableRow(item, minutes, costs) {
  const { site, chart } = item
  const d = describe({ ...item, minutes })
  const { f } = d
  const system = '站点系统快照' + source(f.systemAt)
  const stamp = source(f.statsAt)
  return '<tr data-id="' + html(site.id) + '" style="--color:' + colorOf(site) + '">' +
    '<th scope="row">' + station(site, d) + '</th>' +
    cell('<b>' + format(f.users) + '</b>', '实时用户并发' + source(f.sampleAt)) +
    cell(capacity(d), '每号 ' + format(site.per) + ' 并发') +
    cell(graph(chart, minutes)) +
    cell(formatRPM(f.rpm), 'RPM ' + exactRPM(f.rpm) + stamp) +
    cell(format(f.tpm, true), 'TPM ' + format(f.tpm) + stamp) +
    slots.map(k=>cell(counts(k,d['e'+k],minutes))).join('') +
    cell(load(f.cpu), system) + cell(load(f.ram), system) +
    cell('<span data-sla="'+slaTone(f.sla)+'">'+percent(f.sla,2)+'</span>', '近 5 分钟可用性'+slaHint(f.sla)) +
    cell(duration(f.ttft), '近 5 分钟平均首字时间') +
    cell(amount(f.today, costs)) + cell(amount(f.total, costs)) +
    cell(format(f.tokens, true), '今日 Token ' + format(f.tokens) + stamp) + '</tr>'
}

export function boardTable({items, costs = true, minutes = 5, sort, ascending = true}) {
  return '<table class="board-sheet" aria-label="站点指标对比"><thead><tr>' +
    header(sort, ascending, minutes, costs) +
    '</tr></thead><tbody>' + items.map(row => tableRow(row, minutes, costs)).join('') + '</tbody></table>'
}

