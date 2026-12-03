/*
 * ui.js — Kit de interfaz del motor (GameEngine.ui): aplicación de paletas (variables CSS y colores derivados de los
 * botones), creación de elementos, botones con atajo numérico, tarjetas, ventanas modales apiladas, menús emergentes,
 * etiquetas flotantes, avisos, exportar e importar archivos, caché de imágenes, retratos y caras de dado en SVG.
 * No conoce ningún juego: los colores, textos y contenidos los aporta quien lo usa.
 */
(function (E) {
  'use strict';
  const U = E.ui = E.ui || {};

  // ------------------------------------------------------------------ colores
  const hex = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
  const num = (c) => parseInt(String(c).slice(1, 7), 16);
  U.hex = (c) => typeof c === 'number' ? hex(c) : c;
  U.rgba = (c, a) => { const n = num(c); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
  /** Mezcla dos colores (t=0 → a, t=1 → b), igual que una interpolación lineal por canal. */
  U.mix = (a, b, t) => { const x = num(a), y = num(b); const ch = (s) => Math.round((x >> s & 255) + ((y >> s & 255) - (x >> s & 255)) * t); return hex((ch(16) << 16) | (ch(8) << 8) | ch(0)); };
  U.shade = (c, f) => { const n = num(c), k = (s) => Math.max(0, Math.min(255, Math.round((n >> s & 255) * f))); return hex((k(16) << 16) | (k(8) << 8) | k(0)); };

  /**
   * Colores de un botón: degradado vertical (arriba/abajo), su versión resaltada al pasar el puntero, el filo y el texto.
   * Botón relleno (principal o teñido): base aclarada arriba y oscurecida abajo. Botón neutro: superficie secundaria.
   */
  U.buttonColors = function (p, base, filled, fg) {
    if (filled) return { top: U.mix(base, '#FFFFFF', .12), bot: U.mix(base, '#000000', .10), topH: U.mix(base, '#FFFFFF', .22), botH: U.mix(base, '#000000', .06), edge: U.rgba(U.mix(base, '#000000', .35), .63), fg: fg || '#FFFFFF', shine: 'rgba(255,255,255,.22)' };
    if (p.dark) return { top: U.mix(p.surface2, '#FFFFFF', .05), bot: U.mix(p.surface2, '#000000', .10), topH: U.mix(p.surface2, '#FFFFFF', .10), botH: U.mix(p.surface2, '#000000', .05), edge: p.line, fg: p.text, shine: 'rgba(255,255,255,.086)' };
    return { top: U.mix(p.surface2, '#FFFFFF', .55), bot: U.mix(p.surface2, p.line, .12), topH: U.mix(p.surface2, '#FFFFFF', .75), botH: U.mix(p.surface2, p.line, .06), edge: p.line, fg: p.text, shine: 'rgba(255,255,255,.43)' };
  };
  const setBtnVars = (style, c) => { style.setProperty('--b-top', c.top); style.setProperty('--b-bot', c.bot); style.setProperty('--b-top-h', c.topH); style.setProperty('--b-bot-h', c.botH); style.setProperty('--b-edge', c.edge); style.setProperty('--b-fg', c.fg); style.setProperty('--b-shine', c.shine); };

  /**
   * Aplica una paleta: cada clave se publica como variable CSS (--bg, --surface2, --accent-text…), se calculan los colores
   * derivados de botones y tarjetas, y queda disponible en GameEngine.ui.th para el dibujo en lienzos.
   */
  U.th = { dark: true, bg: '#101010', bg2: '#181818', surface: '#202020', surface2: '#2A2A2A', text: '#EEEEEE', sub: '#999999', line: '#333333', accent: '#4A90E2', accentText: '#FFFFFF', good: '#2E9E5B', warn: '#E0A030', bad: '#D04040' };
  U.applyPalette = function (p) {
    U.th = p;
    if (typeof document === 'undefined') return;
    const r = document.documentElement, st = r.style;
    r.dataset.theme = p.dark ? 'dark' : 'light';
    for (const k of Object.keys(p)) if (typeof p[k] === 'string' && p[k][0] === '#') st.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), p[k]);
    const n = U.buttonColors(p, null, false), a = U.buttonColors(p, p.accent, true, p.accentText);
    for (const [pre, c] of [['btn', n], ['pri', a]]) for (const k of Object.keys(c)) st.setProperty('--' + pre + '-' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), c[k]);
    st.setProperty('--card-top', U.mix(p.surface, '#FFFFFF', p.dark ? .035 : 0));
    st.setProperty('--card-shine', p.dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.47)');
    st.setProperty('--shadow', p.dark ? 'rgba(0,0,0,.45)' : 'rgba(60,40,10,.16)');
    st.setProperty('--glow', U.rgba(p.accent, p.dark ? .10 : .086));
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = p.bg;
  };
  /** Tipografías que usan los lienzos (carteles, tablero). Quien usa el motor las reemplaza por las suyas. */
  U.fonts = { title: 'serif', body: 'sans-serif' };

  // ------------------------------------------------------------------ elementos
  /** el('div.clase#id', {atributos}, hijos...) */
  U.el = function (spec, attrs, ...kids) {
    const m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(spec) || [];
    const e = document.createElement(m[1] || 'div');
    (m[2] || '').replace(/([.#])([\w-]+)/g, (_, t, v) => { if (t === '.') e.classList.add(v); else e.id = v; });
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') { for (const sk of Object.keys(v)) { if (sk.startsWith('--')) e.style.setProperty(sk, v[sk]); else e.style[sk] = v[sk]; } }
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.substring(2), v);
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  };
  const el = U.el;
  U.txt = (s, cls) => el('div' + (cls ? '.' + cls.split(' ').join('.') : ''), { text: s });
  U.esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  U.clear = (n) => { if (n.replaceChildren) n.replaceChildren(); else while (n.firstChild) n.removeChild(n.firstChild); return n; };
  /**
   * Trabajo diferido al próximo cuadro, agrupado por clave: varias llamadas en el mismo ciclo se resuelven en una sola. Sirve
   * para lecturas de medidas (scrollHeight, offsetParent) que, hechas en medio de una reconstrucción, forzarían un cálculo de
   * diseño síncrono por cada una.
   */
  const frameJobs = new Map(); let frameRaf = 0;
  const runFrame = () => { frameRaf = 0; const jobs = [...frameJobs.values()]; frameJobs.clear(); for (const f of jobs) { try { f(); } catch (e) { console.error(e); E.errorLog.report(e, 'cuadro'); } } };
  U.nextFrame = (key, fn) => { frameJobs.set(key, fn); if (!frameRaf) frameRaf = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 16))(runFrame); };
  /** Ejecuta ya un trabajo pendiente (p. ej. antes de atender una tecla que depende de él). */
  U.flushFrame = (key) => { const f = frameJobs.get(key); if (f) { frameJobs.delete(key); f(); } };
  /** Lleva una lista desplazable al final en el próximo cuadro (una sola lectura de diseño aunque se agreguen muchas filas). */
  U.stickBottom = (node) => U.nextFrame(node, () => { node.scrollTop = node.scrollHeight; });
  U.card = (...kids) => el('div.card', ...kids);
  U.h = (lvl, s, cls) => el('h' + lvl + (cls ? '.' + cls : ''), { text: s });
  U.para = (msg) => { const d = el('div.para'); String(msg).split('\n').forEach((l, i) => { if (i) d.append(el('br')); d.append(l); }); return d; };

  /** Sonido de clic de los botones: lo activa quien usa el motor (GameEngine.audio). */
  U.clickSound = false;
  /**
   * Botón. opts: { primary, tint, disabled, small, title, cls, hover(on) }.
   * El botón principal usa el color de acento; con tint se pinta del color indicado y el texto va en blanco.
   */
  U.btn = function (label, onClick, opts) {
    opts = opts || {};
    const b = el('button.btn' + (opts.primary ? '.primary' : '') + (opts.small ? '.small' : '') + (opts.tint ? '.tinted' : '') + (opts.cls ? '.' + opts.cls.split(' ').join('.') : ''), { type: 'button', title: opts.title || null });
    b.append(el('span.lbl', { text: label }));
    if (opts.tint) setBtnVars(b.style, U.buttonColors(U.th, opts.tint, true, '#FFFFFF'));
    if (opts.disabled) b.disabled = true;
    b.addEventListener('click', (ev) => { if (b.disabled) return; ev.stopPropagation(); if (U.clickSound && E.audio) E.audio.play('CLICK'); if (onClick) onClick(ev); });
    if (opts.hover) { b.addEventListener('mouseenter', () => opts.hover(true)); b.addEventListener('mouseleave', () => opts.hover(false)); b.addEventListener('focus', () => opts.hover(true)); b.addEventListener('blur', () => opts.hover(false)); }
    return b;
  };
  /**
   * Numera hasta 9 botones habilitados y visibles para las teclas 1-9 (la tecla se dibuja a la izquierda). Se borran las
   * marcas de todo el contenedor y se numeran los botones de scope (por omisión, el contenedor entero).
   */
  U.keyedButtons = [];
  U.numberKeys = function (container, scope) { U.nextFrame('numberKeys', () => numberKeysNow(container, scope || container)); };
  /**
   * Numeración por zonas: cuando un contenedor tiene varias zonas que en conjunto superan los 9 botones (p. ej., una tarjeta
   * por personaje), las teclas 1-9 se asignan a la zona que tiene el foco y pasan a otra en cuanto el foco entra en ella
   * (flechas, Tab, clic o toque). La zona activa se recuerda por posición, así sobrevive a la reconstrucción del contenido.
   */
  U.keyScopes = function (container, selector) {
    let st = container.__keyScopes;
    if (!st) {
      st = container.__keyScopes = { selector, idx: 0 };
      container.addEventListener('focusin', (ev) => {
        const s = ev.target && ev.target.closest ? ev.target.closest(st.selector) : null; if (!s || !container.contains(s)) return;
        const i = [...container.querySelectorAll(st.selector)].indexOf(s);
        if (i >= 0 && i !== st.idx) { st.idx = i; U.numberKeys(container, s); }
      });
    }
    st.selector = selector;
    const all = [...container.querySelectorAll(selector)];
    if (!all.length) { U.numberKeys(container); return; }
    if (st.idx >= all.length) st.idx = 0;
    U.numberKeys(container, all[st.idx]);
  };
  /** Numeración pendiente aplicada en el acto: la llama el manejador de teclas antes de leer U.keyedButtons. */
  U.flushKeys = () => U.flushFrame('numberKeys');
  function numberKeysNow(container, scope) {
    if (!container.isConnected || !scope.isConnected) return;
    const list = [...scope.querySelectorAll('button.btn')].filter(b => !b.disabled && b.offsetParent !== null && !b.closest('.nokeys'));
    U.keyedButtons = list.slice(0, 9);
    container.querySelectorAll('.khint').forEach(k => { if (k.parentNode) k.parentNode.classList.remove('keyed'); k.remove(); });
    U.keyedButtons.forEach((b, i) => { b.classList.add('keyed'); b.prepend(el('span.khint', { text: String(i + 1) })); });
  }
  U.clearKeys = () => { frameJobs.delete('numberKeys'); U.keyedButtons = []; };

  // ------------------------------------------------------------------ ventanas modales (pila)
  U.modals = [];
  U.afterModal = null;
  /**
   * Abre una ventana modal. opts: { title, content (Node), buttons: [{label, primary, tint, onClick, close}], wide, full, cls,
   * onClose, noEsc, sticky, noClose, keys(ev) }. Devuelve { root, box, body, foot, close(), isClosed() }.
   * En celulares la ventana ocupa la pantalla completa (lo resuelve la hoja de estilos según el dispositivo).
   */
  U.modal = function (opts) {
    const back = el('div.modal-back' + (opts.cls ? '.' + opts.cls : ''));
    const box = el('div.modal' + (opts.wide ? '.wide' : '') + (opts.full ? '.full' : ''), { role: 'dialog', 'aria-modal': 'true' });
    const body = el('div.modal-body');
    if (opts.title) box.append(el('div.modal-head', el('h2', { text: opts.title }), opts.noClose ? null : el('button.x', { type: 'button', title: 'Cerrar (Esc)', 'aria-label': 'Cerrar', onclick: () => h.close(), text: '×' })));
    box.append(body);
    if (opts.content) body.append(opts.content);
    const foot = el('div.modal-foot');
    if (opts.buttons && opts.buttons.length) {
      for (const bd of opts.buttons) foot.append(U.btn(bd.label, () => { const keep = bd.onClick && bd.onClick(h) === false; if (bd.close !== false && !keep) h.close(); }, { primary: bd.primary, tint: bd.tint, disabled: bd.disabled }));
      box.append(foot);
    }
    back.append(box);
    let closed = false;
    const prevFocus = document.activeElement;
    const h = {
      root: back, box, body, foot, opts,
      close(result) {
        if (closed) return; closed = true; back.remove(); const i = U.modals.indexOf(h); if (i >= 0) U.modals.splice(i, 1);
        if (opts.onClose) opts.onClose(result); if (U.afterModal) U.afterModal();
        if (!U.modals.length && prevFocus && prevFocus.isConnected && E.device && E.device.remote) try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* sin foco */ }
      },
      isClosed: () => closed,
    };
    back.addEventListener('mousedown', (e) => { if (e.target === back && !opts.noEsc && !opts.sticky) h.close(); });
    document.body.append(back); U.modals.push(h);
    setTimeout(() => { const f = box.querySelector('[autofocus], input, select, textarea, .modal-foot .btn.primary, .btn'); if (f) f.focus({ preventScroll: true }); }, 30);
    return h;
  };
  U.topModal = () => U.modals[U.modals.length - 1] || null;
  U.alert = (title, msg, then) => U.modal({ title, content: msg instanceof Node ? msg : U.para(msg), buttons: [{ label: 'Aceptar', primary: true }], onClose: then });
  /** Pregunta con opciones; cb(índice elegido o -1 si se cerró). */
  U.choice = (title, msg, labels, cb, primary = 0) => {
    let r = -1;
    U.modal({ title, content: msg instanceof Node ? msg : U.para(msg), buttons: labels.map((l, i) => ({ label: l, primary: i === primary, onClick: () => { r = i; } })), onClose: () => cb(r) });
  };
  U.confirm = (title, msg, yes, no) => U.choice(title, msg, [yes || 'Sí', no || 'No'], (i) => i);
  U.ask = (title, msg, yes, no) => new Promise(res => U.choice(title, msg, [yes || 'Sí', no || 'Cancelar'], (i) => res(i === 0)));
  U.toast = (msg, kind, ms) => {
    let host = document.getElementById('ge-toasts'); if (!host) { host = el('div#ge-toasts'); document.body.append(host); }
    const t = el('div.toast' + (kind ? '.' + kind : ''), { text: msg, role: 'status' }); host.append(t);
    const life = ms || 3200; setTimeout(() => t.classList.add('out'), life); setTimeout(() => t.remove(), life + 600);
  };

  // ------------------------------------------------------------------ menú emergente
  /**
   * Menú emergente junto a un elemento o a la posición de un evento de puntero.
   * items: [{label, onClick, disabled, hover(on)} | {sep:1} | {header:'texto'}]
   */
  U.closePopup = () => {};
  U.popup = function (at, items, onClose) {
    U.closePopup();
    const m = el('div.popup', { role: 'menu' }); let alive = true;
    for (const it of items) {
      if (it.sep) { m.append(el('hr')); continue; }
      if (it.header) { m.append(el('div.pop-head', { text: it.header })); continue; }
      const b = el('button.pop-item', { type: 'button', role: 'menuitem', text: it.label, disabled: it.disabled || null });
      b.addEventListener('click', (e) => { e.stopPropagation(); U.closePopup(); if (it.onClick) it.onClick(); });
      if (it.hover) { b.addEventListener('mouseenter', () => it.hover(true)); b.addEventListener('focus', () => it.hover(true)); }
      m.append(b);
    }
    document.body.append(m);
    const r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at ? at.clientX : 0, bottom: at ? at.clientY : 0, top: at ? at.clientY : 0 };
    const x = Math.min(r.left, window.innerWidth - m.offsetWidth - 8), below = r.bottom + 2 + m.offsetHeight <= window.innerHeight;
    m.style.left = Math.max(8, x) + 'px'; m.style.top = (below ? r.bottom + 2 : Math.max(8, r.top - m.offsetHeight - 2)) + 'px';
    const close = (e) => { if (!alive || (e && m.contains(e.target))) return; U.closePopup(); };
    const keys = (e) => { if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); e.stopPropagation(); U.closePopup(); } };
    U.closePopup = () => { if (!alive) return; alive = false; m.remove(); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', keys, true); U.closePopup = () => {}; if (onClose) onClose(); };
    // Se registran en la vuelta siguiente para no capturar el mismo clic que abrió el menú; si el menú ya se cerró, no se registran.
    setTimeout(() => { if (!alive) return; document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', keys, true); }, 0);
    const f = m.querySelector('button:not([disabled])'); if (f) f.focus();
  };
  U.popupOpen = () => !!document.querySelector('.popup');

  // ------------------------------------------------------------------ etiqueta flotante
  /** Etiqueta de información dentro de un contenedor posicionado; se reacomoda para no salirse de sus bordes. */
  U.Tooltip = class Tooltip {
    constructor(host) { this.host = host; this.node = el('div.ge-tip', { role: 'tooltip' }); host.append(this.node); this.timer = 0; }
    show(text, x, y, ms) {
      const t = this.node; t.textContent = text; t.style.display = 'block'; clearTimeout(this.timer);
      const w = t.offsetWidth, h = t.offsetHeight, W = this.host.clientWidth, H = this.host.clientHeight;
      t.style.left = Math.max(4, Math.min(x + 14, W - w - 4)) + 'px'; t.style.top = (y + 16 + h > H - 4 ? Math.max(4, y - h - 10) : y + 16) + 'px';
      if (ms) this.timer = setTimeout(() => this.hide(), ms);
    }
    hide() { clearTimeout(this.timer); this.node.style.display = 'none'; }
    visible() { return this.node.style.display === 'block'; }
  };

  // ------------------------------------------------------------------ archivos (exportar / importar)
  U.download = (name, text, mime) => {
    const blob = text instanceof Blob ? text : new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: E.safeFileName(name, 'archivo.json'), rel: 'noopener' }); document.body.append(a); a.click();
    // Margen amplio antes de liberar el blob: algunos navegadores móviles inician la descarga con demora.
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
  };
  U.pickFile = (accept, binary) => new Promise((res, rej) => {
    const inp = el('input', { type: 'file', accept: accept || '' }); inp.style.display = 'none'; document.body.append(inp);
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) { res(null); return; }
      if (f.size > 64 * 1024 * 1024) { rej(new Error('archivo demasiado grande')); return; }
      const r = new FileReader(); r.onerror = () => rej(new Error('no se pudo leer el archivo'));
      r.onload = () => res({ name: f.name, data: r.result }); if (binary) r.readAsArrayBuffer(f); else r.readAsText(f, 'utf-8');
    });
    inp.click();
  });

  // ------------------------------------------------------------------ imágenes
  U.imgCache = new Map();
  U.image = (src) => { if (!src) return null; let im = U.imgCache.get(src); if (!im) { im = new Image(); im.src = src; U.imgCache.set(src, im); } return im; };
  /**
   * Retrato enmarcado: la imagen entra completa (contain) sobre fondo claro, con bordes redondeados y sombra.
   * Sin imagen, medallón con la inicial. size: lado en px, o {w, h}.
   */
  U.portrait = (src, initial, size) => {
    const w = size && typeof size === 'object' ? size.w : size, h = size && typeof size === 'object' ? size.h : size;
    const p = el('div.portrait', size ? { style: { width: w + 'px', height: h + 'px' } } : null);
    if (src) p.append(el('img', { src, alt: '', draggable: 'false' })); else p.append(el('span', { text: initial }));
    return p;
  };

  // ------------------------------------------------------------------ dados
  /** Cara de dado de seis caras en SVG (planillas). Fuera de 1-6 muestra el número. */
  U.dieSvg = (face, size, pip) => {
    // Se arma con createElementNS (sin innerHTML): ningún dato llega al DOM como marcado.
    const s = Math.max(8, Math.min(128, Math.round(+size || 24))), f = Math.trunc(+face) || 0, col = /^#[0-9a-f]{3,8}$/i.test(pip || '') ? pip : '#B3261E';
    const P = [[.5, .5], [.25, .25], [.75, .75], [.25, .75], [.75, .25], [.25, .5], [.75, .5]], map = [[], [0], [1, 2], [0, 1, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6]];
    const NS = 'http://www.w3.org/2000/svg', mk = (t, a) => { const n = document.createElementNS(NS, t); for (const k of Object.keys(a)) n.setAttribute(k, String(a[k])); return n; };
    const svg = mk('svg', { width: s, height: s, viewBox: '0 0 ' + s + ' ' + s });
    svg.append(mk('rect', { x: .5, y: .5, width: s - 1, height: s - 1, rx: s * .22, fill: '#fff', stroke: 'rgba(0,0,0,.3)' }));
    if (f >= 1 && f <= 6) for (const i of map[f]) svg.append(mk('circle', { cx: P[i][0] * s, cy: P[i][1] * s, r: s * .09, fill: col }));
    else { const t = mk('text', { x: '50%', y: '62%', 'text-anchor': 'middle', 'font-size': s * .5, fill: col, 'font-weight': 'bold' }); t.textContent = String(f); svg.append(t); }
    const span = el('span.die'); span.append(svg); return span;
  };

  // ------------------------------------------------------------------ texto y fechas
  /** Semilla de 64 bits a partir de un texto: número entero tal cual, String.hashCode() de Java si es texto, o aleatoria si está vacío. */
  U.seedFrom = (s) => {
    s = (s || '').trim();
    if (s === '') { const a = new Uint32Array(2); crypto.getRandomValues(a); return BigInt.asIntN(64, (BigInt(a[0]) << 32n) | BigInt(a[1])).toString(); }
    if (/^[+-]?\d+$/.test(s)) { const b = BigInt(s); if (b >= -(1n << 63n) && b < (1n << 63n)) return b.toString(); }
    let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return String(h);
  };
  U.when = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : (iso || ''); };
  U.stamp = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

  // ------------------------------------------------------------------ hojas de estilo
  /** Inserta (o reemplaza) una hoja de estilos identificada; el motor y el juego registran cada uno la suya. */
  U.addStyles = (id, css) => {
    if (typeof document === 'undefined') return;
    let st = document.getElementById(id); if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css;
  };
})(globalThis.GameEngine);
