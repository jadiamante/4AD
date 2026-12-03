/*
 * save.js — Packs (fad.pack: Pack, PackRegistry), partidas guardadas (fad.save.SaveData, formato fad-save/2
 * compatible con la versión Java) y almacenes de partidas y héroes sobre localStorage (equivalen a SaveStore y HeroStore,
 * que en Java usaban la carpeta ~/.FourAgainstDarkness).
 */
(function (FAD) {
  'use strict';
  const { Json, Game, TableSession, Monsters, MonsterDef, ReactionTable, RandomRng, ManualRng, HeroTemplate, KV } = FAD;
  const J = Json.get;

  // ================================================================== PACKS
  class PackException extends Error { constructor(errors) { super(errors.join('; ')); this.errors = errors; } }
  const ID = /^[a-z0-9_-]{2,40}$/, COUNT = /^(\d+|\d*d[36]([+]\d+)?)$/;
  class Pack {
    constructor(id, name, version, author, description, monsters) { Object.assign(this, { id, name, version, author, description }); this.monsters = monsters.slice(); }
    static knownTags() { const t = new Set(); for (const l of [Monsters.VERMIN, Monsters.MINIONS, Monsters.BOSSES, Monsters.WEIRD]) for (const d of l) for (const x of d.tags) t.add(x); return new Set([...t].sort()); }
    static allowedTags() { return Pack.knownTags(); }
    static coreIds() { const s = new Set(); for (const l of [Monsters.VERMIN, Monsters.MINIONS, Monsters.BOSSES, Monsters.WEIRD]) for (const d of l) s.add(d.id); return s; }
    validate() {
      const e = [];
      if (!ID.test(this.id || '')) e.push('id de pack inválido (a-z, 0-9, _ y -; 2 a 40 caracteres)');
      if (FAD.isBlank(this.name)) e.push('el pack necesita nombre');
      if ((this.name || '').length > 80 || (this.author || '').length > 80 || (this.version || '').length > 20 || (this.description || '').length > 2000) e.push('textos del pack demasiado largos (nombre y autor hasta 80, versión hasta 20, descripción hasta 2000 caracteres)');
      const seen = new Set(), core = Pack.coreIds(), tags = Pack.knownTags();
      for (const m of this.monsters) {
        const w = "monstruo '" + m.id + "': ";
        if (!ID.test(m.id)) e.push(w + 'id inválido');
        if (core.has(m.id)) e.push(w + 'el id choca con un monstruo del Core');
        if (seen.has(m.id)) e.push(w + 'id repetido'); seen.add(m.id);
        if (FAD.isBlank(m.name)) e.push(w + 'falta el nombre');
        if ((m.name || '').length > 80 || (m.reactions || '').length > 200 || m.tags.length > 16) e.push(w + 'nombre (80), reacciones (200) o etiquetas (16) demasiado largos');
        if (!MonsterDef.Kind.tryValueOf(m.kind)) e.push(w + 'tipo inválido (VERMIN, MINION, BOSS o WEIRD)');
        if (!COUNT.test(m.count)) e.push(w + 'cantidad inválida (ej. 3, d6, 2d6, d6+3)');
        if (m.level < 1 || m.level > 12) e.push(w + 'nivel fuera de 1-12');
        if (m.life < 1 || m.life > 30) e.push(w + 'vidas fuera de 1-30');
        if (m.attacks < 1 || m.attacks > 6) e.push(w + 'ataques fuera de 1-6');
        if (m.damage < 1 || m.damage > 6) e.push(w + 'daño fuera de 1-6');
        if (m.treasureRolls < 0 || m.treasureRolls > 6) e.push(w + 'tiradas de tesoro fuera de 0-6');
        for (const t of m.tags) if (!tags.has(t)) e.push(w + "etiqueta de regla desconocida '" + t + "'");
        try { const rt = new ReactionTable(m.reactions); for (let r = 1; r <= 6; r++) if (rt.at(r) == null) e.push(w + 'la tabla de reacción no cubre el ' + r); }
        catch (x) { e.push(w + 'tabla de reacción inválida (' + x.message + ')'); }
      }
      return e;
    }
    toDefs() { return this.monsters.map(m => new MonsterDef(m.id, m.name, MonsterDef.Kind.valueOf(m.kind), m.count, m.level, m.life, m.attacks, m.treasureRolls, m.treasureMod, m.moraleMod, m.damage, m.tags, new ReactionTable(m.reactions))); }
    static fromJson(text) {
      let o; try { o = Json.parse(text); } catch (x) { throw new PackException(['JSON inválido: ' + x.message]); }
      if (!(o instanceof Map)) throw new PackException(['la raíz debe ser un objeto']);
      if (o.get('format') !== Pack.FORMAT) throw new PackException(['formato no soportado (se espera "' + Pack.FORMAT + '")']);
      const ms = [], errs = [], arr = o.get('monsters');
      if (Array.isArray(arr) && arr.length > 200) throw new PackException(['demasiados monstruos en el pack (máximo 200)']);
      const str = (m, k) => { const v = m.get(k); return v == null ? '' : typeof v === 'number' && Number.isInteger(v) ? String(v) + '.0' : String(v); };
      const n = (m, k) => { const v = m.get(k); return typeof v === 'number' ? Math.trunc(v) : 0; };
      if (Array.isArray(arr)) for (const x of arr) {
        if (!(x instanceof Map)) { errs.push('un monstruo no es un objeto'); continue; }
        const tg = []; const tl = x.get('tags'); if (Array.isArray(tl)) for (const t of tl.slice(0, 17)) tg.push(String(t));
        ms.push({ id: str(x, 'id'), name: str(x, 'name'), kind: str(x, 'kind'), count: str(x, 'count'), level: n(x, 'level'), life: n(x, 'life'), attacks: n(x, 'attacks'), treasureRolls: n(x, 'treasureRolls'), treasureMod: n(x, 'treasureMod'), moraleMod: n(x, 'moraleMod'), damage: n(x, 'damage'), tags: tg, reactions: str(x, 'reactions') });
      }
      const p = new Pack(str(o, 'id'), str(o, 'name'), str(o, 'version'), str(o, 'author'), str(o, 'description'), ms);
      errs.push(...p.validate());
      if (errs.length) throw new PackException(errs);
      return p;
    }
    toJson() {
      const q = Json.quote;
      let b = '{\n  "format": "' + Pack.FORMAT + '",\n  "id": ' + q(this.id) + ',\n  "name": ' + q(this.name) + ',\n  "version": ' + q(this.version) + ',\n  "author": ' + q(this.author) + ',\n  "description": ' + q(this.description) + ',\n  "monsters": [';
      this.monsters.forEach((m, i) => {
        b += (i === 0 ? '\n' : ',\n') + '    {"id": ' + q(m.id) + ', "name": ' + q(m.name) + ', "kind": ' + q(m.kind) + ', "count": ' + q(m.count)
          + ', "level": ' + m.level + ', "life": ' + m.life + ', "attacks": ' + m.attacks + ', "treasureRolls": ' + m.treasureRolls + ', "treasureMod": ' + m.treasureMod + ', "moraleMod": ' + m.moraleMod + ', "damage": ' + m.damage
          + ', "tags": [' + m.tags.map(q).join(', ') + '], "reactions": ' + q(m.reactions) + '}';
      });
      return b + (this.monsters.length === 0 ? ']\n}' : '\n  ]\n}');
    }
  }
  Pack.FORMAT = 'fad-pack/1'; Pack.PackException = PackException;
  Pack.EXAMPLE = `{"format": "fad-pack/1", "id": "cripta-ejemplo", "name": "Cripta de ejemplo (pack de muestra)", "version": "1.0", "author": "Mesa digital",
 "description": "Contenido NO CORE creado como ejemplo del formato. No es oficial.",
 "monsters": [
   {"id": "escarabajos-ceniza", "name": "Escarabajos de ceniza", "kind": "VERMIN", "count": "2d6", "level": 2, "life": 1, "attacks": 1, "treasureRolls": 0, "treasureMod": 0, "moraleMod": 0, "damage": 1, "tags": [], "reactions": "1-2:FLEE;3-6:FIGHT"},
   {"id": "guardia-osario", "name": "Guardias del osario", "kind": "MINION", "count": "d6+1", "level": 4, "life": 1, "attacks": 1, "treasureRolls": 1, "treasureMod": 0, "moraleMod": 0, "damage": 1, "tags": ["UNDEAD"], "reactions": "1-6:FTD"},
   {"id": "senor-ceniza", "name": "Señor de la ceniza", "kind": "BOSS", "count": "1", "level": 6, "life": 7, "attacks": 2, "treasureRolls": 2, "treasureMod": 0, "moraleMod": 0, "damage": 1, "tags": [], "reactions": "1-6:FTD"}
 ]}
`;
  FAD.Pack = Pack;

  /** Packs instalados. Se recuerdan en localStorage (en la versión Java vivían sólo en la sesión). */
  class PackRegistry {
    constructor() { this.packs = new Map(); this.enabledSet = new Set(); this.storage = null; }
    all() { return [...this.packs.values()]; }
    enabled(id) { return this.enabledSet.has(id); }
    setEnabled(id, on) { if (!this.packs.has(id)) return; if (on) this.enabledSet.add(id); else this.enabledSet.delete(id); this.persist(); }
    install(p) {
      const e = p.validate(); if (e.length) throw new PackException(e);
      // Mismo tope que al leer del almacenamiento: un pack más allá del límite se perdería al recargar la página.
      if (!this.packs.has(p.id) && this.packs.size >= PackRegistry.MAX_PACKS) throw new PackException(['hay ' + PackRegistry.MAX_PACKS + ' packs instalados: quiten alguno antes de instalar otro']);
      this.packs.set(p.id, p); this.persist(); return p;
    }
    installJson(json) { if (json.length > PackRegistry.MAX_PACK_BYTES) throw new Error('pack demasiado grande'); return this.install(Pack.fromJson(json)); }
    remove(id) { this.packs.delete(id); this.enabledSet.delete(id); this.persist(); }
    activeMonsters() { const out = []; for (const id of this.enabledSet) out.push(...this.packs.get(id).toDefs()); return out; }
    /** Instala desde un .zip (pack.json en la raíz) usando DecompressionStream; devuelve una promesa. */
    async installZip(bytes) { const txt = await FAD.readZipEntry(bytes, 'pack.json', PackRegistry.MAX_PACK_BYTES); return this.installJson(txt); }
    bindStorage(st) { this.storage = st; try { const raw = st.get('fad.packs'); if (!raw) return; if (raw.length > PackRegistry.MAX_PACK_BYTES * 8) return; const o = JSON.parse(raw); if (o == null || typeof o !== 'object') return; const packs = Array.isArray(o.packs) ? o.packs.slice(0, PackRegistry.MAX_PACKS) : [], ens = Array.isArray(o.enabled) ? o.enabled.slice(0, PackRegistry.MAX_PACKS) : [];
      for (const js of packs) { if (typeof js !== 'string' || js.length > PackRegistry.MAX_PACK_BYTES) continue; try { const p = Pack.fromJson(js); this.packs.set(p.id, p); } catch (e) { /* pack dañado: se ignora */ } } for (const id of ens) if (this.packs.has(id)) this.enabledSet.add(id); } catch (e) { /* sin packs guardados */ } }
    persist() { if (!this.storage) return; try { this.storage.set('fad.packs', JSON.stringify({ packs: this.all().map(p => p.toJson()), enabled: [...this.enabledSet] })); } catch (e) { /* sin espacio: los packs siguen en memoria */ } }
  }
  PackRegistry.MAX_PACK_BYTES = 2 * 1024 * 1024; PackRegistry.MAX_PACKS = 64;
  FAD.PackRegistry = PackRegistry;


  // ================================================================== PARTIDAS GUARDADAS (fad-save/2)
  const MAX_STEPS = 500000, MAX_TOKENS = 64, MAX_TOKEN_CHARS = 4096, MAX_PACKS = 64, MAX_PLAYERS = 8, MAX_TEXT = 256, MAX_LOG = 20000, MAX_HEROES = 64;
  const str = (o) => o == null ? '' : typeof o === 'number' && Number.isInteger(o) ? String(o) : typeof o === 'number' ? String(o) : String(o);
  const num = (o) => typeof o === 'number' && Number.isFinite(o) ? o : 0;
  const nowIso = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); };
  FAD.nowIso = nowIso;
  const strList = (l) => '[' + l.map(Json.quote).join(', ') + ']';
  const jlist = (l) => '[' + l.join(', ') + ']';

  class SaveData {
    constructor() {
      this.state = ''; this.digest = ''; this.integrity = ''; this.integrityFailed = false; this.fromBackup = false;
      this.digestSrc = null; this.canonFor = null; this.canonHash = '';
      this.id = 0; this.name = ''; this.savedAt = ''; this.status = 'En curso'; this.appVersion = '';
      this.seed = '0'; this.xpExplodes = false; this.dwarfDefVsOgre = false; this.verminCountsForTally = true; this.closedDoors = false; this.trackArrows = false;
      this.packs = []; this.steps = []; this.players = []; this.quickMode = false; this.passScreen = true; this.active = 0; this.tableLog = [];
      this.heroes = []; this.rooms = 0; this.monstersSlain = 0; this.gold = 0; this.finished = false;
      this.support = false; this.manualDice = true; this.manualMap = true; this.diceStore = [];
    }
    static statusOf(g) { if (g.phase() !== Game.Phase.GAME_OVER) return 'En curso'; const o = g.outcome(); return o === Game.Outcome.VICTORY ? 'Victoria' : o === Game.Outcome.RETREAT ? 'Retirada' : 'Derrota'; }
    /** Toma una fotografía completa de la partida actual. */
    static capture(g, t, registry, name) {
      const d = new SaveData(); d.name = name; d.seed = String(g.seed); d.appVersion = FAD.AppInfo.VERSION;
      d.savedAt = nowIso();
      d.xpExplodes = g.settings.xpExplodes; d.dwarfDefVsOgre = g.settings.dwarfDefVsOgre; d.verminCountsForTally = g.settings.verminCountsForTally; d.closedDoors = g.settings.closedDoors; d.trackArrows = g.settings.trackArrows;
      if (registry != null) for (const p of registry.all()) if (registry.enabled(p.id)) d.packs.push(p.toJson());
      for (const s of g.exportSteps()) d.steps.push(s.slice());
      for (const p of t.players) d.players.push(p.name);
      d.quickMode = t.quickMode; d.passScreen = t.passScreen; d.active = t.activeIndex();
      for (const e of t.tableLog()) d.tableLog.push(e.text);
      g.party.forEach((h, i) => d.heroes.push({ name: h.name, class: h.cls.label, level: h.level, life: h.life, maxLife: h.maxLife, alive: h.alive(), owner: t.ownerName(i) }));
      const rng = g.rng(); if (rng instanceof ManualRng) { d.support = true; d.manualDice = rng.flags.dice; d.manualMap = rng.flags.map; d.diceStore.push(...rng.store()); }
      d.rooms = g.stats.rooms; d.monstersSlain = g.stats.monstersSlain; d.gold = g.gold(); d.finished = g.phase() === Game.Phase.GAME_OVER; d.status = SaveData.statusOf(g);
      d.state = g.stateSnapshot(); d.digest = Game.sha256(d.state); d.digestSrc = d.state; d.integrity = d.computeIntegrity();
      return d;
    }
    /** Reconstruye la partida y la mesa. Cualquier problema (pack ausente, paso inválido) se informa como excepción. */
    restore(asker) {
      const warn = [], defs = [];
      for (const js of this.packs) defs.push(...Pack.fromJson(js).toDefs());
      const store = this.diceStore.slice(), fl = new FAD.SupportFlags(); fl.dice = this.manualDice; fl.map = this.manualMap;
      const g = this.fresh(defs, store, fl, asker); g.enableUndo(() => this.fresh(defs, store, fl, asker));
      const t = new TableSession(g, this.players.length === 0 ? ['Jugador 1'] : this.players);
      if (this.fromBackup) warn.push('El archivo principal estaba dañado: se cargó la copia de respaldo anterior.');
      if (this.integrityFailed) warn.push('El archivo no coincide con su firma de integridad: puede estar dañado o haber sido editado a mano.');
      let n = 0;
      for (const s of this.steps) {
        n++;
        try { g.applyStep(s.slice()); g.drainCues(); }
        catch (ex) { throw new Error('la jugada ' + n + ' de ' + this.steps.length + ' no puede reproducirse (' + ex.message + ')'); }
      }
      g.drainCues(); g.settle();
      if (this.digest !== '' && this.digest !== g.stateDigest()) warn.push('La partida reconstruida no coincide exactamente con el estado guardado (¿versión distinta del juego o de un pack?). Se continúa desde lo reconstruido.');
      t.quickMode = this.quickMode; t.passScreen = this.passScreen; t.setActive(this.active); t.restoreLog(this.tableLog);
      return { game: g, table: t, warnings: warn };
    }
    fresh(defs, store, fl, asker) {
      const g = new Game(this.support ? new ManualRng(store, new RandomRng(BigInt(this.seed)), asker, fl) : new RandomRng(BigInt(this.seed))); g.seed = this.seed;
      g.settings.xpExplodes = this.xpExplodes; g.settings.dwarfDefVsOgre = this.dwarfDefVsOgre; g.settings.verminCountsForTally = this.verminCountsForTally; g.settings.closedDoors = this.closedDoors; g.settings.trackArrows = this.trackArrows;
      g.packMonsters.length = 0; g.packMonsters.push(...defs); return g;
    }
    heroSheets() {
      const out = [];
      if (this.state === '') return out;
      const o = Json.parse(this.state); if (!(o instanceof Map) || !Array.isArray(o.get('heroes'))) return out;
      for (const hm of o.get('heroes')) {
        if (!(hm instanceof Map) || !(hm.get('sheet') instanceof Map)) continue;
        const t = HeroTemplate.fromJson(Json.write(hm.get('sheet')));
        out.push({ sheet: t, life: Math.trunc(num(hm.get('life'))), dead: hm.get('dead') === true, player: Math.trunc(num(hm.get('player'))) });
      }
      return out;
    }
    /** Grupo con el que arrancar una campaña nueva a partir de esta partida (terminada o no, de esta versión o de una anterior). */
    campaignSeed() {
      const notes = [];
      try {
        const r = this.restore(null), g = r.game; notes.push(...r.warnings);
        const hs = [], dead = [];
        for (const h of g.party) { hs.push(HeroTemplate.of(h, h.gold)); dead.push(h.dead); }
        return { heroes: hs, dead, owners: g.heroPlayer.slice(), players: this.playersOr(), carry: g.campaignCarry(), notes };
      } catch (ex) { notes.push('La partida no puede reconstruirse con las reglas actuales (' + ex.message + ').'); }
      const sheets = this.heroSheets();
      if (sheets.length) {
        const hs = [], dead = [], ow = [];
        for (const s of sheets) { hs.push(s.sheet); dead.push(s.dead); ow.push(s.player); }
        const st = Json.parse(this.state), c = new Map();
        c.set('format', 'fad-campaign/1'); c.set('name', ''); c.set('adventure', 2); c.set('minionTally', st.has('minionTally') ? st.get('minionTally') : 0); c.set('epicUsed', st.has('epicUsed') ? st.get('epicUsed') : []);
        const ll = Math.trunc(num(st.get('lastLevelUp'))); c.set('lastLevelUp', ll >= 0 && ll < hs.length ? hs[ll].name : ''); c.set('history', []);
        notes.push('Se usaron las hojas completas de los héroes guardadas en la partida.');
        return { heroes: hs, dead, owners: ow, players: this.playersOr(), carry: Json.write(c), notes };
      }
      const defs = [];
      try { for (const js of this.packs) defs.push(...Pack.fromJson(js).toDefs()); } catch (e) { /* pack ilegible: sin sus monstruos */ }
      const g = this.fresh(defs, this.diceStore.slice(), new FAD.SupportFlags(), null);
      let ok = 0; for (const s of this.steps) { try { g.applyStep(s.slice()); ok++; } catch (e) { break; } }
      const hs = [], dead = [];
      g.party.forEach((h, i) => {
        const t = HeroTemplate.of(h, h.gold); let d = h.dead;
        if (i < this.heroes.length && String(this.heroes[i].name) === h.name) { const m = this.heroes[i]; t.level = Math.max(1, Math.min(5, m.level)); t.maxLife = Math.max(1, m.maxLife); d = m.alive !== true; }
        hs.push(t.sanitize()); dead.push(d);
      });
      notes.push('Partida de una versión anterior: se reconstruyeron ' + ok + ' de ' + this.steps.length + ' jugadas; nivel, vida máxima y estado de cada héroe salen del resumen guardado. El equipo y el oro son los del último punto reconstruido.');
      return { heroes: hs, dead, owners: g.heroPlayer.slice(), players: this.playersOr(), carry: null, notes };
    }
    playersOr() { return this.players.length === 0 ? ['Jugador 1'] : this.players.slice(); }
    /**
     * Hash del estado en forma canónica (Json.write de lo leído). Se memoriza por texto de estado; si el texto ya es canónico
     * se reutiliza el digest en lugar de volver a calcular el SHA-256 del mismo contenido.
     */
    canonicalStateHash() {
      if (this.state === '') return '';
      if (this.canonFor !== this.state) {
        const c = Json.write(Json.parse(this.state));
        // digestSrc sólo lo fija capture(): el digest leído de un archivo no se reutiliza porque no está verificado.
        this.canonHash = c === this.state && this.digestSrc === c ? this.digest : Game.sha256(c); this.canonFor = this.state;
      }
      return this.canonHash;
    }
    /** Firma sobre los campos que determinan la partida (semilla, ajustes, packs, diario y fotografía). Igual que en Java. */
    computeIntegrity() {
      let b = SaveData.FORMAT + '|' + this.seed + '|' + this.xpExplodes + this.dwarfDefVsOgre + this.verminCountsForTally + this.closedDoors + (this.trackArrows ? '|arrows' : '')
        + '|' + this.support + this.manualDice + this.manualMap + jlist(this.diceStore) + '|' + this.digest
        + '|' + this.canonicalStateHash();
      for (const p of this.packs) b += '|P' + Game.sha256(p);
      for (const s of this.steps) { b += '|S'; for (const x of s) b += x.length + ':' + x; }
      return Game.sha256(b);
    }
    toJson() {
      const q = Json.quote; let b = '{\n';
      const kv = (k, v) => { b += '  ' + q(k) + ': ' + v + ',\n'; };
      kv('format', q(SaveData.FORMAT)); kv('appVersion', q(this.appVersion)); kv('id', String(this.id)); kv('name', q(this.name)); kv('savedAt', q(this.savedAt)); kv('status', q(this.status)); kv('finished', String(this.finished));
      kv('seed', q(String(this.seed)));
      if (this.support) kv('support', '{"dice": ' + this.manualDice + ', "map": ' + this.manualMap + ', "store": ' + jlist(this.diceStore) + '}');
      kv('summary', '{"rooms": ' + this.rooms + ', "monstersSlain": ' + this.monstersSlain + ', "gold": ' + this.gold + '}');
      kv('heroes', '[' + this.heroes.map(m => '{"name": ' + q(m.name) + ', "class": ' + q(m.class) + ', "level": ' + m.level + ', "life": ' + m.life + ', "maxLife": ' + m.maxLife + ', "alive": ' + m.alive + ', "owner": ' + q(m.owner) + '}').join(', ') + ']');
      kv('settings', '{"xpExplodes": ' + this.xpExplodes + ', "dwarfDefVsOgre": ' + this.dwarfDefVsOgre + ', "verminCountsForTally": ' + this.verminCountsForTally + ', "closedDoors": ' + this.closedDoors + ', "trackArrows": ' + this.trackArrows + '}');
      kv('table', '{"players": ' + strList(this.players) + ', "quickMode": ' + this.quickMode + ', "passScreen": ' + this.passScreen + ', "active": ' + this.active + ', "log": ' + strList(this.tableLog) + '}');
      kv('packs', strList(this.packs));
      if (this.state !== '') { kv('digest', q(this.digest)); kv('state', this.state); }
      kv('integrity', q(this.integrity === '' ? this.computeIntegrity() : this.integrity));
      let st = '[\n'; this.steps.forEach((s, i) => { st += '    ' + strList(s); if (i + 1 < this.steps.length) st += ','; st += '\n'; });
      b += '  "steps": ' + st + '  ]\n}\n';
      return b;
    }
    static fromJson(text) {
      const m = Json.parse(text); if (!(m instanceof Map)) throw new Error('no es una partida guardada');
      const v1 = m.get('format') === SaveData.FORMAT_V1;
      if (!v1 && m.get('format') !== SaveData.FORMAT) throw new Error('formato desconocido: ' + m.get('format'));
      const d = new SaveData();
      const list = (o, max, what) => { if (o == null) return []; if (!Array.isArray(o)) throw new Error('formato inválido en ' + what); if (o.length > max) throw new Error('demasiados elementos en ' + what + ' (' + o.length + ')'); return o; };
      const gm = (k) => { const v = m.get(k); return v instanceof Map ? v : new Map(); };
      const sp = m.get('support');
      if (sp instanceof Map) { d.support = true; d.manualDice = sp.get('dice') !== false; d.manualMap = sp.get('map') !== false; for (const x of list(sp.get('store'), MAX_STEPS, 'dados guardados')) d.diceStore.push(Math.trunc(num(x))); }
      d.appVersion = str(m.get('appVersion')); d.id = Math.trunc(num(m.get('id'))); d.name = str(m.get('name')); d.savedAt = str(m.get('savedAt')); d.status = str(m.get('status')); d.finished = m.get('finished') === true;
      d.seed = str(m.get('seed')); if (!/^-?\d+$/.test(d.seed)) throw new Error('For input string: "' + d.seed + '"');
      const sm = gm('summary'); d.rooms = Math.trunc(num(sm.get('rooms'))); d.monstersSlain = Math.trunc(num(sm.get('monstersSlain'))); d.gold = Math.trunc(num(sm.get('gold')));
      const cut = (s, n) => (s.length > n ? s.substring(0, n) : s);
      for (const hm of list(m.get('heroes'), MAX_HEROES, 'héroes')) if (hm instanceof Map) d.heroes.push({ name: cut(str(hm.get('name')), MAX_TEXT), class: cut(str(hm.get('class')), MAX_TEXT), level: Math.trunc(num(hm.get('level'))), life: Math.trunc(num(hm.get('life'))), maxLife: Math.trunc(num(hm.get('maxLife'))), alive: hm.get('alive') !== false, owner: cut(str(hm.get('owner')), MAX_TEXT) });
      const se = gm('settings');
      d.xpExplodes = se.get('xpExplodes') === true; d.dwarfDefVsOgre = se.get('dwarfDefVsOgre') === true; d.verminCountsForTally = se.get('verminCountsForTally') !== false; d.closedDoors = se.get('closedDoors') === true; d.trackArrows = se.get('trackArrows') === true;
      const tb = gm('table');
      for (const p of list(tb.get('players'), MAX_PLAYERS, 'jugadores')) d.players.push(str(p)); d.quickMode = tb.get('quickMode') === true; d.passScreen = tb.get('passScreen') !== false; d.active = Math.trunc(num(tb.get('active')));
      { const lg = tb.get('log'); if (Array.isArray(lg)) for (const p of lg.length > MAX_LOG ? lg.slice(lg.length - MAX_LOG) : lg) d.tableLog.push(cut(str(p), MAX_TOKEN_CHARS)); }
      for (const p of list(m.get('packs'), MAX_PACKS, 'packs')) d.packs.push(str(p));
      for (const so of list(m.get('steps'), MAX_STEPS, 'jugadas')) {
        const l = [];
        for (const x of list(so, MAX_TOKENS, 'datos de una jugada')) { const t = str(x); if (t.length > MAX_TOKEN_CHARS) throw new Error('dato de jugada demasiado largo'); l.push(t); }
        if (l.length === 0) throw new Error('jugada vacía en la partida guardada');
        d.steps.push(l);
      }
      if (d.players.length > MAX_PLAYERS) throw new Error('demasiados jugadores');
      if (d.tableLog.length > MAX_LOG) d.tableLog.splice(0, d.tableLog.length - MAX_LOG);
      const clip = (s) => { s = s == null ? '' : s.trim(); return s.length > MAX_TEXT ? s.substring(0, MAX_TEXT) : s; };
      d.name = clip(d.name); d.players = d.players.map(clip);
      d.active = Math.max(0, Math.min(Math.max(0, d.players.length - 1), d.active));
      for (const v of d.diceStore) if (v < 1 || v > 6) throw new Error('dado inválido en la partida guardada: ' + v);
      if (!v1) {
        d.digest = str(m.get('digest')); d.integrity = str(m.get('integrity'));
        if (m.get('state') instanceof Map) { d.state = Json.write(m.get('state')); d.canonFor = d.state; d.canonHash = Game.sha256(d.state); }
        d.integrityFailed = d.integrity === '' || d.integrity !== d.computeIntegrity();
      }
      return d;
    }
  }
  SaveData.FORMAT = 'fad-save/2'; SaveData.FORMAT_V1 = 'fad-save/1';
  FAD.SaveData = SaveData;

  // ================================================================== ALMACENAMIENTO

  /** Partidas guardadas (una por clave), con copia de respaldo .bak antes de sobrescribir y autoguardado de la última partida. */
  class SaveStore {
    constructor(kv) { this.kv = kv || new KV(''); }
    static key(id) { if (id < 1 || id > SaveStore.MAX_ID) throw new Error('número de partida fuera de rango: ' + id); return 'fad.save.partida-' + String(id).padStart(3, '0') + '.json'; }
    readWithBackup(k) {
      try { const t = this.kv.get(k); if (t == null) throw new Error('no existe la partida'); if (t.length > SaveStore.MAX_CHARS) throw new Error('archivo demasiado grande'); return SaveData.fromJson(t); }
      catch (first) {
        const b = this.kv.get(k + '.bak'); if (b == null) throw first;
        try { const d = SaveData.fromJson(b); d.fromBackup = true; return d; } catch (second) { throw new Error('partida dañada y respaldo ilegible: ' + first.message); }
      }
    }
    writeWithBackup(k, text) { const old = this.kv.get(k); if (old != null) this.kv.set(k + '.bak', old); this.kv.set(k, text); }
    list() {
      const out = [];
      for (const k of this.kv.keys()) if (/^fad\.save\.partida-\d{3,4}\.json$/.test(k)) { try { out.push(this.readWithBackup(k)); } catch (e) { /* ilegible: no se lista */ } }
      out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0) || (b.id - a.id));
      return out;
    }
    load(id) { return this.readWithBackup(SaveStore.key(id)); }
    /** Mayor número de partida usado, tomado de los nombres de clave (sin leer ni analizar las partidas). */
    maxId() { let max = 0; for (const k of this.kv.keys()) { const m = /^fad\.save\.partida-(\d{3,4})\.json(?:\.bak)?$/.exec(k); if (m) max = Math.max(max, +m[1]); } return max; }
    save(d, overwriteId) {
      if (overwriteId != null) d.id = overwriteId; else d.id = this.maxId() + 1;
      if (FAD.isBlank(d.name)) d.name = 'Partida ' + d.id;
      if (d.id > SaveStore.MAX_ID) throw new Error('no hay más números de partida libres (máximo ' + SaveStore.MAX_ID + ')');
      d.savedAt = nowIso();
      this.writeWithBackup(SaveStore.key(d.id), d.toJson());
      return d.id;
    }
    saveLast(d) { try { d.id = 0; d.name = 'Última partida jugada'; d.savedAt = nowIso(); this.writeWithBackup('fad.save.ultima-partida.json', d.toJson()); } catch (e) { /* el autoguardado nunca interrumpe el juego */ } }
    loadLast() { try { return this.readWithBackup('fad.save.ultima-partida.json'); } catch (e) { return null; } }
    delete(id) { const k = SaveStore.key(id); this.kv.remove(k + '.bak'); const had = this.kv.get(k) != null; this.kv.remove(k); return had; }
  }
  SaveStore.MAX_ID = 9999; SaveStore.MAX_CHARS = 64 * 1024 * 1024;
  FAD.SaveStore = SaveStore;

  /** Plantillas de héroes guardadas. */
  class HeroStore {
    constructor(kv) { this.kv = kv || new KV(''); }
    list() {
      const out = [];
      for (const k of this.kv.keys()) if (/^fad\.hero\.heroe-\d{3,4}\.json$/.test(k)) {
        try { const m = Json.parse(this.kv.get(k)); out.push({ id: Math.trunc(m.get('id')), savedAt: String(m.get('savedAt')), from: String(m.has('from') ? m.get('from') : ''), hero: HeroTemplate.fromJson(String(m.get('hero'))) }); }
        catch (e) { /* ilegible: no se lista */ }
      }
      out.sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0) || (b.id - a.id)); return out;
    }
    save(t, from) {
      // Número nuevo a partir de las claves existentes: no hace falta leer ni analizar cada héroe guardado.
      let max = 0; for (const k of this.kv.keys()) { const m = /^fad\.hero\.heroe-(\d{3,4})\.json$/.exec(k); if (m) max = Math.max(max, +m[1]); }
      const id = max + 1; if (id > SaveStore.MAX_ID) throw new Error('no hay más números de héroe libres (máximo ' + SaveStore.MAX_ID + ')');
      const json = '{"id": ' + id + ', "savedAt": ' + Json.quote(nowIso()) + ', "from": ' + Json.quote(from == null ? '' : from) + ', "hero": ' + Json.quote(t.toJson()) + '}\n';
      this.kv.set('fad.hero.heroe-' + String(id).padStart(3, '0') + '.json', json); return id;
    }
    delete(id) { if (id < 1 || id > SaveStore.MAX_ID) return false; const k = 'fad.hero.heroe-' + String(id).padStart(3, '0') + '.json'; const had = this.kv.get(k) != null; this.kv.remove(k); return had; }
  }
  FAD.HeroStore = HeroStore;

  FAD.AppInfo = {
    NAME: 'Four Against Darkness — Mesa digital', VERSION: '2.1.2', AUTHOR: 'ThanaJAD',
    CREDITS: 'Basada en el libro base (Core, edición clásica 2016) de Four Against Darkness, de Andrea Sfiligoi (Ganesha Games).\n'
      + 'Proyecto de aficionado, no oficial. Las ilustraciones de héroes y monstruos provienen del libro base y se usan para esta copia personal;\n'
      + 'quien distribuya la aplicación debe contar con los derechos o retirar las ilustraciones incrustadas en game.js (la app funciona igual con íconos dibujados).\n'
      + 'Música de combate: «Heroes» (Masterplan), archivo aportado por el usuario para su uso personal; los derechos pertenecen a sus titulares.\n'
      + 'Tipografías incluidas: Alegreya Sans (Juan Pablo del Peral, Huerta Tipográfica) y Cinzel (Natanael Gama), ambas con licencia SIL OFL 1.1.\n'
      + 'Versión web: HTML5 + JavaScript puro + WebGL + CSS, portada del original en Java 1.3.3.',
    title() { return this.NAME + ' · v' + this.VERSION; },
  };
})(globalThis.FAD);
