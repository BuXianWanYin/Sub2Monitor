import {summarize,readable} from './stats.mjs'

const defaults = name => /^s[24]$/i.test(String(name).trim())
// Explicit local template. Do not assign pools from names on launch.
export function preset(sites,draft){
 const ids=new Map()
 for(const {name,id} of sites){
  const k=name.trim().toUpperCase()
  if(!['S2','S4','P1','P2','P3'].includes(k))continue
  if(ids.has(k))return false
  ids.set(k,id)
 }
 if(ids.size!==5)return false
 if(draft){
  for(const [key,id] of ids){
   const front=key.startsWith('S')
   draft.set(id,{id,role:front?'front':'pool',bill:front,open:false,own:key==='S4',parents:front?[]:[ids.get('S2')]})
  }
  for(const node of draft.values()){
   if(![ids.get('S2'),ids.get('S4')].includes(node.id))node.bill=false
   node.parents=node.parents.filter(id=>draft.get(id)?.role==='front')
  }
 }
 return true
}
const unique = a => [...new Set(a)]
export const groupKey='front-pools-v1'

// Preferences contain opaque local station ids only. Never copy a station
// object (which may include an origin and auth metadata) to localStorage.
export function topology(sites,raw){
 const map=new Map(), ids=new Set(sites.map(s=>s.id))
 const saved=raw?.v===1&&Array.isArray(raw.nodes)?raw.nodes:[]
 const entries=new Map(saved.filter(n=>n&&ids.has(n.id)).map(n=>[n.id,n]))
 for(const {id,name} of sites){
  const n=entries.get(id)
  const front=defaults(name)
  const role=['front','pool','solo'].includes(n?.role)?n.role:front?'front':'solo'
  map.set(id,{id,role,own:role==='front'&&n?.own!==false,
   bill:role==='front'&&(n?n.bill===true:front),
   parents:role==='pool'&&Array.isArray(n?.parents)?unique(n.parents).filter(k=>ids.has(k)&&k!==id):[],
   open:role==='front'&&n?.open===true})
 }
 for(const n of map.values()){
  n.parents=n.parents.filter(k=>map.get(k)?.role==='front')
  if(n.role==='pool'&&!n.parents.length)n.role='solo'
 }
 return map
}
export function snapshot(map){
 return {v:1,nodes:[...map.values()].map(({id,role,own,bill,parents,open})=>({id,role,own,bill,parents:[...parents],open}))}
}
export function projection(sites,map){
 const enabled=sites.filter(s=>s.enabled!==false)
 const fronts=enabled.filter(s=>map.get(s.id)?.role==='front')
 const parents=new Set(fronts.map(s=>s.id))
 const frontMode=[...map.values()].some(n=>n.role==='front')
 const billing=fronts.filter(s=>map.get(s.id).bill)
 const traffic=frontMode?fronts:enabled
 const resources=enabled.filter(s=>{
  const n=map.get(s.id)
  return !frontMode || n?.own || n?.parents.some(id=>parents.has(id))
 })
 return {frontMode,traffic,billing,resources}
}
export function groupTotals(sites,map,rows){
 const {traffic,billing,resources}=projection(sites,map)
 const result=summarize(traffic,rows)
 const price=summarize(billing,rows)
 const capacity=summarize(resources,rows)
 return {...result,today:price.today,total:price.total,available:capacity.available,need:capacity.need}
}
export function groupBoard(entries, map,expandedSearch=false){
 const items=[]
 const byId=new Map(entries.map(e=>[e.site.id,e]))
 for(const item of entries){
  const id=item.site.id,n=map.get(id)
  if(n?.role==='pool'&&n.parents.some(p=>byId.has(p)))continue
  const children=entries.filter(e=>map.get(e.site.id)?.parents.includes(id))
  const own=n?.own?[item]:[]
  const pools=[...own,...children]
  const show=children.length>0&&(n.open||expandedSearch)
  items.push({...item,key:id,role:n?.role||'solo',bill:n?.bill===true,own:!!n?.own,show,children,
    pools,capacity:n?.role==='front'?pools:null})
  if(show)for(const child of children){
   const key=child.site.id
   items.push({...child,key:id+':'+key,role:'pool',parent:item.site,shared:map.get(key).parents.length>1,
    bill:false,last:child===children.at(-1)})
  }
 }
 return items
}
export function poolCapacity(pools){
 const online=pools.filter(p=>readable(p.frame))
 const sum=fn=>online.length&&online.every(p=>Number.isFinite(fn(p)))?online.reduce((a,p)=>a+fn(p),0):null
 return {online:online.length,available:sum(p=>p.frame.available),need:sum(p=>p.need)}
}

export function configureGroups({sites,map,open,head,esc,btn,save}){
 const draft=topology(sites,snapshot(map))
 const name=id=>sites.find(s=>s.id===id)?.name||''
 const choices=[['front','前端'],['pool','后端号池'],['solo','独立']]
 open(head('分组管理')+'<div id="groupEditor"></div><div class="actions"><button data-act="dismiss" class="big soft">取消</button><div class="grow"></div><button type="button" class="big primary" id="saveGroups">保存分组</button></div>')
 const box=document.getElementById('groupEditor')
 const chip=(act,id,text,selected,parent='')=>'<button type="button" data-group-action="'+act+'" data-site="'+esc(id)+'" data-parent="'+esc(parent)+'" aria-pressed="'+selected+'">'+esc(text)+'</button>'
 function draw(){
  const fronts=sites.filter(s=>draft.get(s.id).role==='front')
  box.innerHTML=(preset(sites)?'<button type="button" class="big soft" data-group-action="preset">套用 S2 → P1、P2、P3 · S4 自有</button>':'')+'<div class="pg-billing"><b>计费前端</b><div class="pg-picks">'+(fronts.map(s=>chip('bill',s.id,s.name,draft.get(s.id).bill)).join('')||'未设置前端')+'</div></div>'+
    '<p class="notice">只合计选中前端的实扣。若前端已包含后端库存，请关闭自有号池，避免重复。</p>'+
    sites.map(s=>{
     const n=draft.get(s.id)
     let extra=''
     if(n.role==='front'){
      const count=[...draft.values()].filter(t=>t.role==='pool'&&t.parents.includes(s.id)).length
      extra='<div class="pg-picks"><small>关联 '+count+' 个后端</small>'+chip('own',s.id,'计入本站自有号池',n.own)+'</div>'
     }else if(n.role==='pool'){
      extra='<div class="pg-picks"><small>所属前端 · 可多选</small>'+fronts.map(t=>chip('parent',s.id,t.name,n.parents.includes(t.id),t.id)).join('')+'</div>'
     }
     return '<section class="pg-setting"><div class="pg-line"><strong>'+esc(s.name)+(s.enabled?'':' · 已暂停')+'</strong><div class="pg-roles">'+choices.map(([key,text])=>chip('role',s.id,text,key===n.role,key)).join('')+'</div></div>'+extra+'</section>'
    }).join('')+'<div class="bad notice" role="alert" id="groupError"></div>'
 }
 draw()
 box.addEventListener('click',e=>{
  const b=e.target.closest('[data-group-action]');if(!b)return
  const {groupAction:a,site:id,parent:p}=b.dataset,n=draft.get(id)
  if(a==='preset'){preset(sites,draft);draw();return}
  if(!n)return
  if(a==='role'&&p!==n.role){
   n.role=p;n.parents=[];n.own=p==='front';n.open=false;n.bill=n.own&&defaults(name(id))
   for(const t of draft.values())t.parents=t.parents.filter(x=>x!==id)
  }
  if(a==='parent')n.parents=n.parents.includes(p)?n.parents.filter(x=>x!==p):[...n.parents,p]
  if(a==='own')n.own=!n.own
  if(a==='bill')n.bill=!n.bill
  const y=box.parentNode.scrollTop
  draw()
  const same=[...box.querySelectorAll('button')].find(t=>t.dataset.groupAction===a&&t.dataset.site===id&&t.dataset.parent===p)
  same?.focus({preventScroll:true});box.parentNode.scrollTop=y
 })
 document.getElementById('saveGroups').onclick=()=>{
  const orphan=[...draft.values()].find(n=>n.role==='pool'&&!n.parents.length)
  const error=document.getElementById('groupError')
  if(orphan){error.textContent='请为 '+name(orphan.id)+' 选择所属前端，或改为独立站点。';return}
  if(![...draft.values()].some(n=>n.role==='front'&&n.bill)){
   error.textContent='请至少选择一个计费前端。';return
  }
  if(!save(draft))error.textContent='本机保存失败，原设置未变。'
 }
}
