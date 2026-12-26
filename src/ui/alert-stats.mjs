import {errorSummary,coverageText,sourceStatus} from './alert-feed.mjs'
import {slots} from './error-options.mjs'
import {format} from './stats.mjs'

export function bindAlertStats(pane){
 const totals=pane.querySelectorAll('.ax-totals>div'),sources=pane.querySelector('.panel')
 const [heading,details]=pane.querySelectorAll('h3')
 const write=(el,text)=>{if(el.textContent!==String(text))el.textContent=text}
 // Read fresh frames from the original selection on each existing log paint.
 // Do not reopen the dialog, replace its controls or start a second poller.
 return (stations,minutes,map,siteId,preview,period)=>{
  const t=errorSummary(stations,minutes,map,siteId)
  const label=siteId?stations[0]?.site.name||'本站':t.frontsOnly?'前端合计':'全部站点'
  write(heading,'近 '+period+' · '+label)
  write(details,t.frontsOnly?'明细来源 · 含后端记录':'明细来源')
  slots.forEach((k,i)=>{
   write(totals[i].children[1],format(t['e'+k]))
   write(totals[i].children[2],coverageText(t,k))
  })
  while(sources.childElementCount>stations.length)sources.lastElementChild.remove()
  stations.forEach(({site,feed},i)=>{
   if(!sources.children[i])sources.insertAdjacentHTML('beforeend','<div class="ax-line"><b></b><span></span></div>')
   const [name,status]=sources.children[i].children
   write(name,site.name)
   write(status,sourceStatus(feed,preview))
   status.classList.toggle('bad',!!feed.issue)
  })
 }
}
