// Touch, mouse, keyboard and gamepad, all reduced to: left, right, up, down, boost, pause, mute.
export function createInput(el, on) {
  let x0 = 0, y0 = 0, id = null, moved = false, lastTap = 0, lx = 0, ly = 0;
  const TH = () => Math.max(18, Math.min(innerWidth, innerHeight) * .045);
  el.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; moved = false; on('touch'); });
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return; const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < TH()) return;
    on(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    // re-arm from here: one long drag can chain several moves, but needs fresh travel for each
    x0 = e.clientX; y0 = e.clientY; if (moved) return; moved = true;
  });
  const end = (e) => {
    if (e.pointerId !== id) return; id = null; if (moved || e.type === 'pointercancel') return;
    const t = performance.now(); if (t - lastTap < 320 && Math.hypot(e.clientX - lx, e.clientY - ly) < 60) { on('boost'); lastTap = 0; } else lastTap = t; lx = e.clientX; ly = e.clientY;
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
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
