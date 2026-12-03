/*
 * input.js — Gestos sobre una superficie (GameEngine.input): arrastre, pellizco y rueda para cámara 2D, toque o clic,
 * doble toque, pulsación larga y pase del puntero. Unifica mouse, lápiz y pantalla táctil con Pointer Events.
 */
(function (E) {
  'use strict';
  const I = E.input = E.input || {};

  /**
   * Conecta los gestos de un elemento. h: {
   *   pan(dx, dy), zoom(factor, x, y), tap(x, y, ev, pointerType), doubleTap(x, y), longPress(x, y, ev),
   *   hover(x, y), leave()
   * } — todos opcionales; las coordenadas son relativas al elemento, en px CSS.
   * Devuelve una función que desconecta los oyentes.
   */
  I.gestures = function (el, h) {
    const pts = new Map(); let press0 = null, last = null, pinch0 = 0, moved = false, lpTimer = 0, lpFired = false, lastTap = 0;
    const local = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const reset = () => { pts.clear(); press0 = null; last = null; pinch0 = 0; clearTimeout(lpTimer); };
    const SLOP = () => (E.device && E.device.touch ? 9 : 5) * (E.device ? E.device.scale : 1);
    const on = (t, f, o) => { el.addEventListener(t, f, o); return () => el.removeEventListener(t, f, o); };
    const off = [
      on('wheel', (e) => { e.preventDefault(); const p = local(e); if (h.zoom) h.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, p[0], p[1]); }, { passive: false }),
      on('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        try { el.setPointerCapture(e.pointerId); } catch (x) { /* sin captura */ }
        const p = local(e); pts.set(e.pointerId, p);
        if (pts.size === 1) {
          press0 = p; last = p; moved = false; lpFired = false; clearTimeout(lpTimer);
          if (h.longPress) lpTimer = setTimeout(() => { if (!moved && pts.size === 1) { lpFired = true; h.longPress(p[0], p[1], e); } }, 520);
        }
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); clearTimeout(lpTimer); moved = true; }
      }),
      on('pointermove', (e) => {
        // Con mouse y sin botones apretados nunca se arrastra: se descarta un estado de arrastre perdido (por ejemplo,
        // un pointerup que cayó sobre un menú) para que el pase del puntero siga funcionando.
        if (e.pointerType === 'mouse' && e.buttons === 0 && pts.size) reset();
        const p = local(e);
        if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (pinch0 > 0 && h.zoom) { h.zoom(d / pinch0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch0 = d; }
          return;
        }
        if (pts.size === 1 && press0) {
          if (!moved && Math.hypot(p[0] - press0[0], p[1] - press0[1]) > SLOP()) { moved = true; clearTimeout(lpTimer); }
          if (moved && h.pan) { h.pan(p[0] - last[0], p[1] - last[1]); last = p; }
          return;
        }
        if (h.hover && e.pointerType !== 'touch') h.hover(p[0], p[1]);
      }),
      on('pointerup', (e) => {
        const single = pts.size === 1, p = local(e); pts.delete(e.pointerId); clearTimeout(lpTimer);
        if (single && !moved && press0 && !lpFired) {
          const now = performance.now();
          if (h.doubleTap && now - lastTap < 320) { lastTap = 0; h.doubleTap(p[0], p[1]); }
          else { lastTap = now; if (h.tap) h.tap(p[0], p[1], e, e.pointerType); }
        }
        if (!pts.size) reset();
      }),
      on('pointercancel', (e) => { pts.delete(e.pointerId); if (!pts.size) reset(); }),
      on('lostpointercapture', (e) => { if (pts.has(e.pointerId) && e.pointerType === 'mouse') reset(); }),
      on('pointerleave', (e) => { if (e.pointerType !== 'touch' && !pts.size && h.leave) h.leave(); }),
      on('contextmenu', (e) => { if (h.longPress) e.preventDefault(); }),
    ];
    return () => off.forEach(f => f());
  };
})(globalThis.GameEngine);
