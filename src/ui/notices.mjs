import {choices,slots,slotCode,codeName} from './error-options.mjs'
// The renderer only sends the event reference. The main process resolves the
// name from the authenticated site's most recent filtered alert page.
export function notificationBatch(feed,items,stamp,delay=60){
 if(!feed.notice)feed.notice={seen:new Set(),cool:new Map(),loaded:false}
 const h=feed.notice
 const groups=new Map()
 for(const item of items){
  const code=String(item.code)
  const key=code+':'+item.id
  if(h.seen.has(key))continue
  h.seen.add(key)
  const remote=typeof item.code==='number'
  if(remote&&!h.loaded)continue
  if(stamp-item.at>120000||item.at>stamp+30000)continue
  if(delay<0||stamp-(h.cool.get(code)??-Infinity)<delay*1000)continue
  const groupKey=JSON.stringify([code,remote?item.account||'':''])
  const g=groups.get(groupKey)??{code,n:0,label:remote?'':item.label}
  if(remote&&item.account)g.eventId=String(item.id)
  g.n++
  groups.set(groupKey,g)
 }
 while(h.seen.size>600)h.seen.delete(h.seen.values().next().value)
 const messages=[]
 for(const g of groups.values()){
  h.cool.set(g.code,stamp)
  const message=g.label||codeName(g.code)+' · '+g.n+' 条新记录'
  messages.push(g.eventId?{code:g.code,message,eventId:g.eventId}:{code:g.code,message})
 }
 return messages
}


export function takeNotice(feed,mode,items,stamp,delay){
 const rows=notificationBatch(feed,items,stamp,delay)
 if(mode==='remote')feed.notice.loaded=true
 return rows
}

// Aggregate samples are not individual request records. Only show them if
// that code has no detail from the selected range. Never synthesize accounts.
export function aggregateFallback(feed,frame,now,delay){
 const prev=feed.rollup
 const add=[]
 if(!frame || !Number.isFinite(frame.at)||!feed.checked)return add
 if(prev?.at===frame.at&&prev.minutes===frame.minutes)return add
 feed.rollup=frame
 const recent=feed.rows.filter(e=>!e.aggregate&&e.at>=frame.at-frame.minutes*60000)
 feed.rows=feed.rows.filter(e=>!e.aggregate)
 for(const slot of slots){
  const code=slotCode(slot)
  const key='e'+slot, n=frame[key]
  if(!Number.isFinite(n)||n<=0||recent.some(e=>e.code===code))continue
  const label='近 '+(frame.minutes===60?'1 小时':frame.minutes+' 分钟')+' · '+n.toLocaleString('en-US')+' 次'
  feed.rows.push({id:'summary-'+code,at:frame.at,code,label,aggregate:true,account:''})
  if(prev?.minutes===frame.minutes&&Number.isFinite(prev[key])&&n>prev[key]&&delay>=0&&choices.popup.includes(code)){
   const cool=feed.notice?.cool
   if(cool && now-(cool.get(String(code))??-Infinity)>=delay*1000){
    cool.set(String(code),now)
    add.push({code:String(code),message:'统计上升 · '+prev[key]+' → '+n})
   }
  }
 }
 return add
}
