import {groupSummaryPath} from './group-cost.mjs'
// The service shares this read across live polls. Never retry at transport level.
export function readBudget(target, ordinary, method='GET'){
 return method==='GET' && target.protocol==='https:' &&
  target.href===target.origin+groupSummaryPath ? 30000 : ordinary
}
// Only retain a category. Never return native diagnostics, URLs or headers.
export function requestFailure(cause,expired=false){
 const clean = new Error('站点连接失败或响应格式不正确。')
 const code=String(cause?.code??'')
 if(expired||cause?.name==='TimeoutError'||/^(?:ETIMEDOUT|ESOCKETTIMEDOUT|NSURLErrorTimedOut|-1001)$/.test(code)
    ||/sockettimeoutexception|timed?\s*out|timeout|请求超时/i.test(String(cause?.message??'')))clean.name='TimeoutError'
 return clean
}
