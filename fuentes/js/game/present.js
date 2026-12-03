/*
 * present.js — Presentación de cada jugada (equivale a Presenter, CueOverlay, DiceWindow, DiceStage y Planilla):
 * cartel grande → ventana del dado 3D → siguiente cartel → … → cartel de turno.
 * Completa: un cartel y una ventana de dados por acción · Rápida: carteles breves y UNA planilla · Instantánea: nada en pantalla.
 * Teclas: Enter/Espacio avanza el cartel, Esc salta todo; en los dados, Espacio/→ siguiente, Enter todos, Esc cierra.
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, E = globalThis.GameEngine, el = UI.el, { Cue } = FAD;

  /** Pasos de la planilla: cada cartel con sus tiradas y las líneas del historial que explican el resultado. */
  UI.planillaSteps = (g, cues) => {
    const out = [], log = g.log();
    for (const c of cues) {
      const ls = []; for (let i = Math.max(0, c.logFrom); i < Math.min(log.length, c.logTo); i++) ls.push(log[i]);
      if (c.rolls.length === 0 && ls.length === 0) continue;
      out.push({ cue: c, lines: ls });
    }
    return out;
  };
  const stepEntry = (st, n) => ({ n, kind: st.cue.kind, title: st.cue.title, sub: st.cue.sub, rolls: st.cue.rolls, lines: st.lines.map(l => l.text), header: false });



  // ------------------------------------------------------------------ ventana del dado grande (DiceWindow + DiceStage)
  UI.diceWindow = function (step, speed, done) {
    const rolls = step.cue.rolls, col = UI.cueColor(step.cue.kind);
    const cv = el('canvas.dice-canvas'), total = el('div.dice-total'), lab = el('div.dice-label'), sheet = el('div.dice-sheet'), hint = el('div.dice-hint');
    const left = el('div.dice-left', cv, lab, total), right = el('div.dice-right', el('div.dice-sheet-title', { text: 'PLANILLA' }), sheet);
    const content = el('div.dice-stage', { style: { '--kind': col } }, el('div.dice-bar'), el('div.dice-head', el('h2', { text: step.cue.title }), el('div.sub', { text: step.cue.sub || '' })), el('div.dice-main', left, right), hint);
    let idx = -1, rolling = false, finished = false, closed = false, scene = null, t0 = 0, raf = 0;
    const renderer = new E.Dice3D.DiceRenderer(cv);
    const h = UI.modal({ content, cls: 'dice-modal', full: true, noClose: true, sticky: true, onClose: () => { closed = true; cancelAnimationFrame(raf); renderer.dispose(); done(); } });
    h.keys = (e) => { if (e.key === ' ' || e.key === 'ArrowRight') { advance(); return true; } if (e.key === 'Enter') { if (finished) close(); else revealAll(); return true; } if (e.key === 'Escape') { close(); return true; } return false; };
    content.addEventListener('pointerdown', () => advance());
    const close = () => { if (!closed) h.close(); };
    const paintSheet = () => {
      const reveal = finished ? Infinity : (rolling ? idx : idx + 1);
      UI.clear(sheet).append(UI.sheetEntry(stepEntry(step, 1), { reveal: Math.max(0, reveal), lines: finished, noNum: true, sub: true }));
      const cur = idx >= 0 && idx < rolls.length ? rolls[idx] : null;
      lab.textContent = cur ? 'Tirada ' + (idx + 1) + ' de ' + rolls.length + ' · ' + UI.rollLabel(cur) : '';
      UI.clear(total);
      if (cur) { if (!rolling) { total.append(el('b', { text: String(cur.total), style: { color: col } })); if (cur.faces.length > 1) total.append(el('span', { text: 'suma de ' + cur.faces.join(' + ') })); } else total.append(el('span.rolling', { text: 'Rodando…' })); }
      hint.textContent = finished ? 'Clic o Enter para continuar' : 'Clic / Espacio: siguiente   ·   Enter: ver planilla completa   ·   Esc: cerrar';
    };
    const frame = () => {
      if (closed || !scene) return;
      const t = (performance.now() - t0) / 1000;
      if (rolling && t >= scene.duration) { rolling = false; renderer.draw(scene, scene.duration + 1, UI.th.dark); paintSheet(); return; }
      renderer.draw(scene, rolling ? t : scene.duration + 1, UI.th.dark);
      if (rolling) raf = requestAnimationFrame(frame);
    };
    const nextRoll = () => {
      idx++;
      if (idx >= rolls.length) { idx = rolls.length - 1; finished = true; rolling = false; paintSheet(); return; }
      const r = rolls[idx], faces = r.faces.slice(0, 6), base = UI.dieStyleFor(r.label);
      const styles = faces.map((_, i) => r.label.includes('d66') ? (i === 0 ? 'CRIMSON' : 'SAPPHIRE') : base);
      scene = new E.Dice3D.DiceScene(faces, styles, 1.5 * Math.max(0.0001, speed));
      t0 = performance.now(); rolling = speed > 0; if (rolling && UI.fx) UI.fx.dice();
      paintSheet(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
    };
    const advance = () => { if (closed) return; if (finished) { close(); return; } if (rolling) { rolling = false; renderer.draw(scene, scene.duration + 1, UI.th.dark); paintSheet(); return; } nextRoll(); };
    const revealAll = () => { cancelAnimationFrame(raf); rolling = false; finished = true; if (scene) renderer.draw(scene, scene.duration + 1, UI.th.dark); idx = rolls.length - 1; paintSheet(); };
    requestAnimationFrame(() => nextRoll());
  };
  /** Planilla rápida: todas las tiradas de la acción de una vez. */
  UI.sheetWindow = function (steps, done) {
    const box = el('div.sheet-list'); steps.forEach((s, i) => box.append(UI.sheetEntry(stepEntry(s, i + 1), { noNum: true, sub: true })));
    const h = UI.modal({ title: 'Planilla de tiradas', content: box, buttons: [{ label: 'Continuar  (Enter)', primary: true }], onClose: done });
    h.keys = (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { h.close(); return true; } return false; };
  };

  // ------------------------------------------------------------------ secuencia (Presenter)
  class Presenter {
    constructor(overlay, cfg, banners) { this.overlay = overlay; this.cfg = cfg; this.banners = banners; this.skipAll = false; this.onCue = () => {}; this.afterCue = () => {}; this.onTurn = () => {}; overlay.onSkipAll = () => { this.skipAll = true; }; }
    run(steps, turn, done) {
      this.skipAll = false; const cfg = this.cfg;
      const tail = () => { if (turn != null && !this.skipAll && cfg.presentation !== 'INSTANT') { this.onTurn(); this.overlay.show(turn, done); } else done(); };
      if (cfg.presentation === 'INSTANT') { tail(); return; }
      if (cfg.presentation === 'FAST') {
        const withRolls = steps.filter(s => s.cue.rolls.length);
        this.seq(steps, 0, true, () => { if (withRolls.length && !this.skipAll) UI.sheetWindow(withRolls, tail); else tail(); }); return;
      }
      this.seq(steps, 0, false, tail);
    }
    seq(steps, i, fast, end) {
      while (i < steps.length && (this.skipAll || (fast && steps[i].cue.minor) || (steps[i].cue.kind === Cue.Kind.INFO && steps[i].cue.rolls.length === 0))) i++;
      if (i >= steps.length || this.skipAll) { end(); return; }
      const st = steps[i], next = i + 1; let b = this.banners(st.cue);
      if (fast) b = Object.assign({}, b, { holdMs: Math.min(b.holdMs, b.fx ? 1400 : 800) });
      else if (st.cue.minor) b = Object.assign({}, b, { holdMs: 650 });
      this.onCue(st.cue);
      this.overlay.show(b, () => {
        const go = () => { this.afterCue(st.cue); this.seq(steps, next, fast, end); };
        if (!fast && !this.skipAll && st.cue.rolls.length) UI.diceWindow(st, this.cfg.diceSpeed, go);
        else go();
      });
    }
  }
  UI.Presenter = Presenter;

  // ------------------------------------------------------------------ modo soporte: preguntas por dados y salas físicos (DiceAsker)
  /** Señal que interrumpe al motor cuando necesita un valor del jugador; la mesa se reconstruye y la jugada se repite con la respuesta. */
  class NeedInput extends Error { constructor(req) { super('se necesita un dato del jugador'); this.req = req; } }
  UI.NeedInput = NeedInput;
  /** Asker para ManualRng: responde desde una cola de respuestas; si está vacía, pide el dato lanzando NeedInput. */
  class SupportAsker {
    constructor(flags) { this.flags = flags; this.queue = []; }
    next(req) { if (this.queue.length) return this.queue.shift(); throw new NeedInput(req); }
    face(label, idx, n, kind) { return this.next({ type: 'face', label, idx, n, kind }); }
    tile(label, secret) { return this.next({ type: 'tile', label, secret }); }
    entrance(label) { return this.next({ type: 'entrance', label }); }
  }
  UI.SupportAsker = SupportAsker;
  /** Muestra la pregunta correspondiente y devuelve la respuesta (1-6, 11-66 o -1 = tirar por mí). */
  UI.askSupport = function (req, flags, cb) {
    let res = -1;
    const pick = (v) => { res = v; h.close(); };
    let content, keys;
    if (req.type === 'face') {
      const which = req.n > 1 ? 'Dado ' + (req.idx + 1) + ' de ' + req.n : req.n === -1 && req.idx > 0 ? 'Dado extra (salió 6 antes)' : '';
      const row = el('div.ask-dice'); for (let v = 1; v <= 6; v++) { const b = el('button.ask-die', { type: 'button', title: 'Tecla ' + v, onclick: () => pick(v) }); b.append(UI.dieSvg(v, 64)); row.append(b); }
      content = el('div', el('h3', { text: '¿Qué salió en tu dado?' }), el('div.accent', { text: req.label + (which ? '  ·  ' + which : '') }), row, el('div.sub', { text: 'Teclas 1-6 · R o Esc: tirar por mí' }));
      keys = (e) => { if (/^[1-6]$/.test(e.key)) { pick(+e.key); return true; } if (e.key === 'r' || e.key === 'R' || e.key === 'Escape') { pick(-1); return true; } return false; };
    } else {
      const entrance = req.type === 'entrance', grid = el('div.tile-grid' + (entrance ? '.six' : ''));
      const add = (def, cap, v) => { const c = el('canvas', { width: 104, height: 108 }); UI.drawTileThumb(c, def, cap); grid.append(el('button.tile-btn', { type: 'button', onclick: () => pick(v) }, c)); };
      if (entrance) for (let e = 1; e <= 6; e++) add(FAD.TileCatalog.TILES.get('E' + e), 'Entrada ' + e, e);
      else for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) add(FAD.TileCatalog.TILES.get(String(a * 10 + b)), 'd66 · ' + (a * 10 + b), a * 10 + b);
      const inp = el('input', { type: 'text', maxlength: 2, size: 3, placeholder: 'd66' });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const s = inp.value.trim(); if (/^[1-6][1-6]$/.test(s)) pick(+s); else inp.select(); e.stopPropagation(); } });
      content = el('div', el('h3', { text: entrance ? '¿Qué sala de entrada salió en tu mapa?' : req.secret ? '¿Qué sala hay detrás de la puerta secreta?' : '¿Qué sala o pasillo salió en tu mapa?' }),
        el('div.sub', { text: req.label + '. Elige la forma que dibujaste; el número es la tirada d66 del libro (decenas y unidades).' }), grid,
        entrance ? null : el('div.row', el('span.sub', { text: 'o escribe el d66:' }), inp));
      keys = (e) => { if (e.key === 'Escape') { pick(-1); return true; } return false; };
    }
    const btns = [{ label: 'Tirar por mí', onClick: () => { res = -1; } }];
    if (req.type === 'face') btns.push({ label: 'Tirar todo por mí', onClick: () => { flags.dice = false; res = -1; } });
    const h = UI.modal({ title: req.type === 'face' ? '¿Qué salió en el dado?' : req.type === 'entrance' ? 'Sala de entrada' : 'Sala del mapa', content, wide: req.type !== 'face', buttons: btns, noEsc: true, sticky: true, onClose: () => cb(res) });
    h.keys = keys;
  };
})(globalThis.FAD);
