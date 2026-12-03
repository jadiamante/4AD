/*
 * device.js — Adaptación al dispositivo (GameEngine.device): clasifica la pantalla en celular, tablet, escritorio o TV,
 * detecta el tipo de entrada (toque, mouse o control remoto), fija la escala de la interfaz (tamaño base de la fuente
 * raíz, del que dependen todas las medidas en rem) y publica el resultado como atributos de <html>
 * (data-device, data-input, data-orient) para que las hojas de estilo se adapten.
 * Incluye navegación espacial con las flechas (para TV y teclado) y la tecla «Atrás» de los controles remotos.
 */
(function (E) {
  'use strict';
  const TV_UA = /SmartTV|SMART-TV|Tizen|Web0S|webOS.*TV|NetCast|HbbTV|BRAVIA|AFT[A-Z]|Android ?TV|GoogleTV|CrKey|Roku|AppleTV|PhilipsTV|VIDAA|Xbox|PlayStation|Nintendo/i;
  const KINDS = ['phone', 'tablet', 'desktop', 'tv'];
  const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;

  const D = E.device = {
    kind: 'desktop', input: 'mouse', orient: 'landscape', scale: 1, remote: false, touch: false, listeners: [],
    /** Fuerza un tipo de dispositivo ('auto' vuelve a la detección); se recuerda en el navegador. */
    override(kind) {
      try { if (kind && kind !== 'auto' && KINDS.includes(kind)) localStorage.setItem('ge.device', kind); else localStorage.removeItem('ge.device'); } catch (e) { /* sin almacenamiento */ }
      D.update(true);
    },
    forced() {
      try { const q = new URLSearchParams(location.search).get('device'); if (q && KINDS.includes(q)) return q; } catch (e) { /* sin URL */ }
      try { const s = localStorage.getItem('ge.device'); if (s && KINDS.includes(s)) return s; } catch (e) { /* sin almacenamiento */ }
      return null;
    },
    detect() {
      const w = window.innerWidth, h = window.innerHeight, short = Math.min(w, h), ua = navigator.userAgent || '';
      const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window, coarse = mq('(pointer: coarse)'), fine = mq('(any-pointer: fine)');
      let kind = D.forced();
      if (!kind) {
        if (TV_UA.test(ua)) kind = 'tv';
        else if (touch && coarse && !fine) kind = short < 600 ? 'phone' : 'tablet';
        else if (touch && coarse && short < 600) kind = 'phone';
        else kind = 'desktop';
      }
      const input = kind === 'tv' ? 'remote' : (kind === 'phone' || kind === 'tablet') ? 'touch' : 'mouse';
      // Escala de la interfaz: en TV se agranda con la altura de la pantalla para leerse a distancia; en monitores muy
      // grandes con mouse crece un poco; en celulares angostos se reduce levemente para que entren los paneles.
      let scale = 1;
      if (kind === 'tv') scale = Math.max(1, Math.min(2.4, h / 720));
      else if (kind === 'tablet') scale = 1.04;
      else if (kind === 'phone') scale = w < 360 ? .92 : 1;
      else if (w >= 2200 && h >= 1200) scale = Math.min(1.35, w / 1900);
      return { kind, input, scale, touch, orient: w >= h ? 'landscape' : 'portrait' };
    },
    update(force) {
      const d = D.detect(), changed = d.kind !== D.kind || d.input !== D.input || d.orient !== D.orient || Math.abs(d.scale - D.scale) > .01;
      Object.assign(D, d); D.remote = d.input === 'remote';
      const r = document.documentElement; r.dataset.device = d.kind; r.dataset.input = d.input; r.dataset.orient = d.orient;
      r.style.fontSize = (16 * d.scale).toFixed(2) + 'px';
      r.classList.toggle('ge-reduced-motion', mq('(prefers-reduced-motion: reduce)'));
      if (changed || force) for (const f of D.listeners) try { f(D); } catch (e) { /* un oyente no frena a los demás */ }
    },
    /** Avisa cuando cambia el tipo de dispositivo, la orientación o la escala. */
    onChange(f) { D.listeners.push(f); },
    /** Ancho de un elemento expresado en px de diseño (sin la escala de la interfaz), para elegir distribuciones. */
    designWidth(px) { return px / D.scale; },
    designHeight(px) { return px / D.scale; },
    rem(n) { return n * 16 * D.scale; },
  };

  // ------------------------------------------------------------------ navegación espacial (flechas)
  const FOCUSABLE = 'button:not([disabled]), [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';
  const visible = (n) => { if (!n.isConnected || n.offsetParent === null) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  /** Ámbito activo: el menú emergente, la ventana modal de arriba o la página. */
  D.scope = () => document.querySelector('.popup') || ((E.ui && E.ui.topModal && E.ui.topModal()) ? E.ui.topModal().box : null) || document.getElementById('app') || document.body;
  D.focusables = (scope) => [...(scope || D.scope()).querySelectorAll(FOCUSABLE)].filter(visible);
  /** Mueve el foco al elemento más cercano en la dirección indicada ('up', 'down', 'left', 'right'). */
  D.navigate = function (dir) {
    const list = D.focusables(); if (!list.length) return false;
    const cur = document.activeElement;
    if (!cur || !list.includes(cur)) { const p = list.find(n => n.classList.contains('primary')) || list[0]; p.focus(); p.scrollIntoView({ block: 'nearest' }); return true; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = Infinity;
    for (const n of list) {
      if (n === cur) continue;
      const b = n.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, dx = bx - ax, dy = by - ay;
      let main, off;
      if (dir === 'down') { if (b.top < a.bottom - 4 && dy <= 4) continue; main = Math.max(0, b.top - a.bottom); off = Math.abs(dx); }
      else if (dir === 'up') { if (b.bottom > a.top + 4 && dy >= -4) continue; main = Math.max(0, a.top - b.bottom); off = Math.abs(dx); }
      else if (dir === 'right') { if (b.left < a.right - 4 && dx <= 4) continue; main = Math.max(0, b.left - a.right); off = Math.abs(dy); }
      else { if (b.right > a.left + 4 && dx >= -4) continue; main = Math.max(0, a.left - b.right); off = Math.abs(dy); }
      const s = main + off * 2.2; if (s < bs) { bs = s; best = n; }
    }
    if (!best) return false;
    best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  };
  /** Función que se ejecuta con la tecla «Atrás» cuando no hay ventana ni menú abiertos (la define el juego). */
  D.onBack = null;
  const BACK = new Set(['GoBack', 'BrowserBack', 'XF86Back']);
  const isBack = (e) => BACK.has(e.key) || e.keyCode === 10009 || e.keyCode === 461 || (e.key === 'Backspace' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || ''));
  function keys(e) {
    if (e.defaultPrevented) return;
    const tag = (e.target && e.target.tagName) || '';
    if (isBack(e)) {
      e.preventDefault();
      if (E.ui && E.ui.popupOpen && E.ui.popupOpen()) { E.ui.closePopup(); return; }
      const m = E.ui && E.ui.topModal && E.ui.topModal(); if (m) { if (!m.opts.noEsc) m.close(); return; }
      if (D.onBack) D.onBack();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' })[e.key]; if (!dir) return;
    // En un campo de texto las flechas laterales mueven el cursor; arriba y abajo salen del campo (control remoto).
    if (/^(TEXTAREA|SELECT)$/.test(tag)) return;
    if (tag === 'INPUT' && !/^(radio|checkbox|button)$/.test(e.target.type) && (dir === 'left' || dir === 'right' || e.target.type === 'number')) return;
    if (e.target && e.target.dataset && e.target.dataset.arrows === 'own') return;   // el elemento usa las flechas (p. ej., un tablero)
    if (D.navigate(dir)) e.preventDefault();
  }

  if (typeof window !== 'undefined') {
    let t = 0; const later = () => { clearTimeout(t); t = setTimeout(() => D.update(false), 120); };
    window.addEventListener('resize', later); window.addEventListener('orientationchange', later);
    window.addEventListener('keydown', keys);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => D.update(true)); else D.update(true);
  }
})(globalThis.GameEngine);
