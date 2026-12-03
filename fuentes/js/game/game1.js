/*
 * game1.js — Game: máquina de estados del motor (equivale a fad.rules.engine.Game), parte 1 de 5.
 * Estado, oro, carteles, planilla de tiradas, prompts, campaña, diario de jugadas (deshacer), preparación,
 * tienda, modificadores de Ataque/Defensa/hechizos y comienzo de la exploración.
 * El motor se detiene cuando hace falta una decisión humana y expone las opciones legales; la interfaz sólo llama
 * choose(id) y las acciones auxiliares. Toda tirada sale de Dice. La clase se reparte en varios archivos
 * (game1..game5) que agregan métodos al prototipo.
 */
(function (FAD) {
  'use strict';
  const { mkEnum, idiv, Json, Tables, Monsters, Hero, HeroClass, Armor, Weapon, Item, HeroTemplate, MapBoard, TileCatalog, Placed, Dir, Cue, Enc, MapToken, Resolver, Dice, RandomRng } = FAD;
  const { Room, Spell, Quest, Epic, Search } = Tables;

  const Phase = mkEnum(['SETUP', 'EXPLORE', 'ENCOUNTER', 'COMBAT', 'GAME_OVER']);
  const Outcome = mkEnum(['NONE', 'VICTORY', 'DEFEAT', 'RETREAT']);
  /** Acciones de un héroe en su turno. LANTERN = recoger la linterna caída (FAQ p.85); ENTITY = invocar la entidad espiritual (p.71-72). */
  const Act = mkEnum(['AUTO', 'ATTACK', 'SPELL', 'HEAL', 'RAGE', 'CHOP', 'SWAP', 'POTION', 'LANTERN', 'ENTITY', 'SHIELD', 'FREE', 'LOOT']);
  class Action {
    constructor(type, spell, target, weapon) { this.type = type; this.spell = spell || null; this.target = target; this.weapon = weapon; Object.freeze(this); }
    static auto() { return new Action(Act.AUTO, null, -1, -1); }
    equals(o) { return o instanceof Action && o.type === this.type && o.spell === this.spell && o.target === this.target && o.weapon === this.weapon; }
  }
  const PromptKind = mkEnum(['NONE', 'EXPLORE', 'ENCOUNTER', 'COMBAT']);
  const UndoScope = mkEnum(['LAST', 'ENCOUNTER', 'ROOM']);

  class Settings {
    constructor() {
      /** PEND-02: el Core no define explosión del 6 en XP; por defecto la tirada de XP es un d6 simple. */
      this.xpExplodes = false;
      /** D2: el enano tiene +1 a la Defensa contra trolls, ogros y gigantes (p.17 y p.93). */
      this.dwarfDefVsOgre = true;
      /** D3: los bichos no dan XP (p.43), así que no suman al contador de 10 encuentros con esbirros (p.44). */
      this.verminCountsForTally = false;
      /** Regla opcional p.77-78 (puertas cerradas con llave), desactivada por defecto. */
      this.closedDoors = false;
      /** Regla opcional p.20 (contar las flechas del arco), desactivada por defecto. */
      this.trackArrows = false;
    }
  }
  class Stats { constructor() { this.rooms = 0; this.minionEncounters = 0; this.bossesDefeated = 0; this.monstersSlain = 0; this.treasures = 0; this.trapsSprung = 0; this.wanderingEncounters = 0; this.xpRolls = 0; this.levelUps = 0; this.rounds = 0; } }

  /** Paso registrado del diario: reproducirlo sobre un juego nuevo con la misma semilla reconstruye la partida. */
  class Step {
    constructor(choice, start, sticky, desc, fn, logSize, ph, tiles) { this.choice = choice; this.start = start; this.sticky = sticky; this.desc = desc; this.fn = fn; this.logSize = logSize; this.phaseBefore = ph; this.tilesBefore = tiles; this.ser = []; }
  }

  class Game {
    constructor(rng) {
      this.rng_ = rng; this.dice = new Dice(rng); this.res = new Resolver(this.dice);
      this.map = new MapBoard(); this.settings = new Settings(); this.stats = new Stats();
      this.party = []; this.heroPlayer = []; this.players = 1;
      this._phase = Phase.SETUP; this._outcome = Outcome.NONE; this.curTile = -1; this._log = []; this.drained = 0;
      // exploración
      this.tileEnc = new Map(); this.tileRoom = new Map(); this.bossesMet_ = 0; this.minionTally_ = 0;
      this.ledger_ = [];
      this.healerUsed = false; this.alchemistUsed = false; this.fountainUsed = false; this.ladyUsed = false; this.finalBossDefeated_ = false;
      this.shortcutTile = -1; this.epicUsed = new FAD.EnumSet(); this.lastLevelUp = -1; this.lanternBearer_ = -1; this.lanternOut_ = false;
      this.weaknessTarget = null;
      this.dealNext = false; this.jewelTriple = false; this.slayerNote = false; this.gold500 = false;
      this.quest_ = null; this.questTile = -1; this.questNeed = 0; this.questPeace = 0; this.questHave = false; this.questBoss = null; this.questItem = null;
      this.travel = []; this.afterTravel = null;
      // combate
      this.cur = null; this.queue = []; this.round_ = 0; this.noShieldFirst = false; this.firstDefenseDone = false; this.ended = false;
      this.actions = []; this.away = new Set();
      // prompts
      this.title_ = ''; this.opts = new Map(); this.acts = new Map(); this.promptKind = PromptKind.NONE;
      // carteles y fichas
      this.cues = []; this.cueRolls = 0; this.cueLogMark = 0; this.marks = new Map();
      this.rollSheet_ = []; this.sheetCount = 0;
      // campaña
      this.carryLastLevelUp = null; this.adventureNo = 1; this.history = []; this.campaignName_ = '';
      this.resTried = new Set();
      // diario
      this.journal = []; this.depth = 0; this.factory = null; this.seed = 0;
      // grupo
      this.separated = new Set(); this.carrying = new Map(); this.bodiesOut = new Set(); this.spellPicks = [];
      this.recipeBought = new Set();
      this.packMonsters = [];
      this.armoryTiles = new Set(); this.bribedTiles = new Set();
      this.questBossActive = null;
      this.initPart2(); this.initPart3(); this.initPart4(); this.initPart5();
    }
    rng() { return this.rng_; }
    /** Tras reproducir un diario: el generador descarta valores no consumidos (modo soporte). */
    settle() { this.rng_.settle(); }
    static seeded(seed) { const g = new Game(new RandomRng(seed)); g.seed = seed; return g; }
    /** Grupo clásico de ejemplo: Guerrero, Clérigo, Pícaro y Mago. */
    static withStandardParty(rng) {
      const g = new Game(rng);
      g.addHero('Aldric', HeroClass.WARRIOR, 0); g.addHero('Brenna', HeroClass.CLERIC, 0);
      g.addHero('Corvin', HeroClass.ROGUE, 0); g.addHero('Dalia', HeroClass.WIZARD, 0);
      return g;
    }

    // ---------------------------------------------------------------- B2: oro de cada héroe (p.19, p.68, p.81 punto 11)
    /** Oro del grupo. No cuenta el de un caído abandonado en una sala (p.66): ese oro quedó con su cuerpo. */
    gold() { let t = 0; for (const h of this.party) if (h.lootLeftAt < 0) t += h.gold; return t; }
    spendable() { let t = 0; for (const h of this.party) if (h.alive()) t += h.gold; return t; }
    /** Reparte monedas: primero una a cada enano (p.17), luego a quien menos lleva sin pasar de 200 (p.68). */
    addGold(n) {
      if (n <= 0) return;
      const al = this.party.filter(h => h.alive());
      if (al.length === 0) return;
      for (const h of al) if (n > 0 && h.cls === HeroClass.DWARF) { h.gold++; n--; }
      while (n > 0) {
        let best = null;
        for (const h of al) if (h.gold < 200 && (best == null || h.gold < best.gold)) best = h;
        if (best == null) for (const h of al) if (best == null || h.gold < best.gold) best = h;
        const room = best.gold < 200 ? 200 - best.gold : n;
        const give = Math.min(n, Math.max(1, Math.min(room, idiv(n, Math.max(1, al.length)) + 1)));
        best.gold += give; n -= give;
      }
    }
    /** Paga desde los héroes en pie, empezando por el que más lleva. Devuelve false (sin tocar nada) si no alcanza. */
    spendGold(n) {
      if (n <= 0) return true;
      if (this.spendable() < n) return false;
      while (n > 0) {
        let rich = null; for (const h of this.party) if (h.alive() && h.gold > 0 && (rich == null || h.gold > rich.gold)) rich = h;
        const take = Math.min(n, rich.gold); rich.gold -= take; n -= take;
      }
      return true;
    }
    loseGold(n) { const have = this.spendable(); const t = Math.min(n, have); this.spendGold(t); return t; }

    ledger() { return this.ledger_; }
    minionTally() { return this.minionTally_; }
    led(kind, text, cite) { this.ledger_.push({ kind, text, cite }); }

    // ---------------------------------------------------------------- lectura para la interfaz
    phase() { return this._phase; }
    outcome() { return this._outcome; }
    title() { return this.title_; }
    options() { return [...this.opts.values()]; }
    log() { return this._log; }
    pathTo(tile) { return this.curTile < 0 || tile < 0 || tile >= this.map.tiles.length ? [] : this.map.path(this.curTile, tile); }
    retreatPath() { return this.curTile < 0 ? [] : this.map.path(this.curTile, this.exitTile()); }
    currentTile() { return this.curTile < 0 ? null : this.map.tiles[this.curTile]; }
    enc() { return this.cur; }
    round() { return this.round_ + 1; }
    lanternOut() { return this.lanternOut_; }
    inCorridor() { const p = this.currentTile(); return p != null && p.corridor(); }
    quest() { return this.quest_; }
    cluesTotal() { let n = 0; for (const h of this.party) n += h.clues; return n; }
    bossesMet() { return this.bossesMet_; }
    finalBossDefeated() { return this.finalBossDefeated_; }
    action(hero) { return hero < this.actions.length ? this.actions[hero] : Action.auto(); }
    heroPlayerOf(hero) { return this.heroPlayer[hero]; }
    /** Reparto de héroes entre humanos: sólo es control de interfaz, no altera reglas. */
    assignHeroPlayer(hero, player) { return this.wrap(false, false, true, 'Asignar héroe', g => g.assignHeroPlayer(hero, player), ['ahp', hero, player], () => { this.heroPlayer[hero] = player; }); }

    /** Tiradas nuevas desde la última lectura, para que la capa 3D las anime (las "~" son silenciosas). */
    drainRolls() {
      const all = this.dice.log(), out = [];
      for (let i = this.drained; i < all.length; i++) if (!all[i].label.startsWith('~')) out.push(all[i]);
      this.drained = all.length; return out;
    }

    // ---------------------------------------------------------------- carteles y fichas del mapa
    tagFx(fx) { if (this.cues.length) this.cues[this.cues.length - 1].fx = fx; }
    cue(k, title, sub, hero, minor = false) { this.flushCue(); const nc = new Cue(k, title, sub, hero, minor, this._log.length); if (this.cur != null) nc.enemy = this.cur.def.id; this.cues.push(nc); }
    flushCue() {
      const all = this.dice.log(), nu = [];
      for (let i = this.cueRolls; i < all.length; i++) if (!all[i].label.startsWith('~')) nu.push(all[i]);
      this.cueRolls = all.length;
      if (nu.length && this.cues.length === 0) this.cues.push(new Cue(Cue.Kind.INFO, 'Tiradas', '', -1, false, this.cueLogMark));
      if (this.cues.length) { const c = this.cues[this.cues.length - 1]; c.rolls.push(...nu); c.logTo = this._log.length; }
    }
    /** Carteles (con sus tiradas y líneas de historial) producidos desde la última lectura. */
    drainCues() { this.flushCue(); const out = this.cues.slice(); this.cues.length = 0; this.cueLogMark = this._log.length; for (const c of out) this.recordSheet(c); return out; }

    // ---------------------------------------------------------------- planilla de tiradas acumulada
    rollSheet() { return this.rollSheet_; }
    rollCount() { let n = 0; for (const e of this.rollSheet_) n += e.rolls.length; return n; }
    recordSheet(c) {
      const log = this._log;
      if (c.rolls.length === 0) {
        if (c.kind !== Cue.Kind.ROUND && c.kind !== Cue.Kind.ENCOUNTER) return;
        const sub = c.kind === Cue.Kind.ENCOUNTER && c.logFrom >= 0 && c.logFrom < log.length ? log[c.logFrom].text : c.sub;
        this.rollSheet_.push({ n: ++this.sheetCount, kind: c.kind, title: c.title, sub, rolls: [], lines: [], header: true });
      } else {
        const ls = [];
        for (let i = Math.max(0, c.logFrom); i < Math.min(log.length, c.logTo); i++) ls.push(log[i].text);
        this.rollSheet_.push({ n: ++this.sheetCount, kind: c.kind, title: c.title, sub: c.sub, rolls: c.rolls.slice(), lines: ls, header: false });
      }
      if (this.rollSheet_.length > Game.MAX_SHEET) this.rollSheet_.splice(0, this.rollSheet_.length - Game.MAX_SHEET);
    }
    mark(k, label) { this.markAt(this.curTile, k, label, 0, 0); }
    markAt(tile, k, label, count, level) {
      if (tile < 0) return;
      let l = this.marks.get(tile); if (!l) { l = []; this.marks.set(tile, l); }
      for (const t of l) if (t.kind === k && t.label === label) return;
      l.push(new MapToken(k, label, count, level));
    }
    /** Lo que el grupo ve en una casilla: enemigos vivos, restos, tesoro, trampas, hallazgos. */
    tokens(tile) {
      const out = [];
      let e = this.tileEnc.get(tile);
      if (e == null && this.cur != null && this.cur.tile === tile) e = this.cur;
      if (e != null && !e.dead()) {
        const K = MapToken.Kind;
        const k = e.isFinal ? K.FINAL_BOSS : ({ VERMIN: K.VERMIN, MINION: K.MINION, WEIRD: K.WEIRD, BOSS: K.BOSS })[e.def.kind.name];
        out.push(new MapToken(k, e.name, e.boss() ? Math.max(e.life, 0) : e.count, e.level));
      }
      const m = this.marks.get(tile); if (m) out.push(...m);
      return out;
    }
    logLine(cat, text) { this._log.push({ seq: this._log.length + 1, cat, text }); }

    // ---------------------------------------------------------------- infraestructura de prompts
    clearPrompt() { this.opts.clear(); this.acts.clear(); this.title_ = ''; this.promptKind = PromptKind.NONE; }
    ask(t, ...idLabel) { this.clearPrompt(); this.title_ = t; for (let i = 0; i + 1 < idLabel.length; i += 2) this.opts.set(idLabel[i], { id: idLabel[i], label: idLabel[i + 1] }); }
    on(id, r) { this.acts.set(id, r); }
    offer(id, label, r) { this.opts.set(id, { id, label }); this.acts.set(id, r); }

    // ---------------------------------------------------------------- CAMPAÑA (p.82 punto 16, p.71, p.57 punto 5)
    survivors() { const out = []; for (const h of this.party) if (!h.dead) out.push(HeroTemplate.of(h, h.gold)); return out; }
    survivorOwners() { const o = []; for (let i = 0; i < this.party.length; i++) if (!this.party[i].dead) o.push(this.heroPlayer[i]); return o; }
    adventureNumber() { return this.adventureNo; }
    campaignName() { return this.campaignName_; }
    campaignHistory() { return this.history; }
    /** Estado de campaña al terminar esta aventura, para pasarlo a la siguiente (applyCampaign). */
    campaignCarry() {
      const h = this.history.slice();
      if (this._phase === Phase.GAME_OVER) {
        const s = this.summary();
        h.push('Aventura ' + this.adventureNo + ': ' + (this._outcome === Outcome.VICTORY ? 'victoria' : this._outcome === Outcome.RETREAT ? 'retirada' : 'derrota')
          + ' · ' + s.rooms + ' salas · ' + s.total + ' po de botín · ' + s.survivors + '/' + s.heroes + ' héroes en pie');
      }
      while (h.length > 200) h.shift();
      const m = new Map();
      m.set('format', 'fad-campaign/1'); m.set('name', this.campaignName_); m.set('adventure', this.adventureNo + (this._phase === Phase.GAME_OVER ? 1 : 0)); m.set('minionTally', this.minionTally_);
      m.set('epicUsed', this.epicUsed.toArray().map(e => e.name).sort()); m.set('lastLevelUp', this.lastLevelUp >= 0 && this.lastLevelUp < this.party.length ? this.party[this.lastLevelUp].name : '');
      m.set('history', h);
      return Json.write(m);
    }
    applyCampaign(json) { return this.wrap(false, false, false, 'Datos de la campaña', g => g.applyCampaign(json), ['camp', json], () => this.applyCampaignImpl(json)); }
    applyCampaignImpl(json) {
      if (this._phase !== Phase.SETUP) throw new Error('los datos de campaña se aplican antes de partir');
      const m = Json.parse(json);
      if (!(m instanceof Map) || m.get('format') !== 'fad-campaign/1') throw new Error('datos de campaña inválidos');
      this.campaignName_ = String(m.get('name') == null ? '' : m.get('name')); if (this.campaignName_.length > 80) this.campaignName_ = this.campaignName_.substring(0, 80);
      const num = (v, d) => typeof v === 'number' ? Math.trunc(v) : d;
      this.adventureNo = Math.max(1, Math.min(9999, num(m.get('adventure'), 1)));
      this.minionTally_ = Math.max(0, Math.min(9, num(m.get('minionTally'), 0)));
      this.epicUsed.clear(); const l = m.get('epicUsed'); if (Array.isArray(l)) for (const o of l) { const e = Epic.tryValueOf(String(o)); if (e) this.epicUsed.add(e); }
      const s = m.get('lastLevelUp'); this.carryLastLevelUp = typeof s === 'string' && s !== '' ? s : null;
      this.history.length = 0; const hl = m.get('history'); if (Array.isArray(hl)) for (const o of hl) if (this.history.length < 200) this.history.push(String(o));
      this.logLine('Campaña', (this.campaignName_ === '' ? 'Campaña' : this.campaignName_) + ' · aventura ' + this.adventureNo + '. Contador de esbirros: ' + this.minionTally_ + ' de 10 (p.44); recompensas épicas ya obtenidas: ' + this.epicUsed.size + ' (p.51).');
    }
    /** Añade a un héroe caído de la aventura anterior: llega muerto, con el cuerpo fuera de la mazmorra (p.56-57). */
    addFallen(templateJson, player) {
      return this.wrap(false, false, false, 'Añadir héroe caído', g => g.addFallen(templateJson, player), ['fal', templateJson, player], () => {
        const h = this.addVeteranImpl(templateJson, player); h.dead = true; h.life = 0; this.bodiesOut.add(this.party.length - 1);
        this.logLine('Campaña', h.name + ' llega caído: se puede pedir el rito de resurrección o reemplazarlo por un recluta (p.56-57).'); return h;
      });
    }
    replaceFallen(idx, name, cls) { return this.wrap(false, false, false, 'Reemplazar a un caído', g => g.replaceFallen(idx, name, cls), ['rpl', idx, name, cls.name], () => this.replaceFallenImpl(idx, name, cls)); }
    replaceFallenImpl(idx, name, cls) {
      if (this._phase !== Phase.SETUP || idx < 0 || idx >= this.party.length || !this.party[idx].dead) throw new Error('sólo se reemplaza a un caído antes de partir');
      const old = this.party[idx], h = new Hero(name, cls);
      h.gold = this.dice.nd6('Oro inicial de ' + name, cls.goldDice).total; this.giveStartingKit(h);
      this.party[idx] = h; this.bodiesOut.delete(idx); this.resTried.delete(idx);
      this.logLine('Campaña', old.name + ' recibe sepultura; ' + name + ' (' + cls.label + ' nivel 1) se une al grupo con ' + h.gold + ' gp (p.57).'); return h;
    }
    addVeteran(templateJson, player) { return this.wrap(false, false, false, 'Añadir veterano', g => g.addVeteran(templateJson, player), ['vet', templateJson, player], () => this.addVeteranImpl(templateJson, player)); }
    addVeteranImpl(json, player) {
      if (this._phase !== Phase.SETUP) throw new Error('la partida ya empezó');
      if (this.party.length >= 4) throw new Error('máximo 4 héroes');
      const h = HeroTemplate.fromJson(json).toHero(); this.party.push(h); this.heroPlayer.push(Math.max(-1, Math.min(3, player)));
      this.logLine('Campaña', h.name + ' (' + h.cls.label + ' nivel ' + h.level + ') se une con ' + h.maxLife + ' vidas, ' + h.gold + ' gp y ' + h.clues + ' pista(s): la vida se recupera entre partidas y las habilidades se recargan (p.82).');
      return h;
    }
    canChurchBless(hero) { return this._phase === Phase.GAME_OVER && this._outcome !== Outcome.DEFEAT && hero >= 0 && hero < this.party.length && !this.party[hero].dead && (this.party[hero].cursed || this.party[hero].petrified) && this.spendable() >= Game.CHURCH_BLESSING_COST; }
    churchBlessing(hero) {
      return this.wrap(false, false, false, 'Bendición de la iglesia a ' + this.heroLabel(hero), g => g.churchBlessing(hero), ['cb', hero], () => {
        if (this.canChurchBless(hero)) { const h = this.party[hero]; this.spendGold(Game.CHURCH_BLESSING_COST); h.cursed = false; h.petrified = false; this.logLine('Iglesia', 'La iglesia bendice a ' + h.name + ' por ' + Game.CHURCH_BLESSING_COST + ' gp: libre de maldición y de piedra.'); this.led('Iglesia', 'Bendición pagada (100 gp): ' + h.name + ' queda libre de maldición y piedra.', 'p.20'); }
      });
    }
    // ---------------------------------------------------------------- HÉROES CAÍDOS (p.56-57)
    canResurrect(hero) { return (this._phase === Phase.GAME_OVER && this._outcome !== Outcome.DEFEAT || this._phase === Phase.SETUP) && hero >= 0 && hero < this.party.length && this.party[hero].dead && this.bodiesOut.has(hero) && this.spendable() >= this.resurrectionCost(hero) && !this.resTried.has(hero); }
    /**
     * Símbolo Sagrado de Curación (p.51): si se entrega a la iglesia junto con el cuerpo del clérigo caído, la iglesia paga el
     * intento de resurrección. Devuelve el símbolo que lleva el grupo (o el propio clérigo), o null.
     */
    churchSymbol(hero) {
      if (hero < 0 || hero >= this.party.length || this.party[hero].cls !== HeroClass.CLERIC) return null;
      for (let i = 0; i < this.party.length; i++) { const h = this.party[i];
        if ((h.alive() || i === hero) && h.lootLeftAt < 0) { const s = h.firstItem(Item.Type.HOLY_SYMBOL); if (s != null) return s; } }
      return null;
    }
    /** Costo del rito para este caído: 0 si la iglesia lo paga por el símbolo sagrado (p.51), si no 1000 po (p.56). */
    resurrectionCost(hero) { return this.churchSymbol(hero) != null ? 0 : Game.RESURRECTION_COST; }
    /** ¿La iglesia paga el rito de este clérigo a cambio del símbolo sagrado? (p.51) */
    churchPays(hero) { return this.churchSymbol(hero) != null; }
    bodyRecovered(hero) { return this.bodiesOut.has(hero); }
    resurrectionTried(hero) { return this.resTried.has(hero); }
    resurrect(hero) { return this.wrap(false, false, false, 'Resurrección de ' + this.heroLabel(hero), g => g.resurrect(hero), ['res', hero], () => this.resurrectImpl(hero)); }
    resurrectImpl(hero) {
      if (!this.canResurrect(hero)) return;
      const h = this.party[hero], symbol = this.churchSymbol(hero); this.resTried.add(hero);
      if (symbol != null) {
        for (const x of this.party) { const k = x.items.indexOf(symbol); if (k >= 0) { x.items.splice(k, 1); break; } }
        this.logLine('Iglesia', 'El grupo entrega a la iglesia el símbolo sagrado y el cuerpo de ' + h.name + ': la iglesia paga el rito (p.51).');
      } else this.spendGold(Game.RESURRECTION_COST);
      const paid = symbol != null ? 0 : Game.RESURRECTION_COST;
      const r = this.d6('Rito de resurrección (d6 ≤ nivel ' + h.level + ')');
      if (r <= h.level) { h.dead = false; h.life = h.maxLife; h.petrified = false; this.logLine('Iglesia', h.name + ' vuelve a la vida (d6 = ' + r + ' ≤ nivel ' + h.level + ').' + (paid > 0 ? ' Se pagan ' + paid + ' gp.' : ' Lo paga la iglesia.')); this.led('Iglesia', 'Rito de resurrección de ' + h.name + ': ' + (paid > 0 ? paid + ' gp' : 'pagado por la iglesia (p.51)') + ', d6 = ' + r + ' ≤ nivel ' + h.level + ' → ¡vuelve a la vida con su nivel y equipo!', 'p.56-57'); }
      else { this.logLine('Iglesia', 'El rito de ' + h.name + ' fracasa (d6 = ' + r + ' > nivel ' + h.level + ')' + (paid > 0 ? ': los ' + paid + ' gp se pierden' : '') + ' y el héroe queda perdido para siempre.'); this.led('Iglesia', 'Rito de resurrección de ' + h.name + ': ' + (paid > 0 ? paid + ' gp' : 'pagado por la iglesia (p.51)') + ', d6 = ' + r + ' > nivel ' + h.level + ' → fracasa; el héroe se pierde (hay que reemplazarlo por uno nuevo de nivel 1).', 'p.56-57'); }
    }

    /** La interfaz o el bot elige una opción del prompt vigente. */
    choose(id) { return this.wrap(true, false, false, 'Decisión: ' + this.labelOf(id), g => g.choose(id), ['ch', id], () => this.chooseImpl(id)); }
    chooseImpl(id) {
      const r = this.acts.get(id);
      if (r == null) throw new Error('opción inválida: ' + id + ' (válidas: [' + [...this.opts.keys()].join(', ') + '])');
      this.clearPrompt();
      r();
      if (this.opts.size === 0 && this._phase !== Phase.GAME_OVER) this.exploreMenu();
    }

    // ---------------------------------------------------------------- diario de jugadas (deshacer por votación, guardado)
    /** Registra la llamada pública, guarda su forma serializable y ejecuta la implementación (equivale a rec/sr/try/finally). */
    wrap(choice, start, sticky, desc, fn, ser, impl) {
      this.rec(choice, start, sticky, desc, fn); this.sr(...ser);
      try { return impl(); } catch (ex) { this.unrec(); throw ex; } finally { this.depth--; }
    }
    enableUndo(fresh) { this.factory = fresh; }
    rec(choice, start, sticky, desc, fn) { if (this.depth++ === 0 && this.factory != null) this.journal.push(new Step(choice, start, sticky, desc, fn, this._log.length, this._phase, this.map.tiles.length)); }
    sr(op, ...args) {
      if (this.depth !== 1 || this.factory == null || this.journal.length === 0) return;
      this.journal[this.journal.length - 1].ser = [op, ...args.map(a => a == null ? 'null' : String(a))];
    }
    exportSteps() { const out = []; for (const st of this.journal) if (st.ser.length > 0) out.push(st.ser.slice()); return out; }
    /** Aplica un paso serializado (lo inverso de exportSteps). */
    applyStep(a) {
      const I = (x) => { if (!/^[+-]?\d+$/.test(String(x))) throw new Error('For input string: "' + x + '"'); return parseInt(x, 10); };
      switch (a[0]) {
        case 'ahp': return this.assignHeroPlayer(I(a[1]), I(a[2]));
        case 'ch': return this.choose(a[1]);
        case 'note': return this.note(a[1], a[2]);
        case 'add': return this.addHero(a[1], HeroClass.valueOf(a[2]), I(a[3]));
        case 'buy': return this.buy(I(a[1]), a[2]);
        case 'spells': { const l = a.length > 2 && a[2] === 'NULL' ? null : []; if (l != null) for (let i = 2; i < a.length; i++) l.push(Spell.valueOf(a[i])); return this.prepareSpells(I(a[1]), l); }
        case 'start': return this.start();
        case 'act': { const h = I(a[1]); if (a[2] === 'NULL') return this.setAction(h, null); return this.setAction(h, new Action(Act.valueOf(a[2]), a[3] === '' ? null : Spell.valueOf(a[3]), I(a[4]), I(a[5]))); }
        case 'pot': return this.usePotion(I(a[1]));
        case 'band': return this.useBandage(I(a[1]), I(a[2]));
        case 'res': return this.resurrect(I(a[1]));
        case 'cb': return this.churchBlessing(I(a[1]));
        case 'vet': return this.addVeteran(a[1], I(a[2]));
        case 'heal': return this.useHealing(I(a[1]), I(a[2]));
        case 'bless': return this.useBlessing(I(a[1]), I(a[2]));
        case 'give': return this.giveItem(I(a[1]), I(a[2]), I(a[3]));
        case 'wpn': return this.setWeapon(I(a[1]), I(a[2]));
        case 'swap': return this.swapOrder(I(a[1]), I(a[2]));
        case 'camp': return this.applyCampaign(a[1]);
        case 'sell': return this.sell(I(a[1]), a[2], I(a[3]));
        case 'diet': return this.payDiet(I(a[1]));
        case 'recipe': return this.useRecipe(I(a[1]));
        case 'fal': return this.addFallen(a[1], I(a[2]));
        case 'rpl': return this.replaceFallen(I(a[1]), a[2], HeroClass.valueOf(a[3]));
        case 'angel': return this.useAngel(I(a[1]), I(a[2]));
        case 'sback': return this.setShieldOnBack(I(a[1]), a[2] === '1');
        case 'luck': return this.setLuckUse(I(a[1]), Hero.LuckUse.valueOf(a[2]));
        case 'gw': return this.giveWeapon(I(a[1]), I(a[2]), I(a[3]));
        case 'gg': return this.giveGold(I(a[1]), I(a[2]), I(a[3]));
        case 'tear': return this.tearBook(I(a[1]));
        case 'kit': return this.chooseKit(I(a[1]), Game.Kit.valueOf(a[2]));
        case 'first': { const fh = I(a[1]); return fh < 0 ? this.resetAttackOrder() : this.actFirst(fh); }
        case 'ga': return this.giveArmor(I(a[1]), I(a[2]));
        case 'gs': return this.giveShield(I(a[1]), I(a[2]));
        default: throw new Error('paso desconocido en la partida guardada: ' + a[0]);
      }
    }
    unrec() { if (this.depth === 1 && this.factory != null && this.journal.length) this.journal.pop(); }
    heroLabel(i) { return i >= 0 && i < this.party.length ? this.party[i].name : '?'; }
    labelOf(id) { const o = this.opts.get(id); return o == null ? id : o.label; }
    /** Anota una línea en el historial que sobrevive a los deshacer (por ejemplo, el motivo y los votos). */
    note(cat, text) { return this.wrap(false, false, true, 'nota', g => g.note(cat, text), ['note', cat, text], () => this.logLine(cat, text)); }

    undoDrops(sc = UndoScope.LAST) {
      const J = this.journal;
      if (this.factory == null || this._phase === Phase.GAME_OVER) return [];
      if (sc === UndoScope.ENCOUNTER) {
        if (this._phase !== Phase.ENCOUNTER && this._phase !== Phase.COMBAT) return [];
        for (let i = J.length - 1; i >= 0; i--) { const st = J[i]; if (st.choice && st.phaseBefore === Phase.EXPLORE) return this.dropFrom(i); }
        return [];
      }
      if (sc === UndoScope.ROOM) {
        const n = this.map.tiles.length;
        for (let i = J.length - 1; i >= 0; i--) { const st = J[i]; if (st.tilesBefore < n) return st.choice && st.tilesBefore > 0 ? this.dropFrom(i) : []; }
        return [];
      }
      let L = -1; for (let i = J.length - 1; i >= 0; i--) if (J[i].choice) { L = i; break; }
      if (L < 0) return [];
      const drop = []; let trailing = false;
      for (let i = L + 1; i < J.length; i++) if (!J[i].sticky) { drop.push(J[i]); trailing = true; }
      if (trailing) return drop;
      return this.dropFrom(L);
    }
    dropFrom(L) {
      const J = this.journal;
      let prev = L - 1; while (prev >= 0 && !(J[prev].choice || J[prev].start)) prev--;
      if (prev < 0) return [];
      const drop = []; for (let i = prev + 1; i < J.length; i++) if (!J[i].sticky) drop.push(J[i]);
      return drop;
    }
    canUndo(sc = UndoScope.LAST) { return this.undoDrops(sc).length > 0; }
    undoLogLines(sc = UndoScope.LAST) {
      const d = this.undoDrops(sc); if (d.length === 0) return [];
      const from = d[0].logSize, out = [];
      for (let i = Math.max(0, from); i < this._log.length; i++) if (this._log[i].cat !== 'Deshacer') out.push('[' + this._log[i].cat + '] ' + this._log[i].text);
      return out;
    }
    /** Reconstruye la partida sin los pasos anulados. Devuelve un juego nuevo (este queda intacto), o null si no hay nada que deshacer. */
    rewound(sc = UndoScope.LAST) {
      const drop = this.undoDrops(sc); if (drop.length === 0) return null;
      const dset = new Set(drop);
      const g = this.factory(); g.factory = this.factory;
      for (const st of this.journal) if (!dset.has(st)) { st.fn(g); g.drainCues(); }
      g.settle();
      return g;
    }

    // ---------------------------------------------------------------- utilidades de dados
    d6(label) { return this.dice.d6(label).total; }
    rollCount_(spec) {
      spec = spec.trim();
      if (spec === '1') return 1;
      let plus = 0; const idx = spec.indexOf('+');
      if (idx > 0) { plus = parseInt(spec.substring(idx + 1), 10); spec = spec.substring(0, idx); }
      const dpos = spec.indexOf('d');
      if (dpos < 0) return parseInt(spec, 10) + plus;
      const n = dpos === 0 ? 1 : parseInt(spec.substring(0, dpos), 10);
      const sides = parseInt(spec.substring(dpos + 1), 10);
      if (sides === 3) { let t = 0; for (let i = 0; i < n; i++) t += this.dice.d3('Cantidad').total; return t + plus; }
      return this.dice.nd6('Cantidad', n).total + plus;
    }

    // ---------------------------------------------------------------- PREPARACIÓN
    addHero(name, cls, player) { return this.wrap(false, false, false, 'Añadir héroe', g => g.addHero(name, cls, player), ['add', name, cls.name, player], () => this.addHeroImpl(name, cls, player)); }
    addHeroImpl(name, cls, player) {
      if (this._phase !== Phase.SETUP) throw new Error('la partida ya empezó');
      if (this.party.length >= 4) throw new Error('máximo 4 héroes');
      const h = new Hero(name, cls);
      h.gold = this.dice.nd6('Oro inicial de ' + name, cls.goldDice).total;
      this.giveStartingKit(h);
      this.party.push(h); this.heroPlayer.push(Math.max(-1, Math.min(3, player)));
      this.logLine('Preparación', name + ' (' + cls.label + ') empieza con ' + h.life + ' vidas y ' + h.gold + ' gp.');
      return h;
    }
    /** Equipos de inicio disponibles para la clase (el primero es el estándar): CORE p.11, p.12, p.15, p.17. */
    static kitsFor(c) {
      const K = Game.Kit;
      switch (c) {
        case HeroClass.WARRIOR: case HeroClass.BARBARIAN: return [K.STANDARD, K.TWO_HANDED, K.BOW];   // p.11, p.15
        case HeroClass.CLERIC: return [K.STANDARD, K.TWO_HANDED];                                     // p.12
        case HeroClass.DWARF: return [K.STANDARD, K.HEAVY_TWO];                                       // p.17
        default: return [K.STANDARD];
      }
    }
    /** Página del CORE que respalda los equipos de la clase. */
    static kitPage(c) { return ({ WARRIOR: 'p.11', CLERIC: 'p.12', BARBARIAN: 'p.15', DWARF: 'p.17' })[c.name] || ''; }
    /** Equipo de inicio vigente (null = ya no se puede canjear). */
    kitOf(hero) {
      if (hero < 0 || hero >= this.party.length || this.party[hero].startKit == null) return null;
      return Game.Kit.tryValueOf(this.party[hero].startKit) || null;
    }
    /** Canjea el equipo de inicio de un héroe recién creado (sólo en preparación y antes de comprar o vender). */
    chooseKit(hero, kit) { return this.wrap(false, false, false, this.heroLabel(hero) + ' elige su equipo de inicio', g => g.chooseKit(hero, kit), ['kit', hero, kit.name], () => this.chooseKitImpl(hero, kit)); }
    chooseKitImpl(hero, kit) {
      if (this._phase !== Phase.SETUP || kit == null || hero < 0 || hero >= this.party.length) return false;
      const h = this.party[hero];
      if (h.dead || h.startKit == null || !Game.kitsFor(h.cls).includes(kit) || h.startKit === kit.name) return false;
      h.weapons.length = 0; h.weapon = null; h.shield = false; h.shieldOnBack = false;
      if (kit === Game.Kit.STANDARD) this.giveStartingKit(h);
      else {
        h.armor = kit === Game.Kit.HEAVY_TWO ? Armor.HEAVY : Armor.LIGHT;
        const w = kit === Game.Kit.BOW ? Weapon.bow()
          : h.cls === HeroClass.CLERIC ? Weapon.two('Martillo de guerra', true)   // p.12: el clérigo prefiere armas contundentes
          : h.cls === HeroClass.WARRIOR ? Weapon.two('Mandoble', false) : Weapon.two('Hacha a dos manos', false);
        this.equip(h, w);
        h.startKit = kit.name;
      }
      this.logLine('Preparación', h.name + ' toma su equipo de inicio: ' + kit.label.toLowerCase() + ' (' + Game.kitPage(h.cls) + ').');
      return true;
    }
    giveStartingKit(h) {
      h.startKit = Game.Kit.STANDARD.name;
      switch (h.cls) {
        case HeroClass.WARRIOR: h.armor = Armor.LIGHT; h.shield = true; this.equip(h, Weapon.hand('Espada', false)); break;
        case HeroClass.CLERIC: h.armor = Armor.LIGHT; h.shield = true; this.equip(h, Weapon.hand('Maza', true)); break;
        case HeroClass.ROGUE: h.armor = Armor.LIGHT; this.equip(h, Weapon.light('Daga', false)); break;
        case HeroClass.WIZARD: this.equip(h, Weapon.light('Daga', false)); break;
        case HeroClass.BARBARIAN: h.armor = Armor.LIGHT; h.shield = true; this.equip(h, Weapon.hand('Hacha', false)); break;
        case HeroClass.ELF: h.armor = Armor.LIGHT; this.equip(h, Weapon.hand('Espada', false)); h.weapons.push(Weapon.bow()); break;
        case HeroClass.DWARF: h.armor = Armor.LIGHT; h.shield = true; this.equip(h, Weapon.hand('Hacha', false)); break;
        case HeroClass.HALFLING: this.equip(h, Weapon.light('Daga', false)); h.weapons.push(Weapon.sling()); break;
      }
    }
    equip(h, w) { h.weapons.push(w); h.weapon = w; }

    static canUse(c, w) {
      const S = Weapon.Size;
      switch (c) {
        case HeroClass.WARRIOR: case HeroClass.BARBARIAN: case HeroClass.ELF: case HeroClass.DWARF: return true;
        case HeroClass.CLERIC: return w.size() === S.HAND || w.size() === S.TWO_HANDED || w.size() === S.SLING;
        case HeroClass.ROGUE: return w.size() === S.LIGHT;                         // p.13, p.93
        default: return w.size() === S.LIGHT || w.size() === S.SLING;             // p.14, p.18
      }
    }
    /** Clases limitadas a armas ligeras (p.13, p.14, p.18). */
    static lightOnly(c) { return c === HeroClass.ROGUE || c === HeroClass.WIZARD || c === HeroClass.HALFLING; }
    /**
     * FAQ p.83: una clase limitada a armas ligeras puede recoger y empuñar un arma de mano o a dos manos, pero en sus manos
     * cuenta como arma ligera (-1) y conserva su tipo (cortante o aplastante). Se usa para botín y entregas entre héroes.
     */
    static canWield(c, w) { return Game.canUse(c, w) || Game.countsAsLight(c, w); }
    /** El arma cuerpo a cuerpo se resuelve como ligera en manos de esta clase (FAQ p.83). */
    static countsAsLight(c, w) { return w != null && Game.lightOnly(c) && (w.size() === Weapon.Size.HAND || w.size() === Weapon.Size.TWO_HANDED); }

    // ---- Manos (CORE p.80, punto 2): cada personaje tiene dos.
    /** Manos que ocupa el arma activa: arma a dos manos o arco, dos; cualquier otra, una. */
    static weaponHands(h) { if (h.weapon == null) return 0; return h.weapon.size() === Weapon.Size.TWO_HANDED || h.weapon.size() === Weapon.Size.BOW ? 2 : 1; }
    /** ¿Sostiene la linterna? (p.80 punto 1: ocupa una mano). */
    holdsLantern(h) { return !this.lanternOut_ && this.lanternBearer_ >= 0 && this.lanternBearer_ < this.party.length && this.party[this.lanternBearer_] === h; }
    /** Manos libres: dos, menos el arma, el escudo embrazado (sólo si el arma deja una mano) y la linterna. */
    freeHands(h) {
      let used = Game.weaponHands(h);
      if (h.shield && !h.shieldOnBack && used < 2) used++;
      if (this.holdsLantern(h)) used++;
      return Math.max(0, 2 - used);
    }
    /** p.80 punto 2: el mago, el clérigo y el elfo necesitan una mano libre para lanzar un hechizo. */
    static needsFreeHand(c) { return c === HeroClass.WIZARD || c === HeroClass.CLERIC || c === HeroClass.ELF; }
    /** Motivo por el que las manos impiden lanzar (null = puede). */
    handsBlockCasting(h) {
      if (!Game.needsFreeHand(h.cls) || this.freeHands(h) > 0) return null;
      if (Game.weaponHands(h) === 2) return 'las dos manos ocupadas con ' + h.weapon.name() + ' (p.80)';
      if (this.holdsLantern(h)) return 'una mano con el arma y la otra con la linterna (p.80)';
      return 'una mano con el arma y la otra con el escudo (p.80)';
    }
    /** FAQ p.83-84: con un arma a dos manos el pícaro no puede desarmar trampas. */
    static canDisarm(h) { return h.cls === HeroClass.ROGUE && (h.weapon == null || h.weapon.size() !== Weapon.Size.TWO_HANDED); }
    static shopItem(id) { const it = Game.SHOP.find(s => s.id === id); if (!it) throw new Error('No value present'); return it; }
    /** Motivo por el que NO se puede comprar ahora (null = se puede). */
    shopCheck(hero, shopId) {
      if (this._phase !== Phase.SETUP) return 'La tienda sólo está abierta antes de partir.';
      const h = this.party[hero], it = Game.shopItem(shopId);
      if (h.gold < it.price) return 'Faltan ' + (it.price - h.gold) + ' gp.';
      switch (shopId) {
        case 'light_armor': if (h.cls.maxArmor === Armor.NONE) return h.cls.label + ' no puede usar armadura.'; if (h.armor !== Armor.NONE) return 'Ya lleva armadura (ligera o mejor).'; break;
        case 'heavy_armor': if (h.cls.maxArmor !== Armor.HEAVY) return h.cls.label + ' no puede usar armadura pesada.'; if (h.armor === Armor.HEAVY) return 'Ya lleva armadura pesada.'; break;
        case 'shield': if (!h.cls.shield) return h.cls.label + ' no puede usar escudo.'; if (h.shield) return 'Ya tiene escudo.'; break;
        case 'hand': case 'light': case 'two': case 'bow': case 'sling': case 'hand_c': case 'light_c': case 'two_c': {
          const w = Game.shopWeapon(shopId);
          if (!Game.canUse(h.cls, w)) return h.cls.label + ' no puede usar esta arma.';
          if (h.weapons.reduce((a, x) => a + x.slots(), 0) + w.slots() > 3) return 'Sin espacio: se llevan como máximo 3 puntos de armas.';
          break;
        }
        case 'arrows':   // p.20: 6 po la docena, hasta 48 flechas por personaje
          if (!this.settings.trackArrows) return 'Sólo con la regla opcional de flechas (Ajustes, p.20).';
          if (!this.hasBow(h)) return 'No lleva arco.';
          if (h.arrows + 12 > Hero.QUIVER_MAX) return 'El carcaj ya tiene ' + h.arrows + ' flechas (máximo ' + Hero.QUIVER_MAX + ').';
          break;
        case 'potion': if (h.cls === HeroClass.BARBARIAN) return 'El bárbaro no usa pociones.'; if (h.itemCount(Item.Type.HEALING_POTION) >= 1) return 'Ya lleva una poción.'; break;
        case 'holy_water': if (h.itemCount(Item.Type.HOLY_WATER) >= 1) return 'Ya lleva agua bendita.'; break;
        case 'bandage': if (h.itemCount(Item.Type.BANDAGE) >= 1) return 'Ya lleva una venda.'; break;
      }
      return null;
    }
    buy(hero, shopId) { return this.wrap(false, false, false, 'Compra', g => g.buy(hero, shopId), ['buy', hero, shopId], () => this.buyImpl(hero, shopId)); }
    buyImpl(hero, shopId) {
      const why = this.shopCheck(hero, shopId), h = this.party[hero], it = Game.shopItem(shopId);
      if (why != null) { if (this._phase === Phase.SETUP) this.logLine('Tienda', h.name + ' no puede comprar ' + it.label + ': ' + why); return false; }
      switch (shopId) {
        case 'light_armor': h.armor = Armor.LIGHT; break;
        case 'heavy_armor': h.armor = Armor.HEAVY; break;
        case 'shield': h.shield = true; break;
        case 'hand': case 'light': case 'two': case 'bow': case 'sling': case 'hand_c': case 'light_c': case 'two_c': h.weapons.push(Game.shopWeapon(shopId)); break;
        case 'arrows': h.arrows += 12; break;
        case 'potion': h.items.push(new Item(Item.Type.HEALING_POTION, 'Poción de curación', 50, 1, null)); break;
        case 'holy_water': h.items.push(new Item(Item.Type.HOLY_WATER, 'Agua bendita', 15, 1, null)); break;
        case 'bandage': h.items.push(new Item(Item.Type.BANDAGE, 'Venda', 2, 1, null)); break;
      }
      h.gold -= it.price;
      if (!['potion', 'holy_water', 'bandage', 'arrows'].includes(shopId)) h.startKit = null;   // armas, armaduras y escudos fijan el equipo
      this.logLine('Tienda', h.name + ' compra ' + it.label + ' (-' + it.price + ' gp).');
      return true;
    }
    // ---- Entre aventuras: vender equipo (p.24) y secretos que se pagan antes de partir (p.72-73)
    saleOffers(hero) {
      const out = []; if (this._phase !== Phase.SETUP || hero < 0 || hero >= this.party.length) return out;
      const h = this.party[hero];
      for (let i = 0; i < h.items.length; i++) {
        const it = h.items[i]; let p = Game.itemSalePrice(it);
        if (h.cls === HeroClass.DWARF && (it.type === Item.Type.GEM || it.type === Item.Type.JEWELRY)) p = idiv(p * 6, 5);
        if (p >= 0) out.push({ kind: 'item', idx: i, label: it.name, price: p, random: p === 0 });
      }
      for (let i = 0; i < h.weapons.length; i++) { const w = h.weapons[i]; const magic = w.magicBonus() > 0 || w.enchantedTwoDice(); out.push({ kind: 'weapon', idx: i, label: w.name(), price: magic ? 0 : idiv(Game.weaponCost(w), 2), random: magic }); }
      if (h.armor !== Armor.NONE) out.push({ kind: 'armor', idx: 0, label: 'Armadura ' + (h.armor === Armor.HEAVY ? 'pesada' : 'ligera'), price: idiv(h.armor === Armor.HEAVY ? 30 : 10, 2), random: false });
      if (h.shield) out.push({ kind: 'shield', idx: 0, label: 'Escudo', price: 2, random: false });
      return out;
    }
    static itemSalePrice(it) {
      switch (it.type.name) {
        case 'HEALING_POTION': case 'RING_OF_TELEPORT': return 50;
        case 'SCROLL': return 100; case 'WAND_OF_SLEEP': case 'FIREBALL_STAFF': return 100 * Math.max(1, it.uses);
        case 'GEM': case 'JEWELRY': return it.value;
        case 'HOLY_WATER': return 15; case 'BANDAGE': return 2;
        case 'FOOLS_GOLD': case 'SPENT_RING': return -1;
        case 'BOOK_OF_SKALITOS': return it.uses === Game.BOOK_FULL ? Game.BOOK_PRICE : -1;   // p.51: 650 po si no se usó
        case 'HOLY_SYMBOL': return 700;                                                    // p.51
        case 'ARROW_OF_SLAYING': return it.value;                                          // p.51: 3d6 × 15, tirado al obtenerla
        default: return 0;
      }
    }
    static weaponCost(w) { switch (w.size().name) { case 'HAND': return 6; case 'LIGHT': return 5; case 'TWO_HANDED': case 'BOW': return 15; default: return 4; } }
    sell(hero, kind, idx) { return this.wrap(false, false, false, this.heroLabel(hero) + ' vende equipo', g => g.sell(hero, kind, idx), ['sell', hero, kind, idx], () => this.sellImpl(hero, kind, idx)); }
    sellImpl(hero, kind, idx) {
      let o = null; for (const s of this.saleOffers(hero)) if (s.kind === kind && s.idx === idx) o = s;
      if (o == null) return false;
      const h = this.party[hero];
      if (o.kind === 'weapon' && h.weapons.length <= 1) { this.logLine('Tienda', h.name + ' no vende su única arma.'); return false; }
      const price = o.random ? this.dice.d6xd6('Venta de ' + o.label + ' (d6 × d6)').total : o.price;
      switch (o.kind) {
        case 'item': h.items.splice(idx, 1); break;
        case 'weapon': { const w = h.weapons.splice(idx, 1)[0]; if (h.weapon === w) h.weapon = h.weapons[0]; break; }
        case 'armor': h.armor = Armor.NONE; break;
        default: h.shield = false;
      }
      if (o.kind !== 'item') h.startKit = null;   // vender arma, armadura o escudo fija el equipo de inicio
      h.gold += price; this.logLine('Tienda', h.name + ' vende ' + o.label + ' por ' + price + ' gp (p.24).'); return true;
    }
    static dietCost(h) { return h.cls === HeroClass.HALFLING ? 50 : 100; }
    canPayDiet(hero) { if (this._phase !== Phase.SETUP || hero < 0 || hero >= this.party.length) return false; const h = this.party[hero]; return h.dietKnown && h.extraLifeDiet === 0 && h.gold >= Game.dietCost(h); }
    payDiet(hero) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' sigue su dieta secreta', g => g.payDiet(hero), ['diet', hero], () => {
        if (!this.canPayDiet(hero)) return false; const h = this.party[hero]; h.gold -= Game.dietCost(h); h.extraLifeDiet = 1; h.maxLife++; h.life++;
        this.logLine('Secreto', h.name + ' gasta ' + Game.dietCost(h) + ' gp en su dieta secreta: +1 vida durante esta aventura (p.73).'); return true;
      });
    }
    recipeState(hero) {
      if (hero < 0 || hero >= this.party.length) return null; const h = this.party[hero]; if (!h.recipeKnown) return null;
      if (!h.recipeReady) return h.recipeBosses < 2 ? 'faltan ' + (2 - h.recipeBosses) + ' jefe(s) vencido(s)' : 'preparar los componentes (50 gp)';
      return this.recipeBought.has(hero) ? 'poción de esta aventura ya comprada' : 'comprar la poción de esta aventura (50 gp)';
    }
    canUseRecipe(hero) { if (this._phase !== Phase.SETUP || hero < 0 || hero >= this.party.length) return false; const h = this.party[hero]; return h.recipeKnown && h.gold >= 50 && (h.recipeReady ? !this.recipeBought.has(hero) && h.cls !== HeroClass.BARBARIAN : h.recipeBosses >= 2); }
    useRecipe(hero) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' usa su receta', g => g.useRecipe(hero), ['recipe', hero], () => {
        if (!this.canUseRecipe(hero)) return false; const h = this.party[hero]; h.gold -= 50;
        if (!h.recipeReady) { h.recipeReady = true; this.logLine('Secreto', h.name + ' paga 50 gp por los componentes de la receta: desde ahora puede comprar una poción por 50 gp antes de cada aventura (p.72).'); }
        else { this.recipeBought.add(hero); h.items.push(new Item(Item.Type.HEALING_POTION, 'Poción de curación', 50, 1, null)); this.logLine('Secreto', 'El aprendiz de alquimista prepara una Poción de Curación para ' + h.name + ' (50 gp, p.72).'); }
        return true;
      });
    }
    static shopWeapon(id) {
      switch (id) {
        case 'hand': return Weapon.hand('Arma de mano', false); case 'hand_c': return Weapon.hand('Maza', true);
        case 'light': return Weapon.light('Arma ligera', false); case 'light_c': return Weapon.light('Garrote', true);
        case 'two': return Weapon.two('Arma a dos manos', false); case 'two_c': return Weapon.two('Mazo de guerra', true);
        case 'bow': return Weapon.bow(); case 'sling': return Weapon.sling();
        default: throw new Error('arma desconocida: ' + id);
      }
    }
    /** Hechizos preparados por el mago (2+L) / elfo (L). El jugador elige; si no, se completan con la lista por defecto. */
    prepareSpells(hero, chosen) {
      const ser = ['spells', hero]; if (chosen == null) ser.push('NULL'); else for (const sp of chosen) ser.push(sp.name);
      return this.wrap(false, false, false, 'Hechizos', g => g.prepareSpells(hero, chosen), ser, () => this.prepareSpellsImpl(hero, chosen));
    }
    prepareSpellsImpl(hero, chosen) {
      const h = this.party[hero];
      if (!h.cls.castsSpells()) return;
      const n = h.cls === HeroClass.WIZARD ? 2 + h.level : h.level;
      h.spells.clear();
      const def = h.cls === HeroClass.WIZARD ? [Spell.FIREBALL, Spell.LIGHTNING_BOLT, Spell.SLEEP, Spell.PROTECT, Spell.ESCAPE] : [Spell.SLEEP, Spell.FIREBALL, Spell.PROTECT];
      const use = (chosen == null ? [] : chosen).slice();
      for (let i = 0; use.length < n; i++) use.push(def[i % def.length]);
      for (let i = 0; i < n; i++) { let s = use[i]; if (s === Spell.BLESSING && h.cls !== HeroClass.WIZARD) s = Spell.SLEEP; h.spells.set(s, h.spells.getOrDefault(s, 0) + 1); }
    }
    /** Fin de la preparación: se tira la entrada (d6) y empieza la aventura. */
    start() { return this.wrap(false, true, false, 'Inicio', g => g.start(), ['start'], () => this.startImpl()); }
    startImpl() {
      if (this._phase !== Phase.SETUP) throw new Error('ya empezó');
      if (this.party.length === 0) throw new Error('sin héroes');
      for (let i = 0; i < this.party.length; i++) if (this.party[i].dead) throw new Error('hay héroes caídos sin resolver: resucitarlos o reemplazarlos antes de partir');
      for (let i = 0; i < this.party.length; i++) {
        const h = this.party[i]; if (h.cls.castsSpells() && h.spells.size === 0) this.prepareSpells(i, null);
        if (h.cls.castsSpells() && h.boostSpell != null && h.boostSpell !== Spell.BLESSING) { h.spells.set(h.boostSpell, h.spells.getOrDefault(h.boostSpell, 0) + 1); this.logLine('Secreto', h.name + ' prepara un uso extra de ' + this.spellName(h.boostSpell) + ' (poder mágico aumentado, p.72).'); }
        h.adventures++;
      }
      if (this.carryLastLevelUp != null) for (let i = 0; i < this.party.length; i++) if (this.party[i].name === this.carryLastLevelUp) this.lastLevelUp = i;
      this.actions = this.party.map(() => Action.auto());
      this.assignLantern();
      const e = this.d6('Sala de entrada');
      const p = this.map.placeEntrance(TileCatalog.entrance(e));
      this.map.sealDeadDoors();
      this.curTile = p.index; p.visited = true;
      this.stats.rooms++;
      this.rollLocks(p);
      this._phase = Phase.EXPLORE;
      this.logLine('Aventura', 'Entrada ' + e + ': ' + (p.corridor() ? 'pasillo' : 'sala') + '. ¡Comienza la aventura! Grupo: ' + this.names() + '.');
      this.exploreMenu();
    }
    /** B13 (p.21, p.80): el portador de la linterna ocupa una mano. Se elige a quien menos pierde. */
    assignLantern() {
      const P = this.party; this.lanternBearer_ = -1;
      for (let i = 0; i < P.length && this.lanternBearer_ < 0; i++) { const h = P[i]; if (h.alive() && !h.shield && Game.freeHandFor(h) && !h.cls.castsSpells() && h.cls !== HeroClass.CLERIC) this.lanternBearer_ = i; }
      for (let i = 0; i < P.length && this.lanternBearer_ < 0; i++) { const h = P[i]; if (h.alive() && !h.shield && Game.freeHandFor(h)) this.lanternBearer_ = i; }
      for (let i = 0; i < P.length && this.lanternBearer_ < 0; i++) if (P[i].alive()) this.lanternBearer_ = i;
      if (this.lanternBearer_ < 0) this.lanternBearer_ = 0;
      this.logLine('Aventura', P[this.lanternBearer_].name + ' lleva la linterna (ocupa una mano, p.21).');
    }
    static freeHandFor(h) { return h.weapon == null || (h.weapon.size() !== Weapon.Size.TWO_HANDED && h.weapon.size() !== Weapon.Size.BOW); }
    lanternBearer() { return this.lanternOut_ ? -1 : this.lanternBearer_; }
    names() { return this.party.map(h => h.name).join(', '); }

    // ---------------------------------------------------------------- consultas de héroes
    activeIdx() { const l = []; for (let i = 0; i < this.party.length; i++) if (this.party[i].active() && !this.away.has(i) && !this.separated.has(i)) l.push(i); return l; }
    isCarrier(i) { for (const v of this.carrying.values()) if (v === i) return true; return false; }
    atEntrance() {
      if (this.curTile !== 0) return;
      if (this.separated.size) { const sb = FAD.sortedInts(this.separated).map(i => this.party[i].name).join(', '); this.separated.clear(); this.logLine('Camino', sb + ' vuelve a unirse al grupo en la entrada (p.60).'); }
      if (this.carrying.size) {
        for (const [k, v] of this.carrying) {
          const d = this.party[k]; this.bodiesOut.add(k); this.logLine('Camino', 'El cuerpo de ' + d.name + ' queda fuera de la mazmorra: el grupo reparte lo que llevaba y podrá pedir su resurrección al salir (p.56).');
          const c = this.party[v]; c.gold += d.gold; d.gold = 0; c.items.push(...d.items); d.items.length = 0;
        }
        this.carrying.clear();
      }
    }
    livingCount() { let n = 0; for (const h of this.party) if (h.alive()) n++; return n; }
    hasClass(c) { for (const h of this.party) if (h.alive() && h.cls === c) return true; return false; }
    pickFrom(l) { return l[this.dice.pick(Math.min(l.length, 6))]; }
    sleeper(e) { return e.def.has('UNDEAD') || e.def.has('DRAGON'); }

    /** Habilidades especiales de la clase del héroe (p.11-18), con su estado en este momento de la partida. */
    classAbilities(idx) {
      const l = []; if (idx < 0 || idx >= this.party.length) return l;
      const A = (name, state, page, active) => l.push({ name, state, page, active });
      const h = this.party[idx], L = h.level;
      let dwarves = 0; for (const x of this.party) if (x.alive() && x.cls === HeroClass.DWARF) dwarves++;
      const e = this.cur;
      switch (h.cls) {
        case HeroClass.WARRIOR:
          A('Maestro de armas', '+' + L + ' a todas sus tiradas de Ataque', 'p.11', true);
          A('Equipo sin límites', 'cualquier arma, armadura ligera o pesada y escudo', 'p.11', true); break;
        case HeroClass.CLERIC:
          A('Ataque', '+' + idiv(L, 2) + ' (mitad del nivel); +' + L + ' contra no-muertos' + (e != null && e.def.has('UNDEAD') ? ' — se aplica ahora' : ''), 'p.12', true);
          A('Curación', h.healsLeft + ' de ' + (3 + (h.boostHeal ? 1 : 0)) + ' disponibles · cura d6 + ' + L + ' a sí mismo o a un compañero, incluso en combate (ese turno no ataca)', 'p.12', h.healsLeft > 0);
          A('Bendición', h.blessingsLeft + ' disponibles · quita maldición o petrificación (fuera de combate) y se lanza como hechizo en combate', 'p.12, p.59', h.blessingsLeft > 0);
          A('Equipo', 'armadura ligera o pesada, escudo, arma de mano, a dos manos u honda', 'p.12', true); break;
        case HeroClass.ROGUE: {
          const outnum = e != null && e.def.isMinionLike() && e.count < this.livingCount();
          A('Escurridizo', '+' + L + ' a todas sus tiradas de Defensa', 'p.13', true);
          A('Ataque furtivo (puñalada por la espalda)', '+' + L + ' al Ataque contra secuaces cuando el grupo los supera en número' + (e == null ? '' : outnum ? ' — se aplica ahora' : ' — ahora no (no los superan en número o es un jefe)'), 'p.13', outnum);
          A('Desarmar trampas', '+' + L + ' a las tiradas para desarmar trampas', 'p.13', true);
          A('Ganzúas', 'puede forzar cerraduras de puertas cerradas', 'p.13, p.77', true);
          A('Acertijos', '+' + L + ' al intentar una caja de puzzle', 'p.39', true);
          A('Equipo', 'sólo armas ligeras y armadura ligera; sin escudo · un arma mayor cuenta como ligera (FAQ p.83)', 'p.13, p.93', true); break;
        }
        case HeroClass.WIZARD: {
          let left = 0; for (const v of h.spells.values()) left += v;
          A('Hechizos', left + ' preparado(s) para esta aventura (2 + nivel = ' + (2 + L) + ' al partir)', 'p.14, p.59-60', left > 0);
          A('Poder arcano', '+' + L + ' a las tiradas de hechizo y de acertijos (no al Ataque con armas)', 'p.14', true);
          A('Equipo', 'sólo armas ligeras u honda; sin armadura ni escudo', 'p.14', true); break;
        }
        case HeroClass.BARBARIAN:
          A('Guerrero salvaje', '+' + L + ' a todas sus tiradas de Ataque', 'p.15', true);
          A('Ataque de Ira', h.rageUsed ? 'ya usado en esta aventura' : 'disponible: tira 3 dados y se queda con el mejor; contra un jefe causa 2 heridas', 'p.15', !h.rageUsed);
          A('Desconfía de la magia', 'no usa objetos mágicos, pergaminos ni pociones; acepta la Curación del clérigo y el agua bendita', 'p.15', true);
          A('Equipo', 'cualquier arma, armadura ligera y escudo (no armadura pesada)', 'p.15', true); break;
        case HeroClass.ELF: {
          let left = 0; for (const v of h.spells.values()) left += v;
          const hands = this.handsBlockCasting(h);
          const canNow = h.armor !== Armor.HEAVY && !h.hasShieldUp() && hands == null;
          A('Arquero y espadachín', '+' + L + ' a todas sus tiradas de Ataque', 'p.16', true);
          A('Hechizos', left + ' preparado(s) (uno por nivel) · ' + (canNow ? 'puede lanzarlos ahora' : h.armor === Armor.HEAVY ? 'no puede lanzar con armadura pesada' : h.hasShieldUp() ? 'no puede lanzar con el escudo embrazado' : 'no puede lanzar: ' + hands), 'p.16', left > 0 && canNow);
          A('Enemigo de los orcos', '+1 al Ataque y a los hechizos contra orcos' + (e != null && e.def.has('ORC') ? ' — se aplica ahora' : ''), 'p.16', e != null && e.def.has('ORC'));
          A('Nivel máximo', 'llega hasta el nivel ' + h.cls.maxLevel, 'p.16', true); break;
        }
        case HeroClass.DWARF: {
          const giant = e != null && (e.def.has('TROLL') || this.settings.dwarfDefVsOgre && e.def.has('OGRE'));
          A('Ataque', '+' + L + ' cuerpo a cuerpo (no con arcos ni hondas)', 'p.17', true);
          A('Odio a los goblins', '+1 al Ataque contra goblins' + (e != null && e.def.has('GOBLIN') ? ' — se aplica ahora' : ''), 'p.17', e != null && e.def.has('GOBLIN'));
          A('Contra gigantes', '+1 a la Defensa contra trolls' + (this.settings.dwarfDefVsOgre ? ' y ogros' : '') + (giant ? ' — se aplica ahora' : ''), 'p.17', giant);
          A('Olfato de oro', 'al encontrar monstruos tira d6 + ' + L + ': con 6 o más se conoce su tesoro antes de decidir si se ataca', 'p.17', true);
          A('Apego al oro', 'recibe primero una moneda de cada reparto' + (dwarves >= 2 ? ' · con ' + dwarves + ' enanos el grupo NO puede sobornar' : ''), 'p.17', true);
          A('Orfebre', 'cobra +20 % al vender gemas y joyas', 'p.17', true);
          A('Nivel máximo', 'llega hasta el nivel ' + h.cls.maxLevel, 'p.17', true); break;
        }
        case HeroClass.HALFLING: {
          const big = e != null && (e.def.has('TROLL') || e.def.has('OGRE'));
          A('Suerte', h.luck + ' de ' + (L + 1) + ' puntos · repite un Ataque o una Defensa fallidos, o escapa de un combate sin recibir ataques · uso: ' + (h.luckUse === Hero.LuckUse.NEVER ? 'no usarla' : h.luckUse === Hero.LuckUse.DEFENSE ? 'sólo en Defensa' : 'Ataque y Defensa'), 'p.18', h.luck > 0);
          A('Pequeño y escurridizo', '+' + L + ' a la Defensa contra trolls y ogros' + (big ? ' — se aplica ahora' : ''), 'p.18', big);
          A('Equipo', 'sólo armadura ligera, armas ligeras y hondas; sin escudo', 'p.18', true);
          A('Nivel máximo', 'llega hasta el nivel ' + h.cls.maxLevel, 'p.18', true); break;
        }
      }
      // Reglas comunes de equipo: arma impropia de la clase (FAQ p.83), manos para lanzar (p.80) y escudo a la espalda (p.80).
      if (Game.countsAsLight(h.cls, h.weapon))
        A('Arma impropia', h.weapon.name() + ' cuenta como arma ligera (−1) en sus manos' + (h.weapon.size() === Weapon.Size.TWO_HANDED ? (h.cls === HeroClass.ROGUE ? '; con ella no puede desarmar trampas' : h.cls === HeroClass.WIZARD ? '; con ella no puede lanzar hechizos' : '') : ''), 'FAQ p.83', true);
      if (Game.needsFreeHand(h.cls)) { const why = this.handsBlockCasting(h); A('Mano libre', why == null ? 'tiene una mano libre para lanzar' : 'no puede lanzar: ' + why, 'p.80', why == null); }
      if (this.settings.trackArrows && this.hasBow(h)) A('Carcaj', h.arrows + ' flecha(s) · cada disparo gasta una · se compran a 6 po la docena, hasta ' + Hero.QUIVER_MAX, 'p.20', h.arrows > 0);
      if (h.cls.castsSpells()) A('Repertorio', 'su libro de hechizos ya tiene los seis hechizos básicos: un pergamino de ellos se usa una vez y no se copia; el repertorio es personal y no pasa a otro', 'FAQ p.88', true);
      const book = h.firstItem(Item.Type.BOOK_OF_SKALITOS);
      if (book != null) A('Libro de Skalitos', 'lo lleva: ' + Game.bookSpells(book).length + ' hechizo(s) como pergaminos · se destruye si muere por el aliento del dragón' + (book.uses === Game.BOOK_FULL ? ' · sin usar se vende por ' + Game.BOOK_PRICE + ' po' : ''), 'p.51', true);
      if (h.shield) A('Escudo a la espalda', h.shieldOnBack ? 'colgado a la espalda: libera una mano, pero no protege · embrazarlo en combate cuesta el ataque' : 'embrazado: suma Defensa y ocupa una mano · colgarlo en combate cuesta el ataque', 'p.80', true);
      return l;
    }

    static sum(l) { let m = 0; for (const x of l) m += x.value; return m; }
    /** Texto compacto de un desglose: «nivel del guerrero +2 · enano contra goblins +1». */
    static describe(l) {
      const parts = [];
      for (const x of l) if (x.value !== 0) {
        let lab = x.label, page = ''; const k = lab.lastIndexOf(' (p.'); if (k > 0 && lab.endsWith(')')) { page = lab.substring(k); lab = lab.substring(0, k); }
        parts.push(lab + ' ' + (x.value > 0 ? '+' : '−') + Math.abs(x.value) + page);
      }
      return parts.length === 0 ? 'sin modificadores' : parts.join(' · ');
    }
    /** Desglose de la Defensa (p.25-26, p.63-65 y habilidades de clase p.11-18). */
    defenseBreakdown(h, e, shieldCounts) {
      const l = [], M = (label, value) => l.push({ label, value });
      const ironEater = e != null && e.def.has('IRON_EATER');
      if (h.armor !== Armor.NONE) M(ironEater && h.armor === Armor.HEAVY ? 'armadura pesada (la plaga del hierro la ignora)' : h.armor === Armor.HEAVY ? 'armadura pesada (p.21)' : 'armadura ligera (p.21)', ironEater && h.armor === Armor.HEAVY ? 0 : h.armor.defense);
      const holdsLantern = !this.lanternOut_ && this.party.indexOf(h) === this.lanternBearer_;
      if (h.hasShieldUp() && !holdsLantern && (shieldCounts || h.shieldOfWarning)) M(h.shieldOfWarning && !shieldCounts ? 'escudo de advertencia' : 'escudo (p.21)', 1);
      if (h.cls === HeroClass.ROGUE) M('nivel del pícaro (p.13)', h.level);
      if (e != null) {
        if (h.cls === HeroClass.DWARF && (e.def.has('TROLL') || (this.settings.dwarfDefVsOgre && e.def.has('OGRE')))) M('enano contra trolls y ogros (p.17)', 1);
        if (h.cls === HeroClass.HALFLING && (e.def.has('TROLL') || e.def.has('OGRE'))) M('halfling contra trolls y ogros: su nivel (p.18)', h.level);
        if (h.dragonSlayer && e.def.has('DRAGON')) M('linaje de asesinos de dragones (p.73)', 1);
      }
      if (h.protect) M('hechizo Protección (p.60)', 1);
      if (h.cursed) M('maldición', -1);
      if (h.lame) M('cojo', -1);
      if (h.evilEye) M('mal de ojo', -1);
      if (h.overloaded()) M('sobrecargado, más de 200 po (p.68)', -1);
      if (this.lanternOut_) M('linterna caída (p.80)', -2);
      return l;
    }
    defenseMod(h, e, shieldCounts) { return Game.sum(this.defenseBreakdown(h, e, shieldCounts)); }
    attackMod(h, e, roundNo) { return this.attackModWith(h, e, roundNo, h.weapon); }
    /** Desglose del Ataque con el arma indicada (null = desarmado). */
    attackBreakdown(h, e, roundNo, w) {
      const l = [], M = (label, value) => l.push({ label, value }), S = Weapon.Size;
      const ranged = w != null && w.ranged();
      switch (h.cls) {
        case HeroClass.WARRIOR: M('nivel del guerrero (p.11)', h.level); break;
        case HeroClass.BARBARIAN: M('nivel del bárbaro (p.15)', h.level); break;
        case HeroClass.ELF: M('nivel del elfo (p.16)', h.level); break;
        case HeroClass.DWARF: if (!ranged) M('nivel del enano, cuerpo a cuerpo (p.17)', h.level); break;
        case HeroClass.CLERIC: if (e.def.has('UNDEAD')) M('nivel completo del clérigo contra no-muertos (p.12)', h.level); else M('mitad del nivel del clérigo (p.12)', idiv(h.level, 2)); break;
        case HeroClass.ROGUE: if (e.def.isMinionLike() && e.count < this.livingCount()) M('Ataque furtivo, puñalada por la espalda (p.13)', h.level); break;
        default: break;
      }
      if (w == null) M('desarmado (p.63)', -2);
      else {
        if (Game.countsAsLight(h.cls, w)) M('cuenta como arma ligera en manos de ' + h.cls.label.toLowerCase() + ' (FAQ p.83)', -1);
        else if (w.sizeMod() !== 0) M(w.size() === S.TWO_HANDED ? 'arma a dos manos (p.22)' : w.size() === S.LIGHT ? 'arma ligera (p.22)' : 'honda (p.22)', w.sizeMod());
        if (w.magicBonus() !== 0) M('arma mágica', w.magicBonus());
        if (w.crushing() && e.def.has('CRUSH_PLUS1')) M('arma aplastante contra ' + e.name, 1);
        if (w.size() === S.BOW && e.def.has('ARROW_MINUS1')) M('flechas contra ' + e.name, -1);
        if (this.poisonedThisFight.has(this.party.indexOf(h)) && !w.crushing() && Game.poisonWorksOn(e)) M('veneno en la hoja (p.40)', 1);
      }
      if (h.dragonSlayer && e.def.has('DRAGON')) M('linaje de asesinos de dragones (p.73)', 1);
      if (e.nemesis) M('tu enemigo en la mazmorra (p.73)', 1);
      if (h.cls === HeroClass.DWARF && e.def.has('GOBLIN')) M('enano contra goblins (p.17)', 1);
      if (h.cls === HeroClass.ELF && e.def.has('ORC')) M('elfo contra orcos (p.16)', 1);
      if (h.blessedTemple && (e.def.has('UNDEAD') || e.def.has('DEMON'))) M('bendición del templo (p.39)', 1);
      if (h.lame) M('cojo', -1);
      if (this.lanternOut_) M('linterna caída (p.80)', -2);
      if (e.sleeping && roundNo === 1) M('monstruo dormido', 2);
      if (this.weaknessTarget != null && e.boss() && e.def.id === this.weaknessTarget) M('debilidad conocida del jefe (p.71)', 2);
      if (e.subdue) M('pelea para reducir, no matar', -1);
      return l;
    }
    attackModWith(h, e, roundNo, w) { return Game.sum(this.attackBreakdown(h, e, roundNo, w)); }
    /** Desglose de la tirada de hechizo (p.14, p.16, p.59-60). */
    spellBreakdown(h, e, s) {
      const l = [], M = (label, value) => l.push({ label, value });
      if (h.cls.castsSpells()) M('nivel de ' + (h.cls === HeroClass.ELF ? 'elfo' : 'mago') + ' en hechizos (' + (h.cls === HeroClass.ELF ? 'p.16' : 'p.14') + ')', h.level);
      if (s === Spell.FIREBALL && e.def.has('FIREBALL_PLUS2')) M('Bola de fuego contra ' + e.name, 2);
      if (h.cls === HeroClass.ELF && e.def.has('ORC')) M('elfo contra orcos (p.16)', 1);
      if (e.def.has('SPELL_MINUS1')) M(e.name + ' resiste la magia', -1);
      if (this.lanternOut_) M('linterna caída (p.80)', -2);
      return l;
    }
    spellMod(h, e, s) { return Game.sum(this.spellBreakdown(h, e, s)); }

    assignLoot(it) {
      let best = null;
      for (const h of this.party) {
        if (!h.alive()) continue;
        if (h.cls === HeroClass.BARBARIAN && it.magical()) continue;
        if (it.type === Item.Type.WAND_OF_SLEEP && !h.cls.castsSpells()) continue;
        if (it.type === Item.Type.FIREBALL_STAFF && h.cls !== HeroClass.WIZARD) continue;
        if (it.type === Item.Type.HOLY_SYMBOL && h.cls !== HeroClass.CLERIC) continue;
        if (it.type === Item.Type.ARROW_OF_SLAYING && !this.hasBow(h)) continue;
        if (best == null || h.items.length < best.items.length) best = h;
      }
      if (best == null) for (const h of this.party) if (h.alive() && !(h.cls === HeroClass.BARBARIAN && it.magical())) { best = h; break; }
      if (best == null) { this.addGold(Math.max(1, it.value)); this.logLine('Tesoro', it.name + ' no tiene dueño posible: se vende por ' + Math.max(1, it.value) + ' gp.'); return; }
      best.items.push(it);
      this.logLine('Tesoro', it.name + ' → ' + best.name + '.');
    }
    hasBow(h) { for (const w of h.weapons) if (w.size() === Weapon.Size.BOW) return true; return false; }

    // ---------------------------------------------------------------- EXPLORACIÓN
    exploreMenu() {
      if (this._phase === Phase.GAME_OVER) return;
      this._phase = Phase.EXPLORE; this.cur = null;
      if (this.checkDefeat()) return;
      this.recoverFallen(this.curTile);
      if (this.xpQueue.length) { this.drainXp(() => this.exploreMenu()); return; }
      while (this.spellPicks.length) {
        const si = this.spellPicks[0]; const sh = si < this.party.length ? this.party[si] : null;
        if (sh == null || !sh.alive()) { this.spellPicks.shift(); continue; }
        this.pickSpell(sh, sh.name + ' subió de nivel y aprende un hechizo nuevo', s => { this.spellPicks.shift(); sh.spells.set(s, sh.spells.getOrDefault(s, 0) + 1); this.logLine('XP', sh.name + ' aprende ' + this.spellName(s) + ' (elegido, FAQ p.87).'); });
        this.promptKind = PromptKind.EXPLORE; return;
      }
      this.ask('¿Qué hace el grupo?');
      this.promptKind = PromptKind.EXPLORE;
      const here = this.currentTile();
      const order = this.map.tiles.slice().sort((a, b) => (a.index === this.curTile ? -1 : a.index) - (b.index === this.curTile ? -1 : b.index));
      for (const t of order) {
        for (let i = 0; i < t.doors.length; i++) {
          const d = t.doors[i];
          if (!this.map.doorUsable(d)) continue;
          const steps = this.map.path(this.curTile, t.index).length - 1;
          const lbl = (d.locked ? '[Cerrada] ' : '') + (d.open ? 'Avanzar por la abertura ' : 'Abrir puerta ') + this.dirName(d.dir) + this.doorPos(t, d) + (d.locked ? ' cerrada (nivel ' + d.lockLevel + ')' : '') + (t.index === this.curTile ? ' (aquí)' : ' de la ' + (t.corridor() ? 'sección' : 'sala') + ' #' + (t.index + 1) + ' · ' + steps + ' tramo' + (steps === 1 ? '' : 's') + ' de vuelta');
          this.offer('door:' + t.index + ':' + i, lbl, () => this.openDoor(t, d));
        }
      }
      const r = this.tileRoom.get(this.curTile);
      if (r != null && Tables.searchable(r) && !here.searched && !this.tileEnc.has(this.curTile))
        this.offer('search', 'Buscar en ' + (here.corridor() ? 'el pasillo (-1)' : 'la sala') + ' vacía', () => this.searchRoom());
      this.bodyOptions();
      if (this.armoryTiles.has(this.curTile)) this.offer('armory', 'Armería: cambiar armas o escudo (p.39)', () => this.armoryMenu());
      for (const pm of this.packMonsters) this.offer('pack:' + pm.id, '[Pack · no Core] Enfrentar a ' + pm.name, () => this.startEncounter(this.makeEnc(pm), false, false, null));
      this.offer('leave', this.finalBossDefeated_ ? 'Salir de la mazmorra y cobrar la victoria' : 'Abandonar la mazmorra (retirada)', () => this.leaveDungeon());
      if (this.opts.size === 1 && !this.finalBossDefeated_) this.title_ = 'No quedan puertas por abrir';
    }
    // ---- B7 (p.56): cargar con el cuerpo de un compañero caído
    bodyOptions() {
      for (let d = 0; d < this.party.length; d++) {
        const dh = this.party[d]; if (!dh.dead || this.bodiesOut.has(d) || dh.lootLeftAt >= 0) continue;   // p.66: el abandonado sigue en su sala
        const di = d;
        if (this.carrying.has(d)) {
          this.offer('drop:' + d, 'Dejar el cuerpo de ' + dh.name + ' (lo carga ' + this.party[this.carrying.get(d)].name + ')', () => { const c = this.carrying.get(di); this.carrying.delete(di); this.logLine('Caídos', this.party[c].name + ' deja el cuerpo de ' + dh.name + '.'); this.exploreMenu(); });
          continue;
        }
        let c = -1; for (const i of this.activeIdx()) if (!this.isCarrier(i) && (c < 0 || this.party[i].life > this.party[c].life)) c = i;
        if (c < 0) continue;
        const ci = c;
        this.offer('carry:' + d, 'Cargar el cuerpo de ' + dh.name + ' (lo lleva ' + this.party[c].name + ': sin Defensa y a la retaguardia, p.56)', () => this.carryBody(di, ci));
      }
    }
    carryBody(dead, carrier) {
      this.carrying.set(dead, carrier);
      const c = this.party[carrier];
      this.logLine('Caídos', c.name + ' carga el cuerpo de ' + this.party[dead].name + ': va a la retaguardia y será golpeado automáticamente (p.56).');
      // p.56: el portador queda en la retaguardia (posición 3 o 4). Se intercambia con el último héroe en pie de la
      // retaguardia que no cargue otro cuerpo; sólo si no hay ninguno se usa un puesto ocupado por un caído. Así el cadáver
      // nunca pasa al frente mientras quede un vivo que pueda ocupar ese lugar.
      if (carrier < 2 && this.party.length > 2) {
        let rear = -1;
        for (let k = this.party.length - 1; k >= 2 && rear < 0; k--) if (this.party[k].alive() && !this.isCarrier(k)) rear = k;
        for (let k = this.party.length - 1; k >= 2 && rear < 0; k--) if (k !== dead && !this.isCarrier(k)) rear = k;
        if (rear >= 0) this.swapIdx(carrier, rear);
      }
      this.exploreMenu();
    }
    // ---- B9 (p.70): armería
    armoryMenu() {
      this.ask('Armería: ¿quién cambia de armas?');
      for (const i of this.activeIdx()) { const hi = i; this.offer('arm_h' + i, this.party[i].name + ' (' + (this.party[i].weapon == null ? 'sin arma' : this.party[i].weapon.name()) + (this.party[i].shield ? ', escudo' : '') + ')', () => this.armoryHero(hi)); }
      this.offer('arm_done', 'Terminar', () => this.exploreMenu());
    }
    armoryHero(i) {
      const h = this.party[i];
      this.ask('Armería: ¿qué toma ' + h.name + '? (las armas actuales se dejan en la armería)');
      for (const id of Game.ARMORY) {
        const w = Game.shopWeapon(id);
        if (!Game.canUse(h.cls, w)) continue;
        this.offer('arm_w' + id, 'Tomar ' + w.name() + (w.crushing() ? ' (aplastante)' : ''), () => {
          for (let k = h.weapons.length - 1; k >= 0; k--) if (h.weapons[k].magicBonus() === 0 && !h.weapons[k].enchantedTwoDice()) h.weapons.splice(k, 1);
          if (h.weapons.reduce((a, x) => a + x.slots(), 0) + w.slots() > 3) h.weapons.length = 0;
          h.weapons.unshift(w); h.weapon = w;
          if (w.size() === Weapon.Size.TWO_HANDED || w.size() === Weapon.Size.BOW) this.logLine('Armería', h.name + ' toma ' + w.name() + ': requiere las dos manos, el escudo no cuenta mientras la use (p.23).');
          else this.logLine('Armería', h.name + ' toma ' + w.name() + '.');
          this.armoryMenu();
        });
      }
      if (h.cls.shield && !h.shield) this.offer('arm_shield', 'Tomar un escudo', () => { h.shield = true; this.logLine('Armería', h.name + ' toma un escudo.'); this.armoryMenu(); });
      this.offer('arm_back', 'Volver', () => this.armoryMenu());
    }
    doorPos(t, d) {
      const same = t.doors.filter(o => o.dir === d.dir && o.state !== Placed.DoorState.BLOCKED);
      if (same.length < 2) return '';
      const horiz = d.dir === Dir.N || d.dir === Dir.S;
      same.sort((a, b) => horiz ? a.x - b.x : a.y - b.y);
      const i = same.indexOf(d), n = same.length;
      if (n === 2) return horiz ? (i === 0 ? ' (la de la izquierda)' : ' (la de la derecha)') : (i === 0 ? ' (la de arriba)' : ' (la de abajo)');
      return ' (' + (i + 1) + '.ª de ' + n + (horiz ? ', de izquierda a derecha)' : ', de arriba abajo)');
    }
    dirName(d) { return ({ N: 'norte', E: 'este', S: 'sur', W: 'oeste' })[d.name]; }
    exitTile() { return this.shortcutTile >= 0 ? this.shortcutTile : 0; }
    openDoor(t, d) {
      this.cue(Cue.Kind.DOOR, d.open ? 'El grupo avanza por una abertura' : 'El grupo abre una puerta', 'Aparece una nueva zona del mapa', -1);
      const path = this.map.path(this.curTile, t.index);
      this.travelTo(path.slice(1), () => this.tryOpen(t, d));
    }
    // ---- puertas cerradas (regla OPCIONAL p.77-78; desactivada por defecto). Las aberturas no tienen cerradura.
    rollLocks(p) {
      if (!this.settings.closedDoors) return;
      for (const d of p.doors) {
        if (d.lockRolled || d.open) continue;
        d.lockRolled = true;
        if (this.d6('¿Puerta cerrada? (1-2)') <= 2) { d.locked = true; d.lockLevel = this.d6('Nivel de la cerradura'); this.logLine('Puertas', 'Una puerta está cerrada con llave (nivel ' + d.lockLevel + ').'); }
      }
    }
    tryOpen(t, d) {
      if (!d.locked) { this.generate(t, d); return; }
      const lvl = d.lockLevel;
      this.ask('Puerta cerrada con llave (nivel ' + lvl + ')');
      // p.77: tira un solo personaje, elegido por el grupo; guerreros y bárbaros suman su nivel. La opción "bash" es la del
      // héroe con mayor bonificación (primero en el orden de marcha ante empates); las demás se identifican por índice.
      let bestIdx = -1;
      for (const i of this.activeIdx()) if (bestIdx < 0 || this.bashBonus(this.party[i]) > this.bashBonus(this.party[bestIdx])) bestIdx = i;
      for (const i of this.activeIdx()) {
        const h = this.party[i], b = this.bashBonus(h);
        this.offer(i === bestIdx ? 'bash' : 'bash_' + i, 'Derribarla a golpes: ' + h.name + (b > 0 ? ' (+' + b + ')' : ''), () => {
          const r = this.res.save('Derribar puerta (' + h.name + ')', b, lvl + 1);
          if (r.success) { this.logLine('Puertas', h.name + ' derriba la puerta (supera el nivel ' + lvl + ', p.77).'); d.locked = false; this.generate(t, d); }
          else if (r.roll.natural() === 1) { this.logLine('Puertas', '¡El ruido atrae monstruos errantes! (p.77)'); this.wanderingThen(false, () => this.exploreMenu()); }
          else { this.logLine('Puertas', 'La puerta resiste; se puede volver a intentar (p.77).'); this.exploreMenu(); }
        });
      }
      const rogue = this.firstOf(HeroClass.ROGUE);
      if (rogue != null && !d.pickFailed) this.offer('pick', 'Forzar la cerradura (pícaro)', () => {
        const m = rogue.level - (this.activeIdx().length <= 1 ? 1 : 0);
        const r = this.res.save('Forzar cerradura (' + rogue.name + ')', m, lvl + 1);
        if (r.success) { this.logLine('Puertas', rogue.name + ' abre la cerradura.'); d.locked = false; this.generate(t, d); }
        else { d.pickFailed = true; this.logLine('Puertas', rogue.name + ' no puede abrirla: habrá que derribarla.'); this.exploreMenu(); }
      });
      for (const i of this.activeIdx()) {
        const h = this.party[i]; if (h.cls !== HeroClass.WIZARD) continue;
        const sp = this.canCast(h, Spell.LIGHTNING_BOLT) ? Spell.LIGHTNING_BOLT : this.canCast(h, Spell.FIREBALL) ? Spell.FIREBALL : null;
        if (sp != null) { this.offer('magic', 'Romperla con ' + this.spellName(sp) + ' (' + h.name + ')', () => { this.consume(h, sp); d.locked = false; this.logLine('Puertas', 'La puerta estalla (automático, gasta un hechizo).'); this.generate(t, d); }); break; }
      }
      this.offer('back', 'Dejar la puerta por ahora', () => this.exploreMenu());
    }
    bashBonus(h) { return h.cls === HeroClass.WARRIOR || h.cls === HeroClass.BARBARIAN ? h.level : 0; }
    leaveDungeon() {
      this.cue(Cue.Kind.END, 'El grupo sale de la mazmorra', 'Una tirada por cada zona del camino de vuelta', -1);
      const path = this.map.path(this.curTile, this.exitTile());
      this.travelTo(path.slice(), () => {
        for (const k of this.carrying.keys()) this.bodiesOut.add(k);
        this.carrying.clear(); this.separated.clear();
        if (this.prisoner === 3) { this.prisonerReward(); return; }
        this.finishExit();
      });
    }
    prisonerReward() {
      this.prisoner = 4;
      this.ask('El prisionero sale con vida (p.73). ¿Qué recompensa elige el grupo?');
      this.offer('pr_loot', 'Un objeto mágico y un tesoro al azar', () => { this.giveMagic(); this.rollTreasure(0, 1, 1, false); this.finishExit(); });
      this.offer('pr_double', 'Duplicar el oro actual (' + this.gold() + ' po)', () => { this.addGold(this.gold()); this.logLine('Recompensa', 'El prisionero duplica el oro del grupo (p.73).'); this.finishExit(); });
    }
    finishExit() {
      this._outcome = this.finalBossDefeated_ ? Outcome.VICTORY : Outcome.RETREAT;
      this._phase = Phase.GAME_OVER; this.clearPrompt();
      for (let di = 0; di < this.party.length; di++) {
        const dh = this.party[di]; if (!dh.dead) continue;
        if (this.bodiesOut.has(di)) this.logLine('Fin', 'El cuerpo de ' + dh.name + ' está fuera de la mazmorra: la iglesia puede intentar resucitarlo por 1000 gp (d6 ≤ su nivel; si falla, se pierde) (p.56).');
        else {
          let t = null; for (const x of this.party) if (x.alive() && (t == null || x.gold < t.gold)) t = x;
          if (t != null) { t.gold += dh.gold; dh.gold = 0; t.items.push(...dh.items); dh.items.length = 0; }
          this.logLine('Fin', 'El cuerpo de ' + dh.name + ' queda en la mazmorra: recibe un entierro allí y no puede resucitarse (el grupo se lleva su equipo, p.56).');
        }
      }
      this.logLine('Fin', this.finalBossDefeated_ ? '¡El grupo sale de la mazmorra victorioso!' : 'El grupo abandona la mazmorra sin vencer al Jefe Final.');
      if (!this.finalBossDefeated_) {
        this.logLine('Fin', 'Retirada: el grupo conserva el oro, los objetos mágicos, las gemas, las pistas y la experiencia ganados hasta ahora.');
        this.logLine('Fin', 'Se pierde la oportunidad del botín del Jefe Final y de su tirada de experiencia garantizada.');
        this.logLine('Fin', 'La mazmorra se da por abandonada y se cierra: la próxima aventura será una mazmorra nueva.');
        if (this.quest_ != null) { this.logLine('Quest', 'La quest aceptada no se cumplió: fracasa y se descarta (sin castigo).'); this.quest_ = null; this.questHave = false; }
        this.logLine('Fin', 'Entre aventuras los héroes recuperan toda su vida, sus hechizos y sus habilidades de un solo uso; el oro puede gastarse en equipo o en reclutar.');
      }
    }
    travelTo(steps, after) { this.travel.length = 0; this.travel.push(...steps); this.afterTravel = after; this.stepTravel(); }
    stepTravel() {
      while (this.travel.length) {
        const next = this.travel.shift();
        this.curTile = next;
        const t = this.map.tiles[next];
        if (!t.visited) t.visited = true;
        this.atEntrance();
        this.logLine('Camino', 'El grupo vuelve por ' + (t.corridor() ? 'el pasillo' : 'la sala') + ' #' + (next + 1) + '.');
        this.checkQuestHere();
        if (this.tileEnc.has(next)) { this.revisitEnc(this.tileEnc.get(next)); return; }
        if (!this.bribedTiles.has(next)) {
          const r = this.d6('Retroceder (1 = errantes)');
          if (r === 1) { this.logLine('Errantes', '¡Monstruos errantes atacan al grupo al retroceder!'); this.wandering(false); return; }
        }
      }
      const a = this.afterTravel; this.afterTravel = null;
      if (a != null) a();
    }
    /** Tras un combate o evento en camino: continúa el viaje o vuelve al menú. */
    resume() {
      if (this._phase === Phase.GAME_OVER) return;
      if (this.travel.length || this.afterTravel != null) this.stepTravel(); else this.exploreMenu();
    }
    generate(parent, door) {
      const r = this.dice.d66('Forma de la sala (d66)');
      const def = TileCatalog.byD66(r.total);
      const p = this.map.place(def, parent, door);
      if (p == null) { this.logLine('Mapa', 'La puerta da a una pared: no se puede abrir.'); this.resume(); return; }
      this.curTile = p.index; p.visited = true; this.stats.rooms++;
      this.rollLocks(p);
      const complete = this.map.usableDoorCount() === 0;
      this.logLine('Mapa', 'Se abre ' + (p.corridor() ? 'un pasillo' : 'una sala') + ' (forma ' + def.id + (p.truncated ? ', truncada: callejón' : '') + ').');
      this.enterFresh(p, complete, false);
    }
    enterFresh(p, forceFinal, secret) {
      let room;
      if (forceFinal) { room = Room.BOSS; this.logLine('Mapa', 'El diseño de la mazmorra está completo: esta sala contiene al Jefe Final.'); }
      else { const t = this.dice.twoD6('Contenido de la sala (2d6)').total; room = Tables.roomContents(t, p.corridor()); }
      this.tileRoom.set(p.index, room);
      this.resolveRoom(p, room, forceFinal, secret);
    }
    resolveRoom(p, room, forceFinal, secret) {
      switch (room) {
        case Room.TREASURE: this.logLine('Sala', '¡Tesoro sin guardián!'); this.rollTreasure(0, 1, secret ? 2 : 1, false); this.resume(); break;
        case Room.TRAPPED_TREASURE: this.logLine('Sala', 'Tesoro protegido por una trampa.'); this.trap(() => { this.rollTreasure(0, 1, secret ? 2 : 1, false); this.resume(); }); break;
        case Room.SPECIAL_EVENT: this.specialEvent(); break;
        case Room.EMPTY_FEATURE: this.specialFeature(); break;
        case Room.EMPTY: case Room.EMPTY_PLAIN:
          this.logLine('Sala', 'Vacía.');
          if (this.hiddenSpots > 0 && p.index !== 0) { this.hiddenSpots--; const g = this.dice.nd6('Tesoro oculto del secreto (3d6 × 10)', 3).total * 10; this.addGold(g); this.logLine('Secreto', 'Siguiendo la pista, el grupo encuentra el tesoro oculto: ' + g + ' po (p.71).'); }
          this.resume(); break;
        case Room.VERMIN: this.startEncounter(this.makeEnc(Monsters.VERMIN[this.dice.d6('Alimañas').total - 1]), false, secret, null); break;
        case Room.MINIONS: this.startEncounter(this.makeEnc(Monsters.MINIONS[this.dice.d6('Esbirros').total - 1]), false, secret, null); break;
        case Room.WEIRD: { const e = this.makeEnc(Monsters.WEIRD[this.dice.d6('Monstruo raro').total - 1]); this.bossesMet_++; this.led('Raro', 'Monstruo raro: ' + e.name + '. Cuenta como jefe hallado (total ' + this.bossesMet_ + ') para la tirada de Jefe Final.', 'p.54'); this.startEncounter(e, false, secret, null); break; }
        case Room.BOSS: case Room.DRAGON: {
          const d = room === Room.DRAGON ? Monsters.BOSSES[5] : this.bossFor();
          let fin = forceFinal;
          if (!fin) {
            const r0 = this.d6('Jefe Final: d6 +' + this.bossesMet_); const t = r0 + this.bossesMet_; fin = t >= 6; this.logLine('Sala', 'Tirada de Jefe Final: ' + t + (fin ? ' ≥ 6 → ¡JEFE FINAL!' : ' (necesita 6+)'));
            this.led('Jefe', 'Tirada de Jefe Final: d6 (' + r0 + ') + ' + this.bossesMet_ + ' jefe(s) ya hallado(s) = ' + t + (fin ? ' ≥ 6 → este es el JEFE FINAL (+1 vida, +1 ataque, lucha hasta la muerte).' : ' < 6 → es un jefe común (jefes hallados: ' + (this.bossesMet_ + 1) + ').'), 'p.54');
          } else if (forceFinal) this.led('Jefe', 'Este jefe es el JEFE FINAL (última sala de la mazmorra, no hizo falta tirar).', 'p.54');
          this.bossesMet_++;
          const e = this.makeEnc(d);
          if (fin) { e.isFinal = true; e.life++; e.maxLife++; e.attacks++; e.noMorale = true; e.name = e.name + ' (JEFE FINAL)'; }
          this.startEncounter(e, false, secret, null);
          break;
        }
      }
    }
    bossFor() {
      if (this.questBoss != null && !this.questHave) { const d = this.questBoss; this.questBoss = null; this.questBossActive = d; this.logLine('Quest', 'El jefe de la quest aparece: ' + d.name + '.'); return d; }
      return Monsters.BOSSES[this.dice.d6('Jefe').total - 1];
    }
    makeEnc(d) {
      if (d.has('VARIANT_SKEL_ZOMBIE')) d = this.dice.d6('Esqueletos o zombis (1-3 esqueletos)').total <= 3 ? Monsters.SKELETONS : Monsters.ZOMBIES;
      const n = this.rollCount_(d.count);
      const e = new Enc(d, n);
      if (this.questBossActive === d) { e.questTarget = true; this.questBossActive = null; if (this.quest_ === Quest.ALIVE) e.subdue = true; }
      return e;
    }
    // ---------------------------------------------------------------- BÚSQUEDA
    searchRoom() {
      const p = this.currentTile(); p.searched = true;
      this.cue(Cue.Kind.SEARCH, 'El grupo busca en la zona', 'Se tira en la tabla de búsqueda', -1); this.mark(MapToken.Kind.SEARCHED, 'Registrada');
      let base = this.d6('Búsqueda (d6' + (p.corridor() ? ' -1' : '') + ')');
      let s = Tables.search(base - (p.corridor() ? 1 : 0));
      if (s === Search.WANDERING) {
        const hl = this.luckyHalfling();
        if (hl != null) { hl.luck--; this.logLine('Búsqueda', hl.name + ' gasta un punto de Suerte y repite la búsqueda.'); base = this.d6('Búsqueda (repetición)'); s = Tables.search(base - (p.corridor() ? 1 : 0)); }
      }
      switch (s) {
        case Search.WANDERING: this.logLine('Búsqueda', '¡Monstruos errantes atacan!'); this.wandering(false); break;
        case Search.NOTHING: this.logLine('Búsqueda', 'No se encuentra nada.'); this.exploreMenu(); break;
        case Search.FIND:
          this.ask('¡Algo oculto! Elige el hallazgo');
          this.offer('clue', 'Una pista (Clue)', () => { this.addClue(); this.exploreMenu(); });
          this.offer('secret', 'Una puerta secreta', () => this.secretDoor());
          this.offer('hidden', 'Tesoro oculto (3d6 × 3d6 gp)', () => this.hiddenTreasure());
          break;
      }
    }
    luckyHalfling() { for (const h of this.party) if (h.alive() && h.cls === HeroClass.HALFLING && h.luck > 0) return h; return null; }
  }

  Game.Phase = Phase; Game.Outcome = Outcome; Game.Act = Act; Game.Action = Action; Game.Settings = Settings; Game.Stats = Stats; Game.Step = Step;
  Game.PromptKind = PromptKind; Game.UndoScope = UndoScope;
  Game.MAX_SHEET = 20000;
  Game.CHURCH_BLESSING_COST = 100; Game.RESURRECTION_COST = 1000;
  /** Libro de Skalitos (p.51): Item.uses es la máscara de hechizos sin usar (bit = Spell.ordinal()); sin usar vale 650 po. */
  Game.BOOK_FULL = (1 << Tables.Spell.values().length) - 1; Game.BOOK_PRICE = 650;
  Game.bookHas = (it, s) => it.type === Item.Type.BOOK_OF_SKALITOS && (it.uses & (1 << s.ordinal)) !== 0;
  /** Hechizos que aún contiene el libro, en el orden de la tabla. */
  Game.bookSpells = (it) => { const l = []; if (it == null || it.type !== Item.Type.BOOK_OF_SKALITOS) return l; for (const s of Tables.Spell.values()) if (Game.bookHas(it, s)) l.push(s); return l; };
  /**
   * Equipos de inicio alternativos (CORE p.11, p.12, p.15, p.17). El escudo y el arma de mano se canjean por un arma a dos manos
   * o un arco; el enano elige entre armadura ligera + escudo + arma de mano o armadura pesada + arma a dos manos.
   */
  Game.Kit = mkEnum([['STANDARD', { label: 'Equipo estándar' }], ['TWO_HANDED', { label: 'Arma a dos manos en lugar de escudo y arma de mano' }],
    ['BOW', { label: 'Arco en lugar de escudo y arma de mano' }], ['HEAVY_TWO', { label: 'Armadura pesada y arma a dos manos' }]]);
  Game.SHOP = [
    { id: 'light_armor', label: 'Armadura ligera', price: 10 }, { id: 'heavy_armor', label: 'Armadura pesada', price: 30 },
    { id: 'shield', label: 'Escudo', price: 5 }, { id: 'hand', label: 'Arma de mano', price: 6 }, { id: 'light', label: 'Arma ligera', price: 5 },
    { id: 'two', label: 'Arma a dos manos', price: 15 }, { id: 'bow', label: 'Arco', price: 15 }, { id: 'sling', label: 'Honda', price: 4 }, { id: 'arrows', label: 'Flechas (una docena)', price: 6 },
    { id: 'hand_c', label: 'Arma de mano aplastante (maza, martillo)', price: 6 }, { id: 'light_c', label: 'Arma ligera aplastante (garrote, cayado)', price: 5 },
    { id: 'two_c', label: 'Arma a dos manos aplastante (mazo de guerra)', price: 15 },
    { id: 'potion', label: 'Poción de curación', price: 100 }, { id: 'holy_water', label: 'Agua bendita', price: 30 },
    { id: 'bandage', label: 'Venda', price: 5 }];
  Game.ARMORY = ['hand', 'hand_c', 'light', 'light_c', 'two', 'two_c', 'bow', 'sling'];
  FAD.Game = Game;
})(globalThis.FAD);
