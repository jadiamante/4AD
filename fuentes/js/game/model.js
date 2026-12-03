/*
 * model.js: piezas del motor que no son la máquina de estados (fad.rules.engine): carteles (Cue),
 * encuentros (Enc), fichas del mapa (MapToken) y el Resolver (autoridad única de Ataque, Defensa, salvaciones, moral y XP).
 */
(function (FAD) {
  'use strict';
  const { mkEnum, idiv } = FAD;

  /** Cartel de la mesa: anuncia una acción y agrupa las tiradas y líneas de historial hasta el siguiente cartel. */
  const CueKind = mkEnum(['DOOR', 'SEARCH', 'TRAP', 'TREASURE', 'ENCOUNTER', 'REACTION', 'ROUND', 'ATTACK', 'SPELL', 'HEAL', 'POTION', 'RAGE', 'MONSTER', 'DEFENSE', 'MORALE', 'XP', 'DEATH', 'VICTORY', 'RETREAT', 'END', 'INFO']);
  class Cue {
    constructor(kind, title, sub, hero, minor, logFrom) {
      this.fx = kind.name.toLowerCase(); this.kind = kind; this.title = title; this.sub = sub; this.hero = hero; this.minor = minor;
      this.rolls = []; this.logFrom = logFrom; this.logTo = logFrom; this.enemy = null;
    }
  }
  Cue.Kind = CueKind;
  FAD.Cue = Cue;

  /** Estado mutable de un encuentro con monstruos. */
  class Enc {
    constructor(def, count) {
      this.def = def; this.name = def.name;
      this.count = this.initial = count;
      this.level = def.level; this.life = this.maxLife = def.life; this.attacks = def.attacks;
      this.treasureRolls = def.treasureRolls; this.treasureMod = def.treasureMod;
      this.moraleTested = false; this.noMorale = def.has('NO_MORALE'); this.monstersFirst = false; this.wandering = false; this.isFinal = false; this.levelDropped = false;
      this.subdue = false; this.sleeping = false; this.fought = false; this.deadTrolls = 0; this.webs = def.has('WEBS'); this.tile = -1; this.questTarget = false;
      this.chaos = FAD.Tables.Chaos.NONE; this.bribed = false; this.secretSurprise = false; this.clone = false; this.chargeUsed = false; this.surpriseDrop = 0;
      this.bribePaid = 0; this.tallied = false; this.woundedBy = new Set(); this.loot = null; this.nemesis = false;
    }
    boss() { return this.def.isBossLike(); }
    dead() { return this.boss() ? this.life <= 0 : this.count <= 0; }
    summary() { return this.boss() ? this.name + ' (nivel ' + this.level + ', ' + Math.max(this.life, 0) + '/' + this.maxLife + ' vidas)' : this.count + 'x ' + this.name + ' (nivel ' + this.level + ')'; }
  }
  /** Un premio ya tirado de la tabla de tesoro, listo para entregar. */
  Enc.Loot = class Loot { constructor(kind, gold, itemType, name, value, uses, spell, weapon) { Object.assign(this, { kind, gold, itemType, name, value, uses, spell, weapon }); Object.freeze(this); } };
  FAD.Enc = Enc;

  const TokKind = mkEnum(['VERMIN', 'MINION', 'WEIRD', 'BOSS', 'FINAL_BOSS', 'DEFEATED', 'TREASURE', 'TRAP', 'FEATURE', 'EVENT', 'CLUE', 'SECRET', 'SEARCHED']);
  /** Ficha visible en una casilla del mapa. */
  class MapToken {
    constructor(kind, label, count, level) { this.kind = kind; this.label = label; this.count = count; this.level = level; Object.freeze(this); }
    enemy() { const K = TokKind; return this.kind === K.VERMIN || this.kind === K.MINION || this.kind === K.WEIRD || this.kind === K.BOSS || this.kind === K.FINAL_BOSS; }
  }
  MapToken.Kind = TokKind;
  FAD.MapToken = MapToken;

  /** Autoridad única de Ataque, Defensa, salvaciones, Moral y XP: la interfaz nunca calcula estos resultados. */
  class Resolver {
    constructor(dice) { this.dice = dice; }
    attackMinions(mod, minionLevel, groupSize, bestOf = 1) {
      const r = this.best('Ataque vs minions', bestOf), total = r.total + mod;
      const killed = r.natural() === 1 ? 0 : idiv(Math.max(0, total), minionLevel);
      return { roll: r, total, killed: Math.min(killed, groupSize) };
    }
    attackBoss(mod, bossLevel, bestOf = 1) {
      const r = this.best('Ataque vs Mayor', bestOf), total = r.total + mod;
      const hit = r.natural() !== 1 && (r.natural() === 6 || total >= bossLevel);
      return { roll: r, total, hit };
    }
    best(label, n) { let b = this.dice.rollExploding(label); for (let i = 1; i < n; i++) { const r = this.dice.rollExploding(label); if (r.total > b.total) b = r; } return b; }
    defense(mod, enemyLevel) { const r = this.dice.rollExploding('Defensa'), total = r.total + mod; return { roll: r, total, success: r.natural() !== 1 && (r.natural() === 6 || total > enemyLevel) }; }
    strictCheck(label, mod, level) { const r = this.dice.rollExploding(label), total = r.total + mod; return { roll: r, total, success: r.natural() !== 1 && (r.natural() === 6 || total > level) }; }
    save(label, mod, target) { const r = this.dice.rollExploding(label), total = r.total + mod; return { roll: r, total, success: total >= target }; }
    xpRoll(currentLevel, mod = 0, explode = true) {
      const r = explode ? this.dice.rollExploding('Tirada de XP') : this.dice.d6('Tirada de XP'), total = r.total + mod;
      return { roll: r, total, levelUp: r.natural() !== 1 && total > currentLevel };
    }
    morale(mod) { const r = this.dice.d6('Moral'), total = r.total + mod; return { roll: r, total, flees: total <= 3 }; }
    static lostMoreThanHalf(initial, lost) { return lost * 2 > initial; }
    static maxLevel(heroClass) { switch (heroClass) { case 'enano': return 4; case 'elfo': case 'mediano': return 3; default: return 5; } }
  }
  FAD.Resolver = Resolver;
})(globalThis.FAD);
