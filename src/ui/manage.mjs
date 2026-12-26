import {glassControls} from './controls.mjs'
import {preset,projection,snapshot,topology} from './pool-groups.mjs'
import {summarize,readable} from './stats.mjs'
import {cachedBill} from './render-cache.mjs'

// Save only the active tab's fields. Never restore an old fold state or an
// old billing flag from a pool preset, nor roles from a billing preview.
export function mergeManagement(sites,current,draft,billing){
 const next=topology(sites,snapshot(current))
 const hadFront=[...next.values()].some(n=>n.role==='front')
 for(const node of next.values()){
  const edited=draft.get(node.id)
  if(!edited)continue
  if(billing){
   if(node.role==='front'&&edited.role==='front')node.bill=edited.bill
  }else{
   const wasFront=node.role==='front'
   node.role=edited.role
   node.own=node.role==='front'&&edited.own
   node.open=node.role==='front'&&node.open
   node.bill=node.role==='front'&&(wasFront?node.bill:!hadFront)
   node.parents=node.role==='pool'?[...edited.parents]:[]
  }
 }
 const orphan=sites.find(s=>{
  const n=next.get(s.id)
  return n.role==='pool'&&!n.parents.some(id=>next.get(id)?.role==='front')
 })
 if(orphan)return {error:'请为 '+orphan.name+' 选择所属前端，或改为独立站点。'}
 if(billing&&![...next.values()].some(n=>n.bill))return {error:'请至少选择一个计费前端。'}
 return {next:topology(sites,snapshot(next))}
}

export function changeRole(draft,id,role){
 const n=draft.get(id)
 if(n.role===role)return
 Object.assign(n,{role,own:role==='front',parents:[]})
 for(const child of draft.values())child.parents=child.parents.filter(p=>p!==id)
}

export function billingPreview(sites,draft,rows){
 const {billing}=projection(sites,draft)
 const {today,total}=summarize(billing,rows)
 const missing=billing.some(s=>!readable(rows.get(s.id)?.frame))
 const cached=billing.some(s=>cachedBill(rows.get(s.id)?.frame))
 return {billing,today,total,missing,cached}
}

const roles=[
 ['front','前端站点','统计流量，可参与计费','list'],
 ['pool','后端号池','提供容量，可关联多个前端','network'],
 ['solo','独立站点','独立展示，不关联前端','screen']
]
const tabs=[['sites','站点列表','list'],['pool-settings','号池归属','network'],['billing-settings','计费范围','wallet']]

export function managerUI({esc,icon,head,btn,open,modal}){
 function shell(tab,content,back){
  const nav=tab?'<nav class="mg-tabs" aria-label="站点管理">'+tabs.map(([key,name,shape])=>
   '<button type="button" data-act="'+key+'" aria-pressed="'+(key===tab)+'">'+icon(shape,14)+name+'</button>').join('')+'</nav>':''
  open(head('站点管理')+'<div class="mg">'+nav+content+'</div>')
  // Re-selecting the current tab must not discard the pending form.
  const active=modal.querySelector('.mg-tabs [aria-pressed=true]')
  if(active)active.onclick=e=>e.stopPropagation()
  if(back){
   modal.querySelector('[data-act=settings-back]')?.remove()
   const heading=modal.querySelector('.section-head')
   heading.insertAdjacentHTML('afterbegin',btn('mg-back','返回','back'))
   heading.firstElementChild.onclick=e=>{e.stopPropagation();back()}
  }
  active?.focus({preventScroll:true})
 }
 function badge(site,role){
  const color=/^#[0-9a-f]{6}$/i.test(site.color)?site.color:'#347afa'
  return '<span class="mg-icon" style="--accent:'+color+'" data-live="'+!!site.enabled+'" aria-hidden="true">'+
   icon(role==='pool'?'layers':role==='solo'?'screen':'list',18)+'</span>'
 }
 function tags(n){
  if(!n)return ''
  return '<span class="mg-tag '+(n.role==='front'?'front':'')+'">'+(n.role==='front'?'前端':n.role==='pool'?(n.parents.length>1?'共享号池':'号池'):'独立')+'</span>'+
   (n.bill&&n.role==='front'?'<span class="mg-tag bill">计费</span>':'')
 }
 function editor({sites,map,rows,amt,billing,preview,save,cancel,back}){
  const draft=topology(sites,snapshot(map))
  const name=id=>sites.find(s=>s.id===id)?.name||''
  const fronts=()=>sites.filter(s=>draft.get(s.id).role==='front')
  const count=id=>[...draft.values()].filter(n=>n.parents.includes(id)).length
  const disabled=s=>s.enabled?'':' · 已暂停'
  const station=(s,hint='')=>{
   const caption=[hint,s.enabled?'':'已暂停'].filter(Boolean).join(' · ')
   return badge(s,draft.get(s.id).role)+'<span class="mg-name"><b title="'+esc(s.name)+'">'+esc(s.name)+'</b>'+
    (caption?'<small>'+esc(caption)+'</small>':'')+'</span>'
  }
  const button=(action,text,cls='mg-link',attrs='')=>'<button type="button" class="'+cls+'" data-mg="'+action+'" '+attrs+'>'+text+'</button>'
  const chip=(action,id,label,on,parent='')=>button(action,esc(label),'mg-chip',
   'data-site="'+esc(id)+'" data-parent="'+esc(parent)+'" aria-pressed="'+on+'"')
  const footer=(action,label)=>'<div id="groupError" class="bad" role="alert"></div><div class="actions">'+button('cancel','取消')+
    '<div class="grow"></div>'+button(action,label,'big primary')+'</div>'
  const section=(title,action='')=>'<div class="mg-title"><strong>'+title+'</strong>'+action+'</div>'
  const note=text=>'<p class="mg-note">'+icon('info',14)+text+'</p>'
  const tab=billing?'billing-settings':'pool-settings'
  let picked=sites[0].id,role,box

  function pools(){
   const list=fronts(),children=sites.filter(s=>draft.get(s.id).role==='pool')
   const frontRows=list.map(s=>{
    const n=draft.get(s.id),links=count(s.id)
    return '<div class="mg-row">'+station(s,links?links+' 个关联号池':n.own?'仅自有号池':'未关联号池')+
     button('own','计入自有号池<i></i>','mg-toggle','role="switch" data-site="'+esc(s.id)+'" aria-label="'+esc(s.name)+' 计入自有号池" aria-checked="'+n.own+'"')+'</div>'
   })
   const poolRows=children.map(s=>{
    const {parents}=draft.get(s.id)
    return '<div class="mg-row mg-pool" role="group" aria-label="'+esc(s.name)+' 所属前端">'+station(s,parents.length>1?'共享号池':parents.length?'':'未分配')+
     '<div class="mg-picks">'+list.map(p=>chip('parent',s.id,p.name+disabled(p),parents.includes(p.id),p.id)).join('')+'</div></div>'
   })
   return section('前端站点',button('roles',icon('edit',14)+'修改站点角色'))+
    '<div class="listbox">'+(frontRows.join('')||'<p class="mg-empty">请先将一个站点设为前端。</p>')+'</div>'+
    section('后端号池','<span>选择所属前端，可多选</span>')+
    '<div class="listbox">'+(poolRows.join('')||'<p class="mg-empty">暂无后端号池，可在「修改站点角色」中添加。</p>')+'</div>'+
    note('共享号池的容量只统计一次。'+(list.length&&!list.some(s=>map.get(s.id).role==='front'&&map.get(s.id).bill)?'保存后请核对计费范围。':''))+
    (preset(sites)?button('preset','套用 S2 → P1、P2、P3 · S4 自有'):'')+footer('save','保存归属')
  }

  function rolesPanel(){
   const s=sites.find(s=>s.id===picked),n=draft.get(picked)
   const hint=n.role==='pool'?'关联 '+(n.parents.map(name).join('、')||'待选择'):n.role==='front'?(count(picked)?count(picked)+' 个关联号池':n.own?'仅自有号池':'未关联号池'):'无关联'
   return section('选择站点')+'<div class="mg-picks">'+sites.map(t=>chip('pick',t.id,t.name,t.id===picked)).join('')+'</div>'+
    section('站点类型')+'<div class="listbox">'+roles.map(([key,label,desc,shape])=>
     button('role','<span class="mg-icon">'+icon(shape,18)+'</span><span class="mg-name"><b>'+label+'</b><small>'+desc+'</small></span>'+
     '<span class="mg-check" aria-hidden="true"></span>','mg-row mg-option','data-role="'+key+'" aria-pressed="'+(key===role)+'"')).join('')+'</div>'+
    section('当前归属')+'<div class="listbox"><div class="mg-row">'+station(s)+tags(n)+'<span class="mg-aside">'+esc(hint)+'</span></div></div>'+
    note('应用后返回号池归属，保存归属后生效。')+footer('apply','应用角色')
  }

  function bills(){
   const list=fronts()
   if(!list.length)return section('计费前端')+'<div class="listbox"><p class="mg-empty">尚未设置前端，当前汇总全部监听站点。</p></div>'+
    '<div class="actions">'+button('cancel','取消')+'<div class="grow"></div>'+btn('pool-settings','设置前端',null,'big primary')+'</div>'
   const options=list.map(s=>{
    const on=draft.get(s.id).bill
    return button('bill','<span class="mg-check" aria-hidden="true"></span>'+station(s)+
     (s.billingGroup?'<span class="mg-tag rate">分组折算</span>':'')+'<strong data-amount></strong>','mg-row mg-option',
     'data-site="'+esc(s.id)+'" role="checkbox" aria-checked="'+on+'"')
   })
   const pending=list.some(s=>map.get(s.id).bill!==draft.get(s.id).bill)
   const rules=list.filter(s=>s.enabled&&map.get(s.id).bill&&!preview).map(s=>
    '<button type="button" class="mg-row mg-rule" data-id="'+esc(s.id)+'" data-act="cost-rule"><span class="mg-icon">'+icon('wallet',17)+'</span>'+
    '<span class="mg-name">'+esc(s.name)+(s.billingGroup?' · 已折算':'')+'</span><small>'+
    (s.billingGroup?'实扣 × '+esc(s.billingFactor):'设置折算')+'</small>'+icon('back',14)+'</button>')
   return '<div class="mg-preview" role="status"><div>今日消费<strong data-today></strong></div><div>累计消费<strong data-total></strong></div><small data-scope></small></div>'+
    section('选择计费前端','<span>今日消费</span>')+'<div class="listbox">'+options.join('')+'</div>'+
    (rules.length?section('费用折算')+'<div class="listbox">'+(pending?'<p class="mg-empty">保存计费范围后，可设置各站点的费用折算。</p>':rules.join(''))+'</div>':'')+
    note('只计入监听中的前端。折算仅在本机生效。')+footer('save','保存计费范围')
  }
  function updatePreview(){
   if(!box.querySelector('[data-scope]'))return
   const {billing,today,total,missing,cached}=billingPreview(sites,draft,rows)
   const update=(node,value)=>{if(node.textContent!==value)node.textContent=value}
   update(box.querySelector('[data-today]'),amt(today))
   update(box.querySelector('[data-total]'),amt(total))
   const caption='计费：'+(billing.map(s=>s.name).join('、')||'无启用的计费前端')+
    (billing.some(s=>s.billingGroup)?' · 含分组折算':'')+(missing?' · 部分站点未连接':'')+(cached?' · 含上次账单':'')
   update(box.querySelector('[data-scope]'),caption)
   const enabled=new Set(sites.filter(s=>s.enabled).map(s=>s.id))
   for(const el of box.querySelectorAll('[data-amount]')){
    const id=el.parentNode.dataset.site,f=rows.get(id)?.frame
    const value=enabled.has(id)&&readable(f)?f.today:null
    update(el,amt(value))
   }
  }
  function paint(source){
   const top=modal.scrollTop
   box.innerHTML=(role?rolesPanel():billing?bills():pools())
   glassControls(box)
   if(billing)updatePreview()
   if(!source)return
   const same=[...box.querySelectorAll('[data-mg]')].find(b=>['mg','site','parent','role'].every(k=>b.dataset[k]===source.dataset[k]))
   same?.focus({preventScroll:true})
   modal.scrollTop=top
  }
  function showRoles(){
   role=draft.get(picked).role
   open(head('站点角色')+'<div class="mg" id="groupEditor"></div>')
   modal.querySelector('[data-act=settings-back]')?.remove()
   const heading=modal.querySelector('.section-head')
   heading.insertAdjacentHTML('afterbegin',btn('mg-back','返回号池归属','back'))
   heading.firstElementChild.onclick=e=>{e.stopPropagation();show(true)}
   bind()
   box.querySelector('[data-mg=pick][aria-pressed=true]')?.focus()
  }
  function show(returning=false){
   role=null
   shell(tab,'<div id="'+(billing?'manageBilling':'groupEditor')+'"></div>',back)
   bind()
   if(returning)box.querySelector('[data-mg=roles]')?.focus()
  }
  function bind(){
   box=modal.querySelector('#groupEditor,#manageBilling')
   box.addEventListener('click',onClick)
   if(billing)box.addEventListener('bill-change',updatePreview)
   paint()
  }
  function onClick(e){
   const b=e.target.closest('[data-mg]')
   if(!b)return
   e.stopPropagation()
   const {mg,site:id,parent}=b.dataset,n=draft.get(id)
   if(mg==='cancel')return role?show(true):cancel()
   if(mg==='roles')return showRoles()
   if(mg==='apply'){changeRole(draft,picked,role);return show(true)}
   if(mg==='save'){
    const error=save(draft)
    if(error){
     const panel=box.querySelector('#groupError')
     panel.textContent=error
     panel.scrollIntoView({block:'nearest'})
    }
    return
   }
   if(mg==='pick'){picked=id;role=n.role}
   if(mg==='role')role=b.dataset.role
   if(mg==='own')n.own=!n.own
   if(mg==='bill')n.bill=!n.bill
   if(mg==='parent')n.parents=n.parents.includes(parent)?n.parents.filter(v=>v!==parent):[...n.parents,parent]
   if(mg==='preset')preset(sites,draft)
   paint(b)
  }
  show()
 }
 return {shell,badge,tags,editor}
}
