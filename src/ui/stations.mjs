import {slaTone,slaHint} from './stats.mjs'
import {slotCode,hot,slots} from './error-options.mjs'
import {cachedBill} from './render-cache.mjs'
import {health} from './health.mjs'
import {format, formatRPM, exactRPM, minAccounts} from './stats.mjs'

const columns = [
  ['name','站点'], ['users','并发'], ['rpm','RPM'], ['available','可用账号'],
  ['cpu','CPU'], ['ram','RAM'], ['sla','SLA'], ['ttft','TTFT']
]
const usd = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'})
const finite = Number.isFinite
const time = t => finite(t) && t > 0 ? ' · '+new Date(t).toTimeString().slice(0,8) : ''
const percent = (n, p=0) => finite(n) ? (n === 100 ? '100' : n.toFixed(p))+'%' : '—'
const money = (n,show) => !show ? '••••' : finite(n) ? usd.format(n) : '—'
const count = n => format(n,n>=10000)
const node = (tag,cls,parent,content) => {
  const el=document.createElement(tag)
  el.className=cls
  if(tag==='button')el.type='button'
  if(content!=null)el.textContent=content
  parent.append(el)
  return el
}
function text(el,s){
  if(el.textContent!==s)el.textContent=s
}
function hint(el,s){
  if(el.title!==s)el.title=s
}
function attr(el,key,value){
  if(el.getAttribute(key)!==value)el.setAttribute(key,value)
}
function data(el,key,value){
  if(el.dataset[key]!==value)el.dataset[key]=value
}
function cls(el,value){
  if(el.className!==value)el.className=value
}
function hidden(el,value){
  if(el.hidden!==value)el.hidden=value
}

function newHeader(cards){
  const header=node('div','st-head',cards)
  const buttons=columns.map(([key,caption])=>{
    const b=node('button','st-'+key,header,caption)
    b.dataset.act='sort-column'
    b.dataset.sort=key
    return b
  })
  return {header,buttons,rows:new Map()}
}
function updateHeader(table,sort,ascending){
  if(table.sort===sort&&table.ascending===ascending)return
  table.sort=sort;table.ascending=ascending
  table.buttons.forEach((b,i)=>{
    const active=columns[i][0]===sort
    const title=columns[i][1]+' · '+(active&&ascending?'降序':'升序')
    hint(b,title)
    attr(b,'aria-label',title)
    data(b,'order',active?(ascending?'asc':'desc'):'')
  })
}

function newRow(cards,id){
  const row=node('article','st-row',cards)
  row.dataset.id=id
  const name=node('button','st-name',row)
  name.dataset.act='detail'
  const line=node('span','st-alias',name)
  node('i','st-dot',line)
  const alias=node('b','',line)
  const state=node('small','st-state',name)
  const cells={}
  for(const [key,caption] of columns.slice(1)){
    const cell=node('span','st-field st-'+key,row)
    if(['cpu','ram','sla','ttft'].includes(key))node('small','st-mobile',cell,caption)
    cells[key]=node('b','',cell)
  }
  const unit=node('small','st-unit',cells.ttft.parentElement,'ms')
  const graph=node('div','plot st-plot',row)
  attr(graph,'role','img')
  const minimum=node('span','st-min',row)
  const bars={}
  for(const key of ['cpu','ram'])bars[key]=node('i','',node('span','st-gauge st-'+key+'Load',row))
  const codes={}
  const parent=slots.length>2?node('div','st-many',row):row
  data(row,'errors',String(slots.length))
  for(const slot of slots){
    const code=slotCode(slot)
    const b=node('button','st-code st-e'+slot,parent)
    b.dataset.act='related';b.dataset.code=String(code)
    node('span','',b,code+' ·')
    codes[slot]=node('b','',b)
  }
  const more=node('button','st-more',row)
  more.dataset.act='detail'
  for(let i=0;i<3;i++)node('i','',more)
  const usage=node('div','st-usage',row)
  const amounts={}
  for(const [key,label] of [['today','今日'],['total','累计'],['tokens','Token'],['tpm','TPM']]){
    const item=node('span','st-'+key,usage)
    node('small','',item,label)
    amounts[key]=node('b','',item)
  }
  return {row,name,alias,state,more,graph,cells,bars,codes,unit,minimum,usage,amounts}
}

function updateRow(ref,item,minutes,costs,usage){
  const {site,frame,chart=''}=item
  const f=frame||{}
  const need=finite(item.need)?item.need:minAccounts(f.users,site.per)
  const low=finite(need)&&finite(f.available)&&f.available<need
  const status=health(site,frame)
  const message=status||(low?'缺 '+format(need-f.available):'')
  const tone=status?'wait':low?'low':'normal'
  const {row,alias,name,state,cells,graph,minimum,more}=ref
  if(ref.site!==site||ref.frame!==frame||ref.minutes!==minutes||ref.message!==message||ref.need!==need){
    const color=/^#[0-9a-f]{6}$/i.test(site.color)?site.color:'#2873ef'
    if(ref.color!==color){row.style.setProperty('--color',color);ref.color=color}
    data(row,'tone',tone)
    text(alias,(site.starred?'★ ':'')+site.name)
    text(state,message)
    hidden(state,!message)
    const label=site.name+' · '+(message||'已连接')+time(f.at)
    hint(name,label)
    hint(more,'查看 '+site.name+' 详情')
    attr(more,'aria-label',more.title)
    attr(name,'aria-label',label+' · 查看详情')
    const stamp=time(f.statsAt)
    const users=count(f.users),rpm=formatRPM(f.rpm)
    text(cells.users,users)
    text(cells.rpm,rpm)
    text(cells.available,count(f.available))
    text(minimum,'最低 '+count(need))
    hint(cells.users.parentElement,'实时并发 '+format(f.users)+time(f.sampleAt))
    hint(cells.rpm.parentElement,'RPM '+exactRPM(f.rpm)+' · TPM '+format(f.tpm)+stamp)
    hint(cells.available.parentElement,'可用 '+format(f.available)+' / 最低 '+format(need)+' · 每号 '+format(site.per)+' 并发')
    hint(minimum,cells.available.parentElement.title)
    cls(cells.available,low?'st-alert':'')
    for(const key of ['cpu','ram']){
      const n=f[key],bar=ref.bars[key]
      text(cells[key],percent(n))
      const value=key.toUpperCase()+' '+percent(n,1)+' · 站点系统快照'+time(f.systemAt)
      hint(cells[key].parentElement,value);hint(bar.parentElement,value)
      const width=(finite(n)?Math.min(100,Math.max(0,n)):0)+'%'
      if(ref[key]!==width){bar.style.width=width;ref[key]=width}
      cls(bar,!finite(n)?'':n>=90?'st-high':n>=80?'st-medium':'')
    }
    const sla=percent(f.sla,2)
    text(cells.sla,sla)
    data(cells.sla,'sla',slaTone(f.sla))
    hint(cells.sla.parentElement,'最近 5 分钟可用性 · '+sla+slaHint(f.sla))
    const ttft=finite(f.ttft)?format(f.ttft):'—'
    text(cells.ttft,ttft)
    hidden(ref.unit,!finite(f.ttft))
    data(cells.ttft,'long',ttft.length>6?'long':ttft.length>4?'medium':'')
    hint(cells.ttft.parentElement,'最近 5 分钟平均首字 · '+ttft+(finite(f.ttft)?' ms':''))
    const range=minutes===60?'1 小时':minutes+' 分钟'
    attr(graph,'aria-label',site.name+' · 近 '+range+'并发趋势')
    for(const slot of slots){
      const code=slotCode(slot)
      const n=f.minutes===minutes?f['e'+slot]:null
      const number=ref.codes[slot],b=number.parentElement
      const title='近 '+range+' · '+code+' × '+format(n)+' · 筛选告警'
      data(b,'code',String(code));data(b,'alarm',String(hot(code,n)));text(b.children[0],code+' ·');text(number,format(n,n>=1000))
      hint(b,title);attr(b,'aria-label',title)
      data(b,'has',n>0?'yes':'no')
    }
  }
  // chart is the dashboard's own SVG (not API text). Keep the plot itself
  // and existing pointer targets when the upstream samples have not changed.
  if(ref.chart!==chart){graph.innerHTML=chart;ref.chart=chart}
  if(ref.frame!==frame||ref.usageShown!==usage||ref.costs!==costs){
    hidden(ref.usage,!usage)
    const values={today:money(f.today,costs),total:money(f.total,costs),tokens:format(f.tokens,true),tpm:format(f.tpm,true)}
    for(const [key,el] of Object.entries(ref.amounts)){
      text(el,usage?values[key]:'')
      const amount=key==='today'||key==='total'
      const old=amount&&costs&&cachedBill(f)?' · 上次账单'+time(f.billingAt):''
      hint(el.parentElement,usage?(amount?values[key]+old:format(f[key])+time(f.statsAt)):'')
    }
    ref.usageShown=usage;ref.costs=costs
  }
  ref.site=site;ref.frame=frame;ref.message=message;ref.minutes=minutes;ref.need=need
}

const tables=new WeakMap()
export function renderStations(cards,items,{minutes=5,costs=true,usage=false,sort='',ascending=true}={}){
  let table=tables.get(cards)
  if(!table||table.slots!==slots||cards.firstElementChild!==table.header){
    cards.replaceChildren()
    table=newHeader(cards);table.slots=slots;tables.set(cards,table)
  }
  updateHeader(table,sort,ascending)
  const visible=new Set(items.map(({site})=>site.id))
  for(const [id,ref] of table.rows)if(!visible.has(id)){
    ref.row.remove();table.rows.delete(id)
  }
  const focused=cards.contains(document.activeElement)?document.activeElement:null
  for(let i=0;i<items.length;i++){
    const item=items[i],id=item.site.id
    let ref=table.rows.get(id)
    if(!ref){ref=newRow(cards,id);table.rows.set(id,ref)}
    const at=cards.children[i+1]
    if(at!==ref.row)cards.insertBefore(ref.row,at||null)
    updateRow(ref,item,minutes,costs,usage)
  }
  if(focused&&document.activeElement!==focused&&cards.contains(focused))focused.focus({preventScroll:true})
}
renderStations.release=cards=>tables.delete(cards)
