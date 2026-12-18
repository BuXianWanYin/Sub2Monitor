// Only these numeric statuses can travel between the app, the API and notifications.
export const labels=Object.freeze({400:'请求无效',401:'认证失败',403:'访问被拒',404:'资源未找到',422:'参数错误',423:'资源锁定',429:'请求限流',500:'内部错误',502:'网关异常',503:'服务不可用',504:'网关超时',529:'上游过载'})
export const allowed=Object.freeze(Object.keys(labels).map(Number))
export const defaults=Object.freeze([429,529])
export const allowedCode=n=>Number.isInteger(n)&&allowed.includes(n)
export const codeList=(v,fallback=defaults)=>Array.isArray(v)&&v.length<=allowed.length&&v.every(allowedCode)?[...new Set(v)]:[...fallback]
export const pairOf=arr=>Array.isArray(arr)&&arr.length>=1&&arr.length<=allowed.length&&new Set(arr).size===arr.length&&arr.every(allowedCode)?[...arr]:[...defaults]
// Keep the first two legacy DTO keys for old configs and existing integrations.
export const slotsFor=codes=>codes.map((_,i)=>i===0?429:i===1?529:'x'+i)
export const limitOf=n=>Number.isSafeInteger(n)&&n>0&&n<=999999999?n:null
export const statusLabel=code=>labels[code]||'上游错误'
export const hasAlarm=(v,limit)=>Number.isFinite(v)&&limitOf(limit)!=null&&v>=limit
export function normalize(input={}){
 const pair=pairOf(input?.pair)
 const list=codeList(input?.list)
 const popup=codeList(input?.popup)
 const limits={}
 for(const code of allowed){
  const n=limitOf(input?.limits?.[code])
  if(n)limits[code]=n
 }
 return {pair,list,popup,limits}
}
export function readCodes(config,notify=true){
 return codeList([...new Set([...config.list,...config.pair,...(notify?config.popup:[])])]).sort((a,b)=>a-b)
}
const route='/api/v1/admin/ops/upstream-errors?page=1&page_size='
const tail='&sort_by=created_at&sort_order=desc&view=all'
export function listPath(values){
 const codes=codeList(values)
 // Keep the detail route multi-code; onlyList filters out the padding code.
 if(codes.length===1)codes.push(codes[0]===429?529:429)
 codes.sort((a,b)=>a-b)
 return route+'50&time_range=1h&status_codes='+(codes.length?codes:defaults).join(',')+tail
}
export function countPath(code,minutes,now){
 if(!allowedCode(code)||defaults.includes(code)||![5,15,30,60].includes(minutes))throw Error('Invalid count request')
 const fmt=t=>encodeURIComponent(new Date(t).toISOString())
 const range=minutes===15?'start_time='+fmt(now-900000)+'&end_time='+fmt(now):'time_range='+(minutes===60?'1h':minutes+'m')
 return route+'1&'+range+'&status_codes='+code+tail
}
export function validErrorRoute(path){
 if(typeof path!=='string'||path.length>300||!path.startsWith(route)||!path.endsWith(tail))return false
 const marker='&status_codes='
 if(!path.includes(marker))return false
 const codes=path.slice(path.indexOf(marker)+marker.length,-tail.length).split(',').map(Number)
 if(codes.length>=2)return path===listPath(codes)
 if(!allowedCode(codes[0])||defaults.includes(codes[0]))return false
 const end=path.match(/&end_time=([^&]+)&status_codes=/)
 try{
  if(end){const t=Date.parse(decodeURIComponent(end[1]));return Number.isFinite(t)&&path===countPath(codes[0],15,t)}
  return [5,30,60].some(m=>path===countPath(codes[0],m,0))
 }catch{return false}
}
export function readTotal(body,code){
 const page=body?.code===0?body.data:null
 if(!Number.isSafeInteger(page?.total)||page.total<0||!Array.isArray(page.items))return null
 if(!page.total)return page.items.length?null:0
 if(!page.items.length||page.items.length>page.total)return null
 return page.items.every(item=>Number(item?.upstream_status_code??item?.status_code)===code)?page.total:null
}
export function safeCounts(obj){
 const result={}
 for(const c of allowed)if(Number.isSafeInteger(obj?.[c])&&obj[c]>=0)result[c]=obj[c]
 return result
}

