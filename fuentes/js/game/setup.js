/*
 * setup.js — Asistente de preparación en 4 pasos (fad.ui.SetupPanel): reparto · jugadores · héroes · tienda y hechizos;
 * campaña (veteranos, caídos con rito o recluta), héroes guardados, modo soporte y semilla.
 * También la pantalla de resultados (fad.ui.ResultsPanel): desenlace, botín, iglesia, campaña.
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, el = UI.el, { Game, TableSession, HeroClass, Hero, HeroTemplate, Tables } = FAD;
  const Spell = Tables.Spell;

  class SetupView {
    constructor(app) {
      this.app = app; this.cfg = app.cfg;
      this.step = 0; this.humans = 1; this.mode = 'ALL_ONE';
      this.pNames = ['Ana', 'Beto', 'Cleo', 'Dani']; this.classes = [HeroClass.WARRIOR, HeroClass.CLERIC, HeroClass.ROGUE, HeroClass.WIZARD];
      this.hNames = ['Aldric', 'Brenna', 'Corvin', 'Dalia']; this.owner = [0, 0, 0, 0];
      this.vet = [null, null, null, null]; this.fallen = [null, null, null, null]; this.tryRes = [false, false, false, false];
      this.campaign = false; this.carry = null; this.game = null; this.shopHero = 0; this.picks = []; this.shopMsg = ''; this.shopOk = true;
      this.root = el('div.setup-screen'); this.content = el('div.setup-col'); this.root.append(this.content);
      this.build();
    }
    continueFrom(prev, prevT) {
      this.carry = prev.campaignCarry(); this.campaign = true;
      const sv = prev.survivors(), ow = prev.survivorOwners();
      this.humans = Math.max(1, prevT.players.length); for (let i = 0; i < this.humans && i < 4; i++) this.pNames[i] = prevT.players[i].name;
      const cpu = ow.some(o => o < 0);
      this.mode = cpu ? 'WITH_CPU' : this.humans === 1 ? 'ALL_ONE' : this.humans === 4 ? 'ONE_EACH' : 'CUSTOM';
      for (let i = 0; i < 4; i++) { this.owner[i] = i < ow.length ? ow[i] : (cpu ? -1 : Math.min(i, this.humans - 1)); if (i < sv.length) { this.vet[i] = sv[i]; this.hNames[i] = sv[i].name; this.classes[i] = sv[i].heroClass(); } else this.hNames[i] = 'Recluta ' + (i - sv.length + 1); }
      this.step = 2; this.build();
    }
    continueFromSeed(s) {
      this.carry = s.carry; this.campaign = true;
      this.humans = Math.max(1, Math.min(4, s.players.length)); for (let i = 0; i < this.humans; i++) this.pNames[i] = s.players[i];
      const cpu = s.owners.some(o => o < 0);
      this.mode = cpu ? 'WITH_CPU' : this.humans === 1 ? 'ALL_ONE' : this.humans === 4 ? 'ONE_EACH' : 'CUSTOM';
      for (let i = 0; i < 4; i++) {
        this.owner[i] = i < s.owners.length ? Math.max(-1, Math.min(this.humans - 1, s.owners[i])) : (cpu ? -1 : Math.min(i, this.humans - 1));
        this.vet[i] = null; this.fallen[i] = null; this.tryRes[i] = false;
        if (i < s.heroes.length) { const t = s.heroes[i]; if (s.dead[i]) { this.fallen[i] = t; this.tryRes[i] = true; } else this.vet[i] = t; this.hNames[i] = t.name; this.classes[i] = t.heroClass(); }
        else this.hNames[i] = 'Recluta ' + (i + 1);
      }
      this.step = 2; this.build();
    }
    pName(i) { return FAD.isBlank(this.pNames[i]) ? 'Jugador ' + (i + 1) : this.pNames[i]; }
    hName(i) { return FAD.isBlank(this.hNames[i]) ? 'Héroe ' + (i + 1) : this.hNames[i]; }
    ownerLabel(o) { return o < 0 ? 'CPU' : this.pName(o); }
    ownerColor(o) { return UI.hex(o < 0 ? TableSession.CPU_COLOR : TableSession.COLORS[o]); }
    header(title, help) {
      const c = this.content, steps = el('div.steps'), n = ['Reparto', 'Jugadores', 'Héroes', 'Tienda'];
      n.forEach((s, i) => { steps.append(el('span' + (i === this.step ? '.on' : ''), { text: (i + 1) + '. ' + s })); if (i < 3) steps.append(el('span.sep', { text: '›' })); });
      c.append(el('h1.brand', { text: 'Four Against Darkness' }), el('div.sub', { text: 'Versión ' + FAD.AppInfo.VERSION + ' · por ' + FAD.AppInfo.AUTHOR }), el('div.sub', { text: 'Mesa digital cooperativa · reglas del libro base (Core)' }), steps, el('h2', { text: title }), el('p.sub', { text: help }));
    }
    /**
     * Rehace el paso actual. Si el foco estaba en un control del asistente, vuelve al control en la misma posición, así la
     * navegación con flechas o con 1-9 sigue donde estaba. En Héroes las teclas 1-9 siguen a la tarjeta con el foco.
     */
    build() {
      const ctl = () => [...this.content.querySelectorAll('button, input, select, textarea')];
      const ae = document.activeElement, at = ae && this.content.contains(ae) ? ctl().indexOf(ae) : -1;
      UI.clear(this.content); [this.stepMode, this.stepPlayers, this.stepHeroes, this.stepShop][Math.min(3, this.step)].call(this);
      if (Math.min(3, this.step) === 2) UI.keyScopes(this.content, '.hero-pick'); else UI.numberKeys(this.content);
      if (at >= 0) { const c = ctl()[at]; if (c) try { c.focus({ preventScroll: true }); } catch (e) { /* sin foco */ } }
    }
    nav(...btns) { this.content.append(el('div.row.nav', btns)); }
    // ------------------------------------------------------------------ 1. reparto
    stepMode() {
      this.header(this.cfg.support ? 'Modo soporte · ¿Quién maneja a los 4 héroes?' : '¿Quién maneja a los 4 héroes?', 'En Four Against Darkness siempre hay 4 héroes que forman un solo grupo. Elige cómo se reparten entre las personas que están en la mesa. Más adelante podrás ajustar cada héroe.');
      const opts = [['ALL_ONE', 'Una sola persona maneja a los 4', 'Ideal para jugar solo. Esa persona toma todas las decisiones por todos los héroes.'],
        ['ONE_EACH', 'Un jugador por héroe (4 personas)', 'Cada persona maneja a su héroe. Todos comparten este dispositivo y deliberan antes de cada acción.'],
        ['CUSTOM', 'Reparto personalizado', 'Tú eliges cuántas personas juegan (1 a 4) y qué héroes maneja cada una.'],
        ['WITH_CPU', 'Personas + CPU', 'Eliges cuántas personas juegan y qué héroes manejan; la CPU maneja a los héroes que queden libres (con la acción automática del motor).']];
      for (const [m, t, d] of opts) { const sel = this.mode === m; this.content.append(UI.card(el('h3' + (sel ? '.accent' : ''), { text: t }), el('p.sub', { text: d }), el('div.row', UI.btn(sel ? 'Elegido · Continuar' : 'Elegir y continuar', () => this.choose(m), { primary: sel })))); }
      this.nav(UI.btn('←  Pantalla principal', () => this.app.title()));
    }
    choose(m) {
      this.mode = m;
      if (m === 'ALL_ONE') { this.humans = 1; this.owner.fill(0); }
      else if (m === 'ONE_EACH') { this.humans = 4; for (let i = 0; i < 4; i++) this.owner[i] = i; }
      else if (m === 'CUSTOM') { this.humans = Math.max(2, Math.min(this.humans, 4)); for (let i = 0; i < 4; i++) this.owner[i] = i % this.humans; }
      else { this.humans = Math.min(Math.max(1, this.humans), 3); if (this.humans === 1) this.humans = 2; for (let i = 0; i < 4; i++) this.owner[i] = i < this.humans ? i : -1; }
      this.step = 1; this.build();
    }
    // ------------------------------------------------------------------ 2. jugadores
    stepPlayers() {
      const m = this.mode;
      this.header('¿Quiénes juegan?', m === 'ALL_ONE' ? 'Escribe el nombre de la persona que juega.' : m === 'ONE_EACH' ? 'Escribe el nombre de cada jugador. Se les asignará un color para reconocer a sus héroes.' : 'Elige cuántas personas juegan y escribe sus nombres. Cada una tendrá un color propio.');
      const pc = UI.card();
      if (m === 'CUSTOM' || m === 'WITH_CPU') {
        pc.append(el('h3', { text: 'Cantidad de jugadores' })); const r = el('div.row'), max = m === 'WITH_CPU' ? 3 : 4;
        for (let n = 1; n <= max; n++) r.append(UI.btn(n + (n === 1 ? ' jugador' : ' jugadores'), () => { this.humans = n; for (let i = 0; i < 4; i++) if (this.owner[i] >= this.humans) this.owner[i] = m === 'WITH_CPU' ? -1 : i % this.humans; if (m === 'CUSTOM') for (let i = 0; i < 4; i++) this.owner[i] = i % this.humans; this.build(); }, { primary: this.humans === n }));
        pc.append(r);
      }
      for (let i = 0; i < this.humans; i++) { const f = el('input', { type: 'text', value: this.pNames[i], maxlength: 40 }); f.addEventListener('input', () => { this.pNames[i] = f.value.trim(); }); pc.append(el('div.row', el('span.dot', { style: { background: this.ownerColor(i) } }), el('span.sub', { text: 'Jugador ' + (i + 1) }), f)); }
      this.content.append(pc);
      this.nav(UI.btn('←  Atrás', () => { this.step = 0; this.build(); }), UI.btn('Siguiente: héroes  →', () => { this.step = 2; this.build(); }, { primary: true }));
    }
    // ------------------------------------------------------------------ 3. héroes
    stepHeroes() {
      this.header(this.campaign ? 'Continuar la campaña' : 'Tus héroes', this.campaign ? 'Los héroes que sobrevivieron conservan nivel, equipo, oro y pistas; la vida se recupera y las habilidades se recargan (p.82). Los lugares vacíos se cubren con reclutas de nivel 1.' : 'Cada héroe tiene un nombre, una clase y un dueño. La clase define su vida, su armadura, sus armas y sus habilidades especiales (p.9-18). Puedes repetir clases.');
      const chips = (i) => { const r = el('div.row.chips'); for (const hc of HeroClass.values()) r.append(UI.btn(hc.label, () => { this.classes[i] = hc; this.build(); }, { primary: this.classes[i] === hc, small: true })); return r; };
      for (let i = 0; i < 4; i++) {
        const c = UI.card(); c.classList.add('hero-pick'); const nf = el('input', { type: 'text', value: this.hNames[i], maxlength: 40 }); nf.addEventListener('input', () => { this.hNames[i] = nf.value.trim(); });
        const top = el('div.row', el('span.dot', { style: { background: this.ownerColor(this.owner[i]) } }), el('span.sub', { text: 'Héroe ' + (i + 1) }), nf);
        if (this.mode !== 'ALL_ONE' && this.mode !== 'ONE_EACH') top.append(UI.btn('Maneja: ' + this.ownerLabel(this.owner[i]) + '  (cambiar)', () => { this.cycleOwner(i); this.build(); }, { small: true }));
        else top.append(el('b', { text: 'Maneja: ' + this.ownerLabel(this.owner[i]), style: { color: this.ownerColor(this.owner[i]) } }));
        c.append(UI.portrait(UI.heroArt(this.classes[i]), this.classes[i].label[0], 64), top);
        if (this.fallen[i] != null) {
          c.append(el('b.bad', { text: 'Caído · ' + this.fallen[i].summary() }), el('p.sub', { text: this.tryRes[i] ? 'Al continuar se abre el Pueblo: ahí se decide pagar el rito de resurrección (1000 gp del grupo, d6 ≤ nivel ' + this.fallen[i].level + ', p.56) y se ve la tirada. Si no se pide, falla o no alcanza el oro, lo reemplaza un recluta de nivel 1 de la clase elegida abajo (p.57).' : 'Recibe sepultura: lo reemplaza un recluta de nivel 1 (p.57).' }),
            el('div.row', UI.btn('Intentar resurrección', () => { this.tryRes[i] = true; this.build(); }, { primary: this.tryRes[i] }), UI.btn('Reemplazar por un recluta', () => { this.tryRes[i] = false; this.build(); }, { primary: !this.tryRes[i] })), el('p.sub', { text: 'Clase del recluta:' }), chips(i));
        } else if (this.vet[i] != null) {
          c.append(el('b.accent', { text: 'Veterano · ' + this.vet[i].summary() }));
          if (this.vet[i].cursed || this.vet[i].petrified) c.append(el('p.warn', { text: 'Está ' + (this.vet[i].petrified ? 'petrificado' : 'maldito') + ': hace falta una Bendición de la iglesia (100 gp) antes de la aventura (p.20).' }));
          c.append(el('div.row', UI.btn('Quitar y usar un héroe nuevo', () => { this.vet[i] = null; this.build(); }, { small: true })));
        } else {
          c.append(chips(i), el('b', { text: this.classes[i].label + ': ' + UI.ClassInfo.summary(this.classes[i]) }), el('p.sub', { text: UI.ClassInfo.special(this.classes[i]) }),
            el('div.row', UI.btn('Usar un héroe guardado…', () => UI.heroesDialog(this.app.heroStore, (t) => { this.vet[i] = t; this.hNames[i] = t.name; this.classes[i] = t.heroClass(); this.build(); }), { small: true })));
        }
        this.content.append(c);
      }
      // p.77-78: forzar cerraduras sólo tiene uso con la regla opcional de puertas cerradas; con un pícaro conviene recordarlo.
      if (this.classes.includes(HeroClass.ROGUE) && !this.cfg.closedDoors) this.content.append(el('p.warn', { text: 'Hay un pícaro en el grupo: su habilidad de forzar cerraduras sólo se usa con la regla opcional «Puertas cerradas con llave» (p.77-78), que está desactivada en Ajustes.' }));
      for (let p = 0; p < this.humans; p++) if (!this.owner.includes(p)) this.content.append(el('p.warn', { text: 'Atención: ' + this.pName(p) + ' no maneja ningún héroe todavía: usa «cambiar» para asignarle uno.' }));
      const cfg = this.cfg;
      this.content.append(el('div.row',
        UI.btn('Tiradas: ' + ({ FULL: 'completas', FAST: 'rápidas', INSTANT: 'instantáneas' })[cfg.presentation], () => { cfg.presentation = ({ FULL: 'FAST', FAST: 'INSTANT', INSTANT: 'FULL' })[cfg.presentation]; cfg.save(); this.build(); }),
        UI.btn(cfg.quickMode ? 'Modo rápido: sí' : 'Modo rápido: no', () => { cfg.quickMode = !cfg.quickMode; cfg.save(); this.build(); }, { primary: cfg.quickMode }),
        UI.btn(cfg.dark ? 'Tema oscuro' : 'Tema claro', () => this.app.toggleTheme()),
        UI.btn('Packs y Taller', () => this.app.openPacks())));
      if (cfg.support) this.content.append(UI.card(el('h3.accent', { text: 'Modo soporte' }), el('p.sub', { text: 'La app lleva la plantilla (hoja de registro), la historia, las animaciones y el guardado. Lo que elijas jugar con material físico se te pregunta: qué salió en cada dado y qué sala salió en tu mapa de papel (con galería de salas). Lo que dejes a la app, lo hace ella.' }),
        el('div.row', UI.btn(cfg.supportFlags.dice ? 'Dados: físicos (la app pregunta)' : 'Dados: los tira la app', () => { cfg.supportFlags.dice = !cfg.supportFlags.dice; this.build(); }, { primary: cfg.supportFlags.dice }),
          UI.btn(cfg.supportFlags.map ? 'Mapa: físico (eliges la sala)' : 'Mapa: lo genera la app', () => { cfg.supportFlags.map = !cfg.supportFlags.map; this.build(); }, { primary: cfg.supportFlags.map }))));
      const sd = el('input', { type: 'text', value: cfg.seed, placeholder: 'aleatoria', style: { width: '16ch' } }); sd.addEventListener('input', () => { cfg.seed = sd.value.trim(); });
      this.content.append(el('div.row', el('span.sub', { text: 'Semilla (opcional, para repetir una partida):' }), sd));
      this.nav(UI.btn('←  Atrás', () => { this.step = 1; this.build(); }), UI.btn('Siguiente: tirar oro y comprar  →', () => this.toShop(), { primary: true }));
    }
    cycleOwner(h) { const cyc = []; for (let p = 0; p < this.humans; p++) cyc.push(p); if (this.mode === 'WITH_CPU') cyc.push(-1); const idx = cyc.indexOf(this.owner[h]); this.owner[h] = cyc[(idx + 1) % cyc.length]; }
    // ------------------------------------------------------------------ 4. tienda
    /** Reemplaza por reclutas a los caídos que siguen muertos tras el Pueblo y abre la tienda con el resumen. */
    enterShop(g) {
      let res = '';
      for (let i = 0; i < g.party.length; i++) if (g.party[i].dead) {
        const d = g.party[i], tried = g.resurrectionTried(i), afford = g.spendable() >= g.resurrectionCost(i);
        g.replaceFallen(i, 'Recluta ' + (i + 1), this.classes[i]);
        res += d.name + (tried ? ': el rito falló; ' : afford ? ': no se pidió el rito; ' : ': no alcanzó el oro; ') + 'entra un recluta. ';
      }
      for (let i = 0; i < g.party.length; i++) if (g.resurrectionTried(i) && !g.party[i].dead) res += g.party[i].name + ' vuelve a la vida. ';
      this.game = g; this.picks = [[], [], [], []]; this.shopHero = 0; this.shopMsg = res.trim(); this.shopOk = !this.shopMsg.includes('recluta'); this.step = 3; this.build();
    }
    toShop(retry) {
      const cfg = this.cfg;
      if (!retry) { this.seedValue = UI.seedFrom(cfg.seed); this.store = []; cfg.asker.queue.length = 0; }
      const sd = this.seedValue, sup = cfg.support, store = this.store;
      try {
        // En el modo soporte cada intento se reconstruye desde cero con lo ya respondido (el almacén de valores se conserva).
        const g = new Game(cfg.newRng(sup, sd, store)); g.seed = sd; cfg.applyTo(g);
        g.enableUndo(() => { const g2 = new Game(cfg.newRng(sup, sd, store)); g2.seed = sd; cfg.applyTo(g2); return g2; });
        for (let i = 0; i < 4; i++) {
          if (this.fallen[i] != null && this.tryRes[i]) g.addFallen(this.fallen[i].toJson(), this.owner[i]);
          else if (this.vet[i] != null) g.addVeteran(this.vet[i].toJson(), this.owner[i]);
          else g.addHero(this.fallen[i] != null ? 'Recluta ' + (i + 1) : this.hName(i), this.classes[i], this.owner[i]);
        }
        if (this.carry != null) { try { g.applyCampaign(this.carry); } catch (ex) { if (ex instanceof UI.NeedInput) throw ex; this.carry = null; } }
        // Caídos (p.56-57): el rito es una decisión del jugador y se pide en el Pueblo, donde se ve la tirada. Los que siguen
        // caídos al salir del Pueblo (sin pedirlo, sin oro o con el rito fallido) se reemplazan por un recluta de nivel 1.
        let anyRite = false; for (let i = 0; i < g.party.length; i++) if (g.canResurrect(i)) anyRite = true;
        if (anyRite) UI.pueblo(this.app, { g }, { shopLabel: 'Ir a la tienda', onClose: (ng) => this.enterShop(ng) });
        else this.enterShop(g);
      } catch (e) {
        if (!(e instanceof UI.NeedInput)) { console.error(e); UI.alert('Preparación', 'No se pudo preparar la partida: ' + e.message); return; }
        // Se descartan los valores que el intento fallido llegó a anotar más allá de lo respondido: el nuevo intento los vuelve a consumir.
        UI.askSupport(e.req, cfg.supportFlags, (v) => { cfg.asker.queue.push(v); this.toShop(true); });
      }
    }
    /** Acción de tienda dentro de la mesa de preparación (en el modo soporte puede pedir dados: se repite desde cero). */
    shopAct(fn) {
      try { fn(); this.build(); }
      catch (e) {
        if (!(e instanceof UI.NeedInput)) { console.error(e); UI.alert('Tienda', e.message); return; }
        const g = this.game, ng = this.app.rebuildFromJournal(g); this.game = ng;
        UI.askSupport(e.req, this.cfg.supportFlags, (v) => { this.cfg.asker.queue.push(v); this.shopAct(fn); });
      }
    }
    stepShop() {
      const g = this.game;
      this.header('Tienda y preparativos', 'Cada héroe tira su oro inicial y puede comprar equipo antes de entrar (p.19-24). Las compras están limitadas por la clase. Cada héroe conserva su propio oro (p.24).');
      const tabs = el('div.row'); g.party.forEach((hh, i) => tabs.append(UI.btn(hh.name + ' · ' + hh.gold + ' gp', () => { this.shopHero = i; this.shopMsg = ''; this.build(); }, { primary: i === this.shopHero, small: true }))); this.content.append(tabs);
      const si = this.shopHero, h = g.party[si];
      const c = UI.card(el('div.row', UI.portrait(UI.heroArt(h.cls), h.cls.label[0], 56), el('div', el('h3', { text: h.name + ' — ' + h.cls.label + ' · maneja ' + this.ownerLabel(this.owner[si]) }), el('b.accent', { text: 'Oro disponible: ' + h.gold + ' gp' }))));
      let eq = 'Lleva: ' + (h.armor === FAD.Armor.NONE ? 'sin armadura' : 'armadura ' + UI.armorName(h.armor)) + (h.shield ? ', escudo' : '');
      for (const w of h.weapons) eq += ', ' + w.name(); for (const it of h.items) eq += ', ' + it.name;
      c.append(el('p.sub', { text: eq + '.' }));
      if (this.shopMsg) c.append(el('b', { text: this.shopMsg, style: { color: this.shopOk ? UI.th.good : UI.th.warn } }));
      // Equipo de inicio alternativo (p.11, p.12, p.15, p.17): se elige antes de comprar o vender equipo.
      const kits = Game.kitsFor(h.cls), curKit = g.kitOf(si);
      if (kits.length > 1) {
        c.append(el('p.sub', { text: curKit == null ? 'Equipo de inicio: ya no se puede canjear (se compró o vendió equipo).' : 'Equipo de inicio (' + Game.kitPage(h.cls) + '): se canjea antes de comprar o vender armas, armaduras o escudos.' }));
        const kr = el('div.row');
        for (const k of kits) kr.append(UI.btn(k.label, () => {
          if (curKit == null || k === curKit) return;
          this.shopAct(() => { this.shopOk = this.game.chooseKit(si, k); this.shopMsg = this.shopOk ? 'Equipo de inicio: ' + k.label.toLowerCase() + '.' : 'No se pudo canjear el equipo de inicio.'; });
        }, { primary: k === curKit, small: true, disabled: curKit == null }));
        c.append(kr);
      }
      const grid = el('div.shop-grid');
      for (const it of Game.SHOP) {
        const why = g.shopCheck(si, it.id);
        const t = el('button.shop-tile' + (why ? '.no' : ''), { type: 'button' }, el('div.shop-top', el('b', { text: it.label }), el('span.price', { text: it.price + ' gp' })), el('div.shop-why', { text: why == null ? 'Toca para comprar' : why }));
        t.addEventListener('click', () => { if (why != null) { this.shopMsg = 'No se puede comprar ' + it.label + ': ' + why; this.shopOk = false; this.build(); } else this.shopAct(() => { this.game.buy(si, it.id); this.shopMsg = 'Compraste ' + it.label + ' por ' + it.price + ' gp.'; this.shopOk = true; }); });
        grid.append(t);
      }
      c.append(grid); this.content.append(c);
      const sales = g.saleOffers(si);
      if (sales.length || h.dietKnown || h.recipeKnown) {
        const vc = UI.card(el('h3', { text: 'Vender y secretos' }), el('p.sub', { text: 'Se vende a mitad de precio; pociones y anillos, 50 gp; varitas, pergaminos y bastones, 100 gp por hechizo; otro objeto mágico, d6 × d6 gp (p.24).' }));
        const vr = el('div.shop-grid');
        for (const o of sales) vr.append(UI.btn('Vender ' + o.label + ' · ' + (o.random ? 'd6 × d6 gp' : o.price + ' gp'), () => this.shopAct(() => { const hh = this.game.party[si], g0 = hh.gold, ok = this.game.sell(si, o.kind, o.idx); this.shopOk = ok; this.shopMsg = ok ? 'Vendiste ' + o.label + ' por ' + (hh.gold - g0) + ' gp.' : 'No se puede vender ' + o.label + ' (es su única arma).'; })));
        if (h.dietKnown) vr.append(UI.btn(h.extraLifeDiet > 0 ? 'Dieta secreta: ya pagada (+1 vida)' : 'Dieta secreta · ' + Game.dietCost(h) + ' gp (+1 vida, p.73)', () => this.shopAct(() => { const ok = this.game.payDiet(si); this.shopOk = ok; this.shopMsg = ok ? h.name + ' tendrá +1 vida en esta aventura.' : 'No alcanza el oro o ya está pagada.'; }), { primary: g.canPayDiet(si) }));
        if (h.recipeKnown) vr.append(UI.btn('Receta: ' + g.recipeState(si), () => this.shopAct(() => { const ok = this.game.useRecipe(si); this.shopOk = ok; this.shopMsg = ok ? 'Receta: hecho (' + this.game.recipeState(si) + ').' : 'La receta no puede usarse ahora (' + this.game.recipeState(si) + ').'; }), { primary: g.canUseRecipe(si) }));
        vc.append(vr); this.content.append(vc);
      }
      if (h.cls.castsSpells()) {
        const n = h.cls === HeroClass.WIZARD ? 2 + h.level : h.level, pk = this.picks[si];
        const defs = h.cls === HeroClass.WIZARD ? [Spell.FIREBALL, Spell.LIGHTNING_BOLT, Spell.SLEEP, Spell.PROTECT, Spell.ESCAPE] : [Spell.SLEEP, Spell.FIREBALL, Spell.PROTECT];
        while (pk.length < n) pk.push(defs[pk.length % defs.length]);
        const sc = UI.card(el('h3', { text: 'Hechizos preparados (' + n + ')' }), el('p.sub', { text: 'Elige los hechizos que llevará ' + h.name + ' en esta aventura (p.59-60). Puede repetir.' }));
        const sr = el('div.row');
        for (let i = 0; i < n; i++) { const s = el('select', Spell.values().map(sp => el('option', { value: sp.name, text: Game.spellName(sp) }))); s.value = pk[i].name; s.addEventListener('change', () => { pk[i] = Spell.valueOf(s.value); }); sr.append(s); }
        sc.append(sr); this.content.append(sc);
      }
      this.nav(UI.btn('←  Atrás', () => { this.step = 2; this.build(); }), UI.btn('¡Comenzar la aventura!', () => this.begin(), { primary: true }));
    }
    begin() {
      const run = () => {
        const g = this.game;
        for (let i = 0; i < g.party.length; i++) if (g.party[i].cls.castsSpells()) g.prepareSpells(i, this.picks[i]);
        g.start();
        const names = []; for (let i = 0; i < this.humans; i++) names.push(this.pName(i));
        const t = new TableSession(g, names);
        for (let i = 0; i < g.party.length; i++) g.assignHeroPlayer(i, this.owner[i]);
        t.quickMode = this.cfg.quickMode; t.passScreen = this.cfg.passScreen;
        this.step = 0; this.app.startGame(g, t);
      };
      try { run(); }
      catch (e) {
        if (!(e instanceof UI.NeedInput)) { console.error(e); UI.alert('Comenzar', 'No se pudo comenzar: ' + e.message); return; }
        this.game = this.app.rebuildFromJournal(this.game);
        UI.askSupport(e.req, this.cfg.supportFlags, (v) => { this.cfg.asker.queue.push(v); this.begin(); });
      }
    }
  }
  UI.SetupView = SetupView;

  // ================================================================== PUEBLO (PuebloDialog de Java)
  /**
   * Pueblo: lo que el CORE resuelve entre partidas, reunido en una pantalla. Oro del grupo (p.19), iglesia con el rito de
   * resurrección (p.22, p.56-57), Bendición (p.20), Símbolo Sagrado (p.51) y acceso a la tienda (p.19). Cada fila de la
   * iglesia indica por qué una acción no está disponible. Las acciones pasan por la API pública del motor: quedan en el diario
   * y se reproducen igual al cargar la partida.
   *
   * holder.g es la partida (puede reemplazarse al reconstruirla en el modo soporte). opts: shopLabel (botón de la tienda; sin
   * onShop sólo cierra), onShop (acción al cerrar con ese botón) y onClose (al cerrar de cualquier forma, antes de onShop).
   */
  UI.pueblo = function (app, holder, opts) {
    const th = UI.th; let last = null, goShop = false;
    const body = el('div.pueblo');
    const blockReason = (g, i) => {
      const h = g.party[i];
      if (g.resurrectionTried(i)) return 'el rito ya se intentó y falló: perdido para siempre';
      if (!g.bodyRecovered(i)) return h.lootLeftAt >= 0 ? 'el cuerpo quedó abandonado en la mazmorra (p.66)' : 'el cuerpo quedó en la mazmorra: hay que cargarlo hasta la salida (p.56)';
      if (g.spendable() < g.resurrectionCost(i)) return 'faltan ' + (g.resurrectionCost(i) - g.spendable()) + ' gp';
      if (!g.canResurrect(i)) return 'ahora no se puede pedir el rito';
      return null;
    };
    const lastChurch = (g) => { const l = g.log(); for (let k = l.length - 1; k >= 0; k--) { const x = l[k]; if (x.cat === 'Iglesia' && (x.text.includes('vuelve a la vida') || x.text.includes('fracasa'))) return x.text; } return null; };
    const section = (t) => el('h3', { text: t, style: { color: th.accent } });
    const text = (t) => el('p.sub', { text: t });
    /** Acción de la iglesia: el rito tira un dado, que en el modo soporte puede pedirse al jugador (se reconstruye y se repite). */
    const act = (fn, after) => {
      try { fn(holder.g); after(); fill(); }
      catch (ex) {
        if (!(ex instanceof UI.NeedInput)) { console.error(ex); UI.alert('Iglesia', ex.message); return; }
        holder.g = app.rebuildFromJournal(holder.g);
        UI.askSupport(ex.req, app.cfg.supportFlags, (v) => { app.cfg.asker.queue.push(v); act(fn, after); });
      }
    };
    const row = (label, color, btn) => el('div.row.between.pueblo-row', el('span', { style: { color } }, ...label), btn || null);
    function fill() {
      const g = holder.g; UI.clear(body);
      body.append(text('Entre partidas el grupo vuelve al pueblo: la iglesia local atiende a los caídos y a los malditos, y la tienda compra y vende equipo (p.19, p.22).'));
      // ---- oro del grupo (p.19: el oro se pasa entre personajes fuera de combate, así que el grupo paga en común)
      body.append(section('Oro del grupo (p.19)'));
      const each = g.party.filter(h => h.alive()).map(h => h.name + ': ' + h.gold + ' gp').join(' · ');
      body.append(el('p.sub', { text: (each || 'Nadie en pie.') }), el('p', el('b', { text: 'Disponible para el grupo: ' + g.spendable() + ' gp.' }), ' El oro se junta entre los héroes para pagar.'));
      // ---- iglesia: resurrección (p.22, p.56-57)
      body.append(section('Iglesia · rito de resurrección (p.56-57)'),
        text('Requiere el cuerpo fuera de la mazmorra y ' + Game.RESURRECTION_COST + ' gp. Se tira d6: con un resultado igual o menor que el nivel del héroe, vuelve a la vida. Si falla, el oro se pierde y el héroe queda perdido para siempre: lo reemplaza un recluta de nivel 1. Un solo intento.'));
      const fallen = []; g.party.forEach((h, i) => { if (h.dead) fallen.push(i); });
      if (!fallen.length) body.append(text('No hay caídos.'));
      for (const i of fallen) {
        const h = g.party[i], why = blockReason(g, i);
        const st = why != null ? why : 'd6 ≤ ' + h.level + ' (' + Math.min(h.level, 6) + ' en 6)' + (g.churchPays(i) ? ' · la iglesia paga el rito a cambio del símbolo sagrado (p.51)' : '');
        body.append(row([el('b', { text: h.name }), ' (' + h.cls.label + ' nivel ' + h.level + ') · ' + st], g.resurrectionTried(i) ? th.bad : why != null ? th.sub : th.text,
          why == null ? UI.btn(g.churchPays(i) ? 'Entregar el símbolo y pedir el rito' : 'Pagar el rito (' + Game.RESURRECTION_COST + ' gp)', () => act((gg) => gg.resurrect(i), () => { last = lastChurch(holder.g); }), { primary: true }) : null));
      }
      if (last != null) body.append(el('p', el('b', { text: last, style: { color: last.includes('vuelve a la vida') ? th.good : th.bad } })));
      // ---- iglesia: Bendición (p.20)
      const afflicted = []; g.party.forEach((h, i) => { if (!h.dead && (h.cursed || h.petrified)) afflicted.push(i); });
      body.append(section('Iglesia · Bendición (p.20)'), text('Por ' + Game.CHURCH_BLESSING_COST + ' gp la iglesia libra a un héroe de una maldición o de la piedra.'));
      if (!afflicted.length) body.append(text('Nadie la necesita.'));
      for (const i of afflicted) {
        const h = g.party[i];
        const st = (h.petrified ? 'petrificado' : 'maldito') + (g.canChurchBless(i) ? '' : g.spendable() < Game.CHURCH_BLESSING_COST ? ' · faltan ' + (Game.CHURCH_BLESSING_COST - g.spendable()) + ' gp' : ' · sólo al volver de la aventura');
        body.append(row([el('b', { text: h.name }), ' · ' + st], th.text, g.canChurchBless(i) ? UI.btn('Bendecir (' + Game.CHURCH_BLESSING_COST + ' gp)', () => act((gg) => gg.churchBlessing(i), () => { last = null; }), { primary: true }) : null));
      }
      // ---- símbolo sagrado (p.51)
      let holderHero = null; for (const h of g.party) if (!h.dead && h.lootLeftAt < 0 && h.firstItem(FAD.Item.Type.HOLY_SYMBOL) != null) holderHero = h;
      if (holderHero != null) body.append(section('Iglesia · Símbolo Sagrado de Curación (p.51)'), text('Lo lleva ' + holderHero.name + '. Si el clérigo muere, entregar el símbolo junto con su cuerpo hace que la iglesia pague el rito. Sin usar, se vende por 700 gp en la tienda.'));
      // ---- tienda (p.19)
      body.append(section('Tienda (p.19)'), text('El equipo se compra y se vende antes de cada aventura: la tienda abre al preparar la próxima partida de la campaña.'));
      UI.numberKeys(body);
    }
    fill();
    const buttons = [];
    if (opts.shopLabel) buttons.push({ label: opts.shopLabel, primary: true, onClick: () => { goShop = true; } });
    buttons.push({ label: 'Cerrar', primary: !opts.shopLabel });
    UI.modal({ title: 'Pueblo · entre aventuras', content: body, wide: true, buttons,
      onClose: () => { if (opts.onClose) opts.onClose(holder.g); if (goShop && opts.onShop) opts.onShop(holder.g); } });
  };

  // ================================================================== RESULTADOS
  class ResultsView {
    constructor(app, g, t) { this.app = app; this.g = g; this.t = t; this.root = el('div.results-screen'); this.build(); }
    build() {
      const g = this.g, s = g.summary(), th = UI.th, app = this.app; UI.clear(this.root);
      const title = s.outcome === Game.Outcome.VICTORY ? '¡Victoria!' : s.outcome === Game.Outcome.DEFEAT ? 'Derrota' : 'Retirada';
      const tc = s.outcome === Game.Outcome.VICTORY ? th.good : s.outcome === Game.Outcome.DEFEAT ? th.bad : th.warn;
      const c = UI.card(el('h1', { text: title, style: { color: tc } }));
      const rows = [['Héroes supervivientes', s.survivors + ' de ' + s.heroes], ['Oro', s.gold + ' gp'], ['Gemas y joyas', s.gems + ' gp'], ['Botín total', s.total + ' gp'], ['Salas exploradas', s.rooms], ['Monstruos abatidos', s.monstersSlain], ['Jefes derrotados', s.bossesDefeated], ['Subidas de nivel', s.levelUps], ['Rondas de combate', s.rounds], ['Campaña', 'aventura ' + g.adventureNumber() + ' · esbirros ' + g.minionTally() + '/10 (p.44)']];
      const tb = el('div.stat-table'); for (const [a, b] of rows) tb.append(el('span.sub', { text: a }), el('b', { text: String(b) })); c.append(tb);
      if (s.outcome === Game.Outcome.RETREAT) c.append(el('div.para.sub', el('b', { text: 'Retirarse a tiempo es válido.' }), ' No hay penalización mecánica directa sobre los personajes: la mazmorra se da por perdida.', el('br'), el('b', { text: 'Se conserva:' }), ' oro, objetos mágicos, gemas, pistas y experiencia ganados.', el('br'), el('b', { text: 'Se pierde:' }), ' el botín del Jefe Final (triple de oro y, con tesoro mágico, objetos mágicos) y su tirada de experiencia garantizada.', el('br'), el('b', { text: 'Mazmorra:' }), ' se cierra; la próxima aventura es una nueva.', el('br'), el('b', { text: 'Quests:' }), ' una quest aceptada y sin cumplir fracasa y se descarta.', el('br'), el('b', { text: 'Entre aventuras:' }), ' vida, hechizos y habilidades de un solo uso se recuperan; el oro compra equipo o nuevos aventureros.'));
      const canContinue = s.outcome !== Game.Outcome.DEFEAT && g.survivors().length > 0;
      // Iglesia, oro y tienda se atienden en el Pueblo (p.19-22, p.56-57); aquí sólo se resume lo pendiente.
      if (s.outcome !== Game.Outcome.DEFEAT) {
        let dead = 0, out = 0, afflicted = 0;
        g.party.forEach((h, i) => { if (h.dead) { dead++; if (g.bodyRecovered(i) && !g.resurrectionTried(i)) out++; } else if (h.cursed || h.petrified) afflicted++; });
        const sum = dead === 0 && afflicted === 0 ? 'Nadie necesita a la iglesia.' : (dead > 0 ? dead + ' caído(s), ' + out + ' con el cuerpo fuera de la mazmorra (rito: ' + Game.RESURRECTION_COST + ' gp, p.56)' : '')
          + (dead > 0 && afflicted > 0 ? ' · ' : '') + (afflicted > 0 ? afflicted + ' maldito(s) o petrificado(s) (Bendición: ' + Game.CHURCH_BLESSING_COST + ' gp, p.20)' : '');
        const holder = { g: this.g };
        c.append(el('h3', { text: 'Pueblo · iglesia, oro y tienda' }), el('p.sub', { text: sum + ' · Oro del grupo: ' + g.spendable() + ' gp.' }),
          el('div.row', UI.btn('Ir al Pueblo', () => UI.pueblo(app, holder, {
            shopLabel: canContinue ? 'Continuar campaña: tienda' : null,
            onClose: (ng) => { this.g = ng; this.t.game = ng; this.build(); },
            onShop: canContinue ? (ng) => app.continueCampaign(ng, this.t) : null }), { primary: dead > 0 || afflicted > 0 })));
      }
      c.append(el('div.row', canContinue ? UI.btn('Continuar campaña', () => app.continueCampaign(this.g, this.t), { primary: true }) : null, g.survivors().length ? UI.btn('Guardar héroes', () => app.saveHeroes(this.g)) : null, UI.btn('Hoja de registro', () => UI.ledgerDialog(this.g))));
      c.append(el('div.row', UI.btn('Guardar partida', () => app.saveGame(this.g, this.t)), UI.btn('Cargar partida', () => app.loadGame()), UI.btn('Nueva partida', () => app.newSetup(), { primary: !canContinue }), UI.btn('Portada', () => app.title())));
      this.root.append(c); UI.numberKeys(this.root);
    }
    /** El rito de resurrección tira un dado: en el modo soporte puede pedirse al jugador. */
    act(fn) {
      try { fn(); this.build(); }
      catch (e) {
        if (!(e instanceof UI.NeedInput)) { console.error(e); UI.alert('Iglesia', e.message); return; }
        this.g = this.app.rebuildFromJournal(this.g); this.t.game = this.g;
        UI.askSupport(e.req, this.app.cfg.supportFlags, (v) => { this.app.cfg.asker.queue.push(v); this.act(fn); });
      }
    }
  }
  UI.ResultsView = ResultsView;
  void Hero; void HeroTemplate;
})(globalThis.FAD);
