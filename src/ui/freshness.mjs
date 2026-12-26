// A timestamp is a source timestamp, not the instant at which the UI repainted.
// Allow for slower reports and machine snapshots; never alter the raw values.
export const freshnessKeys=['users','rpm','tpm','cpu','ram','sla','ttft','today','total','tokens']
export function sourceAge(key,f,site){
 const interval=Number(site.interval)||10
 const live=Math.max(30,3*interval)
 let at=f.at,seconds=live
 if(key==='users'||key==='need')at=f.sampleAt||f.at
 else if(key==='cpu'||key==='ram'){at=f.systemAt||f.at;seconds=Math.max(180,live)}
 else if(key==='rpm'||key==='tpm'||key==='tokens'){at=f.statsAt||f.at;seconds=Math.max(180,live)}
 else if(key==='today'||key==='total'){
  at=(site.billingGroup?f.billingAt:f.statsAt||f.billingAt)||f.at
  seconds=site.billingGroup?120:Math.max(180,live)
 }else if(key==='sla'||key==='ttft')seconds=Math.max(90,live)
 else if(typeof key==='number'){
  at=f.extraAt?.[key]||f.at
  seconds=Math.max(90,live)
 }
 if(!Number.isFinite(at)||at<=0)return null
 return {at,until:at+seconds*1000}
}
export function markLate(el,age,now,clock){
 const late=!!age&&age.until<=now
 const suffix=late?'数据较早 · 更新于 '+clock(age.at):''
 if(late){
  if(el.dataset.late!==suffix)el.dataset.late=suffix
 }else if(el.dataset.late)delete el.dataset.late
 return age&&!late?age.until:Infinity
}
export function patchText(nodes,values){
 let writes=0
 for(let i=0;i<values.length;i++){
  const b=nodes[i]
  if(b&&b.textContent!==values[i]){b.textContent=values[i];writes++}
 }
 return writes
}
const fieldKeys=new Set(freshnessKeys)
function bindings(row){
 const pairs=[]
 for(const cell of row.querySelectorAll('.pg-field,.pr-cell,.st-field,.st-usage>span')){
  for(const cl of cell.classList){
   const key=cl.slice(3)
   if(fieldKeys.has(key)){pairs.push([cell,key]);break}
  }
 }
 function collect(sel,keys){
  row.querySelectorAll(sel).forEach((el,i)=>{if(keys[i])pairs.push([el,keys[i]])})
 }
 if(row.matches('tr')){
  const codes=row.querySelectorAll('[data-code]').length
  collect('td',['users',null,null,'rpm','tpm',...Array(codes).fill(null),'cpu','ram','sla','ttft','today','total','tokens'])
 }else if(!pairs.length){
  collect('.bd-readout>span,.readout>.metric',['users','rpm','tpm','cpu','ram'].slice(0,row.querySelector('.bd-readout')?3:5))
  collect('.cardstats .mini',['sla','ttft'])
  collect('.costline .mini,.bd-today',['today','total','tokens'])
 }
 for(const el of row.querySelectorAll('[data-code][data-act=related]'))pairs.push([el,'code'])
 return pairs
}
export function createFreshness(cards,clock){
 const cache=new WeakMap()
 let next=Infinity
 // Preserve existing detailed tooltips, including the exact non-rounded figures.
 function showTime(event){
  const cell=event.target.closest('[data-late]')
  if(!cell)return
  const stamp=cell.dataset.late
  if(!stamp||cell.title.startsWith(stamp))return
  const old=cell.title
  const tip=stamp+(old?' · '+old:'')
  cell.title=tip
  cell.addEventListener('pointerleave',()=>{if(cell.title===tip)cell.title=old},{once:true})
 }
 cards.addEventListener('pointerover',showTime)
 return function refresh(sites,rows,changed=null,clockTick=false){
  const now=Date.now()
  if(clockTick&&now<next)return
  const roster=new Map(sites.map(s=>[s.id,s]))
  let due=Infinity
  for(const node of cards.querySelectorAll('article[data-id],tr[data-id]')){
   const id=node.dataset.id,row=rows.get(id)
   const site=roster.get(id)
   if(!row||!site)continue
   const frame=row.frame||{}
   let rec=cache.get(node)
   if(rec&&rec.until>now&&rec.frame===frame&&rec.site===site&&(clockTick||changed&&!changed.has(id))){
    due=Math.min(due,rec.until)
    continue
   }
   if(!rec||!rec.pairs.length||!node.contains(rec.pairs[0][0])||rec.codes!==node.dataset.errors||!changed&&!clockTick){
    rec={pairs:bindings(node),codes:node.dataset.errors}
    cache.set(node,rec)
   }
   rec.until=Infinity
   rec.frame=frame
   rec.site=site
   for(const [el,k] of rec.pairs){
    const key=k==='code'?Number(el.dataset.code):k
    const value=k==='code'?frame.counts?.[key]??frame['e'+key]:frame[k]
    const age=Number.isFinite(value)?sourceAge(key,frame,site):null
    rec.until=Math.min(rec.until,markLate(el,age,now,clock))
   }
   due=Math.min(due,rec.until)
  }
  next=due
 }
}
