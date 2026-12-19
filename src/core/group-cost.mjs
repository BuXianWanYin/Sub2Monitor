// Local display only. The catalogue is requested explicitly by the editor,
// never as a side effect of polling or applying a billing rule.
export const groupSummaryPath='/api/v1/admin/groups/usage-summary'
export const groupListPath='/api/v1/admin/groups/all'
export function groupChoices(items,wire=false){
 if(!Array.isArray(items)||items.length>4096)return null
 const seen=new Set(),result=[]
 for(const row of items){
  const id=row?.id
  if(!Number.isSafeInteger(id)||id<=0||seen.has(id))return null
  seen.add(id)
  const name=typeof row.name==='string'?row.name.trim():''
  const safe=name&&name.length<=100&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069<>@]|:\/\/|adm_sc_|\bsk[-_]|\bbearer\b/i.test(name)
  const rate=wire?row.rateMultiplier:row.rate_multiplier
  // Simple-mode sites may omit the native rate. It is not the user's factor.
  result.push({id,name:safe?name:'分组 #'+id,rateMultiplier:validMoney(rate)?rate:null})
 }
 return result
}
const validMoney=n=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER
export function validRate(id,rate){
 return Number.isSafeInteger(id)&&id>0&&Number.isFinite(rate)&&rate>0&&rate<=1
}
export function ruleFields(value){
 const id=value?.billingGroup,rate=value?.billingFactor
 return validRate(id,rate)?{billingGroup:id,billingFactor:rate}:{}
}
function amount(n){
 if(typeof n==='string'&&/^\d+(?:\.\d+)?$/.test(n))n=Number(n)
 return validMoney(n)?n:null
}
// Both group fields on this endpoint are actual debits. Do not substitute
// usage_logs.total_cost (the undiscounted amount), or round line items.
function parseGroups(reply,id){
 const envelope=reply?.data
 if(reply?.status!==200||envelope?.code!==0)return null
 const data=envelope.data,groups=Array.isArray(data)?data:data?.groups
 if(!Array.isArray(groups)||!groups.length||
    (data.total!=null&&Number(data.total)!==groups.length)||data.has_more===true)return null
 const seen=new Set()
 let target=null,other=0,correction=0
 for(const g of groups){
  // Legacy snapshots can explicitly return group_id 0 or null for ungrouped
  // usage. Include it, but never select it for the discount.
  const raw=g?.group_id
  const key=raw===null?0:typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):raw
  if(!Number.isSafeInteger(key)||key<0||seen.has(key))return null
  seen.add(key)
  const today=amount(g.today_cost),total=amount(g.total_cost)
  if(today===null||total===null||total<today)return null
  if(key===id)target={today,total}
  else{
   const delta=today-correction
   const sum=other+delta
   correction=(sum-other)-delta
   other=sum
  }
 }
 return target&&validMoney(other+target.today)?{target,other,seen}:null
}

export function groupAmounts(reply,id){
 return parseGroups(reply,id)?.target??null
}

const epsilon=0.000001
export function adjustCosts(raw,group,factor){
 if(!group||!validRate(1,factor)||![raw.today,raw.total,group.today,group.total].every(validMoney)||
    group.today>raw.today||group.total>raw.total||group.today>group.total||raw.today>raw.total||
    group.total-group.today>raw.total-raw.today+epsilon)return null
 const adjust=(all,part)=>all-part+part*factor
 const today=adjust(raw.today,group.today),total=adjust(raw.total,group.total)
 return {today,total,rawToday:raw.today,rawTotal:raw.total,groupToday:group.today,groupTotal:group.total}
}

// A dashboard may lag the group summary. Use only its closed-day balance,
// not its independently cached today value, to reconstruct cumulative spend.
export function priceSnapshot(frame,groups,factor){
 if(!groups||!validRate(1,factor)||!validMoney(frame.today)||!validMoney(frame.total)||frame.today>frame.total)return null
 const {target,other}=groups
 const historical=frame.total-frame.today
 const groupPast=target.total-target.today
 const rawToday=other+target.today
 // Missing / orphaned groups cannot be recovered from a truncated response.
 // Fail closed on a shortfall rather than under-reporting known spend.
 if(rawToday+epsilon<frame.today||groupPast>historical+epsilon||!validMoney(historical+rawToday))return null
 const today=other+target.today*factor
 const total=today+Math.max(0,historical-groupPast)+groupPast*factor
 return {today,total,rawToday,rawTotal:historical+rawToday,groupToday:target.today,groupTotal:target.total}
}

// Reporting follows the UTC+8 deployment day, not local desktop time.
export const billingDay=ms=>Math.floor((ms+8*3600000)/86400000)
export function validateBillingDay(frame,now=Date.now()){
 const stamp=frame.statsAt??frame.at
 const sameDay=t=>Number.isFinite(t)&&billingDay(t)===billingDay(now)
 return sameDay(stamp)&&(frame.at==null||sameDay(frame.at))
}
const dayIssue='跨日更新中，等待当日账单。'
const unavailable=(frame,msg)=>({...frame,today:null,total:null,billingAt:null,billingStatsAt:null,
 rawToday:null,rawTotal:null,groupToday:null,groupTotal:null,
 issues:msg?[...new Set([...(frame.issues||[]),msg])]:frame.issues||[]})

// Retry only on subsequent scheduled polls, without timers or changes to the
// metrics cadence. Two short recovery opportunities, then normal cooldown.
const cooldownMs=60000,staleMs=120000
const retryDelays=[10000,20000,cooldownMs]
const transientCodes=new Set([408,500,502,503,504,520,521,522,523,524])
const beijing=ms=>new Date(ms+8*3600000).toISOString().slice(11,19)
function failure(status,business=false){
 // Never echo arbitrary response messages, URLs, exceptions or body fields.
 if(!Number.isInteger(status)||status<100||status>599)
  return {problem:'分组消费汇总：响应格式无效。'}
 const prefix='分组消费汇总：'+(business?'业务码 ':'HTTP ')+status
 const reason={
  401:'认证失效',403:'读取未授权，请检查本站管理员权限',404:'接口不存在',
  408:'请求超时',423:'访问受限',429:'请求受限，等待下次同步',
  502:'网关异常',503:'服务暂不可用',504:'网关超时',524:'上游超时'
 }[status]
 return {problem:prefix+(reason?'，'+reason:'')+'。',temporary:transientCodes.has(status)}
}

export function groupPricing(){
 const cache=new WeakMap()
 const enabled=site=>validRate(site.billingGroup,site.billingFactor)
 function matches(saved,site,t){
  return saved?.site===site&&saved.day===billingDay(t)&&saved.started<=t&&
   saved.id===site.billingGroup&&saved.factor===site.billingFactor&&saved.url===site.url
 }
 function peek(identity,site,frame){
  if(frame.authFailed||site.enabled===false){
   cache.delete(identity)
   return enabled(site)?unavailable(frame):frame
  }
  const t=Date.now()
  if(!validateBillingDay(frame,t))return unavailable(frame,dayIssue)
  if(!enabled(site))return frame
  const saved=cache.get(identity)
  if(!matches(saved,site,t))return unavailable(frame)
  const {good,problem}=saved
  if(!good)return unavailable(frame,problem)
  const expires=good.billingAt+staleMs
  if(t<good.billingAt||t>=expires)return unavailable(frame,problem?problem+'旧账单已过期。':null)
  if(!problem)return {...frame,...good}
  // The complete last price is copied atomically (including its original
  // timestamps). Never mix the old debit with a more recent dashboard.
  const until=billingDay(expires)===saved.day?beijing(expires):'24:00:00'
  const hint=problem+'显示上次账单 '+beijing(good.billingAt)+'，'+until+' 过期（北京时间）。'
  return {...frame,...good,issues:[...new Set([...(frame.issues||[]),hint])]}
 }
 async function costFor(identity,site,read,frame,options={}){
  if(frame.authFailed||site.enabled===false)return peek(identity,site,frame)
  const t=Date.now()
  if(!validateBillingDay(frame,t))return unavailable(frame,dayIssue)
  if(!enabled(site))return frame
  if(!validMoney(frame.today)||!validMoney(frame.total)||frame.today>frame.total)return unavailable(frame)
  const {billingGroup:id,billingFactor:factor,url}=site
  let saved=cache.get(identity)
  if(!matches(saved,site,t)){
   // On rollover, yesterday's last observed target total becomes a floor
   // for its closed-day balance. A cached pre-midnight rollup must not be
   // interpreted as today's spend just because the dashboard has rolled.
   const prior=saved?.site===site&&saved.id===id&&saved.day<billingDay(t)?saved.good?.groupTotal:null
   saved={site,day:billingDay(t),started:t,id,factor,url,until:0,retries:0,prior,seen:null,good:null,problem:null,job:null}
   cache.set(identity,saved)
  }
  if(saved.latestFrame>frame.at)return peek(identity,site,frame)
  saved.latestFrame=frame.at
  if(!saved.job&&(t>=saved.until||options.manual===true&&!saved.problem)){
   // A single request per identity. An obsolete operation only touches its
   // discarded cache entry; no operation may cross days or replace a new rule.
   // Count a successful read from the start of the sample, not the arrival
   // of the response. Even a short transport delay would otherwise skip a tick.
   const cadence=[10,15,30,60].includes(site.interval)?site.interval*1000:cooldownMs
   const started=Number.isFinite(frame.at)&&frame.at<=t?frame.at:t
   saved.job=(async()=>{
    let reply
    try{reply=await read(url+groupSummaryPath)}
    catch(error){
     return {problem:error?.name==='TimeoutError'?'分组消费汇总：请求超时。':'分组消费汇总：网络连接失败。',temporary:true}
    }
    try{
     const received=Date.now()
     if(!matches(saved,site,received)||!validateBillingDay(frame,received))return {problem:dayIssue}
     if(reply?.status===0)return {problem:'分组消费汇总：网络连接失败。',temporary:true}
     if(reply?.status!==200)return failure(reply?.status)
     if(reply.data?.code!==0)return failure(reply.data?.code,true)
     const groups=parseGroups(reply,id)
     if(!groups||saved.seen&&[...saved.seen].some(key=>!groups.seen.has(key)))
      return {problem:'分组汇总不完整，请检查分组 ID 和接口支持。'}
     if(saved.prior!=null&&groups.target.total-groups.target.today+epsilon<saved.prior)
      return {problem:dayIssue}
     const price=priceSnapshot(frame,groups,factor)
     if(!price)return {problem:'分组与报表口径不一致，等待下次同步。'}
     saved.seen=groups.seen
     return {good:{...price,billingAt:received,billingStatsAt:frame.statsAt??null}}
    }catch{return {problem:'分组消费汇总：响应格式无效。'}}
   })().then(answer=>{
    if(!answer.temporary)saved.good=answer.good??null
    saved.problem=answer.problem??null
    saved.until=answer.good?started+cadence:Date.now()+(answer.temporary?retryDelays[saved.retries]:cooldownMs)
    saved.retries=answer.temporary?Math.min(saved.retries+1,retryDelays.length-1):0
    saved.job=null
   })
  }
  await saved.job
  if(cache.get(identity)!==saved||!matches(saved,site,Date.now()))return unavailable(frame,dayIssue)
  return peek(identity,site,frame)
 }
 costFor.peek=peek
 return costFor
}
