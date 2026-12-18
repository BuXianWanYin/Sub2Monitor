import {readable} from './stats.mjs'

// The initial profile is read before session recovery. Its authenticated
// flag alone cannot describe the outcome of a later metrics request.
export function health(site,frame){
 if(site.enabled===false)return '暂停'
 if(frame?.authFailed)return site.authMode==='key'?'检查授权':'需登录'
 if(!frame)return site.authMode==='admin'&&!site.authenticated?(site.remember?'恢复中':'需登录'):'连接中'
 if(readable(frame))return frame.issues?.length?'部分可用':''
 const issues=frame.issues||[]
 if(issues.some(x=>x.includes('HTTP 423')))return '受限 423'
 if(issues.some(x=>x.includes('恢复登录暂不可用')))return '恢复中'
 return '未连接'
}

export function feedFailure(site,frame){
 if(frame?.authFailed)return site.authMode==='key'?'请检查受限管理 Key 的权限。':'需重新认证后读取告警。'
 const issues=frame?.issues||[]
 if(issues.some(x=>x.includes('HTTP 423'))){
  return issues.some(x=>x.includes('手动刷新'))?'HTTP 423，授权恢复受限，请稍后手动刷新。':'HTTP 423，站点暂不可用，将自动重试。'
 }
 if(issues.some(x=>x.includes('恢复登录暂不可用')))return '正在恢复登录，将自动重试。'
 return '监控暂时中断。'
}
