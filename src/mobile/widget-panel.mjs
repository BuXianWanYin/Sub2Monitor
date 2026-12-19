export function refreshResult(ok,count,apple,state,{total=count,busy=0,expired=0,unchanged=false}={}){
  if(apple&&state?.ready&&!state.shared)return '主面板可用，组件共享空间不可用'
  if(apple&&!state?.ready)return '组件状态暂不可用'
  if(!ok)return '主面板可用，组件暂不可用'
  if(!count)return busy?'正在采样，完成后自动更新':expired?'数据已过期，等待新采样':'尚未取得有效采样'
  const status=unchanged?'数据未变 · '+count+' 站有效':'已提交 '+count+' 站更新'
  if(count===total)return status
  const other=total-count
  const note=busy?'采样中':expired===other?'已过期':'暂无有效数据'
  return status+' · '+other+' 站'+note
}

// Kept out of the desktop settings and web build at runtime.
export function widgetPanel({apple,state,chosen,preview,ready,busy,refreshing=false,widgetReady}){
  const {interval,running,supported,shared}=state
  const locked=preview||!ready
  const stateText=!state.ready?'暂不可用':running?'运行中':'已关闭'
  const caption=apple?'实时活动':'桌面高频刷新'
  const start=apple?'开启实时活动':'开启高频刷新'
  const stop=apple?'结束实时活动':'停止高频刷新'
  const disabled=busy?' disabled':''
  const notice=apple?
    (!state.ready?'需要 iOS / iPadOS 17 及以上和小组件扩展':
    !shared?'未检测到小组件共享空间，请检查 App Groups 签名':
    !supported?'请在系统设置中允许实时活动':''):
    (widgetReady===false?'快照写入失败，请检查组件权限':'')
  const hint=apple?'长按主屏幕 → 编辑 → 添加小组件 → Sub2Monitor。长按组件可编辑，超大号仅限 iPad。':
    '长按桌面 → 小组件 → Sub2Monitor。点「···」选择站点。'
  const cadence=apple?'点站点看详情。刷新按钮在授权后直接取数，否则显示最近快照。':'点单站卡片可看详情。开启高频刷新时，组件复用正在运行的采样服务。'
  const choices=apple?'':'<div class="mw-interval" role="group" aria-label="后台采样间隔">'+
    [10,30,60].map(n=>'<button type="button" data-act="mw-interval" data-seconds="'+n+'" aria-pressed="'+(chosen===n)+'"'+disabled+'>'+n+' 秒</button>').join('')+'</div>'
  const action=(id,title,style,dis=false)=>'<button type="button" class="big '+style+'" data-act="'+id+'"'+(dis?' disabled':disabled)+'>'+title+'</button>'
  return '<section class="mw-control" id="mw-control"><div class="mw-pane">'+
    '<div class="mw-head"><strong>'+caption+'</strong><span class="mw-state'+(running?' mw-on':'')+'">'+stateText+'</span></div>'+
    choices+'<p>'+(apple?'锁屏仅显示全站概况，应用挂起后暂停采样。':
      (running?'当前后台间隔 '+interval+' 秒。':'')+'息屏或省电时改为 60 秒。')+'</p>'+
    (running?'<div class="mw-buttons">'+action('mw-stop',stop,'soft')+(!apple&&interval!==chosen?action('mw-start','应用间隔','primary',locked):'')+'</div>':
    action('mw-start',start,'primary',locked||!supported||!state.ready))+
    (locked?'<p>'+(preview?'请先退出演示':'请先登录并启用站点')+'</p>':'')+'</div>'+
    '<div class="mw-pane"><div class="mw-head"><strong>桌面小组件</strong>'+action('mw-refresh',refreshing?'采样中…':'立即刷新','soft',locked)+'</div>'+
    (!apple&&!preview&&!running?'<p>不必开启高频刷新。配置独立授权后，点桌面刷新箭头即可取数。</p>':'')+
    (!preview?action('mw-access','桌面原地刷新授权','soft',locked):'')+
    (notice?'<p class="mw-help" role="status">'+notice+'</p>':'')+
    '<details class="more-info"><summary>添加与编辑小组件</summary><p>'+hint+'</p>'+
    '<p>组件可单独关闭消费显示，主面板隐藏金额时所有组件都不显示。</p><p>'+cadence+'</p></details></div>'+
    '<p class="mw-result" role="status"></p></section>'
}
