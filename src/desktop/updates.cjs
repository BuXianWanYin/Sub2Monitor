'use strict'
// Only official GitHub Releases. The renderer cannot supply a download URL.
function project(input) {
  if (typeof input !== 'string') return ''
  const p=input.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
  if(!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?\/[a-zA-Z0-9_.-]{1,100}$/.test(p))return ''
  if(p.endsWith('/.')||p.endsWith('/..'))return ''
  return p
}
function semver(s){
  const match=typeof s==='string'&&/^v?(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/.exec(s)
  return match?match.slice(1).map(Number):null
}
function newer(s,t){
 const a=semver(s),b=semver(t)
 if(!a||!b)return false
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]
 return false
}
function createUpdater(current,fetcher,external){
 let target='',checked=0,cached=null
 return async (op,arg={})=>{
  const repo=project(arg.repo)
  if(!repo)return {issue:'请输入 GitHub 公开仓库地址或 owner/repo。'}
  if(op==='release'){
   if(!target||cached?.repo!==repo||!cached?.newer)return {issue:'请先检查更新。'}
   await external(target);return {opened:true}
  }
  if(op!=='update')return {issue:'未知操作。'}
  if(cached?.repo===repo&&Date.now()-checked<60000)return cached
  target='';cached=null
  try{
   const response=await fetcher('https://api.github.com/repos/'+repo+'/releases/latest',{
    method:'GET',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8500),
    headers:{Accept:'application/vnd.github+json','User-Agent':'Sub2Monitor/'+current}
   })
   if(response.status===404)return {issue:'仓库不可见，或尚无正式发布版。'}
   if([403,429].includes(response.status))return {issue:'GitHub 暂时限流，请稍后再试。'}
   if(!response.ok||Number(response.headers.get('content-length'))>2097152)return {issue:'无法获取发布信息。'}
   const data=await response.json()
   if(data.draft!==false||data.prerelease!==false||!semver(data.tag_name))return {issue:'未找到标准版本号的正式发布版。'}
   const version=data.tag_name.replace(/^v/,'')
   target='https://github.com/'+repo+'/releases/tag/'+data.tag_name
   checked=Date.now()
   return cached={version,repo,newer:newer(version,current)}
  }catch{return {issue:'无法访问 GitHub，请检查网络或稍后重试。'}}
 }
}
module.exports={project,newer,createUpdater}
