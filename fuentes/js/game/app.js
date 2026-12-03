/*
 * app.js — Controlador principal (equivale a fad.Main.App): portada, preparación, mesa y resultados; ajustes persistentes;
 * guardar y cargar partidas (con exportar/importar a archivo); héroes guardados; packs y Taller; acerca de; catálogo de casillas;
 * modo soporte (la mesa se reconstruye y repite la jugada cuando hace falta un dato del jugador); atajos de teclado globales.
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, el = UI.el, { Game, TableSession, SaveData, SaveStore, HeroStore, PackRegistry, Pack, KV, ManualRng, RandomRng } = FAD;

  /** Ajustes de la app (se recuerdan en el navegador). Las reglas configurables se vuelcan a Game.Settings. */
  const E = globalThis.GameEngine;
  class AppSettings {
    constructor(kv) {
      this.kv = kv;
      Object.assign(this, AppSettings.DEFAULTS);
      // Los ajustes guardados se leen con lista blanca de claves y tipos (pickTyped): una entrada dañada o manipulada en el
      // almacenamiento no puede agregar propiedades, cambiar el prototipo ni meter valores fuera de rango.
      try { const o = E.pickTyped(JSON.parse(kv.get('fad.settings') || '{}'), AppSettings.DEFAULTS); Object.assign(this, o); } catch (e) { /* ajustes dañados: valores por defecto */ }
      if (!['FULL', 'FAST', 'INSTANT'].includes(this.presentation)) this.presentation = 'FULL';
      this.diceSpeed = Math.max(.25, Math.min(4, this.diceSpeed));
      this.packs = new PackRegistry(); this.packs.bindStorage(kv);
      this.support = false; this.supportFlags = new FAD.SupportFlags(); this.asker = new UI.SupportAsker(this.supportFlags);
    }
    save() { const o = {}; for (const k of Object.keys(AppSettings.DEFAULTS)) if (k !== 'seed') o[k] = this[k]; try { this.kv.set('fad.settings', JSON.stringify(o)); } catch (e) { /* sin espacio: siguen en memoria */ } }
    newRng(support, seed, store) { return support ? new ManualRng(store, new RandomRng(BigInt(seed)), this.asker, this.supportFlags) : new RandomRng(BigInt(seed)); }
    applyTo(g) { g.settings.xpExplodes = this.xpExplodes; g.settings.dwarfDefVsOgre = this.dwarfDefVsOgre; g.settings.verminCountsForTally = this.verminCountsForTally; g.settings.closedDoors = this.closedDoors; g.settings.trackArrows = this.trackArrows; g.packMonsters.length = 0; g.packMonsters.push(...this.packs.activeMonsters()); }
  }  AppSettings.DEFAULTS = Object.freeze({ dark: true, quickMode: false, passScreen: true, sound: true, music: true, shake: true, combatMusic: true, musicMuted: false, sfxMuted: false, presentation: 'FULL', diceSpeed: 1.0, xpExplodes: false, dwarfDefVsOgre: false, verminCountsForTally: true, closedDoors: false, trackArrows: false, seed: '' });

  UI.AppSettings = AppSettings;

  class App {
    constructor() {
      this.kv = new KV('');
      this.cfg = new AppSettings(this.kv); UI.applyTheme(this.cfg.dark);
      this.store = new SaveStore(this.kv); this.heroStore = new HeroStore(this.kv);
      this.root = document.getElementById('app'); this.view = null; this.game = null; this.table = null;
      this.overlay = new GameEngine.gfx.Overlay(); UI.fx = new UI.Fx();
      this.installKeys();
      // Registro de errores no previstos (ErrorLog de Java): se guardan en el navegador y la primera vez se avisa, con la
      // opción de descargar el registro para enviarlo.
      GameEngine.errorLog.install({ kv: this.kv, key: 'fad.errores.log', version: FAD.AppInfo.VERSION, onFirst: (err, saved) => UI.errorNotice(err, saved) });
      // Autoguardado de la última partida. beforeunload no llega en móviles cuando el sistema cierra la pestaña en segundo
      // plano, así que también se guarda al ocultarse la página (pagehide / visibilitychange). Sólo si hubo jugadas nuevas.
      const autosave = () => { if (this.game && this.table && this.gameView) this.rememberLast(this.game, this.table); };
      window.addEventListener('beforeunload', autosave); window.addEventListener('pagehide', autosave);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autosave(); });
      if (!this.kv.persistent()) setTimeout(() => UI.toast('El navegador no permite guardar datos en este sitio: las partidas durarán sólo esta sesión. Use «Exportar» para conservarlas.', 'warn'), 600);
    }
    show(viewEl) { UI.clear(this.root).append(viewEl); }
    start() {
      document.title = FAD.AppInfo.title();
      // Control de coherencia: game-engine.js y game.js deben salir del mismo armado. Si el navegador conserva en caché un
      // archivo anterior o se mezclaron archivos de entregas distintas, se avisa en pantalla.
      const eb = GameEngine.BUILD, gb = FAD.BUILD;
      if (eb && gb && eb !== gb) setTimeout(() => UI.toast('game-engine.js y game.js son de entregas distintas (' + eb + ' / ' + gb + '). Copien juntos los archivos de la misma entrega y recarguen con Ctrl+F5.', 'warn', 12000), 600);
      GameEngine.device.onBack = () => { if (this.gameView) this.gameView.menu(this.gameView.header.querySelector('.tools .btn:last-child') || this.gameView.header, false); };
      GameEngine.device.onChange(() => { if (this.gameView) this.gameView.layout(true); });
      this.title();
    }
    // ------------------------------------------------------------------ portada
    title() {
      if (this.gameView) { this.gameView.shutdown(); this.gameView = null; }
      this.game = null; this.table = null;
      // Portada igual a TitlePanel: cuatro retratos del libro (ancho = 1/9 de la pantalla entre 70 y 120 px, alto ×1,3),
      // título dorado, subtítulo, menú de 280 px y créditos al pie. Las medidas están en la hoja de estilos (rem y vw).
      const pics = el('div.title-pics'); for (const c of [FAD.HeroClass.WARRIOR, FAD.HeroClass.CLERIC, FAD.HeroClass.ROGUE, FAD.HeroClass.WIZARD]) pics.append(UI.portrait(UI.heroArt(c), c.label[0]));
      const menu = el('div.title-menu');
      const items = [['Partida completa', () => { this.cfg.support = false; this.newSetup(); }, true], ['Modo soporte', () => { this.cfg.support = true; this.newSetup(); }], ['Cargar partida', () => this.loadGame()], ['Packs y Taller', () => this.openPacks()], ['Ajustes', () => this.openSettings()], ['Acerca de', () => this.openAbout()]];
      for (const [l, f, p] of items) menu.append(UI.btn(l, f, { primary: p }));
      const v = el('div.title-screen', el('div.title-top', pics, el('h1.title-text', { text: 'FOUR AGAINST DARKNESS' }), el('div.title-sub', { text: 'Mesa digital cooperativa · de 1 a 4 jugadores en un solo dispositivo' })), menu,
        el('div.title-foot', el('div.foot-name', { text: FAD.AppInfo.NAME }), el('b.foot-ver', { text: 'Versión ' + FAD.AppInfo.VERSION + '  ·  Autor: ' + FAD.AppInfo.AUTHOR }), el('div', { text: 'Basado en el libro base (Core) de Four Against Darkness, de Andrea Sfiligoi (Ganesha Games) · proyecto de aficionado, no oficial' })));
      this.show(v); UI.numberKeys(menu);
    }
    newSetup() { this.setup = new UI.SetupView(this); this.show(this.setup.root); }
    // ------------------------------------------------------------------ mesa
    startGame(g, t) {
      if (this.gameView) this.gameView.shutdown();
      this.game = g; this.table = t;
      t.onRewind = (ng) => setTimeout(() => this.undone(ng, t), 0);
      this.gameView = new UI.GameView(this, g, t); this.show(this.gameView.root); this.gameView.applySettings(); this.gameView.refresh();
    }
    undone(g, t) { this.startGame(g, t); this.gameView.afterRestore(); this.gameView.refresh(); }
    gameOver(g, t) {
      if (this.gameView) this.gameView.shutdown();
      this.rememberLast(g, t); this.results = new UI.ResultsView(this, g, t); this.show(this.results.root);
    }
    rememberLast(g, t) {
      if (!g || !t) return;
      // Huella del progreso (estado del juego, cantidad de jugadas y registro de la mesa): si no cambió desde el último
      // autoguardado no se vuelve a capturar ni a escribir (pagehide y visibilitychange suelen llegar juntos).
      let mark; try { mark = g.stateDigest() + '|' + g.exportSteps().length + '|' + t.tableLog().length + '|' + t.activeIndex(); } catch (e) { mark = null; }
      if (mark != null && this.lastSaved && this.lastSaved.g === g && this.lastSaved.mark === mark) return;
      try { this.store.saveLast(SaveData.capture(g, t, this.cfg.packs, 'Última partida jugada')); this.lastSaved = { g, mark }; } catch (e) { /* nunca interrumpe */ }
    }
    /** Reconstruye la partida en curso a partir de su diario (modo soporte: antes de repetir una jugada con el dato del jugador). */
    rebuildFromJournal(g) {
      const ng = g.factory(); ng.factory = g.factory;
      for (const st of g.journal) { st.fn(ng); ng.drainCues(); }
      return ng;
    }
    /**
     * Ejecuta una acción de la mesa. En el modo soporte el motor puede pedir un dato (dado o sala físicos): entonces se deshace
     * el intento (la mesa vuelve a su estado previo y la partida se reconstruye con el diario), se pregunta y se repite la acción.
     */
    act(fn) {
      const t = this.table, g = this.game, snap = t ? this.snapTable(t) : null;
      try { fn(); return true; }
      catch (e) {
        if (!(e instanceof UI.NeedInput)) { console.error(e); GameEngine.errorLog.record(e, 'jugada'); UI.alert('Error', 'La jugada no pudo completarse: ' + e.message); return false; }
        const ng = this.rebuildFromJournal(g);
        if (t) { this.restoreTable(t, snap); t.game = ng; }
        this.game = ng; if (this.gameView) this.gameView.rebind(ng);
        UI.askSupport(e.req, this.cfg.supportFlags, (v) => { this.cfg.asker.queue.push(v); this.act(fn); if (this.gameView) this.gameView.refresh(); });
        return false;
      }
    }
    snapTable(t) { return { active_: t.active_, proposal_: t.proposal_, proposer_: t.proposer_, stage_: t.stage_, votes: new Map(t.votes), awaitingPass_: t.awaitingPass_, logLen: t.tableLog_.length, heroReady_: t.heroReady_.slice(), undoBy: t.undoBy, undoReason_: t.undoReason_, undoDesc: t.undoDesc.slice(), undoVotes: new Map(t.undoVotes), undoScope_: t.undoScope_ }; }
    restoreTable(t, s) { Object.assign(t, { active_: s.active_, proposal_: s.proposal_, proposer_: s.proposer_, stage_: s.stage_, votes: s.votes, awaitingPass_: s.awaitingPass_, heroReady_: s.heroReady_, undoBy: s.undoBy, undoReason_: s.undoReason_, undoDesc: s.undoDesc, undoVotes: s.undoVotes, undoScope_: s.undoScope_ }); t.tableLog_.length = s.logLen; }
    // ------------------------------------------------------------------ guardar / cargar
    saveGame(g, t, after) {
      if (!g || !t) { if (after) after(false); return; }
      const sug = 'Partida ' + UI.stamp();
      UI.savesDialogSave(this, sug, (nm) => SaveData.capture(g, t, this.cfg.packs, FAD.isBlank(nm) ? sug : nm), after);
    }
    /** Pregunta si guardar antes de abandonar: cb(true) si se puede seguir. */
    offerSave(g, t, cb) {
      if (!g || !t) { cb(true); return; }
      UI.choice('Guardar partida', '¿Quieres guardar la partida antes de salir?', ['Guardar', 'No guardar', 'Cancelar'], (r) => { if (r === 0) this.saveGame(g, t, (ok) => cb(ok)); else cb(r === 1); });
    }
    exitToTitle(g, t) { this.offerSave(g, t, (ok) => { if (!ok) return; this.rememberLast(g, t); this.title(); }); }
    continueCampaign(g, t) { this.cfg.support = g.rng() instanceof ManualRng; this.setup = new UI.SetupView(this); this.show(this.setup.root); this.setup.continueFrom(g, t); }
    saveHeroes(g) {
      let n = 0; const from = 'Partida ' + UI.stamp();
      try { for (const h of g.survivors()) { this.heroStore.save(h, from); n++; } UI.alert('Guardar héroes', n + (n === 1 ? ' héroe guardado' : ' héroes guardados') + '. Podrás usarlos al preparar una partida nueva.'); }
      catch (e) { UI.alert('Guardar héroes', 'No se pudieron guardar los héroes: ' + e.message); }
    }
    showLedgerOf(d) { try { UI.ledgerDialog(d.restore(null).game); } catch (e) { UI.alert('Hoja de registro', 'No se pudo abrir la hoja de esa partida: ' + e.message); } }
    loadGame() { UI.savesDialogLoad(this, (d) => this.loadData(d)); }
    loadData(d) {
      try {
        this.cfg.support = d.support; this.cfg.supportFlags.dice = d.manualDice; this.cfg.supportFlags.map = d.manualMap;
        const r = d.restore(this.cfg.asker);
        const go = () => {
          this.startGame(r.game, r.table); this.gameView.afterRestore(); this.gameView.refresh();
          if (r.game.phase() === Game.Phase.GAME_OVER) this.gameOver(r.game, r.table);
          if (r.warnings.length) UI.alert('Partida cargada con avisos', r.warnings.join('\n'));
        };
        if (d.finished && d.status !== 'Derrota' && r.game.survivors().length) {
          UI.choice('Partida terminada', 'Esta partida terminó (' + d.status + ').\n¿Qué quieres hacer?', ['Continuar la campaña con estos héroes', 'Ver la partida guardada', 'Cancelar'], (c) => { if (c === 0) this.continueCampaign(r.game, r.table); else if (c === 1) go(); });
          return;
        }
        go();
      } catch (e) {
        if (e instanceof UI.NeedInput) { UI.alert('Cargar partida', 'La partida guardada está incompleta: faltan valores de dados del modo soporte.'); return; }
        if (d.heroes.length === 0) { UI.alert('Cargar partida', 'No se pudo cargar la partida: ' + e.message); return; }
        UI.choice('Cargar partida', 'No se pudo retomar la partida: ' + e.message + '\n\n¿Iniciar una campaña nueva con este grupo? Los héroes en pie entran como veteranos y los caídos pueden pedir el rito de resurrección o ser reemplazados.', ['Campaña nueva con este grupo', 'Cancelar'], (c) => {
          if (c !== 0) return;
          try { this.importCampaign(d.campaignSeed()); } catch (e2) { UI.alert('Cargar partida', 'Tampoco se pudo recuperar el grupo: ' + e2.message); }
        });
      }
    }
    importCampaign(s) { this.setup = new UI.SetupView(this); this.show(this.setup.root); this.setup.continueFromSeed(s); if (s.notes.length) UI.alert('Campaña nueva', s.notes.join('\n')); }
    // ------------------------------------------------------------------ diálogos generales
    openSettings() { UI.settingsDialog(this, () => { this.cfg.save(); UI.applyTheme(this.cfg.dark); if (this.gameView) { this.gameView.applySettings(); this.gameView.applyTheme(); } }); }
    openAbout() { UI.aboutDialog(); }
    openPacks() { UI.packsDialog(this.cfg.packs, () => { if (this.game) this.cfg.applyTo(this.game); }); }
    openCatalog() { UI.catalogDialog(); }
    toggleTheme() { this.cfg.dark = !this.cfg.dark; this.cfg.save(); UI.applyTheme(this.cfg.dark); if (this.gameView) this.gameView.applyTheme(); else if (this.setup && this.root.contains(this.setup.root)) this.setup.build(); else if (this.results && this.root.contains(this.results.root)) this.results.build(); }
    // ------------------------------------------------------------------ teclado
    installKeys() {
      document.addEventListener('keydown', (e) => {
        if (this.overlay.showing()) { if (this.overlay.key(e)) e.preventDefault(); return; }
        const m = UI.topModal();
        if (m) {
          if (m.keys && m.keys(e)) { e.preventDefault(); return; }
          if (e.key === 'Escape' && !m.opts.noEsc) { e.preventDefault(); m.close(); }
          return;
        }
        const tgt = e.target; if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT')) return;
        if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { UI.flushKeys(); const b = UI.keyedButtons[+e.key - 1]; if (b && document.body.contains(b) && !b.disabled) { e.preventDefault(); b.click(); } return; }
        if (this.gameView && this.root.contains(this.gameView.root)) { if (this.gameView.key(e)) e.preventDefault(); }
      });
    }
  }
  UI.App = App;

  // ================================================================== DIÁLOGOS GENERALES
  UI.settingsDialog = function (app, changed) {
    const cfg = app.cfg, box = el('div.settings');
    const sec = (t) => box.append(el('h3.sec', { text: t }));
    const toggle = (text, key) => { const cb = el('input', { type: 'checkbox' }); cb.checked = !!cfg[key]; cb.addEventListener('change', () => { cfg[key] = cb.checked; changed(); }); box.append(el('label.toggle', cb, el('span', { text }))); };
    const radios = (label, opts, key) => { const r = el('div.row', el('span', { text: label })); for (const [lab, val] of opts) r.append(UI.btn(lab, () => { cfg[key] = val; changed(); h.close(); UI.settingsDialog(app, changed); }, { primary: cfg[key] === val, small: true })); box.append(r); };
    sec('Mesa');
    toggle('Modo rápido (sin deliberación)', 'quickMode'); toggle('Pantalla de pase al cambiar de jugador', 'passScreen'); toggle('Tema oscuro', 'dark');
    toggle('Sonido y efectos', 'sound'); toggle('Música ambiental', 'music'); toggle('Música de combate (suena durante los combates)', 'combatMusic');
    toggle('Silenciar la música (ambiental y de combate)', 'musicMuted'); toggle('Silenciar los sonidos (efectos)', 'sfxMuted'); toggle('Temblor de pantalla', 'shake');
    radios('Velocidad del dado:', [['Sin animación', 0], ['Rápido', 0.5], ['Normal', 1.0], ['Lento', 1.6]], 'diceSpeed');
    radios('Tiradas:', [['Completa', 'FULL'], ['Rápida', 'FAST'], ['Instantánea', 'INSTANT']], 'presentation');
    box.append(el('div.sub', { text: 'Completa: cartel + dado grande en ventana propia · Rápida: carteles breves y una planilla · Instantánea: sólo la planilla en pantalla' }));
    sec('Reglas configurables');
    toggle('Tirada de XP explosiva [PEND-02, no oficial]', 'xpExplodes'); toggle('Enano: +1 Defensa contra Ogros [PEND-03]', 'dwarfDefVsOgre');
    toggle('Alimañas cuentan para el recuento de monstruos [INF-03]', 'verminCountsForTally'); toggle('Puertas cerradas con llave (regla opcional p.77-78)', 'closedDoors');
    toggle('Contar las flechas del arco: carcaj de 12, 6 po la docena, máximo 48 (regla opcional p.20)', 'trackArrows');
    box.append(el('div.sub', { text: 'Las reglas de la partida en curso se aplican de inmediato. Los ajustes se recuerdan en este navegador.' }));
    box.append(el('div.sub', { text: 'Versión ' + FAD.AppInfo.VERSION + ' · Autor: ' + FAD.AppInfo.AUTHOR }));
    const h = UI.modal({ title: 'Ajustes', content: box, buttons: [{ label: 'Acerca de', onClick: () => { UI.aboutDialog(); return false; } }, { label: 'Cerrar', primary: true }] });
  };
  UI.aboutDialog = function () {
    const c = el('div.about', el('h1.accent', { text: 'Four Against Darkness' }), el('div.big', { text: 'Mesa digital cooperativa' }), el('p', el('b', { text: 'Versión ' + FAD.AppInfo.VERSION })), el('p', el('b', { text: 'Autor: ' + FAD.AppInfo.AUTHOR })), UI.para(FAD.AppInfo.CREDITS));
    UI.modal({ title: 'Acerca de', content: c, buttons: [{ label: 'Cerrar', primary: true }] });
  };
  UI.catalogDialog = function () {
    const grid = el('div.catalog');
    for (const t of FAD.TileCatalog.TILES.values()) { const c = el('canvas', { width: 150, height: 150 }); UI.drawTileThumb(c, t, t.id + (t.kind.name === 'CORRIDOR' ? '  pasillo' : '  sala')); grid.append(el('div.cat-item', c)); }
    UI.modal({ title: 'Catálogo de casillas (comparar con el libro)', content: el('div', el('p.sub', { text: 'Las 6 entradas y las 36 formas d66 (p.25-30), transcritas como cuadrícula aproximada.' }), grid), wide: true, buttons: [{ label: 'Cerrar', primary: true }] });
  };
  /** Aviso del primer error no previsto de la sesión (una vez): qué hacer y cómo descargar el registro para enviarlo. */
  UI.errorNotice = function (err, saved) {
    const name = (err && err.name) || 'Error';
    UI.modal({
      title: FAD.AppInfo.NAME,
      content: el('div', UI.para('Ocurrió un error inesperado (' + name + '). Si algo no responde, guardá la partida y volvé a cargarla.'),
        el('p.sub', { text: saved ? 'El detalle quedó guardado en el registro de errores de este navegador.' : 'No se pudo guardar el detalle en este navegador.' })),
      buttons: [saved ? { label: 'Descargar el registro', onClick: () => UI.download('errores-fad.log', GameEngine.errorLog.text(), 'text/plain') } : null, { label: 'Cerrar', primary: true }].filter(Boolean),
    });
  };
  UI.helpText = 'Tab / Mayús+Tab: moverse entre botones\nEnter o Espacio: activar el botón enfocado\n1 a 9: elegir la opción numerada del panel de decisión\nCtrl + flechas: mover el mapa    + / − : zoom    0 o C: centrar el mapa\nRe Pág / Av Pág: desplazar el panel de decisión\nB: bestiario (cartas de los enemigos)\nL: hoja de registro    Ctrl+S: guardar partida    Ctrl+Z: pedir deshacer    M: música    S: sonidos    F1: esta ayuda\nEn los carteles: Enter/Espacio avanza, Esc salta todo; en los dados: Espacio o → siguiente, Enter todos';

  // ------------------------------------------------------------------ partidas guardadas
  const statusColor = (st) => ({ Victoria: UI.th.good, Derrota: UI.th.bad, Retirada: UI.th.warn })[st] || UI.th.accent;
  UI.heroesLine = (d) => d.heroes.length === 0 ? '—' : d.heroes.map(h => h.name + ' (' + h.class + ' niv. ' + h.level + (h.alive === false ? ', caído)' : ', ' + h.life + '/' + h.maxLife + ')')).join('   ·   ');
  function saveRow(d, buttons, onSelect, selected) {
    const r = el('div.save-row' + (selected ? '.sel' : '') + (onSelect ? '.pick' : ''));
    r.append(el('div.save-txt',
      el('div.save-top', el('b.accent', { text: d.id === 0 ? 'Última' : 'N.º ' + d.id }), el('span.name', { text: d.name }), el('span.chip', { text: d.status, style: { background: statusColor(d.status) } })),
      el('div.sub', { text: UI.when(d.savedAt) + '   ·   ' + d.rooms + ' salas   ·   ' + d.gold + ' gp   ·   ' + d.monstersSlain + ' monstruos abatidos   ·   ' + d.players.length + (d.players.length === 1 ? ' jugador' : ' jugadores') }),
      el('div', { text: UI.heroesLine(d) })));
    if (buttons.length) r.append(el('div.save-btns', buttons));
    if (onSelect) r.addEventListener('click', onSelect);
    return r;
  }
  UI.savesDialogLoad = function (app, onLoad) {
    const list = el('div.save-list'); let h;
    const fill = () => {
      UI.clear(list); const all = app.store.list(), last = app.store.loadLast(); if (last) all.unshift(last);
      if (!all.length) list.append(el('p.sub', { text: 'No hay partidas guardadas todavía.' }));
      for (const d of all) {
        const bs = [UI.btn('Cargar', () => { h.close(); onLoad(d); }, { primary: true, small: true }), UI.btn('Hoja', () => app.showLedgerOf(d), { small: true }), UI.btn('Exportar', () => UI.download((d.id ? 'partida-' + String(d.id).padStart(3, '0') : 'ultima-partida') + '.json', d.toJson()), { small: true })];
        if (d.id !== 0) bs.push(UI.btn('Eliminar', () => UI.choice('Eliminar partida', '¿Eliminar la partida N.º ' + d.id + ' «' + d.name + '»?\nEsta acción no se puede deshacer.', ['Eliminar', 'Cancelar'], (i) => { if (i === 0) { app.store.delete(d.id); fill(); } }, 1), { small: true, tint: UI.th.bad }));
        list.append(saveRow(d, bs));
      }
    };
    fill();
    h = UI.modal({ title: 'Cargar partida', wide: true, content: el('div', list, el('p.sub', { text: 'Las partidas se guardan en este navegador. «Importar archivo» abre partidas exportadas (también las de la versión de escritorio, formato fad-save/2 o fad-save/1).' })),
      buttons: [{ label: 'Importar archivo…', onClick: () => { UI.pickFile('.json,application/json').then(f => { if (!f) return; try { const d = SaveData.fromJson(f.data); h.close(); onLoad(d); } catch (e) { UI.alert('Importar partida', 'No es una partida válida: ' + e.message); } }).catch(e => UI.alert('Importar partida', e.message)); return false; } }, { label: 'Cerrar' }] });
  };
  UI.savesDialogSave = function (app, suggested, capture, after) {
    const list = el('div.save-list'), name = el('input.name-in', { type: 'text', value: suggested || '' }), msg = el('div.bad'); let sel = null, done = false, h;
    const over = UI.btn('Sobrescribir', () => {
      if (!sel) return;
      UI.choice('Sobrescribir', '¿Sobrescribir la partida N.º ' + sel.id + ' «' + sel.name + '»?\nSe reemplaza por la partida actual.', ['Sobrescribir', 'Cancelar'], (i) => { if (i !== 0) return; try { const d = capture(name.value.trim()); app.store.save(d, sel.id); done = true; h.close(); UI.toast('Partida guardada (N.º ' + d.id + ').'); } catch (e) { msg.textContent = 'No se pudo guardar: ' + e.message; } }, 1);
    }, { tint: UI.th.warn }); over.style.display = 'none';
    const doNew = () => { try { const d = capture(name.value.trim()); const id = app.store.save(d, null); done = true; h.close(); UI.toast('Partida guardada (N.º ' + id + ').'); } catch (e) { msg.textContent = 'No se pudo guardar: ' + e.message; } };
    const doExport = () => { try { const d = capture(name.value.trim()); d.savedAt = FAD.nowIso(); UI.download((FAD.isBlank(d.name) ? 'partida' : d.name.replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '_')) + '.json', d.toJson()); } catch (e) { msg.textContent = 'No se pudo exportar: ' + e.message; } };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doNew(); } });
    const fill = () => {
      UI.clear(list); const all = app.store.list();
      if (!all.length) list.append(el('p.sub', { text: 'Todavía no hay partidas guardadas: se creará la primera.' }));
      for (const d of all) list.append(saveRow(d, [], () => { sel = sel && sel.id === d.id ? null : d; over.style.display = sel ? '' : 'none'; if (sel) name.value = sel.name; fill(); }, sel && sel.id === d.id));
    };
    fill();
    const bar = el('div.row', el('b', { text: 'Nombre:' }), name, UI.btn('Guardar como nueva', doNew, { primary: true }), over, UI.btn('Exportar archivo', doExport));
    h = UI.modal({ title: 'Guardar partida', wide: true, content: el('div', el('p.sub', { text: 'Elige una partida existente sólo si quieres guardar encima de ella; si no, usa «Guardar como nueva». «Exportar archivo» descarga la partida como .json.' }), list, bar, msg), buttons: [{ label: 'Cancelar' }], onClose: () => { if (after) after(done); } });
  };
  // ------------------------------------------------------------------ héroes guardados
  UI.heroesDialog = function (store, onPick) {
    const list = el('div.save-list'); let h;
    const fill = () => {
      UI.clear(list); const all = store.list();
      if (!all.length) list.append(el('p.sub', { text: 'No hay héroes guardados. Al terminar una aventura, «Guardar héroes» guarda a los supervivientes.' }));
      for (const e of all) list.append(el('div.save-row', el('div.save-txt', el('b.name', { text: e.hero.name }), el('div.accent', { text: e.hero.summary() }), el('div.sub', { text: 'Guardado ' + UI.when(e.savedAt) + (FAD.isBlank(e.from) ? '' : ' · de «' + e.from + '»') + ' · N.º ' + e.id })),
        el('div.save-btns', UI.btn('Usar', () => { h.close(); onPick(e.hero); }, { primary: true, small: true }), UI.btn('Exportar', () => UI.download('heroe-' + e.hero.name + '.json', e.hero.toJson()), { small: true }),
          UI.btn('Eliminar', () => UI.choice('Eliminar héroe', '¿Eliminar a ' + e.hero.name + '?', ['Eliminar', 'Cancelar'], (i) => { if (i === 0) { store.delete(e.id); fill(); } }, 1), { small: true, tint: UI.th.bad }))));
    };
    fill();
    h = UI.modal({ title: 'Héroes guardados', wide: true, content: list, buttons: [{ label: 'Importar héroe…', onClick: () => { UI.pickFile('.json').then(f => { if (!f) return; try { let txt = f.data; const o = FAD.Json.parse(txt); if (o instanceof Map && o.has('hero')) txt = String(o.get('hero')); const t = FAD.HeroTemplate.fromJson(txt); store.save(t, 'importado'); fill(); } catch (e) { UI.alert('Importar héroe', 'No es un héroe válido: ' + e.message); } }); return false; } }, { label: 'Cerrar' }] });
  };
  // ------------------------------------------------------------------ packs y Taller
  UI.packsDialog = function (reg, changed) {
    const box = el('div'); let h;
    const fail = (x) => UI.alert('Pack inválido', 'El pack no es válido y no se instaló:\n• ' + (x.errors ? x.errors.join('\n• ') : x.message));
    const rebuild = () => {
      UI.clear(box);
      box.append(el('p.sub', { text: 'Todo lo que aporta un pack es NO CORE: aparece marcado y no altera las tablas del libro base. Los packs quedan instalados en este navegador.' }));
      if (!reg.all().length) box.append(el('p.sub', { text: 'No hay packs instalados.' }));
      for (const p of reg.all()) { const cb = el('input', { type: 'checkbox' }); cb.checked = reg.enabled(p.id); cb.addEventListener('change', () => { reg.setEnabled(p.id, cb.checked); changed(); }); box.append(el('div.row.pack-row', el('label.toggle', cb, el('b', { text: p.name + '  (' + p.monsters.length + ' monstruos · NO CORE)' })), UI.btn('Exportar', () => UI.download(p.id + '.json', p.toJson()), { small: true }), UI.btn('Quitar', () => { reg.remove(p.id); changed(); rebuild(); }, { small: true }))); }
      box.append(el('div.row',
        UI.btn('Instalar pack de ejemplo', () => { try { reg.installJson(Pack.EXAMPLE); rebuild(); } catch (x) { fail(x); } }),
        UI.btn('Instalar desde .zip o .json…', () => { UI.pickFile('.json,.zip,application/json,application/zip', true).then(async f => { if (!f) return; try { if (/\.zip$/i.test(f.name)) await reg.installZip(new Uint8Array(f.data)); else reg.installJson(new TextDecoder().decode(f.data)); changed(); rebuild(); } catch (x) { fail(x); } }).catch(e => UI.alert('Packs', 'No se pudo leer: ' + e.message)); }),
        UI.btn('Taller (crear pack)', () => UI.workshopDialog((p) => { reg.install(p); changed(); rebuild(); }), { primary: true })));
    };
    rebuild();
    h = UI.modal({ title: 'Packs y Taller', wide: true, content: box, buttons: [{ label: 'Cerrar' }] }); void h;
  };
  UI.workshopDialog = function (onInstall) {
    const f = (v, w) => el('input', { type: 'text', value: v, style: { width: (w || 12) + 'ch' } }), num = (v, lo, hi) => el('input', { type: 'number', value: v, min: lo, max: hi, style: { width: '6ch' } });
    const id = f('mi-pack'), name = f('Mi pack', 18), author = f('', 12), desc = f('Contenido NO CORE creado en el Taller.', 30);
    const mid = f('monstruo-1'), mname = f('Monstruo nuevo', 16), count = f('d6', 6), react = f('1-2:FLEE;3-6:FIGHT', 18), tags = f('', 14);
    const kind = el('select', ['VERMIN', 'MINION', 'BOSS', 'WEIRD'].map(k => el('option', { value: k, text: k })));
    const lvl = num(3, 1, 12), life = num(1, 1, 30), att = num(1, 1, 6), dmg = num(1, 1, 6), tr = num(0, 0, 6);
    const mons = [], listEl = el('ul.mon-list'), status = el('div.sub');
    const row = (...kids) => el('div.row', kids);
    const lab = (t, c) => el('label.fld', el('span', { text: t }), c);
    const build = () => new Pack(id.value.trim(), name.value.trim(), '1.0', author.value.trim(), desc.value.trim(), mons);
    const check = () => { const e = build().validate(); status.style.color = e.length ? UI.th.warn : UI.th.good; UI.clear(status); if (e.length) e.slice(0, 4).forEach((m, i) => { if (i) status.append(el('br')); status.append(m); }); else status.append('Pack válido'); };
    const redraw = () => { UI.clear(listEl); mons.forEach(m => listEl.append(el('li', { text: m.name + ' · nivel ' + m.level + ' · ' + m.kind }))); check(); };
    const content = el('div.workshop',
      row(lab('Id', id), lab('Nombre', name)), row(lab('Autor', author), lab('Descripción', desc)),
      el('h3.sec', { text: 'Añadir monstruo' }),
      row(lab('Id', mid), lab('Nombre', mname)), row(lab('Tipo', kind), lab('Cantidad', count)),
      row(lab('Nivel', lvl), lab('Vidas', life), lab('Ataques', att), lab('Daño', dmg), lab('Tiradas de tesoro', tr)),
      row(lab('Reacciones', react), lab('Etiquetas de regla (coma)', tags)),
      el('div.sub', { text: 'Reacciones: «1-2:FLEE;3-6:FIGHT» (códigos del Core: FLEE, FLO, BRIBE<n>, BRIBET<n>, BRIBED6, BRIBE6D6, FIGHT, FTD, QUEST, SLEEP). Etiquetas válidas: ' + [...Pack.allowedTags()].join(', ') }),
      row(UI.btn('Añadir monstruo', () => { const tg = tags.value.split(',').map(s => s.trim()).filter(Boolean); mons.push({ id: mid.value.trim(), name: mname.value.trim(), kind: kind.value, count: count.value.trim(), level: +lvl.value | 0, life: +life.value | 0, attacks: +att.value | 0, treasureRolls: +tr.value | 0, treasureMod: 0, moraleMod: 0, damage: +dmg.value | 0, tags: tg, reactions: react.value.trim() }); mid.value = 'monstruo-' + (mons.length + 1); redraw(); }),
        UI.btn('Quitar último', () => { mons.pop(); redraw(); })),
      listEl, status);
    for (const x of content.querySelectorAll('input,select')) x.addEventListener('input', check);
    check();
    UI.modal({ title: 'Taller · nuevo pack', wide: true, content, buttons: [
      { label: 'Validar', onClick: () => { check(); return false; } },
      { label: 'Exportar JSON…', onClick: () => { check(); const p = build(); if (p.validate().length === 0) UI.download(p.id + '.json', p.toJson()); return false; } },
      { label: 'Instalar', primary: true, onClick: () => { const p = build(); if (p.validate().length === 0) onInstall(p); else { check(); return false; } } },
      { label: 'Cancelar' }] });
  };
})(globalThis.FAD);
