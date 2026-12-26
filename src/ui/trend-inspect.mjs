import {trendColor} from './trend-colors.mjs'

const count=new Intl.NumberFormat('en-US',{maximumFractionDigits:0})
const format=n=>Number.isFinite(n)?count.format(n):'—'

// Both axes are ordered. Do not scan an hour of history on each pointer move.
export function nearest(points,target,axis){
 if(!points?.length||!Number.isFinite(target))return null
 let lo=0,hi=points.length
 while(lo<hi){
  const mid=(lo+hi)>>1
  if(points[mid][axis]<target)lo=mid+1
  else hi=mid
 }
 const a=points[lo-1],b=points[lo]
 if(!a||!b)return a||b
 return target-a[axis]<b[axis]-target?a:b
}

// Preserve the SVG's four-unit inset at each edge. Large gaps on the
// hovered chart must not select a remote endpoint as the comparison time.
export function hoverPoint(row,x,compare){
 const target=Math.min(496,Math.max(4,x))
 const point=nearest(row.xy,target,'x')
 if(!point||!Number.isFinite(point.v)||!Number.isFinite(point.t))return null
 if(compare&&Math.abs(point.x-target)*row.msPerX>row.graphKey.site.interval*500)return null
 return point
}

// X scales differ on newly connected or stalled sites. Only compare actual
// timestamps within half a polling period. Never interpolate across outages.
export function sampleAt(points,time,interval){
 const sample=nearest(points,time,'t')
 if(!Number.isFinite(sample?.v)||sample.v<0)return null
 const tolerance=Number.isFinite(interval)&&interval>0?interval*500:0
 return Math.abs(sample.t-time)<=tolerance?sample:null
}

export function visibleTrends(sites,ids,current){
 const enabled=new Map(sites.filter(s=>s.enabled!==false).map(s=>[s.id,s]))
 return [...new Set([current,...ids])].map(id=>enabled.get(id)).filter(Boolean)
}

function append(parent,cls,text){
 const el=document.createElement('span')
 el.className=cls
 if(text!=null)el.textContent=text
 parent.append(el)
 return el
}

export function updateComparison(hint,visible,rows,point,time){
 if(visible.length<2){
  hint.classList.remove('trend-compare')
  hint.lines=null
  hint.textContent=time+'  ·  '+format(point.v)
  return
 }
 // Cap exceptionally large rosters without clipping the active line.
 const limit=Math.max(2,Math.floor((Math.min(600,globalThis.innerHeight||600)-76)/20))
 const excess=Math.max(0,visible.length-limit)
 if(excess)visible=visible.slice(0,limit)
 // Keep the label nodes and swatches mounted while scrubbing.
 if(hint.excess!==excess||hint.lines?.length!==visible.length||visible.some((site,i)=>hint.lines[i].site!==site)){
  hint.classList.add('trend-compare')
  hint.replaceChildren()
  hint.heading=append(hint,'trend-time')
  hint.lines=visible.map(site=>{
   const line=append(hint,'trend-line')
   line.style.setProperty('--trend-dot',trendColor(site.color))
   append(line,'trend-name',site.name)
   return {site,value:append(line,'trend-value')}
  })
  hint.excess=excess
  if(excess)append(hint,'trend-others','另有 '+excess+' 站')
 }
 const header=time+'  ·  并发'
 if(hint.heading.textContent!==header)hint.heading.textContent=header
 hint.lines.forEach(({site,value},i)=>{
  const sample=i===0?point:sampleAt(rows.get(site.id)?.xy,point.t,site.interval)
  const text=(sample&&Math.abs(sample.t-point.t)>=1000?'≈ ':'')+format(sample?.v)
  if(value.textContent!==text)value.textContent=text
 })
}
