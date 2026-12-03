/*
 * gameview.js — Mesa de juego (fad.ui.GamePanel): cabecera del turno, tablero, planilla acumulada, grupo, Narrador,
 * decisión de la mesa (propuesta, votación, mayoría, imponer, pase, deshacer, acciones de combate), historial.
 * Diseño adaptable: ancho (3 columnas), medio (decisión arriba y pestañas Grupo/Narrador/Historial) y angosto (pestañas).
 * Incluye las fichas de héroe y de enemigo (Fichas), la mochila (InventoryDialog) y la hoja de registro (LedgerDialog).
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, el = UI.el, { Game, TableSession, HeroClass, Hero, Item, Cue, Tables } = FAD;
  const { Act, Action, Phase } = Game, Spell = Tables.Spell;


  class GameView {
    constructor(app, g, t) {
      this.app = app; this.cfg = app.cfg; this.master = new FAD.Narrador();
      this.presenting = false; this.lastActive = -1; this.shownPhase = g.phase(); this.mode = -1; this.tab = 0; this.subTab = 0; this.overShown = false; this.mood = 'CALM'; this.logShown = 0; this.narrations = [];
      this.fx = UI.fx;
      this.board = new UI.Board(app); this.board.onTile = (tile, ev) => this.tileClicked(tile, ev);
      this.board.onDoor = (id) => this.doorClicked(id); this.board.doorInfo = (t, i) => this.doorInfo(t, i); this.board.onDoorHover = (id) => this.linkDoor(id);
      this.header = el('div.header'); this.decision = el('div.card.decision'); this.party = el('div.card.party'); this.masterCard = el('div.card.master'); this.logCard = el('div.card.logc'); this.planilla = el('div.card.planilla');
      this.masterList = el('div.scroll.narr'); this.masterCard.append(el('h3', { text: 'Narrador' }), this.masterList);
      this.logText = el('div.scroll.log'); this.logCard.append(el('h3', { text: 'Historial' }), this.logText);
      this.planTitle = el('h3', { text: 'Planilla de tiradas' }); this.planList = el('div.scroll.sheet'); this.planilla.append(this.planTitle, this.planList);
      this.body = el('div.body'); this.credit = el('div.credit', el('b', { text: 'Four Against Darkness · Mesa digital' }), el('span', { text: ' · Versión ' + FAD.AppInfo.VERSION + ' · Autor: ' + FAD.AppInfo.AUTHOR }), el('span.based', { text: ' · Basado en el libro base (Core) de Four Against Darkness, de Andrea Sfiligoi' }));
      this.root = el('div.game-screen', this.header, this.body, this.credit);
      this.presenter = new UI.Presenter(app.overlay, this.cfg, (c) => this.bannerFor(c));
      // La música de combate arranca cuando la presentación llega a la pelea, no antes: con el primer cartel de combate
      // (ataque de un héroe, ronda, ataque de los monstruos, defensa) o, si la reacción sale «pelean», al cerrar esa tirada.
      this.presenter.onCue = (c) => { this.fx.onCue(c); if (GameView.fightCue(c)) this.fx.combat(true); if (c === this.lastVictory) this.fx.combatEnd(); };
      this.presenter.afterCue = (c) => { if (c.kind === Cue.Kind.REACTION && this.game.phase() === Phase.COMBAT && this.lastVictory == null) this.fx.combat(true); };
      this.presenter.onTurn = () => this.fx.turn();
      this.fx.stage(this.board);
      this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(this.root);
      this.audio(); this.buildHeader(); this.layout(true);
    }
    get game() { return this.app.game; }
    get table() { return this.app.table; }
    rebind() { this.board.repaint(); }
    afterRestore() { this.master.skipTo(this.game.log().length - 1); this.logShown = 0; UI.clear(this.logText); }
    shutdown() { this.fx.shutdown(); if (this.ro) this.ro.disconnect(); this.board.dispose(); }
    audio() { const c = this.cfg; this.fx.configure(c.sound && !c.sfxMuted, c.music && !c.musicMuted, c.shake); this.fx.setCombatMusic(c.combatMusic && !c.musicMuted); this.fx.combat(this.presenting ? this.fx.inCombat : this.game.phase() === Phase.COMBAT); }
    /** Indicación para ver las rutas según el tipo de entrada del dispositivo. */
    static routeHint() {
      const d = GameEngine.device.input, tail = ' Cada sección que se cruza al volver implica una tirada por errantes (1).';
      if (d === 'touch') return 'Toca una puerta del mapa para ver su ruta y tócala de nuevo para elegirla, o toca una sección para ver sus puertas.' + tail;
      if (d === 'remote') return 'Recorre las opciones con las flechas: la ruta de cada una se dibuja en el mapa. OK para elegir.' + tail;
      return 'Pasa el mouse sobre una opción para ver su ruta en el mapa, o haz clic en una sección o en una puerta.' + tail;
    }
    static fightCue(c) { const k = c.kind.name; return k === 'ROUND' || k === 'ATTACK' || k === 'RAGE' || k === 'MONSTER' || k === 'DEFENSE' || (k === 'SPELL' && c.enemy != null); }
    toggleMusic() { this.cfg.musicMuted = !this.cfg.musicMuted; this.cfg.save(); this.audio(); this.buildHeader(); }
    toggleSfx() { this.cfg.sfxMuted = !this.cfg.sfxMuted; this.cfg.save(); this.audio(); this.buildHeader(); }
    musicPresent() { return this.cfg.music || (this.cfg.combatMusic && this.game.phase() === Phase.COMBAT); }
    applySettings() { this.audio(); this.table.quickMode = this.cfg.quickMode; this.table.passScreen = this.cfg.passScreen; this.cfg.applyTo(this.game); this.rebuildAll(); }
    applyTheme() { this.buildHeader(); this.rebuildNarr(); this.rebuildAll(); }
    rebuildAll() { if (this.presenting) return; this.buildHeader(); this.buildDecision(); this.buildParty(); this.updateLog(); this.updateSheet(); this.board.repaint(); }

    // ------------------------------------------------------------------ diseño adaptable
    /**
     * Distribución adaptable (GamePanel.layoutFor), con los anchos medidos en px de diseño (sin la escala de la interfaz):
     *  0 · ancho (≥ 1150): Grupo e Historial | Mapa y Planilla | Narrador y Decisión (columnas de 310 y 390 px);
     *  1 · medio (≥ 760): Mapa y Planilla | Decisión arriba (58 %) y abajo una tarjeta a elegir: Grupo, Narrador, Historial;
     *  2 · angosto (celular vertical): pestañas Mesa (mapa + decisión), Grupo, Narrador, Tiradas, Historial;
     *  3 · celular apaisado (poca altura): mapa a la izquierda y, a la derecha, pestañas Decisión, Grupo, Narrador, Tiradas, Historial.
     */
    layout(force) {
      const D = GameEngine.device, wpx = this.root.clientWidth || window.innerWidth, hpx = this.root.clientHeight || window.innerHeight;
      const w = D.designWidth(wpx), h = D.designHeight(hpx);
      const m = w >= 1150 && h >= 560 ? 0 : (h < 500 && w >= 560 && w > h) ? 3 : w >= 760 ? 1 : 2;
      if (!force && m === this.mode && m < 2) return;
      this.mode = m; UI.clear(this.body); this.body.className = 'body mode' + m; this.root.dataset.layout = ['wide', 'medium', 'narrow', 'landscape'][m]; this.buildHeader();
      const tabs = (names, cur, set) => { const seg = el('div.seg.tabs', { role: 'tablist' }); names.forEach((n, i) => { const b = UI.btn(n, () => { set(i); this.layout(true); }, { primary: i === cur, small: true, cls: 'nokeys' }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', i === cur ? 'true' : 'false'); seg.append(b); }); return seg; };
      if (m === 0) {
        this.body.append(el('div.col.left', this.party, this.logCard), el('div.col.mid', this.board.root, this.planilla), el('div.col.right', this.masterCard, this.decision));
      } else if (m === 1) {
        this.body.append(el('div.col.mid', this.board.root, this.planilla), el('div.col.right', this.decision, el('div.lower', tabs(['Grupo', 'Narrador', 'Historial'], this.subTab, (i) => { this.subTab = i; }), [this.party, this.masterCard, this.logCard][this.subTab])));
      } else if (m === 2) {
        const page = el('div.page'); page.append(...[[this.board.root, this.decision], [this.party], [this.masterCard], [this.planilla], [this.logCard]][this.tab]);
        this.body.append(tabs(['Mesa', 'Grupo', 'Narrador', 'Tiradas', 'Historial'], this.tab, (i) => { this.tab = i; }), page);
      } else {
        const k = this.tab3 || 0, page = el('div.page'); page.append([this.decision, this.party, this.masterCard, this.planilla, this.logCard][k]);
        this.body.append(el('div.col.mid', this.board.root), el('div.col.right', tabs(['Decisión', 'Grupo', 'Narrador', 'Tiradas', 'Historial'], k, (i) => { this.tab3 = i; }), page));
      }
      this.board.repaint(); if (!this.presenting) this.buildDecision();
    }

    // ------------------------------------------------------------------ ciclo: tras cada cambio del motor narra, presenta, refresca y detecta el final
    refresh() {
      const g = this.game, inCombat = g.phase() === Phase.COMBAT;
      if (this.presenting) return;
      const cues = g.drainCues();
      this.lastVictory = null;
      for (const c of cues) if (c.kind === Cue.Kind.VICTORY) this.lastVictory = c;
      const steps = UI.planillaSteps(g, cues), ns = this.master.narrateNew(g), turn = this.turnBanner();
      const finish = () => {
        this.presenting = false; this.board.hold(false); this.shownPhase = this.game.phase();
        if (this.game.phase() === Phase.COMBAT) this.fx.combat(true); else if (this.fx.inCombat || this.fx.combatActive()) this.fx.combatEnd();
        for (const n of ns) { this.addNarration(n); this.mood = n.mood.name; }
        if (ns.length) this.fx.onMood(this.mood);
        this.rebuildAll();
        if (this.game.phase() === Phase.GAME_OVER && !this.overShown) { this.overShown = true; this.app.gameOver(this.game, this.table); }
      };
      const anim = this.cfg.presentation !== 'INSTANT' && (steps.length > 0 || turn != null) && document.body.contains(this.root);
      if (!anim) { if (!inCombat && this.lastVictory == null && !this.fx.combatActive()) this.fx.combat(false); finish(); return; }
      this.presenting = true; this.board.hold(true); this.buildDecision();
      this.presenter.run(steps, turn, finish);
    }
    /** Ejecuta una acción de la mesa o del motor y refresca (con el mecanismo del modo soporte). */
    act(fn) { this.app.act(fn); this.refresh(); }

    turnBanner() {
      const t = this.table, g = this.game; if (t.solo()) return null;
      const p = t.active(); if (p.id === this.lastActive) return null; this.lastActive = p.id;
      const hs = []; g.party.forEach((h, i) => { if (t.ownerOf(i) === p.id && h.alive()) hs.push(h.name + ' (' + h.cls.label + ')'); });
      const c = UI.hex(p.color); let art = null; g.party.forEach((h, i) => { if (!art && t.ownerOf(i) === p.id && h.alive()) art = UI.heroArt(h.cls); });
      return { kicker: 'TURNO', kickerColor: c, title: 'Ahora es el turno de ' + p.name + '!', sub: (hs.length ? 'Controla a ' + hs.join(' · ') + ' · ' : '') + this.master.guide(g, t).replace('Turno de ' + p.name + '. ', ''), color: UI.shade(c, .75), holdMs: 1500, hero: art, enemy: null, fx: null };
    }
    bannerFor(c) {
      const g = this.game, t = this.table, col = UI.cueColor(c.kind); let kicker, kc;
      if (c.hero >= 0 && c.hero < g.party.length) { const h = g.party[c.hero]; kicker = t.ownerName(c.hero) + ' · ' + h.name + ' (' + h.cls.label + ')'; kc = UI.hex(t.ownerColor(c.hero)); }
      else { kicker = ({ DOOR: 'EXPLORACIÓN', SEARCH: 'BÚSQUEDA', TRAP: 'TRAMPA', TREASURE: 'TESORO', ENCOUNTER: 'ENCUENTRO', REACTION: 'REACCIÓN', ROUND: 'COMBATE', MONSTER: 'ENEMIGOS', MORALE: 'MORAL', VICTORY: 'VICTORIA', RETREAT: 'RETIRADA', END: 'FIN DE LA AVENTURA' })[c.kind.name] || 'NARRADOR'; kc = 'rgba(0,0,0,.43)'; }
      let hold = ({ ROUND: 900, DOOR: 900, SEARCH: 900, DEFENSE: 900, XP: 900, VICTORY: 1500, DEATH: 1500, ENCOUNTER: 1500, TRAP: 1500, TREASURE: 1500, END: 1500 })[c.kind.name] || 1250;
      const hi = c.hero >= 0 && c.hero < g.party.length ? UI.heroArt(g.party[c.hero].cls) : null;
      const showEnemy = c.enemy != null && ['ATTACK', 'SPELL', 'RAGE', 'ENCOUNTER', 'REACTION', 'ROUND', 'MONSTER', 'DEFENSE', 'MORALE', 'VICTORY'].includes(c.kind.name);
      const fxId = UI.bannerFx(c.fx); if (fxId) hold = Math.max(hold, GameEngine.gfx.BannerFx.duration(fxId) * 1000 + 200);
      return { kicker, kickerColor: kc, title: c.title, sub: c.sub, color: col, holdMs: hold, hero: hi, enemy: showEnemy ? (UI.monsterArt(c.enemy) || null) : null, fx: fxId };
    }

    // ------------------------------------------------------------------ cabecera
    shown() { return this.shownPhase != null && this.presenting ? this.shownPhase : this.game.phase(); }
    phaseName() { return ({ SETUP: 'preparación', EXPLORE: 'exploración', ENCOUNTER: 'encuentro', COMBAT: 'combate', GAME_OVER: 'fin' })[this.shown().name]; }
    buildHeader() {
      const t = this.table, p = t.active(), compact = this.mode >= 2, h = UI.clear(this.header);
      const st = t.solo() ? 'Mesa en solitario' : ({ IDLE: 'Esperando propuesta', DELIBERATING: 'Deliberando', READY: 'Lista para confirmar' })[t.stage().name];
      h.append(el('div.who', el('span.avatar', { text: p.name.substring(0, 1).toUpperCase(), style: { background: UI.hex(p.color) } }), el('div', el('b', { text: this.shown() === Phase.GAME_OVER ? 'Fin de la partida' : 'Turno de ' + p.name }), el('small', { text: st + ' · ' + this.phaseName() }))));
      const tools = el('div.tools.nokeys');
      const menuBtn = UI.btn('Menú', () => this.menu(menuBtn, compact), { cls: 'nokeys' });
      if (!compact) {
        tools.append(el('div.grp', UI.btn('−', () => this.board.zoomBy(0.8), { small: true }), UI.btn('Centrar', () => this.board.recenter(), { small: true }), UI.btn('+', () => this.board.zoomBy(1.25), { small: true })));
        tools.append(UI.btn(this.cfg.sfxMuted ? 'Sonidos: no' : 'Sonidos: sí', () => this.toggleSfx(), { small: true, tint: this.cfg.sfxMuted ? UI.th.bad : null }));
        if (this.musicPresent()) tools.append(UI.btn(this.cfg.musicMuted ? 'Música: no' : 'Música: sí', () => this.toggleMusic(), { small: true, tint: this.cfg.musicMuted ? UI.th.bad : null }));
      }
      tools.append(menuBtn); h.append(tools);
    }
    menu(src, full) {
      const app = this.app, it = [];
      if (full) { it.push({ label: 'Acercar mapa', onClick: () => this.board.zoomBy(1.25) }, { label: 'Alejar mapa', onClick: () => this.board.zoomBy(0.8) }, { label: 'Centrar mapa', onClick: () => this.board.recenter() }, { sep: 1 }, { label: this.cfg.sfxMuted ? 'Activar sonidos' : 'Silenciar sonidos', onClick: () => this.toggleSfx() }); if (this.musicPresent()) it.push({ label: this.cfg.musicMuted ? 'Activar música' : 'Silenciar música', onClick: () => this.toggleMusic() }); it.push({ sep: 1 }); }
      it.push({ label: 'Hoja de registro (L)', onClick: () => UI.ledgerDialog(this.game) }, { label: 'Guardar partida… (Ctrl+S)', onClick: () => app.saveGame(this.game, this.table) }, { label: 'Salir a la portada', onClick: () => app.exitToTitle(this.game, this.table) }, { sep: 1 },
        { label: 'Teclas de atajo (F1)', onClick: () => UI.alert('Teclas', UI.helpText) }, { label: 'Mapas de casillas', onClick: () => app.openCatalog() }, { label: 'Bestiario: cartas de los enemigos (B)', onClick: () => UI.bestiary() }, { label: this.cfg.dark ? 'Tema claro' : 'Tema oscuro', onClick: () => app.toggleTheme() }, { label: 'Ajustes', onClick: () => app.openSettings() }, { sep: 1 }, { label: 'Acerca de (v' + FAD.AppInfo.VERSION + ')', onClick: () => app.openAbout() });
      UI.popup(src, it);
    }
    key(e) {
      if (this.presenting) return false;
      const k = e.key, ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === 'ArrowLeft') this.board.panBy(60, 0); else if (ctrl && k === 'ArrowRight') this.board.panBy(-60, 0); else if (ctrl && k === 'ArrowUp') this.board.panBy(0, 60); else if (ctrl && k === 'ArrowDown') this.board.panBy(0, -60);
      else if (ctrl && (k === 's' || k === 'S')) this.app.saveGame(this.game, this.table);
      else if (ctrl && (k === 'z' || k === 'Z')) { if (this.table.canRequestUndo()) this.askUndo(); }
      else if (ctrl) return false;
      else if (k === '+' || k === '=') this.board.zoomBy(1.25); else if (k === '-') this.board.zoomBy(0.8);
      else if (k === '0' || k === 'c' || k === 'C') this.board.recenter();
      else if (k === 'm' || k === 'M') this.toggleMusic(); else if (k === 's' || k === 'S') this.toggleSfx();
      else if (k === 'l' || k === 'L') UI.ledgerDialog(this.game);
      else if (k === 'b' || k === 'B') UI.bestiary();
      else if (k === 'PageDown') this.decisionScroll(1); else if (k === 'PageUp') this.decisionScroll(-1);
      else if (k === 'F1') UI.alert('Teclas', UI.helpText);
      else return false;
      return true;
    }
    decisionScroll(d) { const s = this.decision.querySelector('.scroll'); if (s) s.scrollTop += d * Math.max(60, s.clientHeight - 40); }

    // ------------------------------------------------------------------ Narrador
    moodColor(m) { const th = UI.th; return ({ COMBAT: th.bad, DANGER: th.warn, VICTORY: '#F5C542', TREASURE: '#F5C542', DEATH: '#808080', MAGIC: '#9B6BFF', TENSION: th.accent })[m.name] || th.good; }
    addNarration(n) {
      if (!n.story && !n.fact) return;
      this.narrations.push(n); if (this.narrations.length > 60) this.narrations.shift();
      this.masterList.append(this.narrRow(n)); while (this.masterList.children.length > 60) this.masterList.firstChild.remove();
      UI.stickBottom(this.masterList);
    }
    narrRow(n) {
      const cite = n.rule.startsWith('p.') ? 'CORE ' + n.rule : n.rule;
      return el('div.narr-row', { style: { '--mood': this.moodColor(n.mood) } }, n.story ? el('i.sub', { text: n.story }) : null, el('b', { text: n.fact }), n.why ? el('div', { text: 'Por qué: ' + n.why }) : null, n.next ? el('div.sub', { text: 'Para el grupo: ' + n.next }) : null, el('small' + (n.unofficial ? '.warn' : '.sub'), { text: (n.unofficial ? 'AVISO · NO OFICIAL · ' : '') + cite }));
    }
    rebuildNarr() { UI.clear(this.masterList); for (const n of this.narrations) this.masterList.append(this.narrRow(n)); UI.stickBottom(this.masterList); }
    // ------------------------------------------------------------------ historial y planilla
    updateLog() {
      const l = this.game.log();
      if (this.logShown > l.length) { UI.clear(this.logText); this.logShown = 0; }
      const frag = document.createDocumentFragment();
      for (; this.logShown < l.length; this.logShown++) frag.append(el('div', el('span.cat', { text: '[' + l[this.logShown].cat + '] ' }), l[this.logShown].text));
      this.logText.append(frag); UI.stickBottom(this.logText);
    }
    updateSheet() {
      const g = this.game, n = g.rollCount(), all = g.rollSheet();
      this.planTitle.textContent = n === 0 ? 'Planilla de tiradas' : 'Planilla de tiradas · ' + n + (n === 1 ? ' tirada' : ' tiradas');
      if (this.sheetShown === all.length && this.sheetLast === all[all.length - 1]) return;
      // Acumulada: la más reciente arriba. Se dibujan las 300 más recientes (el resto se agrega al desplazarse hasta el final).
      this.sheetShown = all.length; this.sheetLast = all[all.length - 1]; this.sheetLimit = 300;
      this.drawSheet();
    }
    drawSheet() {
      const all = this.game.rollSheet(), L = UI.clear(this.planList);
      if (!all.length) { L.append(el('p.sub', { text: 'Aún no hay tiradas.' })); return; }
      for (let j = 0, k = all.length - 1; k >= 0 && j < this.sheetLimit; j++, k--) L.append(UI.sheetEntry(all[k]));
      if (all.length > this.sheetLimit) L.append(UI.btn('Mostrar más tiradas (' + (all.length - this.sheetLimit) + ' anteriores)', () => { this.sheetLimit += 500; this.drawSheet(); }, { small: true, cls: 'nokeys' }));
    }

    // ------------------------------------------------------------------ decisión de la mesa
    choose(player, id) { this.board.clearPreview(); this.act(() => { if (!this.table.propose(player, id)) return; if (this.table.solo() || this.cfg.quickMode) this.table.confirm(player); }); }
    previewOption(id) {
      const g = this.game;
      if (id.startsWith('door:')) { const q = id.split(':'), t = +q[1], d = +q[2]; this.board.preview(g.pathTo(t), t, d); }
      else if (id === 'leave') this.board.preview(g.retreatPath(), -1, -1);
    }
    canPickOnMap() { const t = this.table; return !this.presenting && t.stage() === TableSession.Stage.IDLE && !t.awaitingPass() && !t.undoPending() && this.game.phase() === Phase.EXPLORE; }
    /** Datos de una puerta del mapa: su opción si se puede elegir ahora, o un texto descriptivo. */
    doorInfo(tile, idx) {
      const g = this.game, pl = g.map.tiles[tile], d = pl && pl.doors[idx]; if (!d) return null;
      const id = 'door:' + tile + ':' + idx, o = this.canPickOnMap() ? g.options().find(x => x.id === id) : null;
      if (o) return { id, label: o.label };
      const where = (pl.corridor() ? 'pasillo' : 'sala') + ' #' + (tile + 1);
      if (d.state.name === 'OPENED') return { text: 'Puerta abierta (' + where + ')' };
      if (d.state.name === 'BLOCKED') return { text: 'Puerta bloqueada (' + where + ')' };
      return { text: (d.locked ? 'Puerta cerrada con llave' : 'Puerta sin abrir') + ' (' + where + ')' + (g.phase() === Phase.EXPLORE ? (this.canPickOnMap() ? '' : ' · primero resuelvan lo pendiente') : ' · se elige al explorar') };
    }
    /** Clic directo en una puerta del mapa: equivale a pulsar su botón en la decisión. */
    doorClicked(id) { if (!this.canPickOnMap() || !this.game.options().some(o => o.id === id)) return; this.choose(this.table.active().id, id); }
    /** Puerta señalada en el mapa: se dibuja su ruta y se resalta su botón en la decisión. */
    linkDoor(id) {
      for (const b of this.decision.querySelectorAll('.linked')) b.classList.remove('linked');
      if (!id) { this.board.clearPreview(); return; }
      this.previewOption(id);
      const b = this.decision.querySelector('[data-opt="' + id + '"]'); if (b) { b.classList.add('linked'); b.scrollIntoView({ block: 'nearest' }); }
    }
    tileClicked(tile, ev) {
      const g = this.game, t = this.table;
      if (this.presenting || t.stage() !== TableSession.Stage.IDLE || g.phase() !== Phase.EXPLORE) { UI.alert('Mapa', 'Ahora no se puede elegir destino en el mapa: primero resuelvan lo que está pendiente.'); return; }
      const me = t.active().id, pl = g.map.tiles[tile], items = [{ header: (pl.corridor() ? 'Pasillo' : 'Sala') + ' #' + (tile + 1) + (tile === 0 ? ' (entrada)' : '') + ' · ' + g.pathTo(tile).length + ' sección(es) en la ruta' }];
      for (const o of g.options()) if (o.id.startsWith('door:' + tile + ':') || (tile === 0 && o.id === 'leave')) items.push({ label: o.label, onClick: () => this.choose(me, o.id), hover: (on) => { if (on) this.previewOption(o.id); } });
      if (items.length === 1) items.push({ label: 'Esta sección no tiene puertas por abrir', disabled: true });
      this.board.preview(g.pathTo(tile), -1, -1);
      UI.popup(ev, items, () => this.board.clearPreview());
    }
    para(s, cls) { return el('p' + (cls ? '.' + cls : ''), { text: s }); }
    buildDecision() {
      const d = UI.clear(this.decision), box = el('div.scroll'), g = this.game, t = this.table, th = UI.th;
      d.append(box);
      const fin = () => { UI.numberKeys(box); };
      if (this.presenting) { box.append(el('h3', { text: 'Resolviendo la acción…' }), this.para(GameEngine.gfx.Overlay.hint(), 'sub')); UI.clearKeys(); return; }
      if (g.phase() === Phase.GAME_OVER) { box.append(el('h3', { text: this.master.guide(g, t) })); return fin(); }
      if (t.awaitingPass()) {
        const p = t.active();
        box.append(el('h3', { text: 'Pasen el dispositivo' }), this.para('Ahora decide ' + p.name + '.', 'sub'), UI.btn('Soy ' + p.name, () => { t.acknowledgePass(p.id); this.refresh(); }, { primary: true, tint: UI.hex(p.color) }));
        return fin();
      }
      box.append(this.para(this.master.guide(g, t), 'sub'), el('h3', { text: g.title() }));
      if (g.enc() != null && (g.phase() === Phase.ENCOUNTER || g.phase() === Phase.COMBAT)) box.append(UI.enemyCard(g.enc()));
      const me = t.active().id;
      if (t.undoPending()) this.undoVoteCard(box);
      else if (t.stage() === TableSession.Stage.IDLE) {
        const combat = g.phase() === Phase.COMBAT;
        if (g.phase() === Phase.EXPLORE && g.options().some(o => o.id.startsWith('door:') || o.id === 'leave')) box.append(this.para(GameView.routeHint(), 'sub'));
        const opts = el('div.opts');
        for (const o of g.options()) { const blocked = combat && o.id === 'round' && !t.roundReady(); const b = UI.btn(o.label, () => this.choose(me, o.id), { primary: o.id === 'round', disabled: blocked, hover: (on) => { if (on) this.previewOption(o.id); else this.board.clearPreview(); } }); b.dataset.opt = o.id; opts.append(b); }
        box.append(opts);
        if (combat) this.combatActions(box);
        if (combat && !t.roundReady()) box.append(this.para('Falta que cada héroe tenga su acción (elige una abajo o pulsa «Automático»).', 'sub'));
        box.append(UI.btn('Deshacer última jugada' + (t.solo() ? '' : ' (votación)'), () => this.askUndo(), { disabled: !t.canRequestUndo(), cls: 'nokeys' }));
        if (!t.canRequestUndo()) box.append(this.para('Deshacer: disponible cuando hay una jugada hecha. Si no hay acuerdo, el pedido se rechaza y queda anotado.', 'sub small'));
        if (!t.solo()) { const ps = el('div.row.nokeys'); for (const p of t.players) if (p.id !== me) ps.append(UI.btn('Pasar a ' + p.name, () => { t.passTo(p.id); this.refresh(); }, { small: true })); box.append(ps); }
      } else {
        const opt = g.options().find(o => o.id === t.proposal()), lbl = opt ? opt.label : '?';
        box.append(el('b', { text: 'Propuesta de ' + t.players[t.proposer()].name + ': ' + lbl }));
        for (const p of t.players) {
          if (p.id === t.proposer()) continue;
          const v = t.voteOf(p.id);
          box.append(el('div.vote', el('b', { text: p.name + (v === TableSession.Vote.AGREE ? '  · de acuerdo' : v === TableSession.Vote.OBJECT ? '  · objeta' : '  …'), style: { color: UI.hex(p.color) } }),
            el('div.row', UI.btn('De acuerdo', () => { t.agree(p.id); this.refresh(); }, { small: true, tint: th.good }), UI.btn('Objetar', () => { t.object(p.id); this.refresh(); }, { small: true, tint: th.bad }))));
        }
        if (t.hasObjection()) {
          box.append(this.para('Hay desacuerdo (' + t.votesFor() + ' a favor, ' + t.votesAgainst() + ' en contra). El Core no fija cómo decidir, así que la mesa puede: (1) votar y decidir por mayoría (si hay empate, cada bando tira un dado); (2) cambiar la propuesta y elegir otra opción; o (3) imponerla, y queda anotado en el historial.', 'sub'));
          box.append(UI.btn('Decidir por mayoría' + (t.allVoted() ? '' : ' (faltan votos)'), () => { let r = null; this.act(() => { r = t.resolveDisagreement(); }); if (r != null) UI.alert('Resultado de la votación', r); }, { primary: true, disabled: !t.allVoted() }));
        }
        if (t.stage() === TableSession.Stage.DELIBERATING) {
          box.append(this.para(t.hasObjection() ? 'Hay objeciones. Decidan por mayoría, cambien la propuesta o impónganla (queda anotado).' : 'Faltan los votos de: ' + t.pendingVoters().join(', ') + '. Cada jugador pulsa «De acuerdo» u «Objetar»; o, si lo dijeron en voz alta, usen «Todos de acuerdo».', 'sub'));
          if (t.pendingVoters().length) box.append(UI.btn('Todos de acuerdo (acuerdo verbal)', () => { t.agreeAllPending(t.proposer()); this.refresh(); }, { primary: true }));
        } else box.append(this.para('Todos están de acuerdo. Pulsa «Confirmar» para ejecutar la acción.', 'sub'));
        box.append(UI.btn(t.stage() === TableSession.Stage.READY ? 'Confirmar' : 'Confirmar (faltan votos)', () => this.act(() => t.confirm(t.proposer())), { primary: t.stage() === TableSession.Stage.READY, disabled: t.stage() !== TableSession.Stage.READY }));
        const row = el('div.row');
        if (t.stage() === TableSession.Stage.DELIBERATING) row.append(UI.btn('Imponer', () => this.act(() => t.override(t.proposer()))));
        row.append(UI.btn('Cambiar propuesta', () => { t.withdraw(); this.refresh(); })); box.append(row);
      }
      fin();
    }
    actionName(a) {
      const g = this.game;
      switch (a.type) { case Act.AUTO: return 'Automático'; case Act.ATTACK: return 'Atacar'; case Act.SPELL: return 'Lanzar ' + Game.spellName(a.spell); case Act.HEAL: return a.target >= 0 && a.target < g.party.length ? 'Curar a ' + g.party[a.target].name : 'Curar al más herido'; case Act.RAGE: return 'Furia'; case Act.CHOP: return 'Hachazo'; case Act.SWAP: return 'Cambiar'; case Act.POTION: return 'Poción'; case Act.LANTERN: return 'Recoger la linterna'; case Act.ENTITY: return 'Invocar a la entidad'; case Act.LOOT: return a.target >= 0 && a.target < g.party.length ? 'Tomar del cuerpo de ' + g.party[a.target].name : 'Tomar del caído'; case Act.FREE: return 'Romper la cadena del prisionero'; default: return 'Escudo'; }
    }
    setAct(owner, i, a) { this.act(() => this.table.setHeroAction(owner, i, a)); }
    combatActions(box) {
      const g = this.game, t = this.table;
      box.append(el('h4', { text: 'Acciones de los héroes' }), UI.btn('Todos automático (atacan o actúan solos)', () => this.act(() => { for (let q = 0; q < g.party.length; q++) if (g.party[q].active() && !t.isCpu(q)) t.setHeroAction(t.ownerOf(q), q, Action.auto()); })),
        this.para('Cada héroe ataca o hace una acción especial. La defensa es automática: el Core hace que cada héroe tire su defensa contra los ataques del enemigo.', 'sub'));
      g.party.forEach((h, i) => {
        if (!h.active()) return;
        const ow = t.ownerOf(i), st = t.isCpu(i) ? 'CPU · automático' : (t.isHeroReady(i) ? 'Listo: ' : '• ') + this.actionName(g.action(i)) + ' · ' + t.ownerName(i);
        const hp = el('div.hero-act', { style: { borderColor: UI.hex(t.ownerColor(i)) } }, el('b', { text: h.name + ' (' + h.cls.label + ', vida ' + h.life + '/' + h.maxLife + ')' }), el('div.sub', { text: st }));
        if (!t.isCpu(i)) {
          const r = el('div.row.wrap'), add = (lab, a) => r.append(UI.btn(lab, () => this.setAct(ow, i, a), { small: true, primary: g.action(i).equals(a) && t.isHeroReady(i) }));
          add('Atacar', new Action(Act.ATTACK, null, -1, -1));
          for (const s of h.spells.keys()) if (g.canCast(h, s)) add('Hechizo: ' + Game.spellName(s), new Action(Act.SPELL, s, -1, -1));
          for (const s of Spell.values()) if (!h.spells.has(s) && g.canCast(h, s)) add('Hechizo: ' + Game.spellName(s) + (s === Spell.BLESSING && h.cls === HeroClass.CLERIC ? ' (quedan ' + h.blessingsLeft + ')' : ' (objeto)'), new Action(Act.SPELL, s, -1, -1));
          if (h.cls === HeroClass.CLERIC && h.healsLeft > 0) { add('Curar al más herido', new Action(Act.HEAL, null, -1, -1)); g.party.forEach((tg, t2) => { if (!tg.alive() || tg.petrified || tg.life >= tg.maxLife) return; add('Curar a ' + (t2 === i ? 'sí mismo' : tg.name) + ' (' + tg.life + '/' + tg.maxLife + ')', new Action(Act.HEAL, null, t2, -1)); }); }
          if (h.cls === HeroClass.BARBARIAN && !h.rageUsed) add('Furia', new Action(Act.RAGE, null, -1, -1));
          // p.73: romper la cadena del prisionero reemplaza el ataque (Ataque contra nivel 4; pícaros y bárbaros suman su nivel).
          if (g.prisonerChainedHere()) add('Romper la cadena (nivel 4' + (h.cls === HeroClass.ROGUE || h.cls === HeroClass.BARBARIAN ? ', +' + h.level : '') + ')', new Action(Act.FREE, null, -1, -1));
          if (h.itemCount(Item.Type.HEALING_POTION) > 0 && h.cls !== HeroClass.BARBARIAN && !h.potionDrunk) add('Beber poción', new Action(Act.POTION, null, -1, -1));
          // p.56: tomar lo útil del cuerpo de un caído cuesta el ataque del turno.
          for (const d of g.fallenHere()) if (g.canLootFallen(i, d)) add('Tomar del cuerpo de ' + g.party[d].name, new Action(Act.LOOT, null, d, -1));
          if (g.lanternOut()) add('Recoger la linterna', new Action(Act.LANTERN, null, -1, -1));
          if (h.shield) add(h.shieldOnBack ? 'Embrazar el escudo (p.80)' : 'Colgar el escudo (p.80)', new Action(Act.SHIELD, null, -1, -1));
          if (h.entity != null && !h.entityUsed) add('Invocar a la entidad', new Action(Act.ENTITY, null, -1, -1));
          add('Automático', Action.auto());
          hp.append(r);
        }
        box.append(hp);
      });
    }
    askUndo() {
      const g = this.game, t = this.table; let sc = Game.UndoScope.LAST;
      const ta = el('pre.undo-text'), why = el('input', { type: 'text', placeholder: 'Motivo', maxlength: 200 }), opts = el('div.undo-opts');
      const fill = () => { const d = g.undoDrops(sc).map(st => '• ' + st.desc), lg = g.undoLogLines(sc); let msg = 'Se deshará:\n' + d.join('\n'); if (lg.length) { msg += '\n\nLo que se anula del historial:\n' + lg.slice(0, 6).join('\n'); if (lg.length > 6) msg += '\n… y ' + (lg.length - 6) + ' líneas más'; } ta.textContent = msg; };
      for (const [s0, lab] of [[Game.UndoScope.LAST, 'Sólo la última decisión'], [Game.UndoScope.ENCOUNTER, 'Volver a antes del encuentro / combate (desaparecen los enemigos y el jefe)'], [Game.UndoScope.ROOM, 'Volver a la sala anterior (la sala nueva desaparece)']]) {
        const rb = el('input', { type: 'radio', name: 'undo-scope' }); rb.checked = s0 === sc; rb.disabled = !g.canUndo(s0); rb.addEventListener('change', () => { sc = s0; fill(); });
        opts.append(el('label.toggle', rb, el('span', { text: lab })));
      }
      fill();
      UI.modal({ title: 'Deshacer', content: el('div', opts, ta, el('p.sub', { text: t.solo() ? 'Escribe el motivo (queda en el historial):' : 'Escribe el motivo. Todos deben estar de acuerdo; el pedido y los votos quedan en el historial:' }), why),
        buttons: [{ label: 'Pedir deshacer', primary: true, onClick: () => { if (FAD.isBlank(why.value)) { UI.alert('Deshacer', 'Indica el motivo: queda registrado en el historial para que la jugada sea clara.'); return false; } this.act(() => t.requestUndo(t.active().id, why.value, sc)); } }, { label: 'Cancelar' }] });
    }
    undoVoteCard(box) {
      const t = this.table, th = UI.th;
      box.append(el('b', { text: 'Pedido para DESHACER de ' + t.players[t.undoRequester()].name + ': ' + t.undoDescription().join('; ') }), this.para('Motivo: ' + t.undoReason() + '. Se necesita el acuerdo de todos los jugadores; si alguien objeta, el pedido se rechaza y queda anotado.', 'sub'));
      for (const p of t.players) {
        if (p.id === t.undoRequester()) continue;
        const v = t.undoVoteOf(p.id);
        box.append(el('div.vote', el('b', { text: p.name + (v === TableSession.Vote.AGREE ? '  · de acuerdo' : v === TableSession.Vote.OBJECT ? '  · objeta' : '  …'), style: { color: UI.hex(p.color) } }),
          el('div.row', UI.btn('De acuerdo', () => this.act(() => t.undoVote(p.id, true)), { small: true, tint: th.good }), UI.btn('No', () => this.act(() => t.undoVote(p.id, false)), { small: true, tint: th.bad }))));
      }
      box.append(UI.btn('Retirar el pedido', () => { t.cancelUndo(); this.refresh(); }));
    }

    // ------------------------------------------------------------------ grupo
    buildParty() {
      const g = this.game, t = this.table, p = UI.clear(this.party);
      p.append(el('h3', { text: 'Grupo' })); const box = el('div.scroll'); p.append(box);
      g.party.forEach((h, i) => box.append(this.heroCard(h, i)));
      box.append(el('div.sub', { text: 'Oro del grupo: ' + g.gold() + ' gp   ·   Pistas: ' + g.cluesTotal() }));
      void t;
    }
    heroCard(h, i) {
      const g = this.game, t = this.table, th = UI.th, pc = h.dead ? '#808080' : UI.hex(t.ownerColor(i)), f = h.maxLife <= 0 ? 0 : Math.max(0, Math.min(1, h.life / h.maxLife));
      const st = h.dead ? '  muerto' : h.petrified ? '  (petrificado)' : '';
      const nameEl = el('button.linklike', { type: 'button', title: 'Ver la ficha de ' + h.name, onclick: () => UI.heroSheet(g, i) }, el('u', { text: h.name }), ' · ' + h.cls.label + ' ' + h.level + st);
      const c = el('div.hero-card', { style: { '--pc': pc } }, el('div.hc-top', UI.portrait(UI.heroArt(h.cls), h.cls.label[0], 40), el('div.hc-txt', nameEl, el('div.hc-sub', el('span', { text: (t.isCpu(i) ? 'Maneja: ' : 'Jugador: ') + t.ownerName(i), style: { color: pc } })))));
      if (h.active() && g.enc() != null && (g.phase() === Phase.ENCOUNTER || g.phase() === Phase.COMBAT)) {
        const am = g.attackBreakdown(h, g.enc(), g.round(), h.weapon), dm = g.defenseBreakdown(h, g.enc(), true), a = Game.sum(am), d = Game.sum(dm);
        const ord = g.phase() === Phase.COMBAT ? g.attackPosition(i) + '.º · ' : '';
        c.querySelector('.hc-sub').append(el('b.accent', { text: '  ' + ord + 'Atq ' + (a >= 0 ? '+' : '') + a + ' · Def ' + (d >= 0 ? '+' : '') + d, title: 'Ataque contra ' + g.enc().name + ': ' + Game.describe(am) + '\nDefensa: ' + Game.describe(dm) + '\nClic en el nombre para ver todas las habilidades.' }));
      }
      c.append(el('div.sub', { text: 'Vida ' + h.life + '/' + h.maxLife + '   Armadura ' + UI.armorName(h.armor) + (h.hasShieldUp() ? ' + escudo' : '') }));
      let eq = h.weapon == null ? '—' : h.weapon.name(); for (const it of h.items) eq += ' · ' + it.name; for (const [s, n] of h.spells) eq += ' · ' + Game.spellName(s) + '×' + n;
      c.append(el('div.gear', { text: eq, title: h.name + ': ' + eq }));
      c.append(el('div.lifebar', el('i', { style: { width: (f * 100) + '%', background: f > .5 ? th.good : f > .25 ? th.warn : th.bad } })));
      if (h.active()) {
        const lab = g.phase() === Phase.COMBAT ? (t.isHeroReady(i) ? 'Listo: ' : '') + this.actionName(g.action(i)) : 'Equipo';
        const b = UI.btn(t.isCpu(i) ? 'CPU · auto' : lab, () => this.heroMenu(i, b), { small: true, disabled: t.isCpu(i), cls: 'nokeys' });
        c.append(el('div.row', b, UI.btn('Mochila', () => UI.inventory(this, i), { small: true, cls: 'nokeys' })));
      }
      return c;
    }
    heroMenu(i, at) {
      const g = this.game, t = this.table, h = g.party[i], owner = t.ownerOf(i), it = []; if (t.isCpu(i)) return;
      const sa = (a) => () => this.setAct(owner, i, a);
      if (g.phase() === Phase.COMBAT) {
        it.push({ label: 'Automático (acción por defecto)', onClick: sa(Action.auto()) }, { label: 'Atacar', onClick: sa(new Action(Act.ATTACK, null, -1, -1)) });
        for (const s of Spell.values()) if (g.canCast(h, s)) it.push({ label: 'Lanzar ' + Game.spellName(s) + (h.spells.getOrDefault(s, 0) > 0 ? '' : s === Spell.BLESSING && h.cls === HeroClass.CLERIC ? ' (quedan ' + h.blessingsLeft + ')' : ' (objeto)'), onClick: sa(new Action(Act.SPELL, s, -1, -1)) });
        if (h.cls === HeroClass.CLERIC && h.healsLeft > 0) it.push({ label: 'Curar al más herido', onClick: sa(new Action(Act.HEAL, null, -1, -1)) });
        g.party.forEach((tg, t2) => { if (!tg.alive() || tg.petrified || tg.life >= tg.maxLife || !(h.cls === HeroClass.CLERIC && h.healsLeft > 0)) return; it.push({ label: 'Curar a ' + (t2 === i ? 'sí mismo' : tg.name) + ' (' + tg.life + '/' + tg.maxLife + ')', onClick: sa(new Action(Act.HEAL, null, t2, -1)) }); });
        if (h.cls === HeroClass.BARBARIAN) it.push({ label: 'Furia', onClick: sa(new Action(Act.RAGE, null, -1, -1)) });
        if (h.itemCount(Item.Type.HEALING_POTION) > 0 && !h.potionDrunk) it.push({ label: 'Beber poción', onClick: sa(new Action(Act.POTION, null, -1, -1)) });
        // CORE p.61: el grupo elige el orden en que atacan sus héroes.
        const pos = g.attackPosition(i);
        if (pos > 1) it.push({ label: 'Atacar antes (ahora ataca ' + pos + '.º)', onClick: () => this.act(() => this.game.actFirst(i)) });
        it.push({ label: 'Volver al orden de marcha para atacar', onClick: () => this.act(() => this.game.resetAttackOrder()) });
        if (h.shield) it.push({ label: h.shieldOnBack ? 'Embrazar el escudo (pierde el ataque, p.80)' : 'Colgar el escudo a la espalda (mano libre, pierde el ataque, p.80)', onClick: sa(new Action(Act.SHIELD, null, -1, -1)) });
        for (const d of g.fallenHere()) if (g.canLootFallen(i, d)) it.push({ label: 'Tomar del cuerpo de ' + g.party[d].name + ' (pierde el ataque, p.56)', onClick: sa(new Action(Act.LOOT, null, d, -1)) });
        if (g.prisonerChainedHere()) it.push({ label: 'Romper la cadena del prisionero (nivel 4, p.73)', onClick: sa(new Action(Act.FREE, null, -1, -1)) });
        if (g.lanternOut()) it.push({ label: 'Recoger la linterna (pierde el ataque)', onClick: sa(new Action(Act.LANTERN, null, -1, -1)) });
        if (h.entity != null && !h.entityUsed) it.push({ label: 'Invocar ' + (h.entity === 'ANGEL' ? 'al ángel (cura por completo al más herido)' : 'al demonio (4 heridas o hasta 6 secuaces)'), onClick: sa(new Action(Act.ENTITY, null, -1, -1)) });
      } else {
        const ga = (fn) => () => this.act(fn);
        h.weapons.forEach((w, k) => it.push({ label: 'Empuñar ' + w.name(), onClick: ga(() => this.game.setWeapon(i, k)) }));
        if (h.itemCount(Item.Type.HEALING_POTION) > 0 && h.cls !== HeroClass.BARBARIAN && !h.potionDrunk) it.push({ label: 'Beber poción', onClick: ga(() => this.game.usePotion(i)) });
        if (h.itemCount(Item.Type.BANDAGE) > 0) it.push({ label: 'Usar venda en sí mismo', onClick: ga(() => this.game.useBandage(i, i)) });
        if (h.cls === HeroClass.CLERIC && h.healsLeft > 0) g.party.forEach((tg, tt) => { if (tg.alive() && tg.life < tg.maxLife) it.push({ label: (tt === i ? 'Curarse' : 'Curar a ' + tg.name) + ' (vida ' + tg.life + '/' + tg.maxLife + ', quedan ' + h.healsLeft + ')', onClick: ga(() => this.game.useHealing(i, tt)) }); });
        if (g.canCast(h, Spell.BLESSING)) g.party.forEach((tg, tt) => { if (tg.alive() && (tg.cursed || tg.petrified)) it.push({ label: 'Bendecir a ' + tg.name + ' (' + (tg.petrified ? 'petrificado' : 'maldito') + ')', onClick: ga(() => this.game.useBlessing(i, tt)) }); });
        if (h.shield) it.push({ label: h.shieldOnBack ? 'Embrazar el escudo (ocupa una mano, p.80)' : 'Colgar el escudo a la espalda (mano libre, sin protección, p.80)', onClick: ga(() => this.game.setShieldOnBack(i, !h.shieldOnBack)) });
        // p.51: el Libro de Skalitos se lleva entero o se arrancan sus páginas como pergaminos para el grupo.
        const book = h.firstItem(Item.Type.BOOK_OF_SKALITOS);
        if (book != null) it.push({ label: 'Arrancar las páginas del Libro de Skalitos (' + Game.bookSpells(book).length + ' pergaminos para el grupo, p.51)', onClick: ga(() => this.game.tearBook(i)) });
        if (h.cls === HeroClass.HALFLING) for (const u of Hero.LuckUse.values()) if (u !== h.luckUse) it.push({ label: 'Suerte: ' + (({ NEVER: 'no usarla', DEFENSE: 'sólo en Defensa' })[u.name] || 'en Ataque y Defensa'), onClick: ga(() => this.game.setLuckUse(i, u)) });
        if (h.entity === 'ANGEL' && !h.entityUsed) g.party.forEach((tg, tt) => { if (tg.alive() && tg.life < tg.maxLife) it.push({ label: 'Llamar al ángel para curar a ' + tg.name, onClick: ga(() => this.game.useAngel(i, tt)) }); });
        if (!it.length) it.push({ label: 'Sin acciones disponibles', disabled: true });
      }
      UI.popup(at, it);
    }
  }
  UI.GameView = GameView;

  // ================================================================== FICHAS
  const sign = (v) => v >= 0 ? '+' + v : '−' + Math.abs(v);
  const section = (title, text) => UI.card(el('h3', { text: title }), UI.para(text));
  UI.heroSheet = function (g, idx) {
    const h = g.party[idx]; if (!h) return;
    const status = () => { if (h.dead) return g.bodyRecovered(idx) ? 'Caído · cuerpo fuera de la mazmorra' : 'Caído'; const s = []; if (h.petrified) s.push('petrificado'); if (h.cursed) s.push('maldito'); if (h.lame) s.push('cojo'); if (h.protect) s.push('protegido'); if (h.blessedTemple) s.push('bendecido por el templo'); return s.length ? 'En pie · ' + s.join(', ') : 'En pie'; };
    const th = UI.th, body = el('div.sheet-body');
    body.append(UI.card(el('div.row', UI.portrait(UI.heroArt(h.cls), h.cls.label[0], 96), el('div', el('h2', { text: h.name }), el('div.accent', { text: h.cls.label + ' · nivel ' + h.level + ' de ' + h.cls.maxLevel }), el('b', { text: status(), style: { color: h.dead ? th.bad : h.petrified || h.cursed ? th.warn : th.good } }), el('div', { text: 'Vida ' + h.life + ' / ' + h.maxLife + (h.extraLifeDiet > 0 ? ' (incluye +1 de la dieta)' : '') }), el('div.sub', { text: 'Oro ' + h.gold + ' gp' + (h.overloaded() ? ' · sobrecargado (−1 Defensa, p.68)' : '') + ' · pistas ' + h.clues + '/3' })))));
    let ab = UI.ClassInfo.summary(h.cls) + '\n'; for (const a of g.classAbilities(idx)) ab += '\n' + (a.active ? '● ' : '○ ') + a.name + ': ' + a.state + ' (' + a.page + ')';
    body.append(section('Habilidades de ' + h.cls.label.toLowerCase() + ' (p.11-18)', ab));
    if (g.enc() != null && h.active()) {
      const e = g.enc(), am = g.attackBreakdown(h, e, g.round(), h.weapon), dm = g.defenseBreakdown(h, e, true);
      let mb = 'Ataque ' + sign(Game.sum(am)) + ' con ' + (h.weapon == null ? 'las manos' : h.weapon.name()) + ': ' + Game.describe(am) + '\nDefensa ' + sign(Game.sum(dm)) + ': ' + Game.describe(dm) + ' (hay que superar el nivel ' + e.level + ', p.63)';
      if (h.cls.castsSpells()) { const sm = g.spellBreakdown(h, e, Spell.FIREBALL); mb += '\nHechizos ' + sign(Game.sum(sm)) + ': ' + Game.describe(sm); }
      body.append(section('Contra ' + e.name + ' (nivel ' + e.level + ')', mb));
    }
    let eq = 'Armadura: ' + UI.armorName(h.armor) + (h.shield ? ' · escudo' + (h.hasShieldUp() ? '' : ' (no cuenta con el arma actual)') : '') + '\n';
    for (const w of h.weapons) eq += '· ' + (w.name() + ' · ' + (({ HAND: 'de mano', LIGHT: 'ligera (−1)', TWO_HANDED: 'a dos manos (+1)', BOW: 'arco (a distancia)' })[w.size().name] || 'honda (a distancia, −1)')) + (w.crushing() ? ' · aplastante' : ' · cortante') + (w.magicBonus() > 0 ? ' · mágica +' + w.magicBonus() : '') + (w.enchantedTwoDice() ? ' · encantada' : '') + (w === h.weapon ? ' (en mano)' : '') + '\n';
    if (!h.weapons.length) eq += 'Sin armas (−2 al Ataque, p.21)\n';
    if (g.lanternBearer() === idx) eq += 'Lleva la linterna (ocupa una mano, p.19-21)\n';
    body.append(section('Equipo', eq.trim()));
    let it = ''; for (const i of h.items) it += '· ' + i.name + (i.uses > 1 ? ' (' + i.uses + ' usos)' : '') + (i.value > 0 && (i.type === Item.Type.GEM || i.type === Item.Type.JEWELRY) ? ' · ' + i.value + ' gp' : '') + '\n';
    body.append(section('Mochila', it === '' ? 'Vacía.' : it.trim()));
    let us = '';
    if (h.spells.size) us += 'Hechizos preparados: ' + h.spells.entries().map(([s, n]) => Game.spellName(s) + ' ×' + n).join(', ') + ' (p.59-60)\n';
    if (h.cls === HeroClass.CLERIC) us += 'Curaciones: ' + h.healsLeft + ' · Bendiciones: ' + h.blessingsLeft + ' (p.12)\n';
    if (h.cls === HeroClass.HALFLING) us += 'Suerte: ' + h.luck + ' punto(s) · uso: ' + (({ NEVER: 'no usarla', DEFENSE: 'sólo en Defensa' })[h.luckUse.name] || 'Ataque y Defensa') + ' (p.18)\n';
    if (h.cls === HeroClass.BARBARIAN) us += 'Furia: ' + (h.rageUsed ? 'usada' : 'disponible') + ' (p.15)\n';
    us += 'Poción de esta aventura: ' + (h.potionDrunk ? 'ya bebida' : 'sin beber');
    body.append(section('Usos', us));
    let sc = ''; for (const s of h.secrets) sc += '· ' + s + '\n';
    if (h.entity != null) sc += 'Entidad: ' + (h.entity === 'ANGEL' ? 'ángel' : 'demonio') + (h.entityUsed ? ' (ya invocada)' : ' (sin usar)') + '\n';
    if (h.dragonSlayer) sc += 'Linaje de asesinos de dragones (+1 Ataque y Defensa contra dragones)\n';
    if (h.adventures > 0) sc += 'Aventuras jugadas: ' + h.adventures + '\n';
    body.append(section('Secretos y campaña (p.71-74, p.82)', sc === '' ? 'Todavía ninguno.' : sc.trim()));
    UI.modal({ title: 'Ficha de ' + h.name, content: body, buttons: [{ label: 'Cerrar', primary: true }] });
  };
  const TRAITS = { UNDEAD: 'no-muerto (aplastantes +1; Bendición y agua bendita)', CRUSH_PLUS1: 'armas aplastantes +1', ARROW_MINUS1: 'flechas −1', HATED_BY_DWARF: 'el enano lo odia', HATED_BY_ELF: 'el elfo lo odia', HATES_HALFLING: 'odia al halfling', NO_MORALE: 'no prueba la moral', SPELL_IMMUNE: 'inmune a los hechizos', SPELL_MINUS1: 'hechizos −1', SPELL_MORALE: 'un hechizo lo obliga a probar la moral', REGEN: 'se regenera', POISON2: 'veneno', POISON3: 'veneno', POISON3_HALFLING: 'veneno (el halfling resiste mejor)', GAZE_STONE: 'mirada que petrifica', GAZE_LIFE: 'mirada que quita vida', FIRE_BREATH: 'aliento de fuego', BREATH: 'aliento', DRAGON: 'dragón', NO_RANGED: 'sin ataques a distancia', NO_MAGIC: 'su tesoro nunca es mágico', NO_MAGIC_2D6: 'tesoro: sin objetos mágicos', WEBS: 'telarañas', CHARGE_MINUS1: 'carga: −1 a la Defensa en la primera ronda', CHAOS_POWERS: 'poderes del caos', SURPRISE_1IN6: 'puede sorprender (1 en 6)', MUMMY_CONTAGION: 'contagio de momia', INFECT: 'contagio', IRON_EATER: 'devora el metal', FIREBALL_PLUS2: 'Bola de fuego +2', GREMLINS: 'roban en vez de pelear', NO_COMBAT: 'no se combate', STATUE: 'estatua animada' };
  const traits = (d) => { const l = []; for (const t of [...d.tags].sort()) { const s = TRAITS[t]; if (s && !l.includes(s)) l.push(s); } return l.join(' · '); };
  const kindName = (e) => e.isFinal ? 'Jefe Final' : ({ VERMIN: 'Bichos y alimañas', MINION: 'Secuaces', BOSS: 'Jefe', WEIRD: 'Monstruo extraño' })[e.def.kind.name];
  UI.enemyCard = function (e) {
    const d = e.def;
    const c = el('button.enemy-card', { type: 'button', title: 'Clic para ver la ficha completa de ' + e.name, onclick: () => UI.enemySheet(e) },
      UI.portrait(UI.monsterArt(d.id), d.name[0], 64),
      el('div', el('b', { text: e.name }), el('div.accent', { text: kindName(e) + ' · nivel ' + e.level + ' · ' + (e.boss() ? 'vida ' + e.life + '/' + e.maxLife + ' · ' + e.attacks + ' ataque(s)' : e.count + ' de ' + e.initial + ' en pie') }),
        el('div.sub', { text: 'Daño ' + d.damage + ' · tesoro ' + (d.treasureRolls === 0 ? 'ninguno' : d.treasureRolls + ' tirada(s)' + (d.treasureMod !== 0 ? (d.treasureMod > 0 ? ' +' : ' ') + d.treasureMod : '')) + (e.noMorale || d.has('NO_MORALE') ? ' · sin moral' : ' · moral ' + (d.moraleMod >= 0 ? '+' : '') + d.moraleMod) }),
        traits(d) ? el('div.sub.small', { text: traits(d) }) : null));
    return c;
  };
  UI.enemySheet = (e) => UI.monsterSheet(e.def, e);
  /**
   * Ficha completa de un monstruo (Fichas.showMonster): a la izquierda su carta; a la derecha los datos con los que juega el
   * motor (CORE). Con un encuentro en curso (e != null) se agregan nivel, vida y cantidad actuales. Si la carta impresa difiere
   * del CORE con fe de erratas, se indica en «Diferencias con la carta»: manda el CORE.
   */
  UI.monsterSheet = function (def, e) {
    const RT = FAD.ReactionTable.Type, page = ({ VERMIN: 'tabla p.43', MINION: 'tabla p.44-45', BOSS: 'tabla p.46-47', WEIRD: 'tabla p.48-49' })[def.kind.name];
    const name = e ? e.name : def.name, kind = e ? kindName(e) : ({ VERMIN: 'Bichos y alimañas', MINION: 'Secuaces', BOSS: 'Jefe', WEIRD: 'Monstruo extraño' })[def.kind.name];
    let rx = '';
    for (let r = 1; r <= 6; r++) {
      const x = def.reactions.at(r); if (!x) { rx += r + ': sin definir\n'; continue; }
      let s; switch (x.type) { case RT.FLEE: s = 'huye'; break; case RT.FLEE_IF_OUTNUMBERED: s = 'huye si el grupo los supera en número'; break; case RT.FIGHT: s = 'pelea'; break; case RT.FIGHT_TO_DEATH: s = 'pelea hasta la muerte'; break; case RT.QUEST: s = 'ofrece una misión'; break; case RT.SLEEPING: s = 'duerme'; break;
        default: s = 'acepta un soborno (' + ({ PER_CREATURE: x.gp + ' po por criatura', PER_CREATURE_D6: 'd6 po por criatura', TOTAL: x.gp + ' po en total', TOTAL_D6: 'd6 po en total', TOTAL_6D6: '6d6 po', DRAGON: 'la mitad del oro o un objeto mágico' })[x.bribe.name] + ')'; }
      rx += r + ': ' + s + '\n';
    }
    const tr = traits(def), noMorale = (e && e.noMorale) || def.has('NO_MORALE'), diff = FAD.MonsterCards.difference(def.id), cardV = UI.cardView(def.id, 380);
    const body = el('div.sheet-body',
      UI.card(el('div.row', cardV ? null : UI.portrait(UI.monsterArt(def.id), def.name[0], 140), el('div', el('h2', { text: name }), el('div.accent', { text: kind + ' · ' + page }),
        el('div', { text: e ? 'Nivel ' + e.level + (e.boss() ? ' · vida ' + e.life + '/' + e.maxLife + ' · ' + e.attacks + ' ataque(s) por ronda' : ' · ' + e.count + ' de ' + e.initial + ' en pie')
          : 'Nivel ' + def.level + (def.isBossLike() ? ' · vida ' + def.life + ' · ' + def.attacks + ' ataque(s) por ronda' : ' · cantidad ' + def.count) }),
        el('div.sub', { text: 'Daño por golpe: ' + def.damage })))),
      section('Reacciones (d6, p.29-31)', rx.trim()), section('Rasgos', tr === '' ? 'Sin rasgos especiales.' : tr.split(' · ').join('\n')),
      section('Tesoro y moral', 'Tesoro: ' + (def.treasureRolls === 0 ? 'ninguno' : def.treasureRolls + ' tirada(s) en la tabla de tesoros' + (def.treasureMod !== 0 ? ' con ' + (def.treasureMod > 0 ? '+' : '') + def.treasureMod : '') + ' (p.41)') + '\nMoral: ' + (noMorale ? 'no la prueba (pelea hasta el final)' : 'modificador ' + (def.moraleMod >= 0 ? '+' : '') + def.moraleMod + ' (p.27)')),
      diff ? section('Diferencias con la carta', diff) : null);
    UI.modal({ title: 'Ficha de ' + name, content: cardV ? el('div.monster-sheet', el('div.monster-card', cardV), body) : body, wide: !!cardV, buttons: [{ label: 'Cerrar', primary: true }] });
  };

  // ================================================================== MOCHILA
  UI.inventory = function (view, hero) {
    let sel = hero, msg = '', h;
    const content = el('div.inventory');
    const outside = () => view.game.phase() !== Phase.COMBAT && view.game.phase() !== Phase.SETUP;
    const done = (fn, okMsg, badMsg) => { let ok = false; view.app.act(() => { ok = fn(); }); msg = ok ? okMsg : badMsg; view.refresh(); build(); };
    const build = () => {
      const g = view.game, t = view.table, hh = g.party[sel]; UI.clear(content);
      content.append(el('p.sub', { text: outside() ? 'Revisa el equipo y usa objetos. Estas acciones no consumen ronda de combate.' : 'En combate sólo se puede ver el equipo. Las pociones se eligen como acción del héroe (tarjeta del grupo).' }));
      const tabs = el('div.row.tabs'); g.party.forEach((x, i) => tabs.append(UI.btn(x.name, () => { sel = i; msg = ''; build(); }, { primary: i === sel, small: true }))); content.append(tabs);
      if (msg) content.append(el('b.accent', { text: msg }));
      const body = el('div.inv-body'); content.append(body);
      body.append(el('h3', { text: hh.name + ' — ' + hh.cls.label + ' nivel ' + hh.level }), el('p.sub', { text: 'Vida ' + hh.life + '/' + hh.maxLife + ' · Armadura ' + UI.armorName(hh.armor) + (hh.shield ? ' + escudo' : '') + ' · Oro propio ' + hh.gold + ' gp' + (hh.overloaded() ? ' (lleva más de 200: -1 a la Defensa, p.68)' : '') + ' · Oro del grupo ' + g.gold() + ' gp' + (hh.cursed ? ' · MALDITO' : '') + (hh.petrified ? ' · PETRIFICADO' : '') + (hh.dead ? ' · MUERTO' : '') }));
      // Se puede repartir lo que lleva si está vivo, o si su cuerpo está con el grupo (ni abandonado en una sala, p.66, ni ya repartido).
      const lootable = hh.alive() || (g.fallenLeftAt(sel) < 0 && !g.bodyRecovered(sel));
      const giveTo = (label, fn, ok, tag) => { const r = el('div.row.wrap', el('span.sub', { text: label })); g.party.forEach((tg, tt) => { if (tt === sel || !tg.alive() || (ok && !ok(tg))) return; r.append(UI.btn(tg.name + (tag ? tag(tg) : ''), () => fn(tt, tg), { small: true })); }); return r.children.length > 1 ? r : null; };
      if (g.fallenLeftAt(sel) >= 0) body.append(el('p.warn', { text: 'Su cuerpo, su equipo y su tesoro quedaron en la sala #' + (g.fallenLeftAt(sel) + 1) + ': hay que volver y vencer a los monstruos para recuperarlos (p.66).' }));
      // Armadura y escudo (FAQ p.83): se pasan sólo entre personajes de la misma complexión y fuera de combate.
      if (outside() && lootable && (hh.armor !== FAD.Armor.NONE || hh.shield)) {
        const ar = el('div.row.wrap', el('span.sub', { text: '   Pasar:' }));
        g.party.forEach((tg, tt) => {
          if (tt === sel) return;
          if (hh.armor !== FAD.Armor.NONE && g.armorCheck(sel, tt) == null) ar.append(UI.btn('Armadura a ' + tg.name, () => done(() => view.game.giveArmor(sel, tt), hh.name + ' pasa la armadura a ' + tg.name + '.', 'No se pudo pasar la armadura.'), { small: true }));
          if (hh.shield && g.shieldCheck(sel, tt) == null) ar.append(UI.btn('Escudo a ' + tg.name, () => done(() => view.game.giveShield(sel, tt), hh.name + ' pasa el escudo a ' + tg.name + '.', 'No se pudo pasar el escudo.'), { small: true }));
        });
        if (ar.children.length > 1) body.append(ar);
      }
      body.append(el('h4', { text: 'Armas' })); if (!hh.weapons.length) body.append(el('p.sub', { text: 'Sin armas.' }));
      hh.weapons.forEach((wp, k) => {
        const cur = wp === hh.weapon;
        body.append(el('div.row', UI.btn(cur ? 'En mano' : 'Empuñar', () => done(() => view.game.setWeapon(sel, k), hh.name + ' empuña ' + wp.name() + '.', 'No se puede cambiar de arma ahora.'), { small: true, primary: !cur, disabled: !(outside() && !cur && hh.active()) }), el('b', { text: wp.name() })), el('p.sub', { text: '   ' + UI.ClassInfo.weapon(wp) }));
        // B6 (p.56) y FAQ p.83: un arma se entrega a quien pueda empuñarla; un héroe vivo conserva al menos una.
        if (outside() && lootable && !(hh.alive() && hh.weapons.length === 1)) { const r = giveTo('   Entregar a:', (tt, tg) => done(() => view.game.giveWeapon(sel, k, tt), hh.name + ' entrega ' + wp.name() + ' a ' + tg.name + '.', 'No se pudo entregar el arma (no tiene espacio).'), (tg) => Game.canWield(tg.cls, wp), (tg) => Game.countsAsLight(tg.cls, wp) ? ' (cuenta como ligera)' : ''); if (r) body.append(r); }
      });
      body.append(el('h4', { text: 'Objetos hallados y comprados' })); if (!hh.items.length) body.append(el('p.sub', { text: 'Sin objetos.' }));
      hh.items.slice().forEach((it) => {
        const extra = it.type === Item.Type.BOOK_OF_SKALITOS ? ' (' + Game.bookSpells(it).map(s => Game.spellName(s)).join(', ') + ')' : it.uses > 0 && it.type !== Item.Type.RING_OF_TELEPORT ? ' (' + it.uses + ')' : '';
        const r = el('div.row.wrap', el('b', { text: it.name + extra }));
        if (it.type === Item.Type.BOOK_OF_SKALITOS) r.append(UI.btn('Arrancar las páginas', () => done(() => view.game.tearBook(sel), 'Las páginas del libro se reparten como pergaminos (p.51).', 'No se puede arrancar las páginas ahora (en combate no).'), { small: true, primary: true, disabled: !(outside() && hh.alive()) }));
        if (it.type === Item.Type.HEALING_POTION) r.append(UI.btn('Beber', () => done(() => view.game.usePotion(sel), hh.name + ' bebe la poción y recupera toda su vida.', 'No se puede beber ahora (vida completa, bárbaro o combate: use la acción del héroe).'), { small: true, primary: true, disabled: !(hh.cls !== HeroClass.BARBARIAN && hh.life < hh.maxLife && hh.active() && g.phase() !== Phase.COMBAT) }));
        if (it.type === Item.Type.BANDAGE) g.party.forEach((x, tt) => { if (!x.alive() || x.life >= x.maxLife) return; r.append(UI.btn('Vendar a ' + x.name, () => done(() => view.game.useBandage(sel, tt), x.name + ' recupera 1 de vida.', 'No se pudo usar la venda.'), { small: true, disabled: !outside() })); });
        body.append(r, el('p.sub', { text: '   ' + UI.ClassInfo.item(it) }));
        if (outside() && hh.alive() && lootable) { const ix = hh.items.indexOf(it); const gr = giveTo('   Entregar a:', (tt, tg) => done(() => view.game.giveItem(sel, ix, tt), hh.name + ' entrega ' + it.name + ' a ' + tg.name + '.', 'No se pudo entregar el objeto.')); if (gr) body.append(gr); }
        else if (outside() && !hh.alive() && lootable) { const ix = hh.items.indexOf(it); const gr = giveTo('   Recoger (equipo del caído, p.56):', (tt, tg) => done(() => view.game.giveItem(sel, ix, tt), tg.name + ' recoge ' + it.name + '.', 'No se pudo recoger el objeto.')); if (gr) body.append(gr); }
      });
      let gemv = 0; for (const it of hh.items) if (it.type === Item.Type.GEM || it.type === Item.Type.JEWELRY) gemv += it.value;
      if (gemv > 0) body.append(el('p.good', { text: 'Valor de gemas y joyas que lleva: ' + gemv + ' gp (se cuenta al final de la aventura).' }));
      if (outside() && hh.gold > 0 && lootable) {
        const amt = el('input', { type: 'number', min: 1, max: hh.gold, value: Math.min(hh.gold, 50), style: { width: '8ch' } });
        const r = giveTo('Pasar', (tt, tg) => { const n = Math.max(0, Math.floor(+amt.value || 0)); done(() => view.game.giveGold(sel, n, tt), hh.name + ' pasa ' + n + ' po a ' + tg.name + '.', 'No se pudo pasar el oro.'); });
        if (r) { r.insertBefore(amt, r.children[1]); r.insertBefore(el('span.sub', { text: 'po a:' }), r.children[2]); body.append(el('h4', { text: 'Oro (cada héroe lleva el suyo, p.24)' }), r); }
      }
      if (hh.spells.size) {
        body.append(el('h4', { text: 'Hechizos preparados' }));
        for (const [s, n] of hh.spells) body.append(el('div', { text: '• ' + Game.spellName(s) + ' ×' + n + (g.canCast(hh, s) ? '' : '  (no puede lanzarlo ahora)') }));
        if (g.party.some(x => x.cursed || x.petrified) && hh.spells.has(Spell.BLESSING)) { const r = el('div.row.wrap'); g.party.forEach((x, tt) => { if (!(x.cursed || x.petrified)) return; r.append(UI.btn('Bendecir a ' + x.name, () => done(() => view.game.useBlessing(sel, tt), x.name + ' queda libre de maldición o piedra.', 'No se pudo bendecir.'), { small: true, disabled: !outside() })); }); body.append(r); }
      }
      if (hh.cls === HeroClass.CLERIC) {
        body.append(el('h4', { text: 'Curación (quedan ' + hh.healsLeft + ')' })); const r = el('div.row.wrap');
        g.party.forEach((x, tt) => { if (!x.alive() || x.life >= x.maxLife) return; r.append(UI.btn('Curar a ' + x.name, () => done(() => view.game.useHealing(sel, tt), hh.name + ' cura a ' + x.name + '.', 'No se pudo curar.'), { small: true, disabled: !(outside() && hh.healsLeft > 0 && hh.active()) })); });
        if (g.canCast(hh, Spell.BLESSING)) g.party.forEach((x, tt) => { if (x.alive() && (x.cursed || x.petrified)) r.append(UI.btn('Bendecir a ' + x.name, () => done(() => view.game.useBlessing(sel, tt), x.name + ' queda libre de maldición o piedra.', 'No se pudo bendecir.'), { small: true, disabled: !outside() })); });
        body.append(r);
      }
      if (hh.cls === HeroClass.ELF && hh.shield && outside()) body.append(el('div.row', UI.btn(hh.shieldOnBack ? 'Embrazar el escudo (no podrá lanzar hechizos)' : 'Colgar el escudo a la espalda (para lanzar hechizos)', () => done(() => view.game.setShieldOnBack(sel, !hh.shieldOnBack), 'Hecho (p.16).', 'No se puede ahora.'), { small: true })));
      if (hh.cls === HeroClass.HALFLING) { const r = el('div.row.wrap', el('span.sub', { text: 'Suerte (p.18):' })); for (const u of Hero.LuckUse.values()) r.append(UI.btn(({ NEVER: 'no usarla', DEFENSE: 'sólo en Defensa' })[u.name] || 'Ataque y Defensa', () => done(() => view.game.setLuckUse(sel, u), 'Uso de la Suerte actualizado.', 'No se pudo cambiar.'), { small: true, primary: hh.luckUse === u })); body.append(r); }
      if (g.phase() === Phase.EXPLORE) {
        const order = () => view.game.party.map(x => x.name).join(', ');
        body.append(el('h4', { text: 'Orden de marcha' }), el('p.sub', { text: 'El primero abre las puertas y recibe primero los ataques por sorpresa; el último cierra la marcha. Cambia a ' + hh.name + ' de lugar:' }));
        const r = el('div.row');
        if (sel > 0) r.append(UI.btn('← Adelantar', () => { const s0 = sel; let ok = false; view.app.act(() => { ok = view.game.swapOrder(s0, s0 - 1); }); if (ok) sel = s0 - 1; msg = 'Orden: ' + order(); view.refresh(); build(); }, { small: true }));
        if (sel < g.party.length - 1) r.append(UI.btn('Retrasar →', () => { const s0 = sel; let ok = false; view.app.act(() => { ok = view.game.swapOrder(s0, s0 + 1); }); if (ok) sel = s0 + 1; msg = 'Orden: ' + order(); view.refresh(); build(); }, { small: true }));
        body.append(r);
      }
      if (t && t.isCpu(sel)) { for (const b of body.querySelectorAll('button')) b.disabled = true; body.append(el('b.warn', { text: hh.name + ' lo maneja la CPU: sus acciones y su equipo no se pueden modificar.' })); }
    };
    build();
    h = UI.modal({ title: 'Mochila del grupo', content, buttons: [{ label: 'Cerrar', primary: true }] }); void h;
  };

  // ================================================================== HOJA DE REGISTRO
  UI.ledgerDialog = function (game) {
    const boxes = el('div.boxes'); for (let i = 0; i < 10; i++) boxes.append(el('span' + (i < game.minionTally() ? '.on' : ''), { text: String(i + 1) }));
    const col = el('div.ledger', el('h3', { text: 'Esbirros y alimañas superados (p.57)' }), boxes, el('p.sub', { text: 'Al completar 10 casillas: tirada de XP con −1 y la cuenta vuelve a cero.' }),
      el('h3', { text: 'Jefes y monstruos raros hallados: ' + game.bossesMet() + '   ·   Pistas del grupo: ' + game.cluesTotal() + ' (3 en un héroe = gran secreto, p.71)' }), el('p.sub', { text: 'Tirada de Jefe Final: d6 + jefes ya hallados; con 6 o más es el Jefe Final (p.54).' }),
      el('h3', { text: 'Registro de lo ocurrido y por qué' }));
    const all = game.ledger();
    if (!all.length) col.append(el('p.sub', { text: 'Todavía no hay asientos: aparecerán con cada encuentro, tirada de XP y pista.' }));
    for (let i = all.length - 1; i >= 0; i--) { const l = all[i]; col.append(el('div.led-row', el('b.accent', { text: l.kind }), el('span', { text: l.text }), el('b.sub', { text: l.cite }))); }
    UI.modal({ title: 'Hoja de registro', wide: true, content: col, buttons: [{ label: 'Cerrar', primary: true }] });
  };
})(globalThis.FAD);
