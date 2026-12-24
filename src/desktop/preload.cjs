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

// The original title bar stays native. Determine gaps at pointer-down, not
// from a stale Chromium drag rectangle after a board scroll or filter change.
if (process.platform === 'win32') {
  let gesture = null;
  const send = (action, event) =>
    ipcRenderer.send('panel:drag', action, event?.screenX, event?.screenY);
  const cancel = () => {
    if (!gesture) return;
    cancelAnimationFrame(gesture.frame);
    gesture = null;
    send('cancel');
  };
  window.addEventListener('blur', cancel);
  document.addEventListener('pointerdown', e => {
    if (!e.isTrusted || e.button !== 0 || !e.isPrimary || e.pointerType !== 'mouse' ||
        e.defaultPrevented || document.querySelector('dialog[open],.glass-select-menu')) return;
    const target = e.target;
    if (!(target instanceof Element) || target.closest(
        'button,a,input,textarea,select,label,[role=button],[role=switch],[title],#title,#alerts,#feedGrip,.plot,.pr-plot'
    )) return;
    const cards = document.getElementById('cards');
    if (target === cards) {
      const r = cards.getBoundingClientRect();
      if (e.clientX-r.left >= cards.clientWidth || e.clientY-r.top >= cards.clientHeight) return;
    } else if (!target.closest('#summary,#strip,footer,#app>header') && target.id !== 'app') return;
    cancel();
    target.setPointerCapture(e.pointerId);
    gesture = {id:e.pointerId,frame:0};
    send('down',e);
  });
  document.addEventListener('pointermove', e => {
    if (!gesture || !e.isTrusted || e.pointerId !== gesture.id) return;
    if (!(e.buttons & 1)) return cancel();
    gesture.event = e;
    if (!gesture.frame) gesture.frame = requestAnimationFrame(() => {
      if (!gesture) return;
      gesture.frame = 0;
      send('move',gesture.event);
    });
  });
  document.addEventListener('pointerup', e => {
    if (!gesture || !e.isTrusted || e.pointerId !== gesture.id) return;
    cancelAnimationFrame(gesture.frame);
    gesture = null;
    send('up',e);
  });
  for (const type of ['lostpointercapture','pointercancel']) {
    document.addEventListener(type, e => {
      if (gesture && gesture.id === e.pointerId) cancel();
    });
  }
}
