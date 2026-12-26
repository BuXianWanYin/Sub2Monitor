import {summarize,onlineMetrics} from './stats.mjs'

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
 const enabled=[...new Map(sites.filter(s=>s.enabled!==false).map(s=>[s.id,s])).values()]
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
 // Each request already appears at its front. Pool membership changes supply, never demand.
 const {sum}=onlineMetrics(resources.map(site=>({site,frame:rows.get(site.id)?.frame})))
 return {...result,today:price.today,total:price.total,available:sum('available')}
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
// Group stock is shared across the board and alert checks. Never sum pool minimums.
export function poolSupply(pools){
 const byId=new Map()
 for(const item of pools)byId.set(item.site.id,item)
 const sources=[...byId.values()]
 const {online,sum}=onlineMetrics(sources)
 return {sources,online:online.length,available:sum('available')}
}
export function poolCapacity(pools){
 const {online,available}=poolSupply(pools)
 return {online,available}
}
export function frontAvailable(site,sites,map,rows){
 const front=map.get(site.id)
 if(!front||front.role!=='front'||site.enabled===false)return null
 const pools=sites.filter(s=>s.enabled!==false&&(s.id===site.id?front.own:map.get(s.id)?.parents.includes(site.id)))
 return poolSupply(pools.map(site=>({site,frame:rows.get(site.id)?.frame}))).available
}
