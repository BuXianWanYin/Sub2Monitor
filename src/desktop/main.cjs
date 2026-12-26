'use strict';

const { app, clipboard, BrowserWindow, Menu, Tray, shell, ipcMain, nativeImage, safeStorage, screen, session } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { readOnlyRequest, authRequest, rendererResult, makeVault, makeSessions, isTrusted } = require('./platform.cjs');

const { newToast, createIndex } = require('./glass.cjs');
const { createUpdater } = require('./updates.cjs');
const { createWidget } = require('./widget.cjs');
const { createMainLayout } = require('./main-layout.cjs');
const demo = process.argv.includes('--demo');
const smoke = process.argv.includes('--smoke-test');
const comparing = process.argv.includes('--compare-local') && !demo && !smoke && !app.isPackaged;
const record = comparing ? require('./comparison.cjs').recorder(path.join(__dirname,'../../artifacts')) : null;
const mac = process.platform === 'darwin';
const windows = process.platform === 'win32';
// Portable NSIS may extract to a Windows 8.3 TEMP alias. Chromium expands
// that alias for file URLs. Use the same canonical root for navigation, the
// exact IPC frame check and the resource allowlist; do not widen the allowlist.
const canonicalRoot = windows && app.isPackaged
  ? path.join(require('original-fs').realpathSync.native(process.resourcesPath), 'app.asar')
  : path.resolve(__dirname, '../..');
const dist = path.join(canonicalRoot, 'dist');
const indexFile = path.join(dist, 'index.html');
const indexUrl = pathToFileURL(indexFile).href;
const iconFile = path.join(dist, 'icon.png');
const partition = smoke || demo ? 'sub2monitor-local' : 'persist:sub2monitor-dashboard';
let toast, widget, mainLayout;
const noticeIndex = createIndex();
const copies = require('./account-copy.cjs').accountCopies(clipboard);
const updater = createUpdater(app.getVersion(),globalThis.fetch,url=>shell.openExternal(url));
const channel = 'monitor:invoke';
const wire = require('../core/frame-delta.mjs').desktopFrames();
const operations = new Set(['list', 'poll', 'supplements', 'alerts', 'groups', 'setCostRule', 'test', 'save', 'remove', 'toggle', 'move', 'login', 'verify2fa', 'cancelLogin', 'logout']);
let win, tray;
let quitting = false;
let smokeDone = false;
let timeout;
let ephemeral;
let service;
let ServiceError;

app.disableHardwareAcceleration();
app.enableSandbox();
app.setName('Sub2Monitor');
if (windows) app.setAppUserModelId('app.sub2monitor.desktop');
if (demo || smoke) {
  ephemeral = fs.mkdtempSync(path.join(os.tmpdir(), 'sub2monitor-local-'));
  app.setPath('userData', ephemeral);
  app.setPath('sessionData', ephemeral);
  app.commandLine.appendSwitch('disable-background-networking');
} else {
  const dir = path.join(app.getPath('appData'), 'Sub2Monitor');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  app.setPath('userData', dir);
}

function show() {
  if (!win || win.isDestroyed() || smoke) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function end() {
  quitting = true;
  app.quit();
}

function control(action) {
  switch (action) {
    case 'pin': win.setAlwaysOnTop(!win.isAlwaysOnTop()); break;
    case 'minimize': if (windows || !tray) win.minimize(); else win.hide(); break;
    case 'close': if (tray) win.hide(); else setImmediate(end); break;
    case 'quit': setImmediate(end); break;
    case 'isPinned': break;
    case 'hasTray': return !!tray;
    case 'wide': return mainLayout.toggle();
    case 'isWide': return mainLayout.isWide();
    default: throw new Error('Unknown window action');
  }
  return win.isAlwaysOnTop();
}

function createTray() {
  const icon = nativeImage.createFromPath(iconFile);
  if (icon.isEmpty()) return;
  tray = new Tray(icon.resize({ width: mac ? 18 : 20, height: mac ? 18 : 20 }));
  tray.setToolTip(demo ? 'Sub2Monitor · 演示' : 'Sub2Monitor');
  tray.on('click', show);
  tray.on('double-click', show);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开监控', click: show },
    { label: '显示 / 隐藏桌面挂件', click: () => { widget.toggle().catch(show); } },
    { type: 'separator' },
    { label: '退出', click: end },
  ]));
}

async function createBridge() {
  // Never initialize the real vault in demo/smoke mode.
  if (!demo) {
    const core = await import('../core/service.mjs');
    ServiceError = core.ServiceError;
    const platform = smoke ? {
      load: async () => null,
      save: async () => { throw new Error('Offline'); },
      request: async () => { throw new Error('Offline'); },
      authRequest: async () => { throw new Error('Offline'); },
      sessions: {
        get: async () => null,
        set: async () => { throw new Error('Offline'); },
        remove: async () => {},
      },
    } : {
      ...makeVault(app.getPath('userData'), safeStorage),
      sessions: makeSessions(app.getPath('userData'), safeStorage),
      request: readOnlyRequest(),
      authRequest: authRequest(),
    };
    service = core.createService(platform);
  }
  ipcMain.handle(channel, async (event, op, payload) => {
    if (!isTrusted(event, win, indexUrl)) return { ok: false };
    try {
      if (op === 'widget') return {ok:true, value:smoke ? widget.status() : await widget.invoke(payload)};
      if (op === 'window') return { ok: true, value: control(payload?.action) };
      if (op === 'copyAlert') {
        if (smoke) return {ok:true,value:false};
        if (typeof payload?.demo === 'string' && /^demo-[1-3]-[12]@example\.org$/.test(payload.demo)) {
          clipboard.writeText(payload.demo);
          return {ok:true,value:true};
        }
        return {ok:true,value:!demo && copies.write(payload?.ref)};
      }
      if (op === 'notice') {
        if (smoke || demo && !payload?.test) return { ok:true, value:false };
        const items = noticeIndex.resolve(payload);
        return {ok:true, value:await toast.notify(items)};
      }
      if ((op === 'update' || op === 'release') && !smoke) return {ok:true,value:await updater(op,payload)};
      if (demo || !operations.has(op)) return { ok: false, error: '当前模式不支持该操作。' };
      // A group list is not a roster. Never feed it to the notification,
      // clipboard, frame or diagnostics caches, all of which track sites.
      if (op === 'groups') {
        if (typeof payload?.id !== 'string') return { ok: false };
        const value = rendererResult(op, await service(op, { id: payload.id }));
        return { ok: true, value };
      }
      // Only an existing local site ID can be selected; credentials, origin,
      // pagination and range are fixed; status codes must be from our allowlist.
      if (op === 'alerts') {
        if (typeof payload?.id !== 'string') return { ok: false };
        const codes = require('../core/codes.mjs').codeList(payload.selectedCodes);
        payload = { id: payload.id };
        payload.selectedCodes = codes;
      }
      if(op==='supplements'){
        if(typeof payload?.id!=='string'||!Number.isSafeInteger(payload.supplementId)||payload.supplementId<=0)return {ok:false};
        payload = {id:payload.id,supplementId:payload.supplementId};
      }
      const value = rendererResult(op, await service(op, payload || {}));
      if(op==='supplements'&&!value)return {ok:true,value:wire(op,payload,null)};
      // Only a committed deletion is authoritative. A sync frame can omit paused sites.
      if (op === 'remove' && !value.some(s => s.id === payload.id)) widget.forgetPosition(payload.id);
      copies.observe(op==='supplements'?'poll':op,payload || {},value);
      noticeIndex.update(op==='supplements'?'poll':op,payload || {},value);
      if (['logout','remove','save','toggle'].includes(op)||value?.authFailed) toast.close();
      if (record && op !== 'alerts') {
        try { record(op, payload, value); } catch { /* Diagnostics never disrupt monitoring. */ }
      }
      return {ok:true,value:wire(op,payload,value)};
    } catch (e) {
      const message = ServiceError && e instanceof ServiceError ? e.message : '操作失败。请检查系统安全存储和站点设置。';
      return { ok: false, error: message };
    }
  });
}

function windowOptions() {
  const acrylic = windows && Number(os.release().split('.')[2]) >= 22621;
  return {
    ...mainLayout.options(),
    title: 'Sub2Monitor', frame: false, autoHideMenuBar: true, show: false,
    icon: iconFile, skipTaskbar: smoke, roundedCorners: true,
    backgroundColor: (mac || acrylic) ? '#00000000' : '#f0f1f7',
    ...(mac && { vibrancy: 'under-window', visualEffectState: 'active' }),
    ...(acrylic && { backgroundMaterial: 'acrylic' }),
    webPreferences: {
      preload: path.join(canonicalRoot, 'src', 'desktop', 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
      webSecurity: true, webviewTag: false, spellcheck: false, devTools: false,
      // Hiding to the tray must not stretch an active station's polling interval.
      partition, backgroundThrottling: false,
      additionalArguments: demo ? ['--sub2-demo'] : comparing ? ['--compare-local'] : [],
    },
  };
}

function restrictSession() {
  const ses = session.fromPartition(partition, { cache: false });
  ses.setPermissionRequestHandler((_wc, _permission, respond) => respond(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', event => event.preventDefault());
  const distUrl = pathToFileURL(dist + path.sep).href;
  ses.webRequest.onBeforeRequest((details, done) => {
    const local = details.url.startsWith(distUrl) || details.url.startsWith('data:image/');
    done({ cancel: !local });
  });
}

function finishSmoke(ok, state) {
  if (smokeDone) return;
  smokeDone = true;
  clearTimeout(timeout);
  const result = { ok, state, platform: process.platform, demo, isolated: true };
  let code = ok ? 0 : 1;
  try {
    const folder = path.resolve(process.env.PORTABLE_EXECUTABLE_DIR || process.cwd(), 'artifacts');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'desktop-smoke.json'), JSON.stringify(result, null, 2) + '\n');
  } catch { code = 1; }
  app.exit(code);
}

async function smokeWindow() {
  const check = `(async () => {
    for(let i=0;i<80;i++) {
      const root=document.querySelector('#app[data-ready="true"]');
      if(root && root.children.length && root.getBoundingClientRect().height>0 && window.sub2 &&
         typeof await window.sub2.invoke('window', {action:'isPinned'})==='boolean') {
        return true;
      }
      await new Promise(r=>setTimeout(r,120));
    }
    return false;
  })()`;
  const mainReady = await win.webContents.executeJavaScript(check);
  if(!mainReady){finishSmoke(false,'main-not-ready');return}
  if(!await widget.check()){finishSmoke(false,'widget-not-ready');return}
  const state=await toast.check();
  finishSmoke(state==='ready',state);
}

async function start() {
  if (smoke) timeout = setTimeout(() => finishSmoke(false, 'timeout'), 20000);
  if (!mac && !windows) throw new Error('Unsupported desktop');
  if (!mac) Menu.setApplicationMenu(null);
  toast = newToast({BrowserWindow, screen, ipcMain, clipboard, partition, dist, smoke, source:path.join(canonicalRoot,'src','desktop'),
    open(){show();if(win&&!win.isDestroyed())win.webContents.send('glass:open-feed')}});
  widget = createWidget({BrowserWindow, screen, ipcMain, partition, dist, smoke,
    source:path.join(canonicalRoot,'src','desktop'),folder:app.getPath('userData'),showMain:show,
    requestFrame(){
      if(!win||win.isDestroyed()||smoke)return;
      win.webContents.send('widget:request-frame');
    },
    dashboardBounds:()=>win&&!win.isDestroyed()&&win.isVisible()?win.getBounds():null,
    openSettings(){if(win&&!win.isDestroyed()&&!smoke)win.webContents.send('widget:settings')},
    changed(state) { if(win&&!win.isDestroyed()&&!smoke)win.webContents.send('widget:status',state); }});
  await createBridge();
  restrictSession();
  mainLayout = createMainLayout({screen, folder:app.getPath('userData'), disabled:demo || smoke});
  win = new BrowserWindow(windowOptions());
  mainLayout.attach(win);
  if (windows) {
    const drag = require('./panel-drag.cjs').createPanelDrag(win, screen);
    const onDrag = (event, action, x, y) => {
      if (isTrusted(event, win, indexUrl)) drag(action, x, y);
    };
    ipcMain.on('panel:drag', onDrag);
    for (const event of ['hide','minimize','blur','maximize']) win.on(event, () => drag('cancel'));
    win.once('closed', () => ipcMain.removeListener('panel:drag', onDrag));
  }
  // Tell the renderer to skip dashboard painting, never telemetry or notices.
  // document.hidden alone is unreliable with backgroundThrottling disabled.
  if (!smoke) {
    let lastVisible;
    const visibility = (value) => {
      if (quitting || win.isDestroyed() || value === lastVisible) return;
      lastVisible = value;
      win.webContents.send('dashboard:visible', value);
    };
    for (const event of ['hide','minimize']) win.on(event, () => visibility(false));
    for (const event of ['show','restore']) win.on(event, () => visibility(true));
    win.webContents.on('did-finish-load', () => {
      lastVisible = undefined;
      visibility(win.isVisible() && !win.isMinimized());
    });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('will-attach-webview', e => e.preventDefault());
  win.on('close', event => {
    if (quitting || !tray) return;
    event.preventDefault();
    win.hide();
  });
  if (!smoke) {
    try { createTray(); } catch { tray?.destroy(); tray = null; }
    win.once('ready-to-show', show);
  }
  await win.loadFile(indexFile);
  if (smoke) await smokeWindow();
}

if (!smoke && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', show);
  app.on('activate', show);
  app.on('before-quit', () => { quitting = true; widget?.dispose(); });
  app.on('window-all-closed', end);
  app.on('will-quit', () => {
    mainLayout?.dispose();
    widget?.dispose();
    toast?.dispose();
    tray?.destroy();
    ipcMain.removeHandler(channel);
  });
  app.on('quit', () => {
    // Delete only the unique sandbox created above, never a real profile.
    if (ephemeral && path.dirname(ephemeral) === path.resolve(os.tmpdir()) &&
        /^sub2monitor-local-[a-z0-9]+$/i.test(path.basename(ephemeral))) {
      try { fs.rmSync(ephemeral, { force: true, recursive: true }); } catch {}
    }
  });
  app.whenReady().then(start).catch(error => {
    if (smoke) finishSmoke(false, 'startup-failed:' + String(error.code || error.name).slice(0,48));
    else app.exit(1);
  });
}
