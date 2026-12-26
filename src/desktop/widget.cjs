'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { isTrusted } = require('./platform.cjs');

const {pairOf,slotsFor,limitOf}=require('../core/codes.mjs');
const {billingDay}=require('../core/group-cost.mjs');
const modes = ['vertical','horizontal','compact','overview','bar','site'];
const sizes = {
  card: [[286, 172], [330, 188], [392, 214]],
  bar: [[412, 64], [490, 68], [572, 74]],
};
const finite = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;
const whole = n => finite(n) && Number.isSafeInteger(n) ? n : null;
const cleanName = value => {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s || s.length > 24 || !/^[\p{L}\p{M}\p{N} _()（）·-]+$/u.test(s) ||
      /adm_|^sk[-_]|^eyJ|[0-9a-f]{20}|token|secret|password|bearer/i.test(s)) return '单站监控';
  return s;
};

// No URLs, login state, alert detail, account names or arbitrary HTML cross this bridge.
function widgetData(mode, source) {
  const x = source && typeof source === 'object' ? source : {};
  const total = whole(x.total);
  const active = whole(x.online);
  const online = total !== null && active !== null && active <= total ? active : null;
  const eligible = x.errorOnline === undefined ? online : whole(x.errorOnline);
  const errorOnline = eligible !== null && eligible <= online ? eligible : 0;
  const codes=pairOf(x.codes), slots=slotsFor(codes);
  let today=finite(x.today)?x.today:null;
  const stamp=whole(x.cachedBillAt);
  if(x.cachedBillAt!=null){
    const now=Date.now();
    if(!online||!stamp||now<stamp||now-stamp>=120000||billingDay(stamp)!==billingDay(now))today=null;
  }
  const errors=slots.map(k=>whole(x['e'+k]));
  const coverage = errors.map((value,i)=>{
    if(!errorOnline)return 0;
    // Older senders provide no coverage, only complete totals or null.
    if(!Array.isArray(x.coverage))return value===null ? 0 : errorOnline;
    const n=whole(x.coverage[i]);
    return n!==null && n<=errorOnline ? n : 0;
  });
  return {
    name: mode === 'site' ? cleanName(x.name) : '全站监控',
    color: typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#2563eb',
    codes,limits:codes.map((_,i)=>limitOf(x.limits?.[i])),
    total, online, errorOnline, coverage,
    ...(mode==='site'&&x.errorSource===false?{errorSource:false}:{}),
    users: whole(x.users), available: whole(x.available), need: whole(x.need),
    rpm: finite(x.rpm) ? x.rpm : null, tpm: finite(x.tpm) ? x.tpm : null,
    today,...(today!==null&&stamp?{cachedBillAt:stamp}:{}),
    e429:null,e529:null,
    ...Object.fromEntries(slots.map((k,i)=>['e'+k,errorOnline&&coverage[i]===errorOnline?errors[i]:null])),
    minutes: [5,15,30,60].includes(x.minutes) ? x.minutes : 5,
    at: whole(x.at) && x.at <= 8640000000000000 ? x.at : null,
    points: Array.isArray(x.points) ? x.points.slice(-361).map(whole) : [],
  };
}

function layout(x) {
  const n = v => Number.isInteger(v) && Math.abs(v) <= 100000 ? v : null;
  const mode = modes.includes(x?.mode) ? x.mode : 'vertical';
  return { x:n(x?.x), y:n(x?.y), size:[0,1,2].includes(x?.size) ? x.size : 1, pinned:x?.pinned !== false, mode };
}

const validId = id => typeof id === 'string' && /^(?:[a-f0-9]{32}|demo\d{1,6})$/.test(id);
const unique = ids => Array.isArray(ids) ? [...new Set(ids.filter(validId))] : [];
const maxDetached = 24;
// Site and overview give the counters their own four-column grid starting
// at the third code. Reserve that space without shrinking the trend plot.
function extraRows(mode,codeCount) {
  return (mode==='site'||mode==='overview') && codeCount>2 ? Math.ceil(codeCount/4) : 0;
}
function dimensions({mode,size}, count, codeCount=2) {
  const rows=extraRows(mode,codeCount);
  if (mode==='capsule') return [376,54];
  if (mode==='bar') return sizes.bar[size];
  if (mode==='overview') {
    const [width,height]=sizes.card[size];
    return [width,height+rows*[22,23,25][size]];
  }
  const n = Math.max(1,count || 1);
  const pair = mode==='site' ? [326,179+rows*22] :
    mode==='horizontal' ? [45+288*Math.min(4,Math.max(2,n)),248] :
    mode==='compact' ? [349,111+44*Math.min(8,n)] : [466,161+71*Math.min(6,n)];
  return pair.map(x=>Math.round(x*[0.88,1,1.12][size]));
}

// Work areas may have negative coordinates and change while the app is running.
function bounds(pos, work, count=3, codeCount=2) {
  const [w,h] = dimensions(pos,count,codeCount);
  const width = Math.min(w,work.width), height = Math.min(h,work.height);
  if(pos.mode==='capsule'){
    // workArea is in display coordinates and excludes both the menu bar and dock.
    const top = Math.min(6,work.height-height);
    return {x:work.x+Math.floor((work.width-width)/2), y:work.y+top, width,height};
  }
  const x = pos.x ?? work.x + work.width - width - 20;
  const y = pos.y ?? work.y + 20;
  return {
    x: Math.max(work.x, Math.min(x, work.x + work.width - width)),
    y: Math.max(work.y, Math.min(y, work.y + work.height - height)),
    width, height,
  };
}

// Prefer space alongside the dashboard. If the screen is crowded, maximize
// visible area and favor unobstructed title bars over overlapping controls.
function place(rect, work, taken) {
  const {width:w,height:h} = rect;
  const xs = new Set([rect.x, work.x+12]), ys = new Set([rect.y,work.y+work.height-h-12]);
  for (const r of taken) {
    xs.add(r.x-w-6); xs.add(r.x+r.width+6); xs.add(r.x);
    ys.add(r.y+r.height+6); ys.add(r.y-h-6); ys.add(r.y+36);
  }
  let best=rect, score=Infinity;
  for (const x of xs) for (const y of ys) {
    if(x<work.x||x+w>work.x+work.width||y<work.y||y+h>work.y+work.height) continue;
    let cost=0;
    for(const r of taken) {
      const dx=Math.min(x+w,r.x+r.width)-Math.max(x,r.x);
      const dy=Math.min(y+h,r.y+r.height)-Math.max(y,r.y);
      if (dx>0 && dy>0) cost+=dx*dy+(Math.abs(y-r.y)<30?w*h:0);
    }
    if(!cost)return {x,y,width:w,height:h};
    if(cost<score){best={x,y,width:w,height:h};score=cost}
  }
  return best;
}

// Only stable local IDs and window preferences go on disk. Never persist frames.
// Sanitized widgetData contains primitives and bounded arrays of primitives.
// Compare the last immutable, sanitized payload only. Never stringify trends
// merely to test for changes. A different timestamp usually exits immediately.
const noRows=Object.freeze([]);
function sameReading(a,b) {
  if(a===b)return true;
  if(!a||!b||a.at!==b.at||a.minutes!==b.minutes)return false;
  const keys=Object.keys(a);
  if(keys.length!==Object.keys(b).length)return false;
  for(const k of keys) {
    const left=a[k],right=b[k];
    if(left===right)continue;
    if(!Array.isArray(left)||!Array.isArray(right)||left.length!==right.length)return false;
    for(let j=0;j<left.length;j++)if(left[j]!==right[j])return false;
  }
  return true;
}
function sameDisplay(prev,next){
  if(!prev||prev.mode!==next.mode||prev.size!==next.size||prev.pinned!==next.pinned||
     prev.filtered!==next.filtered||prev.sites.length!==next.sites.length||
     !sameReading(prev.snapshot,next.snapshot))return false;
  return prev.sites.every((s,i)=>sameReading(s,next.sites[i]));
}

function entry(id, saved) {
  const pos=layout(saved);
  if(id) pos.mode='site';
  else if(pos.mode==='site')pos.mode='vertical';
  return {id,pos,wanted:saved?.open===true,win:null,ready:null,loaded:false,lastFrame:null,count:0};
}
function workspace(saved,withCapsule) {
  const group=entry('',saved);
  const entries=new Map([['',group]]);
  for (const s of Array.isArray(saved?.detached)? saved.detached:[]) {
    if(validId(s?.id)) entries.set(s.id,entry(s.id,s));
  }
  let capsule;
  if(withCapsule){
    // Not a selectable group mode: it can coexist with the group and all detached sites.
    capsule=entry('',{open:saved?.capsule===true});
    capsule.pos.mode='capsule';
    entries.set('@capsule',capsule);
  }
  return {group,entries,capsule,ids:unique(saved?.ids),sites:new Map(),snapshot:widgetData('overview'),combined:null};
}

function createWidget({ BrowserWindow, screen, ipcMain, dist, source, partition, folder, showMain, openSettings, requestFrame, dashboardBounds, changed, smoke, platform = process.platform }) {
  const file=path.join(folder,'widget-layout.v2.json');
  const html=path.join(dist,'widget.html');
  const url=pathToFileURL(html).href;
  let saved;
  if(!smoke) {
    try { saved=JSON.parse(fs.readFileSync(file,'utf8')); }
    catch {
      // Keep geometry, but v1 never had a multi-site layout or an open flag.
      try {
        const old=JSON.parse(fs.readFileSync(path.join(folder,'widget-layout.v1.json'),'utf8'));
        saved={...layout(old),mode:'vertical'};
      } catch {}
    }
  }
  const mac=platform==='darwin';
  const live=workspace(saved,mac), demo=workspace(null,mac);
  let ctx=live,disposed=false,timer,previous='',launchTail=null;
  const open=e=>!!e.win&&!e.win.isDestroyed();
  const separate=()=>[...ctx.entries.values()].filter(e=>e.id);
  const status=()=>({...(ctx.capsule&&open(ctx.capsule)?{capsule:true}:{}),open:open(ctx.group),mode:ctx.group.pos.mode,ids:[...ctx.ids],detached:separate().filter(open).map(e=>e.id)});
  function notify(){
    if(disposed)return;
    const s=status(), next=JSON.stringify(s);
    if(previous!==next){previous=next;changed?.(s)}
  }
  previous=JSON.stringify(status());
  function persist(){
    clearTimeout(timer);
    if(smoke)return;
    const data={...live.group.pos,open:live.group.wanted,ids:live.ids,detached:[]};
    if(live.capsule)data.capsule=live.capsule.wanted;
    for(const e of live.entries.values()) if(e.id)data.detached.push({id:e.id,...e.pos,open:e.wanted});
    try {
      const tmp=file+'.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data), {mode:0o600});
      fs.renameSync(tmp,file);
    }catch{} // Failure to remember a position must never stop monitoring.
  }
  function schedule(){
    if(disposed||ctx!==live||smoke)return;
    clearTimeout(timer);timer=setTimeout(persist,350);
  }
  // Only coalesce preference reads; the native drag loop is never throttled.
  // Track each window separately so a second drag cannot cancel the first.
  function cancelMove(e) {
    if(e.moveTimer){clearTimeout(e.moveTimer);e.moveTimer=null}
  }
  function remember(e) {
    cancelMove(e);
    if (e.pos.mode==='capsule'||!open(e)||e.win.isMinimized())return;
    const {x,y}=e.win.getBounds();
    if(e.pos.x!==x || e.pos.y!==y){e.pos.x=x;e.pos.y=y;schedule()}
  }
  function geometry(e) {
    const {pos,count,codeCount}=e;
    const [width,height]=dimensions(pos,count,codeCount);
    if(pos.mode==='capsule'){
      const primary=screen.getPrimaryDisplay?.()??screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      return bounds(pos,primary.workArea);
    }
    const fresh=pos.x===null||pos.y===null;
    const display=fresh ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) :
      screen.getDisplayMatching({x:pos.x,y:pos.y,width,height});
    const rect=bounds(pos,display.workArea,count,codeCount);
    if(!fresh)return rect;
    const taken=[...ctx.entries.values()].filter(other=>other!==e&&open(other)).map(other=>other.win.getBounds());
    const dashboard=dashboardBounds?.();
    if(dashboard)taken.push(dashboard);
    return place(rect,display.workArea,taken);
  }
  function align(e) {
    if(!open(e))return;
    if(e.moveTimer)remember(e);
    e.win.setBounds(geometry(e));remember(e);
  }
  function alignAll(){ for(const e of ctx.entries.values())align(e); }
  function selected(){
    return ctx.ids.length ? ctx.ids.map(id=>ctx.sites.get(id)).filter(Boolean) : [...ctx.sites.values()];
  }
  function snapshotOf(e){
    if(e===ctx.capsule)return ctx.snapshot;
    return e.id ? ctx.sites.get(e.id) : ctx.ids.length ? ctx.combined : ctx.snapshot;
  }
  // Only sanitized frame lengths influence sizing. Never persist these
  // runtime fields, nor resize a native window for a metric-only refresh.
  function sizeChanged(e,count,snapshot) {
    const mode=e.pos.mode,codeCount=snapshot?.codes.length??2;
    const changed=e.lastMode!==mode||e.count!==count||
      extraRows(mode,e.codeCount)!==extraRows(mode,codeCount);
    e.lastMode=mode;e.count=count;e.codeCount=codeCount;
    return changed;
  }
  function paint(e) {
    if(!open(e)||!e.loaded)return;
    const {mode,size,pinned}=e.pos;
    let snapshot=snapshotOf(e);
    if(e===ctx.capsule){
      // All stations, no selected-site metadata, billing or alerts on this surface.
      const {online,total,users,available,need,rpm,minutes,points,at}=snapshot;
      snapshot={online,total,users,available,need,rpm,minutes,points,at};
      const data={snapshot,mode,size,pinned,sites:noRows,filtered:false};
      if(!sameDisplay(e.lastFrame,data)){
        e.win.webContents.send('widget:frame',data);
        e.lastFrame=data;
      }
      return;
    }
    if(!snapshot)return;
    const count=e.id ? 1 : ctx.ids.length||ctx.sites.size;
    if(sizeChanged(e,count,snapshot))align(e);
    // Detached windows render [snapshot] locally. Overview and bar are
    // aggregate-only. Only the three multi-row modes consume per-site data.
    const sites=mode==='vertical'||mode==='horizontal'||mode==='compact' ? selected() : noRows;
    const data={snapshot,mode,size,pinned,sites,filtered:!e.id&&ctx.ids.length>0&&count<ctx.sites.size};
    if(sameDisplay(e.lastFrame,data))return;
    e.win.webContents.send('widget:frame',data);
    e.lastFrame=data;
  }
  // Clear references before destroy(): its "closed" event can be synchronous.
  function release(e){
    remember(e);
    const win=e.win;
    e.queued=null;e.win=null;e.lastFrame=null;e.ready=null;e.loaded=false;
    if(win&&!win.isDestroyed())win.destroy();
  }
  function close(e) {
    if(!e)return;
    e.wanted=false;release(e);schedule();notify();
  }
  function display(e) {
    if(disposed)return;
    if(open(e)) {
      paint(e);
      if(e.loaded&&!smoke&&!e.win.isVisible()) e.win.showInactive();
      return e.ready;
    }
    sizeChanged(e,e.id ? 1 : selected().length,snapshotOf(e));
    const local=e.win=new BrowserWindow({
      ...geometry(e),title:e===ctx.capsule?'Sub2Monitor · 顶部胶囊':'Sub2Monitor · 桌面挂件',show:false,
      ...(e===ctx.capsule && {movable:false}),
      frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,
      // showInactive() leaves the window inactive by design. On macOS the
      // first click would otherwise activate it without operating the button.
      // The glass sheet, not the rectangular host, owns the corner mask.
      ...(platform==='darwin' && {acceptFirstMouse:true, roundedCorners:false}),
      alwaysOnTop:e.pos.pinned,skipTaskbar:true,resizable:false,maximizable:false,
      minimizable:false,fullscreenable:false,autoHideMenuBar:true,
      webPreferences:{
        partition,preload:path.join(source,'widget-preload.cjs'),webSecurity:true,
        nodeIntegration:false,sandbox:true,contextIsolation:true,webviewTag:false,
        devTools:false,spellcheck:false,
      },
    });
    e.wanted=true;remember(e);schedule();
    local.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    local.webContents.on('will-navigate',ev=>ev.preventDefault());
    local.webContents.on('will-attach-webview',ev=>ev.preventDefault());
    local.webContents.on('render-process-gone',()=>{if(e.win===local)close(e)});
    local.on('move',()=>{
      if(disposed||e.win!==local||e.moveTimer)return;
      e.moveTimer=setTimeout(()=>remember(e),60);
    });
    const flushMove=()=>{if(e.win===local&&e.moveTimer)remember(e)};
    // On macOS 'moved' aliases 'move', so use the timer there.
    if(platform==='win32')local.on('moved',flushMove);
    local.on('close',flushMove);
    local.on('closed',()=>{
      if(e.win!==local)return;
      cancelMove(e);
      e.win=null;e.wanted=false;e.loaded=false;e.ready=null;e.lastFrame=null;
      schedule();notify();
    });
    e.ready=local.loadFile(html).then(()=>{
      if(e.win!==local||local.isDestroyed())return;
      e.loaded=true;paint(e);
      if(!smoke)local.showInactive();
      notify();
    }).catch(error=>{
      if(e.win!==local)return;
      close(e);throw error;
    });
    return e.ready;
  }
  // Start at most one independent renderer at a time. Waiting for the
  // preceding load (plus one short gap) avoids simultaneous Chromium boots.
  // A later sync reuses the queued job; closing or changing workspace cancels it.
  function stagger(e) {
    if(!e.id || smoke)return display(e);
    if(e.queued)return e.queued;
    const owner=ctx, prior=launchTail;
    const eligible=()=>!disposed && owner===ctx && e.wanted && e.queued===job;
    const job=Promise.resolve(prior).then(async()=>{
      if(!eligible())return;
      if(prior)await new Promise(done=>setTimeout(done,100));
      if(eligible()&&!open(e))await display(e);
    });
    e.queued=job;
    const finish=()=>{
      if(e.queued===job)e.queued=null;
      if(launchTail===tail)launchTail=null;
    };
    const tail=job.then(finish,finish);
    launchTail=tail;
    return job;
  }
  function intent(event,action) {
    const e=[...ctx.entries.values()].find(r=>isTrusted(event,r.win,url));
    if(!e||e===ctx.capsule&&!['close','restore'].includes(action))return;
    switch(action){
      case 'restore':showMain();break;
      case 'settings':showMain();openSettings?.();break;
      case 'close':close(e);break;
      case 'size':e.pos.size=(e.pos.size+1)%3;align(e);schedule();paint(e);break;
      case 'pin':e.pos.pinned=!e.pos.pinned;e.win.setAlwaysOnTop(e.pos.pinned);schedule();paint(e);break;
    }
  }
  ipcMain.on('widget:intent',intent);
  const displayEvents=['display-added','display-removed','display-metrics-changed'];
  for(const event of displayEvents)screen.on(event,alignAll);
  function filteredTotal(arg){
    const items=selected();
    // The main window has time-aligned history buckets. Do not substitute
    // another subset's series when the user's selection is changing.
    const ids=unique(arg.ids);
    const match=arg.mode==='site'||(ids.length===ctx.ids.length&&ids.every(id=>ctx.ids.includes(id)));
    if(arg.combined?.total===items.length&&match)return widgetData('overview',arg.combined);
    const online=items.filter(t=>t.online===1&&t.total===1);
    const sum=k=>online.length&&online.every(t=>finite(t[k]))?online.reduce((v,t)=>v+t[k],0):null;
    const dto={codes:ctx.snapshot.codes,limits:ctx.snapshot.limits,total:items.length,online:online.length,minutes:ctx.snapshot.minutes};
    if(online.length&&online.every(t=>t.at))dto.at=Math.min(...online.map(t=>t.at));
    for(const k of ['users','need','available','today','rpm','tpm'])dto[k]=sum(k);
    if(dto.today!=null)for(const t of online)if(t.cachedBillAt)
      dto.cachedBillAt=Math.min(dto.cachedBillAt??t.cachedBillAt,t.cachedBillAt);
    const sources=online.filter(t=>t.errorSource!==false);
    dto.errorOnline=sources.length;
    dto.coverage=slotsFor(dto.codes).map((slot,i)=>{
      const key='e'+slot;
      const valid=sources.filter(t=>t.minutes===dto.minutes&&t.codes[i]===dto.codes[i]&&t.coverage[i]===1&&t[key]!==null);
      dto[key]=valid.length&&valid.length===sources.length ? valid.reduce((n,t)=>n+t[key],0) : null;
      return valid.length;
    });
    if(online.length===1&&online[0].minutes===dto.minutes)dto.points=online[0].points;
    return widgetData('overview',dto);
  }
  function refresh(arg) {
    const next=arg.preview===true?demo:live;
    if(ctx!==next){
      for(const e of ctx.entries.values())release(e);
      ctx=next;
    }
    const sites=new Map();
    for(const item of arg.sites){
      if(validId(item?.id))sites.set(item.id,widgetData('site',item));
    }
    ctx.sites=sites;
    ctx.snapshot=widgetData('overview',arg.snapshot);
    if(ctx.ids.length){
      const remain=ctx.ids.filter(id=>sites.has(id));
      if(remain.length!==ctx.ids.length){
        ctx.ids=remain;schedule();
        if(!remain.length)close(ctx.group);
      }
    }
    for(const e of separate())if(!sites.has(e.id)&&e.wanted)close(e);
  }
  async function invoke(arg) {
    if(disposed||arg?.action==='status')return status();
    const ids=unique(arg?.ids);
    if(arg?.action==='close'){
      if(arg.mode==='site'){for(const id of ids)close(ctx.entries.get(id))}
      else close(ctx.group);
      return status();
    }
    const island=mac&&arg?.action==='capsule'&&typeof arg.enabled==='boolean';
    if((!island&&!['open','sync'].includes(arg?.action))||!Array.isArray(arg.sites)||
        (arg.action==='open'&&!modes.includes(arg.mode)))throw Error('Invalid widget action');
    refresh(arg);
    if(island){
      if(arg.enabled)ctx.capsule.wanted=true;
      else close(ctx.capsule);
      schedule();
    }
    if(arg.action==='open'){
      if((arg.ids!=null&&(!Array.isArray(arg.ids)||!arg.ids.every(validId)))||
        ids.some(id=>!ctx.sites.has(id)))throw Error('请重新选择已启用的站点');
      if(arg.mode==='site'){
        if(!ids.length)throw Error('请选择站点');
        const wanted=separate().filter(e=>e.wanted).map(e=>e.id);
        if(new Set([...wanted,...ids]).size>maxDetached)throw Error('同时最多打开 24 个独立挂件');
        for(const id of ids){
          if(!ctx.entries.has(id))ctx.entries.set(id,entry(id));
          ctx.entries.get(id).wanted=true;
        }
      }else{
        ctx.ids=ids;ctx.group.wanted=true;
        ctx.group.pos.mode=arg.mode;
      }
      schedule();
    }
    ctx.combined=ctx.ids.length?filteredTotal(arg):null;
    const pending=[];
    let count=0;
    for(const e of ctx.entries.values())if(e.wanted){
      if(e.id&&++count>maxDetached){close(e);continue}
      if(open(e)){
        paint(e);
        // Re-show a deliberately selected existing window without stealing focus.
        if(!smoke&&arg.action==='open'&&(arg.mode==='site'?ids.includes(e.id):e===ctx.group)){
          if(!e.win.isVisible())e.win.showInactive();
          e.win.moveTop?.();
        }
      }
      else pending.push(stagger(e));
    }
    if(pending.length)await Promise.all(pending);
    notify();return status();
  }
  async function toggle(){
    if(disposed)return;
    if(open(ctx.group)||ctx.group.wanted)close(ctx.group);
    else if(requestFrame){
      // The dashboard may have stopped building widget frames when hidden.
      // Never show an obsolete frame (in particular a previously visible cost).
      ctx.group.wanted=true;
      requestFrame();
    }else await display(ctx.group);
  }
  function dispose(){
    if(disposed)return;
    disposed=true;clearTimeout(timer);
    for(const e of ctx.entries.values())release(e);
    persist();
    ipcMain.removeListener('widget:intent',intent);
    for(const event of displayEvents)screen.removeListener(event,alignAll);
  }
  async function check(){
    if(!smoke)return false;
    const row={id:'demo0',name:'示例站',users:1234,online:1,total:1,rpm:2134,tpm:42300000,
      available:87,need:62,e429:8,e529:1,today:235.8,points:[3,7,4,8,9],at:Date.now()};
    try{
      for(const mode of modes){
        await invoke({action:'open',mode,sites:[row],snapshot:row,ids:mode==='site'?[row.id]:[]});
        const w=ctx.entries.get(mode==='site'?row.id:'').win;
        const valid=await w.webContents.executeJavaScript(
          '(async()=>{for(let i=0;i<50;i++){if(document.body.dataset.mode==="'+mode+'"&&document.body.innerText.includes("1,234"))return true;await new Promise(r=>setTimeout(r,30))}return false})()');
        if(!valid)return false;
      }
      if(mac){
        await invoke({action:'capsule',enabled:true,sites:[row],snapshot:row});
        const ok=await ctx.capsule.win.webContents.executeJavaScript(
          '(async()=>{for(let i=0;i<50;i++){if(document.body.dataset.mode==="capsule"&&document.body.innerText.includes("1,234")&&document.querySelector("#restore svg"))return true;await new Promise(r=>setTimeout(r,30))}return false})()');
        if(!ok)return false;
      }
      return status().open&&status().detached.length===1;
    }finally{for(const e of ctx.entries.values())close(e)}
  }
  // Main process only. Keep group selection until refresh handles the last selected site.
  function forgetPosition(id){
    if(disposed||smoke||!validId(id))return;
    const e=live.entries.get(id);
    if(!e)return;
    e.wanted=false;
    release(e);
    live.entries.delete(id);
    persist();
    if(ctx===live)notify();
  }
  return {invoke,toggle,dispose,check,status,forgetPosition};
}
module.exports={widgetData,layout,dimensions,bounds,createWidget};
