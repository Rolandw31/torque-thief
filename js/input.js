// Touch, mouse, keyboard and gamepad, all reduced to: left, right, up, down, boost, pause, mute.
export function createInput(el, on) {
  // One touch makes one move. However far the finger travels, nothing more happens until it lifts and swipes again.
  // Touches are tracked separately, so a thumb resting on the screen never blocks the other one.
  const touches = new Map(), TH = () => Math.max(18, Math.min(innerWidth, innerHeight) * .045);
  let lastTap = 0, lx = 0, ly = 0, lastDir = '', lastAt = -1e9;
  const read = (t, e, lifted) => {
    if (t.used) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y, ax = Math.abs(dx), ay = Math.abs(dy), far = Math.max(ax, ay), th = TH();
    if (far < th) return;
    // a diagonal start is ambiguous: let it travel a little further before choosing, since there is no second guess
    if (!lifted && far < th * 2 && far < Math.min(ax, ay) * 1.3) return;
    t.used = true;
    const dir = ax > ay ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), now = e.timeStamp;
    // two fingers landing together, or a touch that breaks up mid-swipe, is still one swipe
    // (timed by the finger, not by when we got round to it: after a slow frame, two real swipes arrive back to back)
    if (dir === lastDir && now - lastAt < 110) return;
    lastDir = dir; lastAt = now; on(dir);
  };
  el.addEventListener('pointerdown', (e) => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, used: false }); on('touch'); });
  addEventListener('pointermove', (e) => { const t = touches.get(e.pointerId); if (t) read(t, e, false); });
  addEventListener('pointercancel', (e) => touches.delete(e.pointerId));
  addEventListener('pointerup', (e) => {
    const t = touches.get(e.pointerId); if (!t) return; touches.delete(e.pointerId);
    read(t, e, true); if (t.used) return; // a very fast flick may only show its distance on lift
    const now = e.timeStamp;
    if (now - lastTap < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 60) { on('boost'); lastTap = 0; } else lastTap = now;
    lx = e.clientX; ly = e.clientY;
  });
  const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'boost', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', Enter: 'enter' };
  addEventListener('keydown', (e) => {
    const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((k === 'enter' || k === 'boost') && e.target.closest?.('button')) return;
    if (k !== 'enter') e.preventDefault(); if (!e.repeat) on(k);
  });
  const prev = {};
  return { poll() { // gamepads
    let p; try { p = navigator.getGamepads?.()?.[0]; } catch { return; } if (!p) return; // blocked in some embeds
    const b = (i) => p.buttons[i]?.pressed, ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    const now = { left: b(14) || ax < -.6, right: b(15) || ax > .6, up: b(12) || b(0) || ay < -.6, down: b(13) || b(1) || ay > .6, boost: b(2) || b(7), pause: b(9) };
    for (const k in now) { if (now[k] && !prev[k]) on(k); prev[k] = now[k]; }
  } };
}
