'use strict';

// Main-window gestures only. The untrusted renderer never receives a position API.
function createPanelDrag(win, screen) {
  let origin = null;
  return (action, x, y) => {
    if (action === 'cancel' || win.isDestroyed() || !win.isVisible() ||
        win.isMinimized() || win.isMaximized() || win.isFullScreen()) {
      origin = null;
      return;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x), Math.abs(y)) > 100000) return;
    if (action === 'down') {
      const box = win.getBounds();
      origin = x >= box.x - 2 && x < box.x + box.width + 2 &&
        y >= box.y - 2 && y < box.y + box.height + 2 ? {x,y,box} : null;
      return;
    }
    if (!origin || (action !== 'move' && action !== 'up')) return;
    const start = origin;
    if (action === 'up') origin = null;
    if (!start.moved && Math.hypot(x-start.x,y-start.y) < 4) return;
    start.moved = true;
    // Both screen coordinates and BrowserWindow bounds are in DIP. Keep a
    // reachable strip of the title bar, including on negative-X monitors.
    const area = screen.getDisplayNearestPoint({x:Math.round(x),y:Math.round(y)}).workArea;
    const left = Math.max(area.x-start.box.width+96,
      Math.min(area.x+area.width-96, Math.round(start.box.x+x-start.x)));
    const top = Math.max(area.y,Math.min(area.y+area.height-42,Math.round(start.box.y+y-start.y)));
    if (left === start.left && top === start.top) return;
    win.setPosition(left, top, false);
    start.left = left;
    start.top = top;
  };
}
module.exports = {createPanelDrag};
