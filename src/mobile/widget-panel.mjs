// Kept out of the desktop settings and web build at runtime.
export function widgetPanel({apple,state,chosen,preview,ready,busy,widgetReady}){
  const {interval,running,supported,shared}=state
  const locked=preview||!ready
  const stateText=!state.ready?'暂不可用':running?'运行中':'已关闭'
  const caption=apple?'实时活动':'桌面高频刷新'
  const start=apple?'开启实时活动':'开启高频刷新'
  const stop=apple?'结束实时活动':'停止高频刷新'
  const disabled=busy?' disabled':''
  const notice=apple?
    (!state.ready?'需要 iOS / iPadOS 17 或更高版本和带扩展的安装包。':
    !shared?'未检测到小组件共享空间。检查重签时是否保留了扩展及 App Groups。':
    !supported?'请检查系统的「允许实时活动」和应用扩展。':
    '小组件由系统调度。轻点刷新会打开主应用并重新采样。'):
    (widgetReady===false?'桌面快照暂未写入。检查桌面支持及应用权限。':'主界面仍按站点频率采样，所有组件共享数据。通知栏可随时停止。')
  const hint=apple?'长按主屏幕 → 编辑 → 添加小组件 → Sub2Monitor。长按已添加的组件可编辑。超大号需 iPad。':
    '长按桌面空白处 → 小组件 → Sub2Monitor。点组件上的「···」选择站点，点刷新图标唤起应用取数。'
  const choices=apple?'':'<div class="mw-interval" role="group" aria-label="后台采样间隔">'+
    [10,30,60].map(n=>'<button type="button" data-act="mw-interval" data-seconds="'+n+'" aria-pressed="'+(chosen===n)+'"'+disabled+'>'+n+' 秒</button>').join('')+'</div>'
  const action=(id,title,style,dis=false)=>'<button type="button" class="big '+style+'" data-act="'+id+'"'+(dis?' disabled':disabled)+'>'+title+'</button>'
  return '<section class="mw-control" id="mw-control"><div class="mw-pane">'+
    '<div class="mw-head"><strong>'+caption+'</strong><span class="mw-state'+(running?' mw-on':'')+'">'+stateText+'</span></div>'+
    choices+'<p>'+(apple?'锁屏和支持的灵动岛显示全站并发与趋势，不显示消费。主应用挂起后保留最近快照，不会持续联网。':
      (running?'当前后台间隔 '+interval+' 秒。':'')+'息屏或省电时降至 60 秒。系统休眠、时限或退出应用可能中止刷新。')+'</p>'+
    (running?'<div class="mw-buttons">'+action('mw-stop',stop,'soft')+(!apple&&interval!==chosen?action('mw-start','应用间隔','primary',locked):'')+'</div>':
    action('mw-start',start,'primary',locked||!supported||!state.ready))+
    (locked?'<p>先退出演示并启用已授权的站点。</p>':'')+'</div>'+
    '<div class="mw-pane"><div class="mw-head"><strong>桌面小组件</strong>'+action('mw-refresh','立即刷新','soft',locked)+'</div>'+
    '<p>'+hint+'</p><p>各组件可单独选站、隐藏消费；主面板隐藏金额时所有新快照均不含金额。</p>'+
    '<p class="mw-help">'+notice+'</p></div><p class="mw-result" role="status"></p></section>'
}
