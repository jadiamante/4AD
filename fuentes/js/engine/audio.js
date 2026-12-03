/*
 * audio.js — Audio del motor (GameEngine.audio):
 *  - efectos de sonido procedurales sintetizados en memoria (tirada de dados, golpe, fallo, hechizo, puerta, trampa,
 *    tesoro, muerte, victoria, nivel, turno, fuego, rayo, sueño, bendición, escudo, huida, poción, furia, tajo, flecha,
 *    alarma, monedas, curación, clic);
 *  - ambientes musicales de 8 s en bucle según un ánimo (CALM, TENSION, DANGER, COMBAT, MAGIC, TREASURE, VICTORY, DEATH);
 *  - una pista de música desde archivo (trackUrl) en bucle con fundido de salida.
 * Si el navegador no permite audio, todo calla sin fallar.
 */
(function (E) {
  'use strict';
  const RATE = 22050;

  // ------------------------------------------------------------------ síntesis de efectos (recetas procedurales a 22 050 Hz)
  function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const buf = (sec) => new Float32Array(Math.floor(RATE * sec));
  const env = (i, n, attack, dp) => { const t = i / n; return Math.min(1, t / attack) * Math.pow(1 - t, dp); };
  function tone(b, f0, f1, vol, decay) { let ph = 0; for (let i = 0; i < b.length; i++) { const t = i / b.length, f = f0 + (f1 - f0) * t; ph += 2 * Math.PI * f / RATE; b[i] += Math.sin(ph) * vol * env(i, b.length, .02, decay); } }
  function noise(b, vol, decay, lp, seed) { const r = rng(seed); let y = 0; for (let i = 0; i < b.length; i++) { y += lp * ((r() * 2 - 1) - y); b[i] += y * vol * env(i, b.length, .01, decay); } }
  function at(dst, src, sec, gain) { const o = Math.floor(sec * RATE); for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * gain; }
  function synth(s) {
    let out;
    switch (s) {
      case 'DICE': out = buf(.5); for (let k = 0; k < 6; k++) { const c = buf(.05); noise(c, 1, 4, .5, 11 + k); tone(c, 900 + 90 * k, 500, .5, 5); at(out, c, k * .07 + (k * k) * .004, .9 - k * .1); } break;
      case 'HIT': out = buf(.25); noise(out, 1, 5, .35, 3); tone(out, 160, 60, .9, 4); break;
      case 'MISS': out = buf(.3); noise(out, .8, 2.5, .12, 5); break;
      case 'SPELL': out = buf(.8); tone(out, 400, 1400, .5, 1.5); tone(out, 603, 2100, .3, 1.5); noise(out, .15, 2, .6, 7); break;
      case 'DOOR': out = buf(.6); noise(out, .9, 1.2, .04, 9); tone(out, 90, 70, .5, 1.5); break;
      case 'TRAP': out = buf(.45); tone(out, 700, 200, .6, 2); noise(out, .8, 4, .5, 13); break;
      case 'TREASURE': { out = buf(.9); const n = [880, 1175, 1319, 1760]; n.forEach((f, i) => { const c = buf(.4); tone(c, f, f, .45, 2.5); at(out, c, i * .09, 1); }); break; }
      case 'DEATH': out = buf(1.2); tone(out, 220, 55, .7, 1.2); tone(out, 165, 41, .5, 1.2); noise(out, .12, 1.5, .05, 17); break;
      case 'VICTORY': { out = buf(1.6); [523, 659, 784, 1047].forEach((f, i) => { const c = buf(.9); tone(c, f, f, .4, 1.6); tone(c, f * 2, f * 2, .15, 2); at(out, c, i * .22, 1); }); break; }
      case 'LEVEL': { out = buf(1.0); [440, 554, 659, 880].forEach((f, i) => { const c = buf(.5); tone(c, f, f, .4, 2); at(out, c, i * .12, 1); }); break; }
      case 'TURN': { out = buf(.5); tone(out, 392, 392, .4, 3); const c = buf(.4); tone(c, 587, 587, .4, 3); at(out, c, .12, 1); break; }
      case 'FIREBALL': {
        out = buf(1.7); const w = buf(.95); noise(w, .9, .6, .08, 31); tone(w, 180, 520, .35, .5); at(out, w, 0, .8);
        for (let i = 0; i < 26; i++) { const c = buf(.06); noise(c, 1, 3, .5, 40 + i); at(out, c, i * .035, .35); }
        const b = buf(.7); tone(b, 120, 40, 1.0, 2.2); noise(b, .9, 3, .15, 77); at(out, b, .93, 1.0);
        const sz = buf(.6); noise(sz, .6, 2, .5, 91); at(out, sz, 1.05, .6); break;
      }
      case 'LIGHTNING': { out = buf(1.5); for (let k = 0; k < 3; k++) { const st = .1 + k * .4; const c = buf(.09); noise(c, 1, 5, .9, 120 + k); at(out, c, st, 1); const z = buf(.35); noise(z, .7, 3, .25, 130 + k); tone(z, 90, 45, .5, 3); at(out, z, st + .03, .9); const h = buf(.25); tone(h, 3000, 900, .3, 4); at(out, h, st, .5); } break; }
      case 'SLEEP': { out = buf(2.2); const sw = buf(1.2); tone(sw, 300, 620, .22, .8); tone(sw, 450, 930, .12, .8); at(out, sw, 0, 1); [659, 587, 523, 440, 392].forEach((f, i) => { const c = buf(.8); tone(c, f, f, .30, 1.8); tone(c, f / 2, f / 2, .12, 1.8); at(out, c, .5 + i * .3, 1); }); break; }
      case 'BLESSING': { out = buf(2.0); [392, 494, 587, 784].forEach((f, i) => { const c = buf(1.6); tone(c, f, f, .28, 1.2); tone(c, f * 2, f * 2, .10, 1.5); at(out, c, i * .12, 1); }); break; }
      case 'PROTECT': { out = buf(1.2); for (let i = 0; i < 4; i++) { const c = buf(.5); tone(c, 1200 + i * 150, 1180 + i * 150, .3, 3); tone(c, 2400 + i * 300, 2360, .12, 4); at(out, c, i * .2, 1); } const lo = buf(.9); tone(lo, 200, 260, .3, 1.5); at(out, lo, 0, 1); break; }
      case 'ESCAPE': out = buf(1.0); noise(out, .8, 1.0, .06, 55); tone(out, 900, 200, .15, 1.2); break;
      case 'POTION': { out = buf(1.0); for (let i = 0; i < 6; i++) { const c = buf(.12); tone(c, 300 + i * 90, 500 + i * 140, .45, 3); at(out, c, i * .09, 1); } const f = buf(.5); tone(f, 700, 1100, .3, 1.5); at(out, f, .55, 1); break; }
      case 'RAGE': out = buf(1.2); tone(out, 110, 70, .8, 1.0); tone(out, 165, 100, .5, 1.0); noise(out, .5, 1.2, .1, 61); break;
      case 'SLASH': { out = buf(.4); noise(out, .9, 4, .7, 71); tone(out, 1600, 400, .3, 5); const h = buf(.2); noise(h, 1, 5, .4, 72); tone(h, 140, 60, .8, 4); at(out, h, .2, 1); break; }
      case 'ARROW': { out = buf(.7); tone(out, 120, 90, .5, 5); const w = buf(.3); noise(w, .6, 2, .8, 81); tone(w, 1800, 700, .2, 3); at(out, w, .05, 1); const i2 = buf(.2); noise(i2, 1, 5, .4, 82); tone(i2, 200, 80, .6, 4); at(out, i2, .35, 1); break; }
      case 'TRAP_ALARM': { out = buf(1.0); for (let i = 0; i < 4; i++) { const c = buf(.2), f = i % 2 === 0 ? 880 : 660; tone(c, f, f, .5, 1.5); at(out, c, i * .2, 1); } break; }
      case 'COINS': { out = buf(1.2); for (let i = 0; i < 9; i++) { const c = buf(.2), f = 1600 + (i * 211) % 1100; tone(c, f, f, .35, 3.5); tone(c, f * 1.5, f * 1.5, .15, 4); at(out, c, i * .09, 1); } break; }
      case 'HEAL': { out = buf(1.6); const n = [1568, 1319, 1175, 1047, 880, 784]; for (let i = 0; i < 14; i++) { const f = n[i % n.length] * (i > 5 ? 2 : 1), c = buf(.45); tone(c, f, f, .22, 3.2); tone(c, f * 2, f * 2, .08, 4); at(out, c, i * .09 + (i % 3) * .015, 1); } const pad = buf(1.4); tone(pad, 392, 392, .15, 1.2); tone(pad, 494, 494, .12, 1.2); at(out, pad, 0, 1); break; }
      case 'CLICK': out = buf(.05); tone(out, 1200, 900, .15, 6); break;
      default: out = buf(.1);
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i] * 20000 / 32767));
    return out;
  }
  function musicLoop(m) {
    const F = { COMBAT: [82.4, 110, 123.5, 164.8], DANGER: [87.3, 103.8, 130.8], TENSION: [98, 116.5, 146.8], VICTORY: [130.8, 164.8, 196, 261.6], TREASURE: [130.8, 164.8, 196, 261.6], DEATH: [65.4, 77.8], MAGIC: [110, 164.8, 220, 277.2] };
    const f = F[m] || [110, 138.6, 164.8], sec = 8, b = buf(sec), pulse = m === 'COMBAT' ? 4 : m === 'DANGER' ? 2 : 0.5;
    for (let i = 0; i < b.length; i++) { const t = i / RATE; let v = 0; for (let k = 0; k < f.length; k++) v += Math.sin(2 * Math.PI * f[k] * t + Math.sin(2 * Math.PI * .25 * t) * .6) * (.5 / f.length); const lfo = .65 + .35 * Math.sin(2 * Math.PI * pulse * t / 2); b[i] = v * lfo * .55 * 20000 / 32767; }
    const fade = Math.floor(RATE * .25); for (let i = 0; i < fade; i++) { const g = i / fade; b[i] *= g; b[b.length - 1 - i] *= g; }
    return b;
  }

  /** Reproductor de audio. Si el navegador no permite audio, calla sin fallar. */
  class Audio {
    constructor() { this.ctx = null; this.cache = new Map(); this.sound = true; this.musicOn = true; this.trackOn = true; this.pad = null; this.padMood = null; this.track = null; this.trackWanted = false; this.unavailable = false; }
    ensure() {
      if (this.unavailable) return null;
      if (!this.ctx) { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) { this.unavailable = true; return null; } this.ctx = new C(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); } catch (e) { this.unavailable = true; return null; } }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    bufferOf(data) { const c = this.ctx, b = c.createBuffer(1, data.length, RATE); b.copyToChannel ? b.copyToChannel(data, 0) : b.getChannelData(0).set(data); return b; }
    play(s) {
      if (!this.sound) return; const c = this.ensure(); if (!c) return;
      try { let b = this.cache.get(s); if (!b) { b = this.bufferOf(synth(s)); this.cache.set(s, b); } const src = c.createBufferSource(); src.buffer = b; const g = c.createGain(); g.gain.value = s === 'CLICK' ? 0.5 : 0.9; src.connect(g); g.connect(this.master); src.start(); } catch (e) { /* sin audio */ }
    }
    setMood(m) {
      if (this.trackWanted) return;
      if (!this.musicOn) { this.stopMusic(); return; }
      if (m === this.padMood && this.pad) return;
      const c = this.ensure(); if (!c) return;
      this.stopMusic();
      try { const src = c.createBufferSource(); src.buffer = this.bufferOf(musicLoop(m)); src.loop = true; const g = c.createGain(); g.gain.value = 0.2; src.connect(g); g.connect(this.master); src.start(); this.pad = { src, g }; this.padMood = m; } catch (e) { /* sin audio */ }
    }
    stopMusic() { if (this.pad) { try { this.pad.src.stop(); } catch (e) { /* ya detenida */ } this.pad = null; this.padMood = null; } }
    /** Pista de música (archivo de audio en this.trackUrl) en bucle; reemplaza a los ambientes mientras suena. */
    startTrack() {
      if (!this.trackOn || this.trackWanted) return;
      this.trackWanted = true; this.stopMusic();
      try {
        if (!this.track) { this.track = new window.Audio(this.trackUrl); this.track.loop = true; this.track.preload = 'auto'; }
        clearInterval(this.fadeT); this.track.volume = 0.6; this.track.currentTime = 0;
        const p = this.track.play(); if (p && p.catch) p.catch(() => { /* bloqueado o sin archivo: el juego sigue */ });
      } catch (e) { /* sin audio */ }
    }
    fadeTrack() {
      if (!this.trackWanted || !this.track) { this.trackWanted = false; return; }
      clearInterval(this.fadeT);
      this.fadeT = setInterval(() => { const v = this.track.volume - 0.035; if (v <= 0) { clearInterval(this.fadeT); this.track.pause(); this.trackWanted = false; } else this.track.volume = v; }, 40);
    }
    stopTrack() { clearInterval(this.fadeT); this.trackWanted = false; if (this.track) { try { this.track.pause(); } catch (e) { /* nada */ } } }
    trackPlaying() { return this.trackWanted; }
  }
  E.audio = new Audio();
})(globalThis.GameEngine);
