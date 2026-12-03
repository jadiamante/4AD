/*
 * gfx.js — Gráficos 2D del motor (GameEngine.gfx): utilidades de lienzo, cartel animado a pantalla completa
 * (franja con rótulo, título, subtítulo e imágenes enfrentadas) y efectos de partículas para los carteles
 * (fuego, rayos, sueño, curación, bendición, poción, escudo, huida, furia, tajo, disparo, muerte, victoria,
 * tesoro, trampa, experiencia). El contenido de cada cartel lo arma el juego.
 */
(function (E) {
  'use strict';
  const U = E.ui, G = E.gfx = E.gfx || {}, el = U.el;

  /** Rectángulo de bordes redondeados como trazo del lienzo. */
  G.roundRect = function (g, x, y, w, h, r) { g.beginPath(); r = Math.max(0, Math.min(r, w / 2, h / 2)); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const rr = G.roundRect;
  /** Corta un texto en líneas que entran en el ancho dado con la fuente actual del lienzo. */
  G.wrapText = function (g, t, w) { const out = []; let cur = ''; for (const word of String(t).split(' ')) { const test = cur ? cur + ' ' + word : word; if (g.measureText(test).width > w && cur) { out.push(cur); cur = word; } else cur = test; } if (cur) out.push(cur); return out; };
  /** Prepara un lienzo para dibujar con nitidez según la densidad de píxeles; devuelve el contexto con la escala aplicada. */
  G.fit = function (canvas, W, H, maxDpr) {
    const dpr = Math.min(maxDpr || 2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return g;
  };

  // ------------------------------------------------------------------ efectos animados de los carteles (presets genéricos)
  const DUR = { fireball: 1.7, lightning: 1.5, sleep: 2.2, heal: 2.0, blessing: 2.0, potion: 2.0, protect: 1.7, escape: 1.4, rage: 1.5, slash: 1.0, ranged: 1.0, death: 1.9, victory: 2.2, treasure: 1.7, trap: 1.3, xp: 1.8 };
  const hr = (i, salt) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x); };
  const fio = (t, d) => Math.min(1, t / .25) * Math.min(1, Math.max(0, (d - t) / .45));
  const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function star(g, x, y, s, col, a) { g.save(); g.globalAlpha = a; g.fillStyle = col; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 === 0 ? s : s * .32, an = -Math.PI / 2 + i * Math.PI / 4; g.lineTo(x + r * Math.cos(an), y + r * Math.sin(an)); } g.closePath(); g.fill(); g.restore(); }
  function glow(g, x, y, r, col, a) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, U.rgba(col, a)); gr.addColorStop(1, U.rgba(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const BannerFx = {
    duration: (fx) => DUR[fx] || 0,
    has: (fx) => !!DUR[fx],
    /** Dibuja el efecto sobre la franja del cartel (y = arriba de la franja, bh = alto) en el instante t (s). */
    paint(g, fx, W, y, bh, t) {
      const d = DUR[fx]; if (!d || t > d + 0.3) return;
      const A = fio(t, d), cy = y + bh / 2;
      g.save();
      switch (fx) {
        case 'heal': case 'blessing': {
          const cols = fx === 'heal' ? ['#FFF3A8', '#FFFFFF', '#B6FFD0', '#8DF0C0'] : ['#FFE38A', '#FFFFFF', '#FFD45E'];
          if (fx === 'blessing') for (let i = 0; i < 7; i++) { const x = W * (.1 + .13 * i) + Math.sin(t * 2 + i) * 20; g.globalAlpha = A * .25; const gr = g.createLinearGradient(x, y - 40, x, y + bh); gr.addColorStop(0, '#FFF6C9'); gr.addColorStop(1, 'rgba(255,246,201,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 10, y - 40); g.lineTo(x + 10, y - 40); g.lineTo(x + 45, y + bh); g.lineTo(x - 45, y + bh); g.fill(); }
          for (let i = 0; i < 120; i++) { const x = hr(i, 1) * W, sp = .5 + hr(i, 2), yy = y - 20 + ((t * sp * 160 + hr(i, 3) * bh * 1.3) % (bh + 40)); star(g, x, yy, 2 + hr(i, 4) * 5, cols[i % cols.length], A * (.5 + .5 * Math.sin(t * 9 + i))); }
          glow(g, W / 2, cy, bh * .9, fx === 'heal' ? '#4BE39A' : '#FFD45E', .25 * A);
          break;
        }
        case 'potion': for (let i = 0; i < 70; i++) { const x = hr(i, 5) * W, r = 3 + hr(i, 6) * 9, yy = y + bh + 10 - ((t * (60 + hr(i, 7) * 120) + hr(i, 8) * bh) % (bh + 30)); g.globalAlpha = A * .7; g.strokeStyle = '#BFF5FF'; g.lineWidth = 2; g.beginPath(); g.arc(x + Math.sin(t * 4 + i) * 6, yy, r, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(160,240,255,.25)'; g.fill(); } break;
        case 'fireball': {
          const p = sm(t / .95), x = -60 + p * (W * .78), yy = cy + Math.sin(p * Math.PI) * -bh * .18;
          for (let i = 0; i < 26; i++) { const q = p - i * .018; if (q < 0) break; const tx = -60 + q * (W * .78), ty = cy + Math.sin(q * Math.PI) * -bh * .18; glow(g, tx, ty, 34 - i, i < 6 ? '#FFE29A' : '#FF7A1A', .5 * (1 - i / 26) * A); }
          if (t < .95) { glow(g, x, yy, 60, '#FF9C33', .9 * A); glow(g, x, yy, 26, '#FFF4C2', A); }
          else { const k = (t - .95) / .6; glow(g, W * .78 - 60, cy, 40 + k * 220, '#FF6A00', Math.max(0, 1 - k) * A); for (let i = 0; i < 40; i++) { const an = hr(i, 9) * Math.PI * 2, rr = k * (80 + hr(i, 10) * 200); star(g, W * .78 - 60 + Math.cos(an) * rr, cy + Math.sin(an) * rr * .6, 3, '#FFD27A', Math.max(0, 1 - k) * A); } }
          break;
        }
        case 'lightning': for (let k = 0; k < 3; k++) { const st = .1 + k * .4, lt = t - st; if (lt < 0 || lt > .3) continue; const a = (1 - lt / .3) * A; g.globalAlpha = a * .35; g.fillStyle = '#E8F0FF'; g.fillRect(0, y, W, bh); g.globalAlpha = a; g.strokeStyle = '#FFFFFF'; g.shadowColor = '#7FB2FF'; g.shadowBlur = 18; g.lineWidth = 4; let x = W * (.25 + .25 * k + (hr(k, 11) - .5) * .1), yy = y - 30; g.beginPath(); g.moveTo(x, yy); while (yy < y + bh + 20) { yy += 14 + hr(yy + k, 12) * 20; x += (hr(yy, 13 + k) - .5) * 60; g.lineTo(x, yy); } g.stroke(); g.shadowBlur = 0; } break;
        case 'sleep': { const p = Math.min(1, t / 1.2); const gr = g.createLinearGradient(p * W - 200, 0, p * W + 80, 0); gr.addColorStop(0, 'rgba(190,140,255,0)'); gr.addColorStop(.7, U.rgba('#C79BFF', .45 * A)); gr.addColorStop(1, 'rgba(190,140,255,0)'); g.fillStyle = gr; g.fillRect(0, y, W, bh); g.fillStyle = '#F1E4FF'; g.font = 'bold 28px Cinzel, serif'; for (let i = 0; i < 9; i++) { const zt = t - i * .18; if (zt < 0) continue; g.globalAlpha = A * Math.max(0, 1 - zt / 1.6); g.fillText(i % 2 ? 'z' : 'Z', W * (.15 + .09 * i), y + bh - zt * 90); } break; }
        case 'protect': for (let r = 0; r < 4; r++) { const k = (t * 1.4 - r * .22); if (k < 0 || k > 1.2) continue; g.globalAlpha = A * Math.max(0, 1 - k / 1.2); g.strokeStyle = '#8FE6FF'; g.lineWidth = 3; const R = 30 + k * bh * .9; g.beginPath(); for (let i = 0; i <= 6; i++) { const an = Math.PI / 3 * i + Math.PI / 6; g.lineTo(W * .5 + R * Math.cos(an), cy + R * Math.sin(an) * .8); } g.stroke(); } glow(g, W / 2, cy, bh * .6, '#8FE6FF', .25 * A); break;
        case 'escape': for (let i = 0; i < 30; i++) { const yy = y + hr(i, 14) * bh, len = 80 + hr(i, 15) * 200, x = ((t * (500 + hr(i, 16) * 400)) + hr(i, 17) * W) % (W + len) - len; g.globalAlpha = A * .5; g.strokeStyle = '#E6EEF5'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + len, yy); g.stroke(); } for (let i = 0; i < 12; i++) glow(g, W * hr(i, 18), cy + (hr(i, 19) - .5) * bh, 40 + t * 40, '#9AA4AE', .2 * A); break;
        case 'rage': { const pulse = .5 + .5 * Math.sin(t * 18); g.globalAlpha = A * .25 * pulse; g.fillStyle = '#FF1A1A'; g.fillRect(0, y, W, bh); g.globalAlpha = A; g.strokeStyle = '#FFDADA'; g.lineWidth = 5; for (let i = 0; i < 4; i++) { const k = Math.min(1, Math.max(0, (t - i * .2) / .2)); if (k <= 0) continue; const x0 = W * (.2 + .18 * i); g.beginPath(); g.moveTo(x0, y + 10); g.lineTo(x0 + (W * .12) * k, y + 10 + (bh - 20) * k); g.stroke(); } break; }
        case 'slash': case 'ranged': {
          if (fx === 'ranged') { const p = sm(t / .55), x = -40 + p * W * .8; g.globalAlpha = A; g.strokeStyle = '#F3E2C2'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 70, cy); g.lineTo(x, cy); g.stroke(); g.fillStyle = '#F3E2C2'; g.beginPath(); g.moveTo(x + 14, cy); g.lineTo(x - 4, cy - 8); g.lineTo(x - 4, cy + 8); g.fill(); if (t > .55) { const k = (t - .55) / .45; for (let i = 0; i < 16; i++) { const an = hr(i, 20) * Math.PI * 2; star(g, W * .8 - 40 + Math.cos(an) * k * 70, cy + Math.sin(an) * k * 50, 3, '#FFE0A0', (1 - k) * A); } } }
          else for (let i = 0; i < 2; i++) { const k = Math.min(1, Math.max(0, (t - i * .22) / .25)); if (k <= 0) continue; g.globalAlpha = A * (1 - Math.max(0, (t - i * .22 - .25) / .5)); g.strokeStyle = '#FFFFFF'; g.shadowColor = '#FFD27A'; g.shadowBlur = 14; g.lineWidth = 6; const x0 = W * (i ? .62 : .38), d0 = i ? -1 : 1; g.beginPath(); g.moveTo(x0 - d0 * bh * .45, y + 10); g.lineTo(x0 - d0 * bh * .45 + d0 * bh * .9 * k, y + 10 + (bh - 20) * k); g.stroke(); g.shadowBlur = 0; for (let j = 0; j < 8; j++) star(g, x0 + (hr(j + i * 9, 21) - .5) * 80, cy + (hr(j + i * 9, 22) - .5) * 60, 3, '#FFE7A0', A * k); }
          break;
        }
        case 'death': for (let i = 0; i < 90; i++) { const x = hr(i, 23) * W + Math.sin(t * 2 + i) * 10, yy = y + bh - ((t * (30 + hr(i, 24) * 50) + hr(i, 25) * bh) % (bh + 20)); g.globalAlpha = A * .6; g.fillStyle = i % 3 ? '#9A9A9A' : '#5A5A5A'; g.fillRect(x, yy, 3, 3); } g.globalAlpha = A * .25; g.fillStyle = '#000'; g.fillRect(0, y, W, bh); break;
        case 'victory': { const cols = ['#F5C542', '#30B26B', '#3E8BFF', '#E5484D', '#FFFFFF', '#9B6BFF']; for (let i = 0; i < 140; i++) { const x = hr(i, 26) * W + Math.sin(t * 3 + i) * 20, yy = y - 30 + t * (120 + hr(i, 27) * 160) + hr(i, 28) * 40 - 40; g.save(); g.translate(x, yy); g.rotate(t * 6 + i); g.globalAlpha = A; g.fillStyle = cols[i % cols.length]; g.fillRect(-4, -2, 8, 4); g.restore(); } break; }
        case 'treasure': { for (let i = 0; i < 30; i++) { const x = W * (.1 + .8 * hr(i, 29)), yy = y + bh * hr(i, 30), k = (t * 2 + hr(i, 31)) % 1; star(g, x, yy, 4 + 8 * Math.sin(k * Math.PI), '#FFF1B0', A * Math.sin(k * Math.PI)); } for (let i = 0; i < 18; i++) { const x = W * hr(i, 32), yy = y - 20 + ((t * 200 + hr(i, 33) * bh) % (bh + 40)); g.globalAlpha = A; g.fillStyle = '#F5C542'; g.beginPath(); g.ellipse(x, yy, 7, 7 * Math.abs(Math.cos(t * 8 + i)), 0, 0, Math.PI * 2); g.fill(); } break; }
        case 'trap': { g.globalAlpha = A * (.35 + .25 * Math.sin(t * 20)); const st = 40; for (let x = -bh; x < W + bh; x += st * 2) { g.fillStyle = '#F5A623'; g.beginPath(); const o = (t * 120) % (st * 2); g.moveTo(x + o, y); g.lineTo(x + o + st, y); g.lineTo(x + o + st - bh, y + bh); g.lineTo(x + o - bh, y + bh); g.fill(); } break; }
        case 'xp': for (let i = 0; i < 40; i++) { const x = W * hr(i, 34), yy = y + bh - ((t * (120 + 80 * hr(i, 35)) + hr(i, 36) * bh) % (bh + 30)); star(g, x, yy, 4 + 6 * hr(i, 37), i % 2 ? '#FFE38A' : '#FFFFFF', A); } glow(g, W / 2, y + bh, bh, '#FFD45E', .3 * A); break;
      }
      g.restore();
    },
  };
  G.BannerFx = BannerFx;

  // ------------------------------------------------------------------ cartel grande a pantalla completa
  class Overlay {
    constructor() {
      this.root = el('div.overlay'); this.canvas = el('canvas'); this.root.append(this.canvas); this.root.style.display = 'none';
      this.b = null; this.done = null; this.phase = 0; this.onSkipAll = null;
      this.root.addEventListener('pointerdown', () => this.skip());
      document.body.append(this.root);
    }
    showing() { return this.b != null; }
    show(banner, then) {
      this.b = banner; this.done = then; this.t0 = this.tShow = performance.now(); this.phase = 1; this.root.style.display = 'block';
      this.imgs = [banner.hero ? U.image(banner.hero) : null, banner.enemy ? U.image(banner.enemy) : null];
      const loop = () => { if (!this.b) return; this.tick(); if (this.b) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    }
    skip() { if (!this.b) return; if (this.phase < 3) { this.phase = 3; this.t0 = performance.now(); } }
    skipAll() { if (!this.b) return; if (this.onSkipAll) this.onSkipAll(); this.skip(); }
    key(e) { if (!this.b) return false; if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 10009 || e.keyCode === 461) this.skipAll(); else this.skip(); return true; }
    static hint() { const d = E.device; return d && d.input === 'touch' ? 'toca para continuar' : d && d.remote ? 'OK para continuar · Atrás salta todo' : 'clic o tecla para continuar · Esc salta todo'; }
    tick() {
      const IN = 260, OUT = 220, m = performance.now() - this.t0;
      if (this.phase === 1 && m >= IN) { this.phase = 2; this.t0 = performance.now(); }
      else if (this.phase === 2 && m >= this.b.holdMs) { this.phase = 3; this.t0 = performance.now(); }
      else if (this.phase === 3 && m >= OUT) { this.root.style.display = 'none'; const d = this.done; this.b = null; this.done = null; this.phase = 0; if (d) d(); return; }
      const mm = performance.now() - this.t0;
      let inn = this.phase === 1 ? Math.min(1, mm / IN) : this.phase === 3 ? 1 - Math.min(1, mm / OUT) : 1; inn = 1 - Math.pow(1 - inn, 3);
      this.paint(inn, (performance.now() - this.tShow) / 1000);
    }
    paint(inn, fxT) {
      const sc = E.device ? E.device.scale : 1, c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), W = window.innerWidth, H = window.innerHeight, bn = this.b;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'; }
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,' + (0.59 * inn) + ')'; g.fillRect(0, 0, W, H);
      const bh = Math.min(H - 20, Math.max(150, Math.floor(H * .30))), y = Math.floor((H - bh) / 2), slide = (1 - inn) * -W * .25;
      g.save(); g.translate(slide, 0);
      const gr = g.createLinearGradient(0, y, 0, y + bh); gr.addColorStop(0, U.shade(bn.color, 1.3)); gr.addColorStop(1, U.shade(bn.color, .7)); g.fillStyle = gr; g.fillRect(-W, y, W * 3, bh);
      g.fillStyle = 'rgba(255,255,255,.24)'; g.fillRect(-W, y, W * 3, 4); g.fillStyle = 'rgba(0,0,0,.31)'; g.fillRect(-W, y + bh - 4, W * 3, 4);
      const pad = Math.max(16, W / 28), ih = bh - 28; let nImg = this.imgs.filter(Boolean).length; const iw = Math.floor(ih * .78), gapI = 12;
      let strip = nImg === 0 ? 0 : nImg * iw + (nImg - 1) * (gapI + 26) + pad; if (strip > W * .45) { nImg = 0; strip = 0; }
      const textW = W - 2 * pad - strip;
      if (nImg > 0) {
        let x = W - pad - (nImg * iw + (nImg - 1) * (gapI + 26)); const ims = this.imgs;
        for (let q = 0; q < 2; q++) {
          const im = ims[q]; if (!im) continue;
          g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, x + 3, y + 17, iw, ih, 8); g.fill();
          g.save(); rr(g, x, y + 14, iw, ih, 8); g.clip(); g.fillStyle = '#F5F0E4'; g.fillRect(x, y + 14, iw, ih);
          if (im.complete && im.naturalWidth) { const sc = Math.min((iw - 8) / im.naturalWidth, (ih - 8) / im.naturalHeight), dw = im.naturalWidth * sc, dh = im.naturalHeight * sc; g.drawImage(im, x + (iw - dw) / 2, y + 14 + (ih - dh) / 2, dw, dh); }
          g.restore(); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; rr(g, x, y + 14, iw, ih, 8); g.stroke();
          x += iw;
          if (q === 0 && nImg === 2) { g.font = 'bold ' + Math.round(18 * sc) + 'px ' + U.fonts.body; g.fillStyle = '#FFF'; g.textAlign = 'center'; g.fillText('vs', x + 13, y + 14 + ih / 2 + 6); g.textAlign = 'left'; x += gapI + 26; }
        }
      }
      const kf = Math.max(13 * sc, Math.min(20 * sc, W / 60)); g.font = 'bold ' + kf + 'px ' + U.fonts.body;
      const kw = g.measureText(bn.kicker).width + 26; g.fillStyle = bn.kickerColor; rr(g, pad, y + 16, kw, kf + 12, 12); g.fill(); g.fillStyle = '#FFF'; g.fillText(bn.kicker, pad + 13, y + 16 + 4 + kf);
      let size = Math.min(58 * sc, Math.max(24 * sc, W / 14)); const tf = (s) => 'bold ' + s + 'px ' + U.fonts.title;
      g.font = tf(size); while (g.measureText(bn.title).width > textW && size > 22) { size -= 2; g.font = tf(size); }
      let title = bn.title; if (g.measureText(title).width > textW) { while (g.measureText(title + '…').width > textW && title.length > 4) title = title.slice(0, -1); title += '…'; }
      const ty = y + 16 + kf + 12 + 14 + size * .85;
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(title, pad + 2, ty + 2); g.fillStyle = '#FFF'; g.fillText(title, pad, ty);
      const sf = Math.max(14 * sc, Math.min(24 * sc, W / 46)); g.font = sf + 'px ' + U.fonts.body; g.fillStyle = 'rgba(255,255,255,.9)';
      let sub = bn.sub || ''; while (g.measureText(sub).width > textW && sub.length > 6) sub = sub.slice(0, -2) + '…';
      const subY = ty + sf + 12; g.fillText(sub, pad, subY);
      if (subY < y + bh - 30) { g.font = Math.round(12 * sc) + 'px ' + U.fonts.body; g.fillStyle = 'rgba(255,255,255,.67)'; g.fillText(Overlay.hint(), pad, y + bh - 12); }
      g.restore();
      if (fxT >= 0 && bn.fx) G.BannerFx.paint(g, bn.fx, W, y, bh, fxT);
    }
  }
  G.Overlay = Overlay;
})(globalThis.GameEngine);
