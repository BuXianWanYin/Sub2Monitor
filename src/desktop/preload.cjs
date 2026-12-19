'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const ops = new Set(['widget', 'copyAlert', 'notice', 'update', 'release', 'list', 'poll', 'supplements', 'alerts', 'groups', 'setCostRule', 'test', 'save', 'remove', 'toggle', 'move', 'login', 'verify2fa', 'cancelLogin', 'logout', 'window']);
contextBridge.exposeInMainWorld('sub2', {
  platform: process.platform, comparing: process.argv.includes('--compare-local'),
  demo: process.argv.includes('--sub2-demo'),
  onDashboardVisible(cb) { if(typeof cb==='function') ipcRenderer.on('dashboard:visible',(_event, visible)=>cb(visible===true)); },
  onWidgetFrameRequest(cb) { if(typeof cb==='function') ipcRenderer.on('widget:request-frame',()=>cb()); },
  onWidgetSettings(cb) { if(typeof cb==='function') ipcRenderer.on('widget:settings',()=>cb()); },
  onWidget(cb) { if(typeof cb==='function') ipcRenderer.on('widget:status',(_event, state)=>cb(state)); },
  onNotice(cb) { if(typeof cb==='function') ipcRenderer.on('glass:open-feed',()=>cb()); },
  async invoke(op, payload = {}) {
    if (!ops.has(op)) throw new Error('操作不可用。');
    // Decode error text here so errors never acquire raw request data/stack traces.
    if (op === 'groups') payload = { id: payload?.id };
    if (op === 'copyAlert') payload = { ref: payload?.ref, demo: payload?.demo };
    if (op === 'supplements') payload={id:payload?.id,supplementId:payload?.supplementId};
    if (op === 'alerts') payload = { id: payload?.id, selectedCodes: Array.isArray(payload?.selectedCodes)?payload.selectedCodes.slice(0,12):undefined };
    let reply;
    try { reply = await ipcRenderer.invoke('monitor:invoke', op, payload); }
    catch { throw new Error('桌面服务暂不可用。'); }
    if (!reply?.ok) throw new Error(reply?.error || '操作失败。');
    return reply.value;
  },
});
