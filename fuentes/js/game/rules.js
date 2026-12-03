/*
 * rules.js: dados (Dice y los generadores Rng sobre SplittableRandom del motor), modelo (héroes, armas, objetos), contenido del libro (tablas y monstruos)
 * y geometría del mapa (casillas, colocación, caminos). Equivale a los paquetes fad.rules.dice, fad.rules.model,
 * fad.content y fad.map de la versión Java; el comportamiento es idéntico tirada a tirada.
 */
(function (FAD) {
  'use strict';
  const { mkEnum, Json, idiv, SplittableRandom } = FAD;   // SplittableRandom lo aporta el motor

  // ================================================================== DADOS

  /** RNG real. Con semilla es reproducible; sin semilla usa crypto.getRandomValues. */
  class RandomRng {
    constructor(seed) {
      if (seed === undefined || seed === null) { this.g = null; }
      else this.g = new SplittableRandom(seed);
    }
    nextFace() {
      if (this.g) return this.g.nextInt(6) + 1;
      const a = new Uint32Array(1); let v;
      do { (globalThis.crypto || require('crypto').webcrypto).getRandomValues(a); v = a[0]; } while (v >= 4294967292); // 4294967292 = 6 * 715827882
      return (v % 6) + 1;
    }
    nextFaceCtx() { return this.nextFace(); }
    settle() { }
  }
  /** RNG guionado para pruebas: devuelve exactamente las caras indicadas; falla si se agotan. */
  class ScriptedRng {
    constructor(...faces) { faces = faces.flat(); for (const f of faces) if (f < 1 || f > 6) throw new Error('cara inválida ' + f); this.faces = faces; this.i = 0; }
    nextFace() { if (this.i >= this.faces.length) throw new Error('ScriptedRng agotado'); return this.faces[this.i++]; }
    nextFaceCtx() { return this.nextFace(); }
    remaining() { return this.faces.length - this.i; }
    settle() { }
  }
  /**
   * Dados del modo soporte: pregunta al jugador qué salió en sus dados físicos (y qué sala salió en su mapa de papel) o tira por él.
   * Todo valor entregado se anota en store: deshacer y guardar/cargar reproducen la partida sin volver a preguntar.
   * asker: { face(label, idx, n, kind), tile(label, secret), entrance(label) } → 1..6 (o 11..66 para salas), -1 = tirar por mí.
   */
  class ManualRng {
    constructor(store, auto, asker, flags) { this.store_ = store; this.cursor = 0; this.auto = auto; this.asker = asker; this.flags = flags; this.pendingUnits = -1; }
    store() { return this.store_; }
    take(f) { this.store_.push(f); this.cursor++; return f; }
    nextFace() { return this.take(this.auto.nextFace()); }
    nextFaceCtx(label, idx, n, kind) {
      if (this.cursor < this.store_.length) return this.store_[this.cursor++];
      let v = -1; const flags = this.flags, asker = this.asker;
      if (asker) {
        if (kind === 'tile' && flags.map) {
          if (idx === 0) { const t = asker.tile(label, label.includes('secreta')); if (t >= 11 && t <= 66) { this.pendingUnits = t % 10; return this.take(idiv(t, 10)); } }
          else if (this.pendingUnits > 0) { const u = this.pendingUnits; this.pendingUnits = -1; return this.take(u); }
          return this.take(this.auto.nextFace());
        }
        if (kind === 'entrance' && flags.map) { v = asker.entrance(label); return this.take(v >= 1 && v <= 6 ? v : this.auto.nextFace()); }
        if (kind === 'tile' && idx === 1 && this.pendingUnits > 0) { const u = this.pendingUnits; this.pendingUnits = -1; return this.take(u); }
        if (flags.dice) v = asker.face(label, idx, n, kind);
      }
      return this.take(v >= 1 && v <= 6 ? v : this.auto.nextFace());
    }
    settle() { this.store_.length = Math.min(this.store_.length, this.cursor); this.pendingUnits = -1; }
  }
  FAD.RandomRng = RandomRng; FAD.ScriptedRng = ScriptedRng; FAD.ManualRng = ManualRng;
  FAD.SupportFlags = class { constructor() { this.dice = true; this.map = true; } };

  /** Resultado de una tirada: caras reales (para animar el dado 3D después) y total. */
  class Roll {
    constructor(label, faces, total) { this.label = label; this.faces = Object.freeze(faces.slice()); this.total = total; Object.freeze(this); }
    natural() { return this.faces[0]; }
  }
  FAD.Roll = Roll;

  /** Autoridad única de tiradas: el motor decide primero, la interfaz sólo representa. */
  class Dice {
    constructor(rng) { this.rng = rng; this.log_ = []; }
    log() { return this.log_; }
    record(label, faces, total) { const r = new Roll(label, faces, total); this.log_.push(r); return r; }
    static kind(label) { return label.startsWith(Dice.L_TILE) ? 'tile' : label === Dice.L_ENTRANCE ? 'entrance' : 'face'; }
    face(label, idx, n) { return this.rng.nextFaceCtx(label, idx, n, Dice.kind(label)); }
    d6(label) { const f = this.face(label, 0, 1); return this.record(label, [f], f); }
    twoD6(label) { const a = this.face(label, 0, 2), b = this.face(label, 1, 2); return this.record(label, [a, b], a + b); }
    d6xd6(label) { const a = this.face(label, 0, 2), b = this.face(label, 1, 2); return this.record(label, [a, b], a * b); }
    nd6(label, n) { const fs = []; let t = 0; for (let i = 0; i < n; i++) { const f = this.face(label, i, n); fs.push(f); t += f; } return this.record(label, fs, t); }
    d66(label) { const a = this.face(label, 0, 2), b = this.face(label, 1, 2); return this.record(label, [a, b], a * 10 + b); }
    d3(label) { const f = this.face(label, 0, 1); return this.record(label, [f], idiv(f + 1, 2)); }
    /** Elección aleatoria 0..n-1 (n <= 6) con rechazo; se registra como tirada silenciosa (~). */
    pick(n) {
      if (n <= 1) return 0;
      if (n > 6) throw new Error('pick soporta n<=6');
      let f;
      do { f = this.rng.nextFaceCtx('Elección al azar entre ' + n + ' (repite si sale más de ' + n + ')', 0, 1, 'pick'); } while (f > n);
      this.record('~azar', [f], f);
      return f - 1;
    }
    /** d6 de acción de personaje: cada 6 obliga a tirar otro d6 y sumarlo. */
    rollExploding(label) { const fs = []; let t = 0, f; do { f = this.face(label, fs.length, -1); fs.push(f); t += f; } while (f === 6); return this.record(label, fs, t); }
  }
  Dice.L_TILE = 'Forma de la sala'; Dice.L_ENTRANCE = 'Sala de entrada';
  FAD.Dice = Dice;

  // ================================================================== TABLAS DEL LIBRO
  const Tables = FAD.Tables = {};
  Tables.Room = mkEnum(['TREASURE', 'TRAPPED_TREASURE', 'SPECIAL_EVENT', 'EMPTY_FEATURE', 'VERMIN', 'MINIONS', 'EMPTY', 'WEIRD', 'BOSS', 'DRAGON', 'EMPTY_PLAIN']);
  const R = Tables.Room;
  Tables.roomContents = (t, corridor) => {
    switch (t) {
      case 2: return R.TREASURE; case 3: return R.TRAPPED_TREASURE; case 4: return corridor ? R.EMPTY_PLAIN : R.SPECIAL_EVENT; case 5: return R.EMPTY_FEATURE;
      case 6: return R.VERMIN; case 7: return R.MINIONS; case 8: return corridor ? R.EMPTY_PLAIN : R.MINIONS; case 9: return R.EMPTY_PLAIN;
      case 10: return corridor ? R.EMPTY_PLAIN : R.WEIRD; case 11: return R.BOSS; case 12: return corridor ? R.EMPTY_PLAIN : R.DRAGON;
      default: throw new Error('2d6 fuera de rango: ' + t);
    }
  };
  Tables.searchable = (r) => r === R.EMPTY_PLAIN || r === R.EMPTY_FEATURE;
  Tables.Feature = mkEnum(['FOUNTAIN', 'BLESSED_TEMPLE', 'ARMORY', 'CURSED_ALTAR', 'STATUE', 'PUZZLE_ROOM']);
  Tables.specialFeature = (d) => Tables.Feature.values()[d - 1];
  Tables.Event = mkEnum(['GHOST', 'WANDERING_ATTACK', 'LADY_IN_WHITE', 'TRAP', 'HEALER', 'ALCHEMIST']);
  Tables.specialEvent = (d) => Tables.Event.values()[d - 1];
  Tables.Trap = mkEnum(['DART', 'GAS', 'TRAPDOOR', 'BEAR_TRAP', 'SPEARS', 'BLOCK']);
  Tables.trap = (d) => Tables.Trap.values()[d - 1];
  Tables.trapLevel = (t) => [2, 3, 4, 4, 5, 5][t.ordinal];
  Tables.Treasure = mkEnum(['NOTHING', 'GOLD_D6', 'GOLD_2D6', 'SCROLL', 'GEM', 'JEWELRY', 'MAGIC']);
  Tables.treasure = (m) => { const T = Tables.Treasure; if (m <= 0) return T.NOTHING; switch (Math.min(m, 6)) { case 1: return T.GOLD_D6; case 2: return T.GOLD_2D6; case 3: return T.SCROLL; case 4: return T.GEM; case 5: return T.JEWELRY; default: return T.MAGIC; } };
  Tables.Magic = mkEnum(['WAND_OF_SLEEP', 'RING_OF_TELEPORT', 'FOOLS_GOLD', 'MAGIC_WEAPON', 'HEALING_POTION', 'FIREBALL_STAFF']);
  Tables.magicTreasure = (d) => Tables.Magic.values()[d - 1];
  Tables.Spell = mkEnum(['BLESSING', 'FIREBALL', 'LIGHTNING_BOLT', 'SLEEP', 'ESCAPE', 'PROTECT']);
  Tables.randomSpell = (d) => Tables.Spell.values()[d - 1];
  Tables.Quest = mkEnum(['HEAD', 'GOLD', 'ALIVE', 'ITEM', 'PEACE', 'SLAY_ALL']);
  Tables.quest = (d) => Tables.Quest.values()[d - 1];
  Tables.Epic = mkEnum(['BOOK_OF_SKALITOS', 'GOLD_OF_KERRAK_DAR', 'ENCHANTED_WEAPON', 'SHIELD_OF_WARNING', 'ARROW_OF_SLAYING', 'HOLY_SYMBOL']);
  Tables.epic = (d) => Tables.Epic.values()[d - 1];
  Tables.Complication = mkEnum(['ALARM', 'TRAP', 'GHOST']);
  Tables.complication = (d) => d <= 2 ? Tables.Complication.ALARM : d <= 5 ? Tables.Complication.TRAP : Tables.Complication.GHOST;
  Tables.Search = mkEnum(['WANDERING', 'NOTHING', 'FIND']);
  Tables.search = (m) => m <= 1 ? Tables.Search.WANDERING : m <= 4 ? Tables.Search.NOTHING : Tables.Search.FIND;
  Tables.WanderKind = mkEnum(['VERMIN', 'MINIONS', 'WEIRD', 'BOSS']);
  Tables.wandering = (d) => { const W = Tables.WanderKind; return d <= 2 ? W.VERMIN : d <= 4 ? W.MINIONS : d === 5 ? W.WEIRD : W.BOSS; };
  Tables.eventWandering = (d) => { const W = Tables.WanderKind; return d <= 3 ? W.VERMIN : d === 4 ? W.MINIONS : d === 5 ? W.WEIRD : W.BOSS; };
  Tables.Chaos = mkEnum(['NONE', 'EVIL_EYE', 'ENERGY_DRAIN', 'HELLFIRE']);
  Tables.chaosPower = (d) => d <= 3 ? Tables.Chaos.NONE : Tables.Chaos.values()[d - 3];

  // ================================================================== REACCIONES Y MONSTRUOS
  const RType = mkEnum(['FLEE', 'FLEE_IF_OUTNUMBERED', 'BRIBE', 'FIGHT', 'FIGHT_TO_DEATH', 'QUEST', 'SLEEPING']);
  const BribeKind = mkEnum(['PER_CREATURE', 'PER_CREATURE_D6', 'TOTAL', 'TOTAL_D6', 'TOTAL_6D6', 'DRAGON']);
  class Reaction { constructor(type, bribe, gp) { this.type = type; this.bribe = bribe; this.gp = gp; Object.freeze(this); } }
  class ReactionTable {
    constructor(spec) {
      this.spec_ = spec; this.byRoll = new Array(7).fill(null);
      for (const part of String(spec).split(';')) {
        const kv = part.trim().split(':');
        if (kv.length < 2) throw new Error('Index 1 out of bounds for length 1');
        const range = kv[0].trim(), code = kv[1].trim();
        let lo, hi;
        const pi = (x) => { if (!/^[+-]?\d+$/.test(x.trim())) throw new Error('For input string: "' + x + '"'); return parseInt(x, 10); };
        if (range.includes('-')) { const r = range.split('-'); lo = pi(r[0]); hi = pi(r[1]); } else { lo = hi = pi(range); }
        const rx = ReactionTable.parse(code);
        for (let i = lo; i <= hi; i++) {
          if (i < 0 || i > 6) throw new Error('Index ' + i + ' out of bounds for length 7');
          if (this.byRoll[i] != null) throw new Error('fila duplicada ' + i + ' en ' + spec);
          this.byRoll[i] = rx;
        }
      }
    }
    static parse(c) {
      switch (c) {
        case 'FLEE': return new Reaction(RType.FLEE, null, 0);
        case 'FLO': return new Reaction(RType.FLEE_IF_OUTNUMBERED, null, 0);
        case 'FIGHT': return new Reaction(RType.FIGHT, null, 0);
        case 'FTD': return new Reaction(RType.FIGHT_TO_DEATH, null, 0);
        case 'QUEST': return new Reaction(RType.QUEST, null, 0);
        case 'SLEEP': return new Reaction(RType.SLEEPING, null, 0);
        case 'BRIBED6': return new Reaction(RType.BRIBE, BribeKind.PER_CREATURE_D6, 0);
        case 'BRIBED6TOTAL': return new Reaction(RType.BRIBE, BribeKind.TOTAL_D6, 0);
        case 'BRIBE6D6': return new Reaction(RType.BRIBE, BribeKind.TOTAL_6D6, 0);
        case 'BRIBEDRAGON': return new Reaction(RType.BRIBE, BribeKind.DRAGON, 100);
        default: {
          const num = (x) => { if (!/^[+-]?\d+$/.test(x)) throw new Error('For input string: "' + x + '"'); return parseInt(x, 10); };
          if (c.startsWith('BRIBET')) return new Reaction(RType.BRIBE, BribeKind.TOTAL, num(c.substring(6)));
          if (c.startsWith('BRIBE')) return new Reaction(RType.BRIBE, BribeKind.PER_CREATURE, num(c.substring(5)));
          throw new Error('código de reacción desconocido: ' + c);
        }
      }
    }
    at(d6) { return this.byRoll[d6]; }
    spec() { return this.spec_; }
    complete() { for (let i = 1; i <= 6; i++) if (this.byRoll[i] == null) return false; return true; }
  }
  ReactionTable.Type = RType; ReactionTable.BribeKind = BribeKind; ReactionTable.Reaction = Reaction;
  FAD.ReactionTable = ReactionTable;

  const Kind = mkEnum(['VERMIN', 'MINION', 'BOSS', 'WEIRD']);
  class MonsterDef {
    constructor(id, name, kind, count, level, life, attacks, treasureRolls, treasureMod, moraleMod, damage, tags, reactions) {
      Object.assign(this, { id, name, kind, count, level, life, attacks, treasureRolls, treasureMod, moraleMod, damage, tags: new Set(tags), reactions });
    }
    has(tag) { return this.tags.has(tag); }
    isMinionLike() { return this.kind === Kind.VERMIN || this.kind === Kind.MINION; }
    isBossLike() { return this.kind === Kind.BOSS || this.kind === Kind.WEIRD; }
  }
  MonsterDef.Kind = Kind;
  FAD.MonsterDef = MonsterDef;

  const m = (id, name, k, count, lvl, life, att, trR, trM, mor, dmg, tags, react) => new MonsterDef(id, name, k, count, lvl, life, att, trR, trM, mor, dmg, tags, new ReactionTable(react));
  const Monsters = FAD.Monsters = {
    VERMIN: [
      m('rats', 'Ratas', Kind.VERMIN, '3d6', 1, 1, 1, 0, 0, 0, 1, ['INFECT'], '1-3:FLEE;4-6:FIGHT'),
      m('bats', 'Murciélagos vampiro', Kind.VERMIN, '3d6', 1, 1, 1, 0, 0, 0, 1, ['SPELL_MINUS1'], '1-3:FLEE;4-6:FIGHT'),
      m('swarmlings', 'Grupo de goblins', Kind.VERMIN, '2d6', 3, 1, 1, 1, -1, -1, 1, ['GOBLIN', 'HATED_BY_DWARF'], '1:FLEE;2-3:FLO;4:BRIBE5;5-6:FIGHT'),
      m('centipedes', 'Ciempiés gigantes', Kind.VERMIN, 'd6', 3, 1, 1, 0, 0, 0, 1, ['POISON2'], '1:FLEE;2-3:FLO;4-6:FIGHT'),
      m('frogs', 'Ranas vampiro', Kind.VERMIN, 'd6', 4, 1, 1, 1, -1, 0, 1, [], '1:FLEE;2-4:FIGHT;5-6:FTD'),
      m('skelrats', 'Ratas esqueléticas', Kind.VERMIN, '2d6', 3, 1, 1, 0, 0, 0, 1, ['UNDEAD', 'CRUSH_PLUS1', 'NO_RANGED'], '1-2:FLEE;3-6:FIGHT')],
    MINIONS: [
      m('skelzomb', 'Esqueletos o zombis', Kind.MINION, 'd6+2', 3, 1, 1, 0, 0, 0, 1, ['UNDEAD', 'NO_MORALE', 'ARROW_MINUS1', 'VARIANT_SKEL_ZOMBIE'], '1-6:FTD'),
      m('goblins', 'Goblins', Kind.MINION, 'd6+3', 3, 1, 1, 1, -1, 0, 1, ['SURPRISE_1IN6', 'HATED_BY_DWARF', 'GOBLIN'], '1:FLO;2-3:BRIBE5;4-6:FIGHT'),
      m('hobgoblins', 'Hobgoblins', Kind.MINION, 'd6', 4, 1, 1, 1, 1, 0, 1, [], '1:FLO;2-3:BRIBE10;4-5:FIGHT;6:FTD'),
      m('orcs', 'Orcos', Kind.MINION, 'd6+1', 4, 1, 1, 1, 0, 0, 1, ['SPELL_MORALE', 'NO_MAGIC', 'ORC', 'HATED_BY_ELF'], '1-2:BRIBE10;3-5:FIGHT;6:FTD'),
      m('trolls', 'Trolls', Kind.MINION, 'd3', 5, 1, 1, 1, 0, 0, 1, ['REGEN', 'TROLL', 'HATED_BY_DWARF'], '1-2:FIGHT;3-6:FTD'),
      m('fungi', 'Fungis', Kind.MINION, '2d6', 3, 1, 1, 1, 0, 0, 1, ['POISON3_HALFLING'], '1-2:BRIBED6;3-6:FIGHT')],
    BOSSES: [
      m('mummy', 'Momia', Kind.BOSS, '1', 5, 4, 2, 1, 2, 0, 1, ['UNDEAD', 'NO_MORALE', 'FIREBALL_PLUS2', 'MUMMY_CONTAGION'], '1-6:FIGHT'),
      m('orcbrute', 'Orco brutal', Kind.BOSS, '1', 5, 5, 2, 1, 1, 0, 1, ['NO_MAGIC_2D6', 'ORC', 'HATED_BY_ELF'], '1:BRIBET50;2-5:FIGHT;6:FTD'),
      m('ogre', 'Ogro', Kind.BOSS, '1', 5, 6, 1, 1, 0, 0, 2, ['OGRE'], '1:BRIBET30;2-3:FIGHT;4-6:FTD'),
      m('medusa', 'Medusa', Kind.BOSS, '1', 4, 4, 1, 1, 1, 0, 1, ['GAZE_STONE'], '1:BRIBE6D6;2:QUEST;3-5:FIGHT;6:FTD'),
      m('chaoslord', 'Señor del Caos', Kind.BOSS, '1', 6, 4, 3, 2, 1, 0, 1, ['CHAOS_POWERS'], '1:FLO;2:FIGHT;3-6:FTD'),
      m('dragon', 'Dragón pequeño', Kind.BOSS, '1', 6, 5, 2, 3, 1, 0, 1, ['DRAGON', 'BREATH'], '1:SLEEP;2-3:BRIBEDRAGON;4-5:FIGHT;6:QUEST')],
    WEIRD: [
      m('minotaur', 'Minotauro', Kind.WEIRD, '1', 5, 4, 2, 1, 0, 0, 1, ['CHARGE_MINUS1', 'HATES_HALFLING'], '1-2:BRIBET60;3-5:FIGHT;6:FTD'),
      m('ironeater', 'Plaga del hierro', Kind.WEIRD, '1', 3, 4, 3, 0, 0, 0, 1, ['IRON_EATER'], '1:FLEE;2-3:BRIBED6TOTAL;4-6:FIGHT'),
      m('chimera', 'Quimera', Kind.WEIRD, '1', 5, 6, 3, 1, 0, 0, 1, ['FIRE_BREATH'], '1:BRIBET50;2-6:FIGHT'),
      m('catoblepas', 'Catoblepas', Kind.WEIRD, '1', 4, 4, 1, 1, 1, 0, 1, ['GAZE_LIFE'], '1:FLEE;2-6:FIGHT'),
      m('spider', 'Araña gigante', Kind.WEIRD, '1', 5, 3, 2, 2, 0, 0, 1, ['POISON3', 'WEBS'], '1-6:FIGHT'),
      m('gremlins', 'Gremlins invisibles', Kind.WEIRD, '1', 0, 0, 0, 0, 0, 0, 0, ['GREMLINS', 'NO_COMBAT'], '1-6:FIGHT')],
    ZOMBIES: m('zombies', 'Zombis', Kind.MINION, 'd6', 3, 1, 1, 0, 0, 0, 1, ['UNDEAD', 'NO_MORALE', 'ARROW_MINUS1'], '1-6:FTD'),
    SKELETONS: m('skeletons', 'Esqueletos', Kind.MINION, 'd6+2', 3, 1, 1, 0, 0, 0, 1, ['UNDEAD', 'NO_MORALE', 'ARROW_MINUS1', 'CRUSH_PLUS1'], '1-6:FTD'),
    STATUE: m('statue', 'Estatua viviente', Kind.BOSS, '1', 4, 6, 1, 0, 0, 0, 1, ['SPELL_IMMUNE', 'STATUE', 'NO_MORALE'], '1-6:FIGHT'),
    byId(id) {
      for (const l of [Monsters.VERMIN, Monsters.MINIONS, Monsters.BOSSES, Monsters.WEIRD]) for (const d of l) if (d.id === id) return d;
      if (id === 'zombies') return Monsters.ZOMBIES;
      if (id === 'skeletons') return Monsters.SKELETONS;
      if (id === 'statue') return Monsters.STATUE;
      throw new Error(id);
    },
  };

  // ================================================================== MODELO
  const Armor = FAD.Armor = mkEnum([['NONE', { defense: 0, label: 'Sin armadura' }], ['LIGHT', { defense: 1, label: 'Armadura ligera' }], ['HEAVY', { defense: 2, label: 'Armadura pesada' }]]);
  const HeroClass = FAD.HeroClass = mkEnum([
    ['WARRIOR', { label: 'Guerrero', baseLife: 6, goldDice: 2, maxLevel: 5, maxArmor: Armor.HEAVY, shield: true }],
    ['CLERIC', { label: 'Clérigo', baseLife: 4, goldDice: 1, maxLevel: 5, maxArmor: Armor.HEAVY, shield: true }],
    ['ROGUE', { label: 'Pícaro', baseLife: 3, goldDice: 3, maxLevel: 5, maxArmor: Armor.LIGHT, shield: false }],
    ['WIZARD', { label: 'Mago', baseLife: 2, goldDice: 4, maxLevel: 5, maxArmor: Armor.NONE, shield: false }],
    ['BARBARIAN', { label: 'Bárbaro', baseLife: 7, goldDice: 1, maxLevel: 5, maxArmor: Armor.LIGHT, shield: true }],
    ['ELF', { label: 'Elfo', baseLife: 4, goldDice: 2, maxLevel: 3, maxArmor: Armor.HEAVY, shield: true }],
    ['DWARF', { label: 'Enano', baseLife: 5, goldDice: 3, maxLevel: 4, maxArmor: Armor.HEAVY, shield: true }],
    ['HALFLING', { label: 'Mediano', baseLife: 3, goldDice: 2, maxLevel: 3, maxArmor: Armor.LIGHT, shield: false }]],
    { castsSpells() { return this.name === 'WIZARD' || this.name === 'ELF'; } });

  const WSize = mkEnum(['LIGHT', 'HAND', 'TWO_HANDED', 'BOW', 'SLING']);
  /** Arma (record inmutable en Java: la igualdad es por valor). */
  class Weapon {
    constructor(name, size, crushing, magicBonus, enchantedTwoDice) { this.name_ = name; this.size_ = size; this.crushing_ = !!crushing; this.magicBonus_ = magicBonus | 0; this.ench_ = !!enchantedTwoDice; Object.freeze(this); }
    name() { return this.name_; } size() { return this.size_; } crushing() { return this.crushing_; } magicBonus() { return this.magicBonus_; } enchantedTwoDice() { return this.ench_; }
    equals(o) { return o instanceof Weapon && o.name_ === this.name_ && o.size_ === this.size_ && o.crushing_ === this.crushing_ && o.magicBonus_ === this.magicBonus_ && o.ench_ === this.ench_; }
    static hand(n, c) { return new Weapon(n, WSize.HAND, c, 0, false); }
    static light(n, c) { return new Weapon(n, WSize.LIGHT, c, 0, false); }
    static two(n, c) { return new Weapon(n, WSize.TWO_HANDED, c, 0, false); }
    static bow() { return new Weapon('Arco', WSize.BOW, false, 0, false); }
    static sling() { return new Weapon('Honda', WSize.SLING, true, 0, false); }
    ranged() { return this.size_ === WSize.BOW || this.size_ === WSize.SLING; }
    withMagic(b) { return new Weapon(this.name_ + ' +' + b, this.size_, this.crushing_, b, this.ench_); }
    enchanted() { return new Weapon(this.name_, this.size_, this.crushing_, this.magicBonus_, true); }
    sizeMod() { switch (this.size_) { case WSize.TWO_HANDED: return 1; case WSize.LIGHT: return -1; case WSize.SLING: return -1; default: return 0; } }
    slots() { return this.size_ === WSize.TWO_HANDED ? 2 : 1; }
    toString() { return 'Weapon[name=' + this.name_ + ', size=' + this.size_.name + ', crushing=' + this.crushing_ + ', magicBonus=' + this.magicBonus_ + ', enchantedTwoDice=' + this.ench_ + ']'; }
  }
  Weapon.Size = WSize;
  FAD.Weapon = Weapon;

  const IType = mkEnum(['SCROLL', 'WAND_OF_SLEEP', 'FIREBALL_STAFF', 'RING_OF_TELEPORT', 'FOOLS_GOLD', 'HEALING_POTION', 'GEM', 'JEWELRY', 'ARROW_OF_SLAYING', 'HOLY_SYMBOL', 'BOOK_OF_SKALITOS', 'BLADE_POISON', 'BANDAGE', 'HOLY_WATER', 'SPENT_RING']);
  class Item {
    constructor(type, name, value, uses, spell) { this.type = type; this.name = name; this.value = value | 0; this.uses = uses | 0; this.spell = spell || null; this.target = null; }
    magical() { switch (this.type.name) { case 'WAND_OF_SLEEP': case 'FIREBALL_STAFF': case 'RING_OF_TELEPORT': case 'FOOLS_GOLD': case 'HEALING_POTION': case 'SCROLL': case 'BOOK_OF_SKALITOS': case 'ARROW_OF_SLAYING': case 'HOLY_SYMBOL': return true; default: return false; } }
    toString() { return this.name; }
  }
  Item.Type = IType;
  FAD.Item = Item;

  const LuckUse = mkEnum(['NEVER', 'DEFENSE', 'ATTACK_AND_DEFENSE']);
  /** Un héroe. Los números los modifica sólo el motor; la interfaz únicamente lee. */
  class Hero {
    constructor(name, cls) {
      this.name = name; this.cls = cls;
      this.level = 1; this.maxLife = this.life = cls.baseLife + 1; this.gold = 0;
      this.armor = Armor.NONE; this.shield = false; this.shieldOnBack = false; this.weapon = null; this.weapons = []; this.items = [];
      this.spells = new FAD.EnumMap();
      this.luck = 0; this.healsLeft = 0; this.blessingsLeft = 0;
      this.rageUsed = false; this.dead = false; this.petrified = false; this.cursed = false; this.lame = false; this.evilEye = false; this.drained = false; this.protect = false; this.blessedTemple = false;
      this.shieldOfWarning = false; this.extraLifeDiet = 0; this.clues = 0; this.dragonSlayer = false;
      this.potionDrunk = false; this.bandaged = false; this.luckUse = LuckUse.DEFENSE;
      this.entity = null; this.entityUsed = false; this.boostSpell = null; this.boostHeal = false;
      this.recipeKnown = false; this.recipeReady = false; this.recipeBosses = 0; this.dietKnown = false; this.terror = false; this.enemyKnown = false;
      this.secrets = []; this.adventures = 0;
      // Equipo de inicio elegido (p.11-17): sólo en un héroe recién creado; se pierde con la primera compra o venta.
      this.startKit = null;
      // p.66 y FAQ p.83: sala donde quedaron el cuerpo, el equipo y el oro de un caído abandonado al huir (-1 = no quedó atrás).
      this.lootLeftAt = -1;
      // Regla opcional de flechas (p.20): carcaj de 12 al empezar, máximo 48.
      this.arrows = Hero.QUIVER_START;
      if (cls === HeroClass.HALFLING) this.luck = 2;
      if (cls === HeroClass.CLERIC) { this.healsLeft = 3; this.blessingsLeft = 3; }
    }
    alive() { return !this.dead; }
    active() { return !this.dead && !this.petrified; }
    hasShieldUp() { if (!this.shield || this.shieldOnBack) return false; return this.weapon == null || (this.weapon.size() !== WSize.TWO_HANDED && this.weapon.size() !== WSize.BOW); }
    levelUp() { this.level++; this.maxLife++; this.life++; if (this.cls === HeroClass.HALFLING) this.luck++; }
    spellCount() { let n = 0; for (const v of this.spells.values()) n += v; return n; }
    itemCount(t) { let n = 0; for (const i of this.items) if (i.type === t) n++; return n; }
    firstItem(t) { for (const i of this.items) if (i.type === t) return i; return null; }
    overloaded() { return this.gold > 200; }
    toString() { return this.name + ' (' + this.cls.label + ' ' + this.level + ')'; }
  }
  Hero.LuckUse = LuckUse;
  /** Regla opcional de flechas (p.20): carcaj de 12 al empezar; se compran de a docena; máximo 48. */
  Hero.QUIVER_START = 12; Hero.QUIVER_MAX = 48;
  FAD.Hero = Hero;

  const jg = (m, k, d) => { const v = Json.get(m, k); return v === undefined ? d : v; };
  /** Lista leída de un archivo: exige arreglo y corta en max elementos antes de recorrerla. */
  const jlistOf = (m, k, max) => { const v = Json.get(m, k); return Array.isArray(v) ? (v.length > max ? v.slice(0, max) : v) : []; };
  /** Clave numérica de celda local de casilla (coordenadas entre -64 y 4031); evita armar cadenas "x,y" en el relleno. */
  const cellKey = (x, y) => (x + 64) * 4096 + (y + 64);
  const TF_CACHE = new WeakMap();
  /** Marcas de visita del relleno: cada relleno usa una generación nueva, así no hace falta limpiar el arreglo. */
  const FLOOD = { seen: new Int32Array(4096), gen: 0, next() { if (++this.gen >= 0x7fffffff) { this.seen.fill(0); this.gen = 1; } return this.gen; } };
  const s = (o) => o == null ? '' : String(o);
  const n = (o, d) => typeof o === 'number' ? Math.trunc(o) : d;
  const T = (o) => o === true;
  /** Plantilla de héroe: lo que un héroe conserva entre aventuras (p.82, punto 16). */
  class HeroTemplate {
    constructor() {
      this.name = ''; this.cls = 'WARRIOR'; this.armor = 'NONE'; this.spareNote = '';
      this.level = 1; this.maxLife = 5; this.gold = 0; this.clues = 0; this.extraLifeDiet = 0;
      this.shield = false; this.dragonSlayer = false; this.shieldOfWarning = false; this.cursed = false; this.petrified = false; this.weaponIndex = -1;
      this.entity = ''; this.boostSpell = ''; this.luckUse = 'DEFENSE';
      this.entityUsed = false; this.boostHeal = false; this.recipeKnown = false; this.recipeReady = false; this.dietKnown = false; this.terror = false; this.enemyKnown = false;
      this.recipeBosses = 0; this.adventures = 0; this.secrets = []; this.weapons = []; this.items = [];
      this.arrows = Hero.QUIVER_START;   // flechas que quedan en el carcaj (regla opcional p.20)
    }
    static of(h, gold) {
      const t = new HeroTemplate(); t.name = h.name; t.cls = h.cls.name; t.armor = h.armor.name; t.level = h.level; t.maxLife = h.maxLife; t.gold = gold; t.clues = h.clues;
      t.maxLife = Math.max(1, h.maxLife - Math.max(0, h.extraLifeDiet)); t.extraLifeDiet = 0; t.shield = h.shield; t.dragonSlayer = h.dragonSlayer; t.shieldOfWarning = h.shieldOfWarning; t.cursed = h.cursed; t.petrified = h.petrified;
      for (const w of h.weapons) t.weapons.push(w.enchantedTwoDice() ? new Weapon(w.name(), w.size(), w.crushing(), w.magicBonus(), false) : w);
      t.weaponIndex = h.weapon == null ? -1 : FAD.indexOfEq(h.weapons, h.weapon);
      t.entity = h.entity == null ? '' : h.entity; t.entityUsed = h.entityUsed; t.boostSpell = h.boostSpell == null ? '' : h.boostSpell.name; t.boostHeal = h.boostHeal;
      t.recipeKnown = h.recipeKnown; t.recipeReady = h.recipeReady; t.recipeBosses = h.recipeBosses; t.dietKnown = h.dietKnown; t.terror = h.terror; t.enemyKnown = h.enemyKnown;
      t.secrets.push(...h.secrets); t.adventures = h.adventures; t.luckUse = h.luckUse.name; t.arrows = h.arrows;
      for (const i of h.items) { const c = new Item(i.type, i.name, i.value, i.uses, i.spell); c.target = i.target; t.items.push(c); }
      return t;
    }
    heroClass() { return HeroClass.valueOf(this.cls); }
    toHero() {
      const h = new Hero(this.name, this.heroClass()); h.level = this.level; h.maxLife = h.life = this.maxLife; h.armor = Armor.valueOf(this.armor); h.shield = this.shield; h.shieldOnBack = false; h.gold = this.gold; h.clues = this.clues;
      h.luck = h.cls === HeroClass.HALFLING ? this.level + 1 : 0; h.dragonSlayer = this.dragonSlayer; h.shieldOfWarning = this.shieldOfWarning; h.extraLifeDiet = 0; h.cursed = this.cursed; h.petrified = this.petrified;
      h.weapons.push(...this.weapons); h.weapon = this.weaponIndex >= 0 && this.weaponIndex < this.weapons.length ? this.weapons[this.weaponIndex] : (this.weapons.length === 0 ? null : this.weapons[0]);
      for (const i of this.items) { const c = new Item(i.type, i.name, i.value, i.uses, i.spell); c.target = i.target; h.items.push(c); }
      h.entity = this.entity === 'ANGEL' || this.entity === 'DEMON' ? this.entity : null; h.entityUsed = this.entityUsed; h.boostSpell = HeroTemplate.safeSpell(this.boostSpell); h.boostHeal = this.boostHeal;
      h.recipeKnown = this.recipeKnown; h.recipeReady = this.recipeReady; h.recipeBosses = this.recipeBosses; h.dietKnown = this.dietKnown; h.terror = this.terror; h.enemyKnown = this.enemyKnown;
      h.secrets.push(...this.secrets); h.adventures = this.adventures; h.arrows = Math.max(0, Math.min(Hero.QUIVER_MAX, this.arrows));
      h.luckUse = LuckUse.tryValueOf(this.luckUse) || LuckUse.DEFENSE;
      if (h.cls === HeroClass.CLERIC) { h.healsLeft = 3 + (this.boostHeal ? 1 : 0); h.blessingsLeft = 3 + (h.boostSpell === Tables.Spell.BLESSING ? 1 : 0); }
      return h;
    }
    static safeSpell(x) { if (x == null || x === '') return null; return Tables.Spell.tryValueOf(x); }
    summary() { return this.heroClass().label + ' nivel ' + this.level + ' · ' + this.maxLife + ' vidas · ' + this.gold + ' gp' + (this.clues > 0 ? ' · ' + this.clues + ' pista(s)' : '') + (this.cursed ? ' · maldito' : '') + (this.petrified ? ' · petrificado' : ''); }
    toJson() {
      const q = Json.quote;
      let b = '{"name": ' + q(this.name) + ', "class": ' + q(this.cls) + ', "level": ' + this.level + ', "maxLife": ' + this.maxLife
        + ', "gold": ' + this.gold + ', "clues": ' + this.clues + ', "armor": ' + q(this.armor) + ', "shield": ' + this.shield
        + ', "dragonSlayer": ' + this.dragonSlayer + ', "shieldOfWarning": ' + this.shieldOfWarning + ', "extraLifeDiet": ' + this.extraLifeDiet
        + ', "cursed": ' + this.cursed + ', "petrified": ' + this.petrified + ', "weaponIndex": ' + this.weaponIndex
        + ', "entity": ' + q(this.entity) + ', "entityUsed": ' + this.entityUsed + ', "boostSpell": ' + q(this.boostSpell) + ', "boostHeal": ' + this.boostHeal
        + ', "recipeKnown": ' + this.recipeKnown + ', "recipeReady": ' + this.recipeReady + ', "recipeBosses": ' + this.recipeBosses + ', "dietKnown": ' + this.dietKnown
        + ', "terror": ' + this.terror + ', "enemyKnown": ' + this.enemyKnown + ', "adventures": ' + this.adventures + ', "arrows": ' + this.arrows + ', "luckUse": ' + q(this.luckUse)
        + ', "secrets": [' + this.secrets.map(q).join(', ') + '], "weapons": [';
      b += this.weapons.map(w => '{"name": ' + q(w.name()) + ', "size": ' + q(w.size().name) + ', "crushing": ' + w.crushing() + ', "magic": ' + w.magicBonus() + ', "ench2": ' + w.enchantedTwoDice() + '}').join(', ');
      b += '], "items": [';
      b += this.items.map(it => '{"type": ' + q(it.type.name) + ', "name": ' + q(it.name) + ', "value": ' + it.value + ', "uses": ' + it.uses
        + ', "spell": ' + q(it.spell == null ? '' : it.spell.name) + ', "target": ' + q(it.target == null ? '' : it.target) + '}').join(', ');
      return b + ']}';
    }
    static fromJson(text) {
      const o = Json.parse(text); if (!(o instanceof Map)) throw new Error('plantilla de héroe inválida');
      const m = o, t = new HeroTemplate();
      t.name = s(m.get('name')); t.cls = s(m.get('class')); HeroClass.valueOf(t.cls); t.armor = s(jg(m, 'armor', 'NONE')); Armor.valueOf(t.armor);
      t.level = n(m.get('level'), 1); t.maxLife = n(m.get('maxLife'), 5); t.gold = n(m.get('gold'), 0); t.clues = n(m.get('clues'), 0); t.extraLifeDiet = n(m.get('extraLifeDiet'), 0); t.weaponIndex = n(m.get('weaponIndex'), -1);
      t.entity = s(jg(m, 'entity', '')); if (t.entity !== '' && t.entity !== 'ANGEL' && t.entity !== 'DEMON') t.entity = '';
      t.entityUsed = T(m.get('entityUsed')); t.boostSpell = s(jg(m, 'boostSpell', '')); if (t.boostSpell !== '') Tables.Spell.valueOf(t.boostSpell);
      t.boostHeal = T(m.get('boostHeal')); t.recipeKnown = T(m.get('recipeKnown')); t.recipeReady = T(m.get('recipeReady'));
      t.recipeBosses = n(m.get('recipeBosses'), 0); t.dietKnown = T(m.get('dietKnown')); t.terror = T(m.get('terror')); t.enemyKnown = T(m.get('enemyKnown'));
      t.adventures = n(m.get('adventures'), 0); t.arrows = n(m.get('arrows'), Hero.QUIVER_START); t.luckUse = s(jg(m, 'luckUse', 'DEFENSE')); LuckUse.valueOf(t.luckUse);
      const sl = m.get('secrets'); if (Array.isArray(sl)) for (const x of sl) if (t.secrets.length < 32) t.secrets.push(s(x));
      t.shield = T(m.get('shield')); t.dragonSlayer = T(m.get('dragonSlayer')); t.shieldOfWarning = T(m.get('shieldOfWarning')); t.cursed = T(m.get('cursed')); t.petrified = T(m.get('petrified'));
      for (const w of jlistOf(m, 'weapons', 6)) if (w instanceof Map) t.weapons.push(new Weapon(s(w.get('name')), WSize.valueOf(s(w.get('size'))), T(w.get('crushing')), n(w.get('magic'), 0), T(w.get('ench2'))));
      for (const i of jlistOf(m, 'items', 64)) {
        if (!(i instanceof Map)) continue;
        const sp = s(i.get('spell'));
        const it = new Item(IType.valueOf(s(i.get('type'))), s(i.get('name')), n(i.get('value'), 0), n(i.get('uses'), 0), sp === '' ? null : Tables.Spell.valueOf(sp)); const tg = s(i.get('target')); it.target = tg === '' ? null : tg; t.items.push(it);
      }
      return t.sanitize();
    }
    /** Validación de una plantilla leída de disco: se recorta a los límites del libro en lugar de rechazar todo. */
    sanitize() {
      const c = this.heroClass();
      if (FAD.isBlank(this.name)) this.name = c.label; if (this.name.length > 40) this.name = this.name.substring(0, 40);
      this.level = Math.max(1, Math.min(c.maxLevel, this.level));
      this.maxLife = Math.max(1, Math.min(c.baseLife + this.level + 1, this.maxLife));
      this.gold = Math.max(0, Math.min(1000000, this.gold)); this.clues = Math.max(0, Math.min(2, this.clues)); this.recipeBosses = Math.max(0, Math.min(2, this.recipeBosses));
      if (Armor.valueOf(this.armor).ordinal > c.maxArmor.ordinal) this.armor = c.maxArmor.name;
      if (this.shield && !c.shield) this.shield = false;
      while (this.weapons.length > 6) this.weapons.pop();
      while (this.items.length > 64) this.items.pop();
      while (this.secrets.length > 32) this.secrets.pop();
      this.secrets = this.secrets.map(x => x == null ? '' : x.length > 200 ? x.substring(0, 200) : x);
      this.adventures = Math.max(0, Math.min(9999, this.adventures));
      if (this.weaponIndex >= this.weapons.length) this.weaponIndex = this.weapons.length === 0 ? -1 : 0;
      return this;
    }
  }
  FAD.HeroTemplate = HeroTemplate;

  // ================================================================== MAPA
  const Dir = FAD.Dir = mkEnum([['N', { dx: 0, dy: -1 }], ['E', { dx: 1, dy: 0 }], ['S', { dx: 0, dy: 1 }], ['W', { dx: -1, dy: 0 }]], {
    opposite() { return Dir.values()[(this.ordinal + 2) % 4]; },
    cw() { return Dir.values()[(this.ordinal + 1) % 4]; },
    mirrorH() { return this === Dir.E ? Dir.W : this === Dir.W ? Dir.E : this; },
  });
  const TKind = mkEnum(['CORRIDOR', 'ROOM']);
  /** Plantilla de casilla del libro (p.32-37), transcrita como cuadrícula aproximada. Minúscula = puerta; mayúscula = abertura (p.66). */
  class TileDef {
    constructor(id, ...rows) {
      this.id = id; this.cells = []; this.doors = [];
      let ww = 0;
      for (let y = 0; y < rows.length; y++) {
        ww = Math.max(ww, rows[y].length);
        for (let x = 0; x < rows[y].length; x++) {
          const c = rows[y][x];
          if (c === ' ') continue;
          this.cells.push({ x, y });
          switch (c) {
            case 'n': this.doors.push({ x, y, dir: Dir.N }); break; case 'e': this.doors.push({ x, y, dir: Dir.E }); break;
            case 's': this.doors.push({ x, y, dir: Dir.S }); break; case 'w': this.doors.push({ x, y, dir: Dir.W }); break;
            // Mayúscula = abertura (pared abierta, p.66): sin cerradura y sin puerta que cerrar para retirarse.
            case 'N': this.doors.push({ x, y, dir: Dir.N, open: true }); break; case 'E': this.doors.push({ x, y, dir: Dir.E, open: true }); break;
            case 'S': this.doors.push({ x, y, dir: Dir.S, open: true }); break; case 'W': this.doors.push({ x, y, dir: Dir.W, open: true }); break;
            case '.': break;
            default: throw new Error("carácter inválido '" + c + "' en tile " + id);
          }
        }
      }
      this.w = ww; this.h = rows.length;
      this.kind = this.hasBlock2x2() ? TKind.ROOM : TKind.CORRIDOR;
    }
    hasBlock2x2() { const s = new Set(this.cells.map(c => c.x + ',' + c.y)); for (const c of this.cells) if (s.has((c.x + 1) + ',' + c.y) && s.has(c.x + ',' + (c.y + 1)) && s.has((c.x + 1) + ',' + (c.y + 1))) return true; return false; }
    ascii() { const g = []; for (let y = 0; y < this.h; y++) g.push(new Array(this.w).fill(' ')); for (const c of this.cells) g[c.y][c.x] = '.'; for (const d of this.doors) g[d.y][d.x] = d.open ? d.dir.name : d.dir.name.toLowerCase(); return g.map(r => r.join('') + '\n').join(''); }
  }
  TileDef.Kind = TKind;
  FAD.TileDef = TileDef;

  const TileCatalog = FAD.TileCatalog = { TILES: new Map() };
  const add = (id, ...rows) => TileCatalog.TILES.set(id, new TileDef(id, ...rows));
  add('E1', 'n..n..n', '...s...'); add('E2', 'n.N..', '....e', '..s..'); add('E3', 'N..N', '....'); add('E4', 'N   N', '.....', ' ... '); add('E5', ' N ', 'W.E', ' . ', ' . ', ' . ');
  add('E6', 'W..E', '....', '....', '.s..'); add('11', 'e', '.', 'w', 'S'); add('12', 'n.', '..', '..', '..', '.s'); add('13', 'w..n.', '    .', '.....', '.    ', '....E');
  add('14', '....e', '.....', '  .  ', '  .  ', '.....', 'w....'); add('15', 'n...', 'w...', '.....', '   .s'); add('16', '.n..', '....', '....', ' .  ', ' .  ', ' S  ');
  add('21', '....', '....', '....', '..s.'); add('22', '.n..', 'w...', '....', ' S  '); add('23', '    ....', 'w......e', '    ....', '    ....'); add('24', ' n. ', 'w...', '....', ' s. ');
  add('25', '  ...', 'W...e', '  ...'); add('26', 'w.', '..', '..', '.e', '..'); add('31', ' ..n', ' ...', '....', 's...'); add('32', ' ..e', ' .. ', 'w...', '...e'); add('33', 'n', '.', 'w', '.', '.');
  add('34', ' n. ', '....', '....', ' s. '); add('35', 'N.....', '......', '   ...', '   ...', '   ...'); add('36', ' ..e', '....', 'w...', '....', 'w...', ' ...');
  add('41', 'n...', '....', '....', '....', ' .. ', ' s. '); add('42', '   N', '   .', ' ...', ' .  ', ' S  '); add('43', '..n', '...', '...', ' . ', ' S '); add('44', '..e', '...', '...', ' . ', ' s ');
  add('45', '  N  ', '  .  ', 'W...E', '  .  ', '  S  '); add('46', '.n..', '....', '....', '....', ' .  ', ' s  '); add('51', 'n. .n', '.....', '..s..'); add('52', ' n. ', 'w..E', '....', ' S. ');
  add('53', 'w...E', ' S   '); add('54', '....   ', '......E', '....   ', '.s..   '); add('55', '....n.E', '.', '.', 'S'); add('56', '  .n', '....', 'w...', '.s..');
  add('61', 'n..', '...', '...', '..e', '...', '.s.'); add('62', ' N ', 'W.E', ' S '); add('63', 'N', 'w', 'e', 'S'); add('64', '.n.', '...', ' . ', ' . ', ' . ', ' S ');
  add('65', 'n..', '...', ' ..', ' .s'); add('66', '  ..n', '.....', 'w....', '.....', '  ..s');
  TileCatalog.entrance = (d6) => TileCatalog.TILES.get('E' + d6);
  TileCatalog.byD66 = (d66) => TileCatalog.TILES.get(String(d66));
  TileCatalog.SPEC_CORRIDORS = new Set(['11', '13', '33', '42', '45', '53', '55', '62', '63', 'E5']);

  const DoorState = mkEnum(['CLOSED_UNEXPLORED', 'OPENED', 'BLOCKED']);
  class PDoor { constructor(x, y, dir, open) { this.x = x; this.y = y; this.dir = dir; this.open = !!open; this.state = DoorState.CLOSED_UNEXPLORED; this.target = -1; this.lockRolled = false; this.locked = false; this.pickFailed = false; this.lockLevel = 0; } }
  /** Una casilla ya colocada en el mapa, con coordenadas absolutas. Las celdas se guardan como clave numérica x*65536+y. */
  class Placed {
    constructor(index, tileId, kind) { this.index = index; this.tileId = tileId; this.kind = kind; this.cells = new Set(); this.doors = []; this.parent = -1; this.visited = false; this.searched = false; this.secret = false; this.truncated = false; }
    static key(x, y) { return x * 65536 + y; }
    static kx(k) { return Math.floor(k / 65536); }
    static ky(k) { return k - Math.floor(k / 65536) * 65536; }
    corridor() { return this.kind === TKind.CORRIDOR; }
  }
  Placed.DoorState = DoorState; Placed.PDoor = PDoor;
  FAD.Placed = Placed;

  /** Mapa 20 x 28 (p.41): coloca casillas alineando puertas con 4 rotaciones x espejo; si choca o sale del papel, trunca. */
  class MapBoard {
    constructor() { this.owner = []; for (let y = 0; y < MapBoard.H; y++) this.owner.push(new Array(MapBoard.W).fill(-1)); this.tiles = []; }
    ownerAt(x, y) { return x < 0 || y < 0 || x >= MapBoard.W || y >= MapBoard.H ? -2 : this.owner[y][x]; }
    static tf(x, y, w, h, rot, mirror) { if (mirror) x = w - 1 - x; let cw = w, ch = h; for (let i = 0; i < rot; i++) { const nx = ch - 1 - y, ny = x; x = nx; y = ny; const t = cw; cw = ch; ch = t; } return { x, y }; }
    /**
     * Celdas y salidas de una casilla rotada/espejada. Las ocho orientaciones de cada TileDef se calculan una sola vez y se
     * guardan congeladas (las casillas del catálogo no cambian); quien las usa sólo las lee.
     */
    static transform(t, rot, mirror) {
      let all = TF_CACHE.get(t); if (!all) { all = new Array(8); TF_CACHE.set(t, all); }
      const i = rot * 2 + (mirror ? 1 : 0);
      return all[i] || (all[i] = MapBoard.computeTransform(t, rot, mirror));
    }
    static computeTransform(t, rot, mirror) {
      const cs = [], ds = [];
      for (const c of t.cells) cs.push(MapBoard.tf(c.x, c.y, t.w, t.h, rot, mirror));
      for (const d of t.doors) { const p = MapBoard.tf(d.x, d.y, t.w, t.h, rot, mirror); let dd = d.dir; if (mirror) dd = dd.mirrorH(); for (let i = 0; i < rot; i++) dd = dd.cw(); ds.push({ p, d: dd, open: !!d.open }); }
      // Máscara de celdas con un margen de 1 alrededor (los vecinos de una celda caen siempre dentro): el relleno consulta un
      // arreglo tipado en lugar de un Set de claves.
      let gw = 0, gh = 0; for (const c of cs) { gw = Math.max(gw, c.x + 3); gh = Math.max(gh, c.y + 3); }
      const mask = new Uint8Array(gw * gh); let full = 0;
      for (const c of cs) { const k = (c.y + 1) * gw + c.x + 1; if (!mask[k]) { mask[k] = 1; full++; } Object.freeze(c); }
      for (const d of ds) Object.freeze(d);
      return Object.freeze({ cells: Object.freeze(cs), doors: Object.freeze(ds), gw, gh, mask, full });
    }
    /** keep: celdas locales conservadas, en orden de recorrido. */
    commit(id, kind, keep, doors, ox, oy, parent, truncated) {
      const p = new Placed(this.tiles.length, id, kind); p.parent = parent; p.truncated = truncated;
      const kept = new Set();
      for (const c of keep) { p.cells.add(Placed.key(c.x + ox, c.y + oy)); this.owner[c.y + oy][c.x + ox] = p.index; kept.add(cellKey(c.x, c.y)); }
      for (const d of doors) if (kept.has(cellKey(d.p.x, d.p.y))) p.doors.push(new PDoor(d.p.x + ox, d.p.y + oy, d.d, d.open));
      this.tiles.push(p); return p;
    }
    placeEntrance(t) {
      const v = MapBoard.transform(t, 0, false); const ox = idiv(MapBoard.W - t.w, 2), oy = MapBoard.H - t.h;
      const keep = [], seen = new Set(); for (const c of v.cells) { const k = cellKey(c.x, c.y); if (!seen.has(k)) { seen.add(k); keep.push(c); } }
      const p = this.commit(t.id, t.kind, keep, v.doors, ox, oy, -1, false); p.visited = true; return p;
    }
    doorUsable(d) { return d.state === DoorState.CLOSED_UNEXPLORED && this.ownerAt(d.x + d.dir.dx, d.y + d.dir.dy) === -1; }
    sealDeadDoors() { for (const t of this.tiles) for (const d of t.doors) if (d.state === DoorState.CLOSED_UNEXPLORED && this.ownerAt(d.x + d.dir.dx, d.y + d.dir.dy) !== -1) d.state = DoorState.BLOCKED; }
    usableDoorCount() { let n = 0; for (const t of this.tiles) for (const d of t.doors) if (this.doorUsable(d)) n++; return n; }
    place(t, parent, from) {
      const ex = from.x + from.dir.dx, ey = from.y + from.dir.dy;
      if (this.ownerAt(ex, ey) !== -1) { from.state = DoorState.BLOCKED; return null; }
      // Relleno por anchura desde la salida enfrentada, en cada orientación. Cola en arreglo con índice (sin shift), máscara
      // de la casilla precalculada y marcas de visita por generación en un Int32Array compartido: no se crean Map/Set ni
      // claves de texto por celda. El orden de recorrido y de desempate es el mismo que en Java, así el mapa no cambia.
      let best = null, bestV = null, bestOx = 0, bestOy = 0;
      const want = from.dir.opposite(), dirs = Dir.values();
      for (const mirror of [false, true]) for (let rot = 0; rot < 4; rot++) {
        const v = MapBoard.transform(t, rot, mirror), gw = v.gw, mask = v.mask;
        const seen = mask.length <= FLOOD.seen.length ? FLOOD.seen : new Int32Array(mask.length);
        for (const ad of v.doors) {
          if (ad.d !== want) continue;
          const ox = ex - ad.p.x, oy = ey - ad.p.y, gen = FLOOD.next();
          const q = [ad.p]; seen[(ad.p.y + 1) * gw + ad.p.x + 1] = gen;
          for (let qi = 0; qi < q.length; qi++) {
            const c = q[qi];
            for (const dd of dirs) {
              const nx = c.x + dd.dx, ny = c.y + dd.dy, k = (ny + 1) * gw + nx + 1;
              if (!mask[k] || seen[k] === gen) continue;
              if (this.ownerAt(nx + ox, ny + oy) !== -1) continue;
              seen[k] = gen; q.push({ x: nx, y: ny });
            }
          }
          if (best == null || q.length > best.length) { best = q; bestV = v; bestOx = ox; bestOy = oy; }
        }
      }
      if (best == null) { from.state = DoorState.BLOCKED; return null; }
      const p = this.commit(t.id, t.kind, best, bestV.doors, bestOx, bestOy, parent.index, best.length < bestV.full);
      from.state = DoorState.OPENED; from.target = p.index;
      for (const d of p.doors) if (d.x === ex && d.y === ey && d.dir === from.dir.opposite()) { d.state = DoorState.OPENED; d.target = parent.index; break; }
      this.sealDeadDoors();
      return p;
    }
    /** Camino entre casillas (árbol): índices desde a hasta b, ambos incluidos. */
    /**
     * ¿Hay una puerta que cerrar entre la casilla y su casilla anterior? (p.66: la retirada exige una puerta; con una abertura
     * no hay retirada). El paso cuenta como puerta si cualquiera de sus dos lados está dibujado como puerta.
     */
    doorToParent(t) {
      if (t == null || t.parent < 0) return false;
      for (const d of t.doors) if (d.target === t.parent && !d.open) return true;
      for (const d of this.tiles[t.parent].doors) if (d.target === t.index && !d.open) return true;
      return false;
    }
    path(a, b) {
      const up = [], down = [], anc = new Set();
      for (let x = a; x !== -1; x = this.tiles[x].parent) anc.add(x);
      let lca = b; while (!anc.has(lca)) lca = this.tiles[lca].parent;
      for (let x = a; x !== lca; x = this.tiles[x].parent) up.push(x);
      up.push(lca);
      for (let x = b; x !== lca; x = this.tiles[x].parent) down.push(x);
      down.reverse(); return up.concat(down);
    }
  }
  MapBoard.W = 20; MapBoard.H = 28;
  FAD.MapBoard = MapBoard;
})(globalThis.FAD);
