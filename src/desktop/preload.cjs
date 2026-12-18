'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const ops = new Set(['copyAlert', 'notice', 'update', 'release', 'list', 'poll', 'alerts', 'test', 'save', 'remove', 'toggle', 'move', 'login', 'verify2fa', 'cancelLogin', 'logout', 'window']);
contextBridge.exposeInMainWorld('sub2', {
  platform: process.platform, comparing: process.argv.includes('--compare-local'),
  demo: process.argv.includes('--sub2-demo'),
  onNotice(cb) { if(typeof cb==='function') ipcRenderer.on('glass:open-feed',()=>cb()); },
  async invoke(op, payload = {}) {
    if (!ops.has(op)) throw new Error('操作不可用。');
    // Decode error text here so errors never acquire raw request data/stack traces.
    if (op === 'copyAlert') payload = { ref: payload?.ref, demo: payload?.demo };
    if (op === 'alerts') payload = { id: payload?.id };
    let reply;
    try { reply = await ipcRenderer.invoke('monitor:invoke', op, payload); }
    catch { throw new Error('桌面服务暂不可用。'); }
    if (!reply?.ok) throw new Error(reply?.error || '操作失败。');
    return reply.value;
  },
});
