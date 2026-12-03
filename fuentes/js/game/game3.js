/*
 * game3.js — Game, parte 3: turno de los héroes, hechizos, ataques, moral, monstruos, fin del combate,
 * acciones auxiliares para la interfaz (pociones, vendas, curación, intercambio de equipo, orden de marcha),
 * resultados y fotografía del estado (fad-save/2).
 */
(function (FAD) {
  'use strict';
  const { idiv, Tables, Monsters, Hero, HeroClass, Armor, Weapon, Item, HeroTemplate, Cue, Enc, MapToken, Resolver, Json, Game } = FAD;
  const { Spell, Quest, Chaos } = Tables;
  const { Phase, Act, Action, End } = Game;

  const combatLootable = (it) => it.type === Item.Type.SCROLL || it.type === Item.Type.HEALING_POTION || it.type === Item.Type.HOLY_WATER || it.magical();
  Object.assign(Game.prototype, {
    initPart3() { this.poisonedThisFight = new Set(); this.firstOrder = []; },

    /** ¿El prisionero sigue encadenado en la sala del combate en curso? (p.73) */
    prisonerChainedHere() { return this._phase === Phase.COMBAT && this.prisoner === 2 && this.cur != null && this.prisonerTile === this.cur.tile; },
    /**
     * p.73: durante el combate, un aventurero rompe la cadena ganando una tirada de Ataque contra el nivel 4; pícaros y bárbaros
     * suman su nivel. Esa tirada reemplaza su ataque del turno. La linterna caída penaliza toda tirada de Ataque (p.80).
     */
    breakChain(h) {
      const mod = (h.cls === HeroClass.ROGUE || h.cls === HeroClass.BARBARIAN ? h.level : 0) + (this.lanternOut_ ? -2 : 0);
      const r = this.res.attackBoss(mod, 4);
      if (r.hit) { this.prisoner = 3; this.logLine('Secreto', h.name + ' rompe la cadena del prisionero (' + r.total + ' contra nivel 4, p.73): hay que sacarlo con vida de la mazmorra.'); }
      else this.logLine('Secreto', h.name + ' no logra romper la cadena (' + r.total + ' contra nivel 4, p.73).');
    },
    // ---- p.56: en combate, un compañero puede tomar del cuerpo de un caído pergaminos, pociones, agua bendita, armas, escudo
    // y objetos mágicos renunciando a su ataque del turno. Es la única excepción a la prohibición de intercambiar equipo en
    // combate (FAQ p.83). Armadura, oro, gemas y joyas quedan en el cuerpo.
    shieldTakeable(from, to) { return from.shield && !to.shield && to.cls.shield && Game.build(from.cls) === Game.build(to.cls); },
    weaponTakeable(to, w, extraSlots) { return Game.canWield(to.cls, w) && to.weapons.reduce((s, x) => s + x.slots(), 0) + extraSlots + w.slots() <= 3; },
    /** Caídos cuyo cuerpo sigue en la sala del combate (ni cargado fuera ni abandonado). */
    fallenHere() {
      const l = [];
      for (let d = 0; d < this.party.length; d++) { const h = this.party[d]; if (h.dead && !h.petrified && !this.bodiesOut.has(d) && h.lootLeftAt < 0) l.push(d); }
      return l;
    },
    /** true si looter puede tomar algo del cuerpo de dead en este turno de combate (p.56). */
    canLootFallen(looter, dead) {
      if (this._phase !== Phase.COMBAT || looter === dead || looter < 0 || dead < 0 || looter >= this.party.length || dead >= this.party.length) return false;
      const a = this.party[looter], d = this.party[dead];
      if (!a.active() || !this.fallenHere().includes(dead)) return false;
      for (const it of d.items) if (combatLootable(it)) return true;
      for (const w of d.weapons) if (this.weaponTakeable(a, w, 0)) return true;
      return this.shieldTakeable(d, a);
    },
    lootFallenImpl(looter, dead) {
      if (!this.canLootFallen(looter, dead)) return false;
      const a = this.party[looter], d = this.party[dead], got = [];
      // Recorrido con índice y borrado en el lugar, igual que Iterator.remove de Java (conserva el orden de lo que queda).
      for (let k = 0; k < d.items.length;) { const x = d.items[k]; if (combatLootable(x)) { d.items.splice(k, 1); a.items.push(x); got.push(x.name); } else k++; }
      let added = 0;
      for (let k = 0; k < d.weapons.length;) { const w = d.weapons[k]; if (this.weaponTakeable(a, w, added)) { d.weapons.splice(k, 1); a.weapons.push(w); added += w.slots(); got.push(w.name()); } else k++; }
      // Igualdad por valor (las armas son registros en Java): si queda otra arma igual a la empuñada, la mano no cambia.
      if (FAD.indexOfEq(d.weapons, d.weapon) < 0) d.weapon = d.weapons.length ? d.weapons[0] : null;
      if (this.shieldTakeable(d, a)) {
        // El escudo se toma colgado a la espalda: embrazarlo cuesta otro ataque (p.80).
        a.shield = true; a.shieldOnBack = true; a.shieldOfWarning = d.shieldOfWarning;
        d.shield = false; d.shieldOnBack = false; d.shieldOfWarning = false;
        got.push('escudo (a la espalda)');
      }
      this.logLine('Caídos', a.name + ' renuncia a su ataque y toma del cuerpo de ' + d.name + ': ' + got.join(', ') + ' (p.56).');
      return true;
    },
    initPart4() { }, initPart5() { },

    /** rangedOnly: sólo actúan quienes disparan con arco u honda (andanada previa de p.20) y su acción es atacar o automática. */
    heroPhase(acted, rangedOnly) {
      for (const i of this.attackOrder()) {
        if (this.endState !== End.NONE) return;
        const h = this.party[i];
        if (!h.active() || this.away.has(i) || acted.has(i)) continue;
        if (rangedOnly) {
          const t = i < this.actions.length ? this.actions[i].type : Act.AUTO;
          if (this.lanternOut_ || h.weapon == null || !h.weapon.ranged() || (t !== Act.ATTACK && t !== Act.AUTO)) continue;   // sin linterna no hay armas a distancia (p.80)
          if (h.weapon.size() === Weapon.Size.BOW && this.settings.trackArrows && h.arrows <= 0) continue;                   // sin flechas (p.20)
        }
        acted.add(i);
        let a = i < this.actions.length ? this.actions[i] : Action.auto();
        const wasAuto = a.type === Act.AUTO;
        if (wasAuto) {
          if (h.life <= 1 && h.cls !== HeroClass.BARBARIAN && !h.potionDrunk) { const p = h.firstItem(Item.Type.HEALING_POTION); if (p != null) this.drink(h, p); }
          a = this.autoAction(i);
        }
        this.perform(i, a);
        if (i < this.actions.length && !wasAuto) this.actions[i] = Action.auto();
        this.checkEnd();
      }
    },
    checkEnd() {
      if (this.cur == null) return;
      if (this.cur.dead() && this.cur.deadTrolls === 0) {
        if (this.queue.length) { const n = this.queue.shift(); this.logLine('Combate', '¡Se levanta ' + n.name + '!'); n.tile = this.cur.tile; n.fought = true; this.cur = n; return; }
        this.endState = End.KILLED;
      }
    },
    /** A4 (p.20, p.62): arco y honda en el primer turno; después, en pasillo, desde atrás. */
    rangedAllowed(idx) { return this.round_ <= 1 || (this.inCorridor() && !this.inFront(idx)); },
    canChop(idx) { const h = this.party[idx]; return h.weapon != null && !h.weapon.crushing() && !h.weapon.ranged() && this.inFront(idx); },
    chopper() { for (const i of this.activeIdx()) if (this.canChop(i)) return i; return -1; },
    inFront(idx) { if (!this.inCorridor()) return true; const act = this.activeIdx(); return act.indexOf(idx) >= 0 && act.indexOf(idx) < 2; },
    autoAction(i) {
      const h = this.party[i], e = this.cur;
      if (h.cls === HeroClass.CLERIC && h.healsLeft > 0) {
        let tgt = -1, low = 99;
        for (const j of this.activeIdx()) { const t = this.party[j]; if (t.life < low && t.life * 2 <= t.maxLife) { low = t.life; tgt = j; } }
        if (tgt >= 0) return new Action(Act.HEAL, null, tgt, -1);
      }
      if (this.lanternOut_ && Game.freeHandFor(h) && !h.shield && i === this.firstFreeHand()) return new Action(Act.LANTERN, null, -1, -1);
      if (e.deadTrolls > 0 && this.chopper() === i) return new Action(Act.CHOP, null, -1, -1);
      if (h.cls === HeroClass.BARBARIAN && !h.rageUsed && e.boss() && !e.def.has('SPELL_IMMUNE') && this.inFront(i)) return new Action(Act.RAGE, null, -1, -1);
      const s = this.bestSpell(h, e);
      if (s != null) return new Action(Act.SPELL, s, s === Spell.PROTECT ? this.lowestLife() : -1, -1);
      if (h.weapon != null && h.weapon.ranged() && !this.rangedAllowed(i)) { const k = Game.meleeWeaponIndex(h); if (k >= 0) return new Action(Act.SWAP, null, -1, k); }
      if (this.inCorridor() && !this.inFront(i) && (h.weapon == null || !h.weapon.ranged())) { const k = Game.rangedWeaponIndex(h); if (k >= 0) return new Action(Act.SWAP, null, -1, k); }
      return new Action(Act.ATTACK, null, -1, -1);
    },
    firstFreeHand() { for (const j of this.activeIdx()) { const x = this.party[j]; if (Game.freeHandFor(x) && !x.shield) return j; } const a = this.activeIdx(); return a.length === 0 ? -1 : a[0]; },
    lowestLife() { let b = -1; for (const j of this.activeIdx()) if (b < 0 || this.party[j].life < this.party[b].life) b = j; return b; },
    bestSpell(h, e) {
      if (e.def.has('SPELL_IMMUNE')) return null;
      const ok = !e.def.has('DRAGON'), pref = [];
      if (e.boss()) { if (!this.sleeper(e)) pref.push(Spell.SLEEP); pref.push(Spell.LIGHTNING_BOLT); if (ok) pref.push(Spell.FIREBALL); }
      else { if (ok) pref.push(Spell.FIREBALL); if (!this.sleeper(e) && e.count >= 2) pref.push(Spell.SLEEP); pref.push(Spell.LIGHTNING_BOLT); }
      for (const s of pref) if (this.canCast(h, s)) return s;
      let anyAlliesLow = false; for (const j of this.activeIdx()) if (!this.party[j].protect) anyAlliesLow = true;
      if (anyAlliesLow && this.canCast(h, Spell.PROTECT) && h.cls.castsSpells()) return Spell.PROTECT;
      return null;
    },
    /** ¿Puede el héroe lanzar este hechizo ahora? (preparado, pergamino, varita o bastón). */
    canCast(h, s) {
      if (!h.active()) return false;
      if (h.cls === HeroClass.ELF && (h.armor === Armor.HEAVY || h.hasShieldUp())) return false;   // p.16: armadura ligera y sin escudo embrazado
      if (this.handsBlockCasting(h) != null) return false;                                           // p.80: mano libre
      if (h.cls.castsSpells() && h.spells.getOrDefault(s, 0) > 0) return true;
      if (h.cls === HeroClass.CLERIC && s === Spell.BLESSING && h.blessingsLeft > 0) return true;
      if (h.cls === HeroClass.BARBARIAN) return false;
      if (s === Spell.SLEEP && h.cls.castsSpells() && h.firstItem(Item.Type.WAND_OF_SLEEP) != null) return true;
      if (s === Spell.FIREBALL && h.cls === HeroClass.WIZARD && h.firstItem(Item.Type.FIREBALL_STAFF) != null) return true;
      for (const i of h.items) if ((i.type === Item.Type.SCROLL && i.spell === s) || Game.bookHas(i, s)) return true;   // pergaminos y Libro de Skalitos (p.51)
      return false;
    },
    /** Arranca las páginas del libro: cada hechizo que le queda pasa a ser un pergamino, repartido entre el grupo (p.51). Fuera de combate. */
    tearBook(hero) { return this.wrap(false, false, false, this.heroLabel(hero) + ' arranca las páginas del Libro de Skalitos', g => g.tearBook(hero), ['tear', hero], () => this.tearBookImpl(hero)); },
    tearBookImpl(hero) {
      if (this._phase === Phase.COMBAT || this._phase === Phase.GAME_OVER || hero < 0 || hero >= this.party.length) return false;
      const h = this.party[hero], book = h.firstItem(Item.Type.BOOK_OF_SKALITOS);
      if (!h.alive() || book == null) return false;
      const left = Game.bookSpells(book); FAD.removeVal(h.items, book);
      this.logLine('Recompensa', h.name + ' arranca las páginas del Libro de Skalitos: ' + left.length + ' pergamino(s) para el grupo (p.51).');
      for (const s of left) this.assignLoot(new Item(Item.Type.SCROLL, 'Pergamino: ' + Game.spellName(s), 100, 1, s));
      return true;
    },
    consume(h, s) {
      if (h.cls.castsSpells() && h.spells.getOrDefault(s, 0) > 0) { h.spells.set(s, h.spells.get(s) - 1); return; }
      if (h.cls === HeroClass.CLERIC && s === Spell.BLESSING && h.blessingsLeft > 0) { h.blessingsLeft--; return; }
      const w = s === Spell.SLEEP ? h.firstItem(Item.Type.WAND_OF_SLEEP) : null;
      if (w != null && h.cls.castsSpells()) { if (--w.uses <= 0) FAD.removeVal(h.items, w); return; }
      const st = s === Spell.FIREBALL ? h.firstItem(Item.Type.FIREBALL_STAFF) : null;
      if (st != null && h.cls === HeroClass.WIZARD) { if (--st.uses <= 0) FAD.removeVal(h.items, st); return; }
      for (const i of h.items) if (i.type === Item.Type.SCROLL && i.spell === s) { FAD.removeVal(h.items, i); return; }
      // Los pergaminos sueltos se gastan antes que el libro: el libro sin usar conserva su precio de venta (p.51).
      for (const i of h.items) if (Game.bookHas(i, s)) { i.uses &= ~(1 << s.ordinal); i.value = 0; if (i.uses === 0) { FAD.removeVal(h.items, i); this.logLine('Recompensa', 'El Libro de Skalitos queda sin hechizos.'); } return; }
    },
    castSpell(idx, s, target) {
      const h = this.party[idx], e = this.cur;
      if (!this.canCast(h, s)) { this.logLine('Combate', h.name + ' no puede lanzar ' + Game.spellName(s) + '.'); return; }
      this.cue(Cue.Kind.SPELL, h.name + ' lanza ' + Game.spellName(s) + '!', e == null ? '' : 'contra ' + e.name, idx); this.tagFx('spell_' + s.name.toLowerCase());
      this.consume(h, s);
      this.logLine('Hechizo', h.name + ' lanza ' + Game.spellName(s) + '.');
      switch (s) {
        case Spell.PROTECT: { const t = this.party[target >= 0 ? target : idx]; t.protect = true; this.logLine('Hechizo', t.name + ' tiene +1 a la Defensa durante la batalla.'); break; }
        case Spell.ESCAPE: this.separated.add(idx); this.logLine('Hechizo', h.name + ' desaparece y reaparece en la primera sala de la mazmorra: queda separado del grupo hasta que el grupo pase por la entrada (p.60, p.56).'); break;
        case Spell.BLESSING: { const t = this.party[target >= 0 ? target : idx]; t.cursed = false; t.petrified = false; this.logLine('Hechizo', t.name + ' queda libre de maldiciones y piedra.'); break; }
        default: {
          if (e.def.has('SPELL_IMMUNE')) { this.logLine('Hechizo', e.name + ' es inmune a los hechizos.'); return; }
          const mod = this.spellMod(h, e, s);
          const r = this.res.save('Hechizo ' + Game.spellName(s) + ' (' + h.name + ')', mod, 0);
          const hit = r.roll.natural() !== 1 && (r.roll.natural() === 6 || r.total >= e.level);
          if (s === Spell.FIREBALL) {
            if (e.def.has('DRAGON')) { this.logLine('Hechizo', 'El fuego no afecta al dragón.'); return; }
            if (e.webs) { e.webs = false; this.logLine('Hechizo', '¡Las telarañas arden! Ya se puede retirar.'); }
            if (e.boss()) { if (hit) this.woundBoss(1, h); else this.logLine('Hechizo', 'Falla (' + r.total + ' vs ' + e.level + ').'); }
            else { const k = Math.max(1, r.total - e.level); this.logLine('Hechizo', 'Bola de fuego: ' + r.total + ' − ' + e.level + ' → mata ' + Math.min(k, e.count) + ' (siempre al menos una, p.59).'); this.killMinions(k, true); }
          } else if (s === Spell.LIGHTNING_BOLT) {
            if (!hit) { this.logLine('Hechizo', 'El rayo falla (' + r.total + ' vs ' + e.level + ').'); return; }
            if (e.boss()) this.woundBoss(2, h); else this.killMinions(1, true);
          } else if (s === Spell.SLEEP) {
            if (this.sleeper(e)) { this.logLine('Hechizo', 'Sueño no afecta a no-muertos ni dragones.'); return; }
            if (!hit) { this.logLine('Hechizo', 'El hechizo falla (' + r.total + ' vs ' + e.level + ').'); return; }
            if (e.boss()) { e.life = 0; this.logLine('Hechizo', e.name + ' cae dormido (cuenta como vencido).'); }
            else { const k = this.d6('Sueño: d6') + (h.cls.castsSpells() ? h.level : 0); this.logLine('Hechizo', 'Duermen ' + Math.min(k, e.count) + ' criaturas.'); this.killMinions(k, true); }
          }
        }
      }
    },
    perform(i, a) {
      const h = this.party[i], e = this.cur;
      switch (a.type) {
        case Act.ATTACK: case Act.AUTO: { const w = h.weapon; this.cue(Cue.Kind.ATTACK, h.name + (w != null && w.ranged() ? ' dispara a ' : ' ataca a ') + e.name + '!', w == null ? '' : 'con ' + w.name(), i); if (w != null && w.ranged()) this.tagFx('ranged'); break; }
        case Act.RAGE: this.cue(Cue.Kind.RAGE, h.name + ' entra en furia contra ' + e.name + '!', 'Hasta 3 dados, se queda el mejor', i); break;
        case Act.HEAL: this.cue(Cue.Kind.HEAL, h.name + (a.target < 0 ? ' cura al aliado más herido!' : a.target !== i && a.target < this.party.length ? ' cura a ' + this.party[a.target].name + '!' : ' se cura a sí mismo!'), 'Ese turno no ataca', i); break;
        default: break;
      }
      switch (a.type) {
        case Act.ATTACK: case Act.POTION: if (a.type === Act.POTION) { const p = h.firstItem(Item.Type.HEALING_POTION); if (p != null && h.cls !== HeroClass.BARBARIAN) this.drink(h, p); } this.melee(i, false); break;
        case Act.RAGE: if (h.cls === HeroClass.BARBARIAN && !h.rageUsed) this.melee(i, true); else this.melee(i, false); break;
        case Act.SPELL: this.castSpell(i, a.spell, a.target); break;
        case Act.HEAL: if (!this.clericHealInternal(i, a.target)) this.melee(i, false); break;
        case Act.CHOP:
          if (this.canChop(i)) { this.logLine('Combate', h.name + ' despedaza a los trolls caídos con un arma cortante: no volverán (p.44, FAQ p.84).'); e.deadTrolls = 0; }
          else { this.logLine('Combate', h.name + ' no puede despedazar trolls: hace falta un arma cortante cuerpo a cuerpo y estar adelante (FAQ p.84). Ataca.'); this.melee(i, false); }
          break;
        case Act.LANTERN: if (this.lanternOut_) { this.lanternOut_ = false; this.lanternBearer_ = i; this.logLine('Luz', h.name + ' recoge la linterna y pierde su ataque (FAQ p.85).'); } else this.melee(i, false); break;
        case Act.ENTITY: if (!this.useEntityInCombat(i)) this.melee(i, false); break;
        // p.80 punto 2 (y p.16 para el elfo): colgar o embrazar el escudo en combate cuesta el ataque del turno.
        case Act.SHIELD:
          if (h.shield) { h.shieldOnBack = !h.shieldOnBack; this.logLine('Combate', h.name + (h.shieldOnBack ? ' se cuelga el escudo a la espalda y pierde su ataque: tiene una mano libre, pero el escudo no protege (p.80).' : ' embraza el escudo que llevaba a la espalda y pierde su ataque (p.80).')); }
          else this.melee(i, false);
          break;
        case Act.FREE: if (this.prisonerChainedHere()) this.breakChain(h); else this.melee(i, false); break;
        case Act.LOOT: if (!this.lootFallenImpl(i, a.target)) this.melee(i, false); break;
        case Act.SWAP: { const k = a.weapon; if (k >= 0 && k < h.weapons.length) { h.weapon = h.weapons[k]; this.logLine('Combate', h.name + ' cambia a ' + h.weapon.name() + ' (gasta su turno).'); } break; }
        case Act.AUTO: this.melee(i, false); break;
      }
    },
    melee(i, rage) {
      const h = this.party[i], e = this.cur; let w = h.weapon;
      let ranged = w != null && w.ranged();
      if (ranged && !this.rangedAllowed(i)) {
        const k = Game.meleeWeaponIndex(h);
        if (k >= 0) { h.weapon = h.weapons[k]; this.logLine('Combate', h.name + ' guarda ' + w.name() + ' y empuña ' + h.weapon.name() + ': pierde el turno (p.20, p.62).'); return; }
        w = null; ranged = false;
        this.logLine('Combate', h.name + ' no tiene arma cuerpo a cuerpo: pelea desarmado a -2 (p.63).');
      }
      if (!ranged && !this.inFront(i)) { this.logLine('Combate', h.name + ' no alcanza al enemigo desde atrás (pasillo, p.62).'); return; }
      if (ranged && this.lanternOut_) { this.logLine('Combate', h.name + ': sin luz no se pueden usar armas a distancia.'); return; }
      if (ranged && e.def.has('NO_RANGED')) { this.logLine('Combate', h.name + ': los proyectiles no dañan a ' + e.name + '.'); return; }
      if (ranged && w.size() === Weapon.Size.BOW && this.settings.trackArrows) {
        // p.20 (regla opcional): cada disparo gasta una flecha, que se pierde. Sin flechas el arco no sirve.
        if (h.arrows <= 0) {
          const k = Game.meleeWeaponIndex(h);
          if (k >= 0) { h.weapon = h.weapons[k]; this.logLine('Combate', h.name + ' no tiene flechas: guarda el arco y empuña ' + h.weapon.name() + ' (pierde el turno, p.20).'); }
          else this.logLine('Combate', h.name + ' no tiene flechas ni arma cuerpo a cuerpo (p.20).');
          return;
        }
        h.arrows--;
      }
      const arrow = h.firstItem(Item.Type.ARROW_OF_SLAYING);
      if (arrow != null && w != null && w.size() === Weapon.Size.BOW && e.boss() && e.def.id === arrow.target) { FAD.removeVal(h.items, arrow); this.logLine('Combate', h.name + ' dispara la Flecha de matar: ¡3 heridas automáticas!'); this.woundBoss(3, h); return; }
      if (w != null && !w.crushing() && Game.poisonWorksOn(e) && !this.poisonedThisFight.has(i)) { const p = h.firstItem(Item.Type.BLADE_POISON); if (p != null) { FAD.removeVal(h.items, p); this.poisonedThisFight.add(i); this.logLine('Combate', h.name + ' envenena su ' + w.name() + ': +1 al Ataque en este combate (p.40).'); } }
      const atkMods = this.attackBreakdown(h, e, this.round_, w), mod = Game.sum(atkMods);
      const why = ' [' + Game.describe(atkMods) + ']';
      const best = rage ? 3 : (w != null && w.enchantedTwoDice() ? 2 : 1);
      const mayLuck = h.cls === HeroClass.HALFLING && h.luckUse === Hero.LuckUse.ATTACK_AND_DEFENSE;
      if (e.def.isMinionLike()) {
        let r = this.res.attackMinions(mod, e.level, e.count, best);
        if (r.killed === 0 && mayLuck && h.luck > 0) { h.luck--; this.logLine('Suerte', h.name + ' gasta un punto de Suerte y repite el Ataque (quedan ' + h.luck + ', p.18).'); r = this.res.attackMinions(mod, e.level, e.count, best); }
        this.logLine('Ataque', h.name + (rage ? ' (Ataque de Ira: 3 dados, el mejor, p.15)' : '') + ': ' + r.roll.total + (mod >= 0 ? '+' : '') + mod + ' = ' + r.total + ' vs nivel ' + e.level + ' → ' + r.killed + ' muerto(s).' + why);
        if (r.killed > 0) this.killMinions(r.killed, false);
      } else {
        let r = this.res.attackBoss(mod, e.level, best);
        if (!r.hit && mayLuck && h.luck > 0) { h.luck--; this.logLine('Suerte', h.name + ' gasta un punto de Suerte y repite el Ataque (quedan ' + h.luck + ', p.18).'); r = this.res.attackBoss(mod, e.level, best); }
        this.logLine('Ataque', h.name + (rage ? ' (Ataque de Ira: 3 dados, el mejor; 2 heridas a un jefe, p.15)' : '') + ': ' + r.roll.total + (mod >= 0 ? '+' : '') + mod + ' = ' + r.total + ' vs nivel ' + e.level + (r.hit ? ' → ¡impacta!' : ' → falla.') + why);
        if (r.hit) this.woundBoss(rage ? 2 : 1, h);
      }
      if (rage) h.rageUsed = true;
    },
    killMinions(k, bySpell) {
      const e = this.cur; k = Math.min(k, e.count); if (k <= 0) return;
      e.count -= k; this.stats.monstersSlain += k;
      if (e.def.has('REGEN') && !bySpell && e.def.has('TROLL')) e.deadTrolls += k;
      if (e.count <= 0) return;
      if (bySpell && e.def.has('SPELL_MORALE')) {
        const m = e.count * 2 < e.initial ? -1 : 0;
        if (this.terrorFails(e)) return;
        this.cue(Cue.Kind.MORALE, 'Prueba de moral', this.cur == null ? '' : this.cur.name, -1); const mr = this.res.morale(m);
        this.logLine('Moral', 'Los orcos temen la magia: moral ' + mr.total + (mr.flees ? ' → ¡huyen!' : ' → resisten.'));
        if (mr.flees) this.endState = End.FLED;
        return;
      }
      if (!e.moraleTested && !e.noMorale && Resolver.lostMoreThanHalf(e.initial, e.initial - e.count)) {
        e.moraleTested = true;
        if (this.terrorFails(e)) return;
        this.cue(Cue.Kind.MORALE, 'Prueba de moral', this.cur == null ? '' : this.cur.name, -1); const mr = this.res.morale(e.def.moraleMod);
        this.logLine('Moral', 'El grupo perdió más de la mitad: moral ' + mr.total + (mr.flees ? ' → ¡HUYEN!' : ' → siguen peleando.'));
        if (mr.flees) this.endState = End.FLED;
      }
    },
    terrorFails(e) {
      if (e.noMorale || e.isFinal || e.def.has('NO_MORALE')) return false;
      for (const i of this.activeIdx()) if (this.party[i].terror) { this.logLine('Moral', this.party[i].name + ' pronuncia el secreto terrorífico: ' + e.name + ' falla la moral y huye (p.72).'); this.endState = End.FLED; return true; }
      return false;
    },
    woundBoss(n, by) {
      const e = this.cur; e.life -= n;
      if (by != null && this.party.indexOf(by) >= 0) e.woundedBy.add(this.party.indexOf(by));
      this.logLine('Herida', e.name + ' recibe ' + n + ' herida(s): ' + Math.max(0, e.life) + '/' + e.maxLife + ' vidas.');
      if (e.life <= 0) return;
      if (!e.levelDropped && Resolver.lostMoreThanHalf(e.maxLife, e.maxLife - e.life)) {
        e.levelDropped = true; e.level = Math.max(1, e.level - 1);
        this.logLine('Moral', e.name + ' pierde más de la mitad de su vida: baja a nivel ' + e.level + '.');
        if (!e.noMorale && !e.def.has('NO_MORALE') && !this.terrorFails(e)) {
          this.cue(Cue.Kind.MORALE, 'Prueba de moral', this.cur == null ? '' : this.cur.name, -1); const mr = this.res.morale(e.def.moraleMod);
          this.logLine('Moral', 'Moral ' + mr.total + (mr.flees ? ' → ¡HUYE!' : ' → sigue peleando.'));
          if (mr.flees) this.endState = End.FLED;
        }
      }
    },
    drink(h, potion) {
      if (h.potionDrunk) { this.logLine('Curación', h.name + ' ya bebió una poción en esta aventura: no puede beber otra (p.22).'); return; }
      this.cue(Cue.Kind.POTION, h.name + ' bebe una poción!', 'Recupera toda la vida (acción libre)', this.party.indexOf(h));
      FAD.removeVal(h.items, potion); const b = h.life; h.life = h.maxLife; h.lame = false; h.potionDrunk = true;
      this.logLine('Curación', h.name + ' bebe una poción: ' + b + ' → ' + h.life + ' vidas (acción libre).');
    },
    clericHealInternal(ci, ti) {
      const c = this.party[ci];
      if (c.cls !== HeroClass.CLERIC || c.healsLeft <= 0) { this.logLine('Combate', c.name + ' no puede curar (sin curaciones). Ataca en su lugar.'); return false; }
      if (ti < 0) { let low = 2; for (const j of this.activeIdx()) { const x = this.party[j]; const f = x.life / Math.max(1, x.maxLife); if (x.life < x.maxLife && f < low) { low = f; ti = j; } } }
      if (ti < 0 || ti >= this.party.length || !this.party[ti].alive()) { this.logLine('Combate', 'Nadie necesita curación; ' + c.name + ' ataca y no gasta su curación.'); return false; }
      if (this.party[ti].life >= this.party[ti].maxLife) { this.logLine('Combate', this.party[ti].name + ' ya tiene la vida completa; ' + c.name + ' ataca y no gasta su curación.'); return false; }
      const t = this.party[ti];
      c.healsLeft--;
      const r = this.dice.d6('Curación del clérigo');
      const amt = r.total + c.level + (c.firstItem(Item.Type.HOLY_SYMBOL) != null ? 2 : 0);
      this.logLine('Curación', c.name + ' cura a ' + t.name + ' con ' + amt + '.');
      this.heal(t, amt); return true;
    },
    // ---- fase de monstruos
    monsterPhase() {
      const e = this.cur;
      if (e.def.has('TROLL') && e.deadTrolls > 0) {
        let back = 0;
        for (let k = 0; k < e.deadTrolls; k++) if (this.d6('Regeneración del troll (5-6)') >= 5) back++;
        e.deadTrolls = 0;
        if (back > 0) { e.count += back; this.logLine('Combate', back + ' troll(s) se regeneran y vuelven a la lucha.'); }
        if (e.count <= 0) { this.endState = End.KILLED; return; }
      }
      if (e.dead()) { this.checkEnd(); return; }
      let breath = false;
      if (e.def.has('BREATH') || e.def.has('FIRE_BREATH')) breath = this.d6(e.name + ': ¿aliento? (1-2)') <= 2;
      if (breath) {
        const dragon = e.def.has('DRAGON');
        this.logLine('Combate', '¡' + e.name + ' exhala fuego sobre todos!');
        for (const j of this.activeIdx()) {
          const h = this.party[j];
          const s = this.res.save('Aliento (' + h.name + ')', dragon ? idiv(h.level, 2) : 0, dragon ? 6 : 4);
          if (!s.success) {
            this.damage(h, 1, 'el aliento');
            // p.51: el libro, viejo y frágil, se destruye si quien lo lleva muere por el aliento del dragón.
            const book = dragon && !h.alive() ? h.firstItem(Item.Type.BOOK_OF_SKALITOS) : null;
            if (book != null) { FAD.removeVal(h.items, book); this.logLine('Combate', 'El Libro de Skalitos arde con ' + h.name + ' (p.51).'); }
          } else this.logLine('Combate', h.name + ' resiste el aliento.');
        }
        return;
      }
      const n = e.def.isMinionLike() ? e.count : e.attacks;
      this.cue(Cue.Kind.MONSTER, e.def.isMinionLike() ? '¡Atacan los ' + e.name + '!' : '¡' + e.name + ' ataca!', n + (n === 1 ? ' ataque' : ' ataques') + ' contra el grupo', -1);
      for (const t of this.assignTargets(n, false, e.wandering && this.round_ === 1)) {
        if (this.cur == null || !this.party[t].active()) continue;
        this.monsterAttack(t, e, !(this.noShieldFirst && this.round_ === 1), e.def.damage);
        if (this.checkDefeat()) return;
      }
    },
    /** Reparto de ataques enemigos (p.49-50, 54). */
    assignTargets(n, lowLifeFirst, fromRear) {
      const act = this.activeIdx(), out = [];
      if (act.length === 0 || n <= 0) return out;
      const e = this.cur;
      if (this.inCorridor()) {
        const pool = fromRear ? act.slice(Math.max(0, act.length - 2)) : act.slice(0, Math.min(2, act.length));
        const m = e.def.isMinionLike() ? Math.min(n, 2) : n;
        let bag = pool.slice();
        for (let k = 0; k < m; k++) { if (bag.length === 0) bag = pool.slice(); out.push(bag.splice(this.dice.pick(Math.min(bag.length, 6)), 1)[0]); }
        return out;
      }
      if (n <= act.length) {
        const bag = act.slice();
        if (lowLifeFirst) {
          for (let k = bag.length - 1; k > 0; k--) { const j = this.dice.pick(Math.min(k + 1, 6)); const jj = Math.min(j, k); const t = bag[k]; bag[k] = bag[jj]; bag[jj] = t; }
          const P = this.party;
          bag.sort((a, b) => (-(P[a].maxLife - P[a].life)) - (-(P[b].maxLife - P[b].life)) || ((this.hates(e, P[a]) ? 0 : 1) - (this.hates(e, P[b]) ? 0 : 1)));
          return bag.slice(0, n);
        }
        for (let k = 0; k < n; k++) out.push(bag.splice(this.dice.pick(Math.min(bag.length, 6)), 1)[0]);
        return out;
      }
      out.push(...act);
      if (fromRear) {
        // p.69 (errantes en una sala): todos reciben un ataque; los adicionales van primero a las clases odiadas y luego a quien
        // tiene menos Vida, con empates al azar. Se mezcla con los dados del motor y se ordena de forma estable por prioridad;
        // si sobran ataques, se vuelve a recorrer la misma prioridad.
        const prio = act.slice(), P = this.party;
        for (let k = prio.length - 1; k > 0; k--) { const j = this.dice.pick(Math.min(k + 1, 6)), jj = Math.min(j, k), t = prio[k]; prio[k] = prio[jj]; prio[jj] = t; }
        prio.sort((a, b) => ((this.hates(e, P[a]) ? 0 : 1) - (this.hates(e, P[b]) ? 0 : 1)) || (P[a].life - P[b].life));
        for (let k = 0; k < n - act.length; k++) out.push(prio[k % prio.length]);
        return out;
      }
      const hated = act.filter(j => this.hates(e, this.party[j]));
      for (let k = 0; k < n - act.length; k++) {
        if (hated.length) out.push(hated[this.dice.pick(Math.min(hated.length, 6))]);
        else out.push(act[this.dice.pick(Math.min(act.length, 6))]);
      }
      return out;
    },
    hates(e, h) {
      return (e.def.has('HATED_BY_DWARF') && h.cls === HeroClass.DWARF) || (e.def.has('HATED_BY_ELF') && h.cls === HeroClass.ELF)
        || (e.def.has('UNDEAD') && h.cls === HeroClass.CLERIC) || (e.def.has('HATES_HALFLING') && h.cls === HeroClass.HALFLING);
    },
    monsterAttack(ti, e, shieldCounts, dmg, bonus = 0) {
      const h = this.party[ti];
      if (!h.active() || this.away.has(ti)) return;
      if (h.life <= dmg) {
        const ring = h.firstItem(Item.Type.RING_OF_TELEPORT);
        if (ring != null) { FAD.removeVal(h.items, ring); h.items.push(new Item(Item.Type.SPENT_RING, 'Anillo dorado', this.d6('Anillo gastado (d6+1 gp)') + 1, 0, null)); this.away.add(ti); this.logLine('Defensa', h.name + ' usa el Anillo de Teletransporte y sale de la sala.'); return; }
        if (this.canCast(h, Spell.ESCAPE) && h.cls.castsSpells()) { this.consume(h, Spell.ESCAPE); this.separated.add(ti); this.logLine('Defensa', h.name + ' lanza Escapada en lugar de defenderse y reaparece en la primera sala (p.59-60).'); return; }
      }
      this.cue(Cue.Kind.DEFENSE, h.name + ' se defiende!', 'contra ' + e.name, ti, true);
      if (this.isCarrier(ti)) { this.logLine('Defensa', h.name + ' carga un cuerpo: no puede defenderse y recibe el golpe (p.56).'); }
      else {
        const defMods = this.defenseBreakdown(h, e, shieldCounts).slice();
        if (bonus !== 0) defMods.push({ label: 'retirada ordenada (p.66)', value: bonus });
        if (e.def.has('CHARGE_MINUS1') && !e.chargeUsed) { defMods.push({ label: 'carga de ' + e.name, value: -1 }); e.chargeUsed = true; }
        const mod = Game.sum(defMods), why = ' [' + Game.describe(defMods) + ']';
        let d = this.res.defense(mod, e.level);
        if (!d.success && h.cls === HeroClass.HALFLING && h.luck > 0 && h.luckUse !== Hero.LuckUse.NEVER) { h.luck--; this.logLine('Suerte', h.name + ' gasta un punto de Suerte y repite la Defensa (quedan ' + h.luck + ', p.18).'); d = this.res.defense(mod, e.level); }
        if (d.success) { this.logLine('Defensa', h.name + ' resiste (' + d.total + ' vs nivel ' + e.level + ': hay que superarlo, p.63).' + why); return; }
        this.logLine('Defensa', h.name + ' falla (' + d.total + ' vs nivel ' + e.level + ').' + why);
      }
      if (e.def.has('IRON_EATER')) { this.ironEat(h); return; }
      this.damage(h, dmg, e.name);
      if (!h.alive()) return;
      if (e.def.has('INFECT') && this.d6('Herida infectada (1)') === 1) this.damage(h, 1, 'una herida infectada');
      const pl = e.def.has('POISON2') ? 2 : e.def.has('POISON3') || e.def.has('POISON3_HALFLING') ? 3 : 0;
      if (pl > 0 && h.alive()) {
        const s = this.res.save('Salvación vs veneno (' + h.name + ')', e.def.has('POISON3_HALFLING') && h.cls === HeroClass.HALFLING ? h.level : 0, pl);
        if (!s.success) this.damage(h, 1, 'el veneno');
      }
      if (e.chaos === Chaos.ENERGY_DRAIN && h.alive()) {
        const s = this.res.save('Drenaje de energía (' + h.name + ')', 0, 4);
        if (!s.success && h.level > 1) { h.level--; h.maxLife--; h.life = Math.min(h.life, h.maxLife); this.logLine('Daño', h.name + ' pierde un nivel (ahora ' + h.level + ').'); }
      }
    },
    ironEat(h) {
      if (h.armor !== Armor.NONE) { this.logLine('Daño', 'La plaga del hierro se come la armadura de ' + h.name + '.'); h.armor = Armor.NONE; }
      else if (h.shield) { this.logLine('Daño', 'Se come el escudo de ' + h.name + '.'); h.shield = false; }
      else if (h.weapon != null) { this.logLine('Daño', 'Se come el arma principal de ' + h.name + '.'); h.weapons.splice(FAD.indexOfEq(h.weapons, h.weapon), 1); h.weapon = h.weapons.length === 0 ? null : h.weapons[0]; }
      else { const g = this.dice.nd6('3d6 gp', 3).total; const lost = this.loseGold(g); this.logLine('Daño', 'Se come ' + lost + ' gp.'); }
    },
    // ---- fin del combate
    combatOver() {
      const e = this.cur, killed = this.endState === End.KILLED;
      this.cue(Cue.Kind.VICTORY, killed ? '¡Victoria!' : '¡Huyen!', killed ? e.name + ' derrotado' : e.name + ' huye despavorido', -1);
      this.logLine('Combate', killed ? '¡Victoria! ' + e.name + ' ha sido derrotado.' : e.name + ' huye despavorido.');
      this.tileEnc.delete(e.tile);
      if (killed) this.markAt(e.tile, MapToken.Kind.DEFEATED, e.name, e.initial, e.level);
      this.endCombatCleanup();
      for (const h of this.party) if (killed && (e.def.has('UNDEAD') || e.def.has('DEMON')) && h.blessedTemple) h.blessedTemple = false;
      if (this.weaknessTarget != null && this.weaknessTarget === e.def.id) { this.weaknessTarget = null; this.logLine('Secreto', 'La debilidad de ' + e.name + ' ya se usó (p.71).'); }
      if (!e.clone && !e.wandering) {
        if (e.def.has('STATUE') && killed) { const g = this.dice.nd6('3d6', 3).total * 10; this.addGold(g); this.logLine('Tesoro', 'Dentro de la estatua: +' + g + ' gp.'); }
        else {
          const before = this.wealth();
          if (e.loot != null) this.giveLoot(e.loot); else this.giveLoot(this.rollLoot(e.treasureMod, e.treasureRolls, e.isFinal ? 3 : 1, Game.noMagicKind(e)));
          if (e.isFinal && this.wealth() - before < 100) { const add = 100 - (this.wealth() - before); this.addGold(add); this.logLine('Tesoro', 'Botín mínimo del Jefe Final: +' + add + ' gp (hasta 100, p.55).'); }
        }
        if (e.bribePaid > 0) { this.addGold(e.bribePaid); this.logLine('Tesoro', 'Se recuperan los ' + e.bribePaid + ' gp del soborno (p.54).'); e.bribePaid = 0; }
      }
      if (killed && e.boss() && e.woundedBy.size === 1) { const only = this.party[[...e.woundedBy][0]]; if (only.cursed) { only.cursed = false; this.logLine('Sala', only.name + ' venció solo al jefe: la maldición se rompe (p.39).'); } }
      // p.73: sin guardias, romper la cadena ya no tiene oposición; el grupo libera al prisionero al terminar el combate.
      if (this.prisoner === 2 && this.prisonerTile === e.tile) { this.prisoner = 3; this.logLine('Secreto', 'Sin guardias, el grupo rompe la cadena y libera al prisionero: hay que sacarlo con vida de la mazmorra para cobrar el premio (p.73).'); }
      if (e.def.isBossLike() && !e.def.has('NO_COMBAT') && !e.tallied) {
        e.tallied = true; this.stats.bossesDefeated++;
        for (const h of this.party) if (h.alive() && h.recipeKnown && !h.recipeReady && h.recipeBosses < 2) h.recipeBosses++;
        this.led('Jefe', e.name + ' vencido: cuenta en «Monstruos derrotados» (jefes: ' + this.stats.bossesDefeated + ') y da una tirada de XP.', 'p.47, p.57, p.91');
        this.xpAuto(0, e.name + ' vencido');
        if (e.isFinal && e.def.has('DRAGON')) this.xpAuto(0, 'Dragón: segunda tirada de XP');
        if (e.questTarget && (killed || this.quest_ === Quest.ALIVE)) { this.questHave = true; this.logLine('Quest', 'El objetivo de la quest está cumplido; vuelve con la sala del encargo.'); }
        if (this.quest_ === Quest.ITEM && this.d6('¿Lleva el objeto de la quest? (1)') === 1) { this.questHave = true; this.logLine('Quest', '¡El jefe llevaba el objeto de la quest!'); }
        if (e.chaos !== Chaos.NONE || e.def.has('CHAOS_POWERS')) { for (const h of this.party) h.evilEye = false; if (this.d6('Pista del Señor del Caos (5-6)') >= 5) this.addClue(); }
      } else if (!e.def.isBossLike()) this.tallyMinions(e);
      if (e.isFinal) { this.finalBossDefeated_ = true; this.logLine('Aventura', '¡El Jefe Final ha caído! Sal de la mazmorra con vida para ganar.'); }
      this.finishEnc();
    },
    finishEnc() {
      if (this.checkDefeat()) return;
      this._phase = Phase.EXPLORE; this.cur = null;
      this.drainXp(() => { const a = this.afterEnc; this.afterEnc = null; if (a != null) a(); else this.resume(); });
    },

    // ---------------------------------------------------------------- ACCIONES AUXILIARES PARA LA INTERFAZ
    setAction(hero, a) {
      const ser = a == null ? ['act', hero, 'NULL', '', -1, -1] : ['act', hero, a.type.name, a.spell == null ? '' : a.spell.name, a.target, a.weapon];
      return this.wrap(false, false, false, 'Acción de ' + this.heroLabel(hero) + ': ' + (a == null ? 'automática' : a.type.name), g => g.setAction(hero, a), ser, () => {
        if (this._phase !== Phase.COMBAT || hero < 0 || hero >= this.party.length) return;
        this.actions[hero] = a == null ? Action.auto() : a;
      });
    },
    usePotion(hero) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' usa una poción', g => g.usePotion(hero), ['pot', hero], () => {
        const h = this.party[hero], p = h.firstItem(Item.Type.HEALING_POTION);
        if (p == null || h.cls === HeroClass.BARBARIAN || !h.alive() || h.life >= h.maxLife || h.potionDrunk) return false;
        this.drink(h, p); return true;
      });
    },
    useBandage(hero, target) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' venda a ' + this.heroLabel(target), g => g.useBandage(hero, target), ['band', hero, target], () => {
        if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP) return false;
        const h = this.party[hero], b = h.firstItem(Item.Type.BANDAGE), t = this.party[target];
        if (b == null || !t.alive() || t.life >= t.maxLife || t.bandaged) return false;
        FAD.removeVal(h.items, b); this.heal(t, 1); t.bandaged = true; this.logLine('Curación', h.name + ' venda a ' + t.name + ' (una vez por aventura, p.20).'); return true;
      });
    },
    useHealing(cleric, target) {
      return this.wrap(false, false, false, this.heroLabel(cleric) + ' cura a ' + this.heroLabel(target), g => g.useHealing(cleric, target), ['heal', cleric, target], () => {
        if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP) return false;
        const c = this.party[cleric], t = this.party[target];
        if (c.cls !== HeroClass.CLERIC || !c.active() || c.healsLeft <= 0 || !t.alive() || t.life >= t.maxLife) return false;
        return this.clericHealInternal(cleric, target);
      });
    },
    useBlessing(caster, target) {
      return this.wrap(false, false, false, this.heroLabel(caster) + ' bendice a ' + this.heroLabel(target), g => g.useBlessing(caster, target), ['bless', caster, target], () => {
        if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP) return false;
        const c = this.party[caster], t = this.party[target];
        if (!t.alive() || !(t.cursed || t.petrified) || !this.canCast(c, Spell.BLESSING)) return false;
        this.consume(c, Spell.BLESSING); t.cursed = false; t.petrified = false;
        this.logLine('Hechizo', c.name + ' bendice a ' + t.name + ': libre de maldición/piedra.'); return true;
      });
    },
    giveItem(from, itemIdx, to) {
      return this.wrap(false, false, false, this.heroLabel(from) + ' entrega un objeto a ' + this.heroLabel(to), g => g.giveItem(from, itemIdx, to), ['give', from, itemIdx, to], () => {
        const P = this.party;
        if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP || from === to || from < 0 || to < 0 || from >= P.length || to >= P.length) return false;
        const a = P[from], b = P[to];
        if (itemIdx < 0 || itemIdx >= a.items.length || !b.alive() || !this.canTakeFrom(a, from)) return false;
        const it = a.items.splice(itemIdx, 1)[0]; b.items.push(it);
        this.logLine('Equipo', a.name + ' entrega ' + it.name + ' a ' + b.name + '.'); return true;
      });
    },
    giveWeapon(from, weaponIdx, to) {
      return this.wrap(false, false, false, this.heroLabel(from) + ' entrega un arma a ' + this.heroLabel(to), g => g.giveWeapon(from, weaponIdx, to), ['gw', from, weaponIdx, to], () => {
        const P = this.party;
        if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP || from === to || from < 0 || to < 0 || from >= P.length || to >= P.length) return false;
        const a = P[from], b = P[to];
        if (weaponIdx < 0 || weaponIdx >= a.weapons.length || !b.alive() || !this.canTakeFrom(a, from)) return false;
        const w = a.weapons[weaponIdx];
        if (!Game.canWield(b.cls, w) || b.weapons.reduce((s, x) => s + x.slots(), 0) + w.slots() > 3) return false;   // FAQ p.83
        if (a.alive() && a.weapons.length === 1) return false;
        a.weapons.splice(weaponIdx, 1); if (a.weapon === w) a.weapon = a.weapons.length === 0 ? null : a.weapons[0];
        b.weapons.push(w); this.logLine('Equipo', a.name + ' entrega ' + w.name() + ' a ' + b.name + '.'); return true;
      });
    },
    giveGold(from, amount, to) {
      return this.wrap(false, false, false, this.heroLabel(from) + ' pasa oro a ' + this.heroLabel(to), g => g.giveGold(from, amount, to), ['gg', from, amount, to], () => {
        const P = this.party;
        if (this._phase === Phase.COMBAT || from === to || from < 0 || to < 0 || from >= P.length || to >= P.length || amount <= 0) return false;
        const a = P[from], b = P[to];
        if (!b.alive() || a.gold < amount || !this.canTakeFrom(a, from)) return false;
        a.gold -= amount; b.gold += amount;
        this.logLine('Equipo', a.name + ' pasa ' + amount + ' po a ' + b.name + (b.overloaded() ? ' (queda sobrecargado: -1 a la Defensa, p.68)' : '') + '.'); return true;
      });
    },
    setShieldOnBack(hero, back) {
      return this.wrap(false, false, false, this.heroLabel(hero) + (back ? ' cuelga el escudo' : ' embraza el escudo'), g => g.setShieldOnBack(hero, back), ['sback', hero, back ? 1 : 0], () => {
        if (this._phase === Phase.COMBAT || hero < 0 || hero >= this.party.length) return false; const h = this.party[hero];
        if (!h.shield || !h.alive() || h.shieldOnBack === back) return false;
        h.shieldOnBack = back; this.logLine('Equipo', h.name + (back ? ' se cuelga el escudo a la espalda: tiene una mano libre, pero el escudo no suma Defensa (p.80).' : ' embraza el escudo: suma Defensa y ocupa una mano (p.80).')); return true;
      });
    },

    // ---- Armaduras y escudos (FAQ p.83): sólo entre personajes de la misma complexión.
    /** Motivo por el que no se puede pasar la armadura (null = se puede). La armadura del receptor, si tiene, pasa al otro. */
    armorCheck(from, to) {
      const base = this.transferCheck(from, to); if (base != null) return base;
      const a = this.party[from], b = this.party[to];
      if (a.armor === Armor.NONE) return a.name + ' no lleva armadura.';
      if (Game.build(a.cls) !== Game.build(b.cls)) return 'son de distinta complexión (FAQ p.83).';
      if (!Game.wears(b.cls, a.armor)) return b.cls.label + ' no puede usar ' + a.armor.label.toLowerCase() + '.';
      if (a.alive() && !Game.wears(a.cls, b.armor)) return a.cls.label + ' no puede usar la armadura de ' + b.name + '.';
      return null;
    },
    /** Motivo por el que no se puede pasar el escudo (null = se puede). */
    shieldCheck(from, to) {
      const base = this.transferCheck(from, to); if (base != null) return base;
      const a = this.party[from], b = this.party[to];
      if (!a.shield) return a.name + ' no lleva escudo.';
      if (b.shield) return b.name + ' ya lleva escudo.';
      if (!b.cls.shield) return b.cls.label + ' no usa escudo.';
      if (Game.build(a.cls) !== Game.build(b.cls)) return 'son de distinta complexión (FAQ p.83).';
      return null;
    },
    /** Condiciones comunes de los intercambios (FAQ p.83): fuera de combate, receptor vivo, y el cuerpo del caído con el grupo. */
    transferCheck(from, to) {
      if (this._phase === Phase.COMBAT) return 'en combate no se intercambia equipo.';
      if (this._phase === Phase.SETUP || this._phase === Phase.GAME_OVER || from === to || from < 0 || to < 0 || from >= this.party.length || to >= this.party.length) return 'no se puede ahora.';
      const a = this.party[from], b = this.party[to];
      if (!b.alive()) return b.name + ' no está en pie.';
      if (!this.canTakeFrom(a, from)) return 'el cuerpo de ' + a.name + ' no está con el grupo (p.66).';
      return null;
    },
    giveArmor(from, to) {
      return this.wrap(false, false, false, this.heroLabel(from) + ' pasa su armadura a ' + this.heroLabel(to), g => g.giveArmor(from, to), ['ga', from, to], () => {
        if (this.armorCheck(from, to) != null) return false;
        const a = this.party[from], b = this.party[to], old = b.armor; b.armor = a.armor; a.armor = old;
        this.logLine('Equipo', a.name + ' pasa ' + b.armor.label.toLowerCase() + ' a ' + b.name + (old !== Armor.NONE ? ' y recibe la suya (' + old.label.toLowerCase() + ')' : '') + ' (FAQ p.83).'); return true;
      });
    },
    giveShield(from, to) {
      return this.wrap(false, false, false, this.heroLabel(from) + ' pasa su escudo a ' + this.heroLabel(to), g => g.giveShield(from, to), ['gs', from, to], () => {
        if (this.shieldCheck(from, to) != null) return false;
        const a = this.party[from], b = this.party[to];
        b.shield = true; b.shieldOnBack = false; b.shieldOfWarning = a.shieldOfWarning;
        a.shield = false; a.shieldOnBack = false; a.shieldOfWarning = false;
        this.logLine('Equipo', a.name + ' pasa su escudo' + (b.shieldOfWarning ? ' de advertencia' : '') + ' a ' + b.name + ' (FAQ p.83).'); return true;
      });
    },

    // ---- Orden de ataque de los héroes (CORE p.61: «tus personajes pueden atacar en el orden que desees»)
    /** Orden en que actúan los héroes en la ronda: primero los adelantados (en el orden elegido), después el orden de marcha. */
    attackOrder() {
      const o = [];
      for (const i of this.firstOrder) if (i >= 0 && i < this.party.length && !o.includes(i)) o.push(i);
      for (let i = 0; i < this.party.length; i++) if (!o.includes(i)) o.push(i);
      return o;
    },
    /** Posición (1 = primero) del héroe en el orden de ataque de la ronda. */
    attackPosition(hero) { return this.attackOrder().indexOf(hero) + 1; },
    /**
     * Pone al héroe a actuar a continuación de los ya adelantados (el primero que se adelanta, ataca primero).
     * Sólo durante un combate y antes de resolver la ronda; dura hasta el final del combate. No cambia el orden de marcha
     * (p.62: no se cambia mientras se lucha), sólo quién ataca antes dentro de la ronda.
     */
    actFirst(hero) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' ataca antes', g => g.actFirst(hero), ['first', hero], () => {
        if (this._phase !== Phase.COMBAT || hero < 0 || hero >= this.party.length || !this.party[hero].active() || this.firstOrder.includes(hero)) return false;
        this.firstOrder.push(hero); this.logLine('Marcha', 'Orden de ataque de la ronda: ' + this.orderNames() + ' (CORE p.61).'); return true;
      });
    },
    /** Vuelve al orden de marcha para atacar. */
    resetAttackOrder() {
      return this.wrap(false, false, false, 'Orden de ataque según la marcha', g => g.resetAttackOrder(), ['first', -1], () => {
        if (this._phase !== Phase.COMBAT || this.firstOrder.length === 0) return false;
        this.firstOrder.length = 0; this.logLine('Marcha', 'Orden de ataque de la ronda: ' + this.orderNames() + ' (orden de marcha).'); return true;
      });
    },
    orderNames() { const b = []; for (const i of this.attackOrder()) { if (!this.party[i].active()) continue; b.push(this.party[i].name); } return b.join(', '); },
    setLuckUse(hero, use) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' cambia el uso de la Suerte', g => g.setLuckUse(hero, use), ['luck', hero, use.name], () => {
        if (hero < 0 || hero >= this.party.length || use == null || this.party[hero].cls !== HeroClass.HALFLING) return false; this.party[hero].luckUse = use; return true;
      });
    },
    setWeapon(hero, weaponIdx) {
      return this.wrap(false, false, false, this.heroLabel(hero) + ' cambia de arma', g => g.setWeapon(hero, weaponIdx), ['wpn', hero, weaponIdx], () => {
        if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP) return false;
        const h = this.party[hero];
        if (weaponIdx < 0 || weaponIdx >= h.weapons.length) return false;
        h.weapon = h.weapons[weaponIdx]; this.logLine('Equipo', h.name + ' empuña ' + h.weapon.name() + '.'); return true;
      });
    },
    swapOrder(i, j) {
      return this.wrap(false, false, false, 'Cambio del orden de marcha', g => g.swapOrder(i, j), ['swap', i, j], () => {
        if (this._phase !== Phase.EXPLORE || i === j || i < 0 || j < 0 || i >= this.party.length || j >= this.party.length || this.tileEnc.has(this.curTile)) return false;
        if (this.isCarrier(i) && j < 2 || this.isCarrier(j) && i < 2) return false;
        this.swapIdx(i, j);
        this.logLine('Marcha', 'Nuevo orden de marcha: ' + this.names() + '.'); return true;
      });
    },
    swapIdx(i, j) {
      const sw = (a) => { const t = a[i]; a[i] = a[j]; a[j] = t; };
      sw(this.party); sw(this.heroPlayer);
      const f = k => k === i ? j : k === j ? i : k;
      this.lanternBearer_ = f(this.lanternBearer_); this.lastLevelUp = f(this.lastLevelUp);
      for (let k = 0; k < this.firstOrder.length; k++) this.firstOrder[k] = f(this.firstOrder[k]);
      const remap = (s) => { const l = [...s]; s.clear(); for (const k of l) s.add(f(k)); };
      remap(this.separated); remap(this.bodiesOut); remap(this.away); remap(this.resTried);
      for (let k = 0; k < this.spellPicks.length; k++) this.spellPicks[k] = f(this.spellPicks[k]);
      const c = new Map(); for (const [k, v] of this.carrying) c.set(f(k), f(v)); this.carrying.clear(); for (const [k, v] of c) this.carrying.set(k, v);
    },

    // ---------------------------------------------------------------- RESULTADOS
    summary() {
      let gems = 0, dwarf = false;
      for (const h of this.party) if (h.alive() && h.cls === HeroClass.DWARF) dwarf = true;
      for (const h of this.party) for (const i of h.items) if (i.type === Item.Type.GEM || i.type === Item.Type.JEWELRY) { let v = i.value * (this.jewelTriple ? 3 : 1); if (dwarf) v = idiv(v * 120, 100); gems += v; }
      let surv = 0; for (const h of this.party) if (h.alive()) surv++;
      const gp = this.gold();
      return { outcome: this._outcome, gold: gp, gems, total: gp + gems, rooms: this.stats.rooms, monstersSlain: this.stats.monstersSlain, bossesDefeated: this.stats.bossesDefeated, survivors: surv, heroes: this.party.length, levelUps: this.stats.levelUps, rounds: this.stats.rounds };
    },

    // ---------------------------------------------------------------- FOTOGRAFÍA DEL ESTADO (fad-save/2)
    /** Estado exacto de la partida, con el mismo texto que la versión Java (la huella SHA-256 coincide entre versiones). */
    stateSnapshot() {
      const q = (s) => Json.quote(s == null ? '' : s), strs = (l) => '[' + l.map(q).join(', ') + ']';
      const jlist = (l) => '[' + l.join(', ') + ']';
      const tset = (s) => jlist(FAD.sortedInts(s));
      const tmapInts = (m) => '{' + FAD.sortedInts(m.keys()).map(k => k + '=' + m.get(k)).join(', ') + '}';
      const tmapEnum = (m) => '{' + m.entries().map(([k, v]) => k.name + '=' + v).join(', ') + '}';
      let b = '{';
      b += '"phase": ' + q(this._phase.name) + ', "outcome": ' + q(this._outcome.name) + ', "curTile": ' + this.curTile
        + ', "round": ' + this.round_ + ', "minionTally": ' + this.minionTally_ + ', "bossesMet": ' + this.bossesMet_
        + ', "finalBossDefeated": ' + this.finalBossDefeated_ + ', "lanternBearer": ' + this.lanternBearer_ + ', "lanternOut": ' + this.lanternOut_
        + ', "lastLevelUp": ' + this.lastLevelUp + ', "shortcutTile": ' + this.shortcutTile
        + ', "hiddenSpots": ' + this.hiddenSpots + ', "prisoner": ' + this.prisoner
        + ', "epicUsed": ' + strs(this.epicUsed.toArray().map(e => e.name).sort())
        + ', "separated": ' + tset(this.separated) + ', "bodiesOut": ' + tset(this.bodiesOut)
        + ', "carrying": ' + q(tmapInts(this.carrying)) + ', "spellPicks": ' + jlist(this.spellPicks);
      b += ', "heroes": [';
      b += this.party.map((h, i) => '{"player": ' + this.heroPlayer[i] + ', "life": ' + h.life + ', "dead": ' + h.dead + ', "lame": ' + h.lame
        + ', "luck": ' + h.luck + ', "healsLeft": ' + h.healsLeft + ', "blessingsLeft": ' + h.blessingsLeft
        + ', "potionDrunk": ' + h.potionDrunk + ', "spells": ' + q(tmapEnum(h.spells))
        + ', "sheet": ' + HeroTemplate.of(h, h.gold).toJson().trim() + '}').join(', ');
      b += '], "tiles": [';
      b += this.map.tiles.map(t => '{"i": ' + t.index + ', "tile": ' + q(t.tileId) + ', "parent": ' + t.parent + ', "visited": ' + t.visited
        + ', "searched": ' + t.searched + ', "secret": ' + t.secret + ', "cells": ' + t.cells.size
        + ', "room": ' + q(String(this.tileRoom.has(t.index) ? this.tileRoom.get(t.index).name : 'null')) + ', "doors": ['
        + t.doors.map(d => q(d.x + ',' + d.y + ',' + d.dir.name + ',' + d.state.name + (d.locked ? ',L' + d.lockLevel : ''))).join(', ') + ']}').join(', ');
      b += '], "encounters": [';
      b += FAD.sortedInts(this.tileEnc.keys()).map(k => Game.encJson(this.tileEnc.get(k))).join(', ');
      b += '], "current": ' + (this.cur == null ? 'null' : Game.encJson(this.cur));
      b += ', "prompt": {"title": ' + q(this.title_) + ', "options": ' + strs([...this.opts.keys()]) + '}';
      return b + '}';
    },
    stateDigest() { return FAD.sha256Hex(this.stateSnapshot()); },

    // ---------------------------------------------------------------- ganchos de prueba
    hookBodyOut(i) { this.bodiesOut.add(i); },
    hookEncounter(e) { this.startEncounter(e, false, false, null); },
    hookWandering() { this.wandering(false); },
    hookPuzzle(lvl) { this.puzzle(lvl); },
    hookEnterFresh(fin) { this.enterFresh(this.currentTile(), fin, false); },
    hookWin() { this.endState = End.KILLED; this.combatOver(); },
    hookKill(k) { this.killMinions(k, false); },
    hookLoot(i) { this.assignLoot(i); },
    hookClue() { this.addClue(); },
    hookRoom(r) { this.tileRoom.set(this.curTile, r); this.exploreMenu(); },
    hookWoundBossForTest(n) { this.woundBoss(n, null); },
    hookGameOver(o) { this._outcome = o; this._phase = Phase.GAME_OVER; this.clearPrompt(); },
    hookPurse(v) { for (const h of this.party) h.gold = 0; for (const h of this.party) if (h.alive()) { h.gold = v; break; } },
    hookKillHero(h) { this.heroDies(h, 'prueba'); },
    hookTile() { return this.curTile; },
    hookWealth() { return this.wealth(); },
  });
  /** Complexión (FAQ p.83): guerreros, bárbaros, pícaros y clérigos comparten una; enanos, elfos, halflings y magos, cada uno la suya. */
  Game.build = (c) => (c === HeroClass.WARRIOR || c === HeroClass.BARBARIAN || c === HeroClass.ROGUE || c === HeroClass.CLERIC) ? 0 : 1 + c.ordinal;
  Game.wears = (c, a) => a.ordinal <= c.maxArmor.ordinal;
  Game.meleeWeaponIndex = (h) => { for (let k = 0; k < h.weapons.length; k++) if (!h.weapons[k].ranged()) return k; return -1; };
  Game.rangedWeaponIndex = (h) => { for (let k = 0; k < h.weapons.length; k++) if (h.weapons[k].ranged()) return k; return -1; };
  Game.poisonWorksOn = (e) => !e.def.has('UNDEAD') && !e.def.has('STATUE');
  Game.encJson = (e) => {
    const q = (s) => Json.quote(s == null ? '' : s);
    return '{"id": ' + q(e.def.id) + ', "name": ' + q(e.name) + ', "tile": ' + e.tile + ', "count": ' + e.count + ', "initial": ' + e.initial + ', "level": ' + e.level
      + ', "life": ' + e.life + ', "maxLife": ' + e.maxLife + ', "final": ' + e.isFinal + ', "bribed": ' + e.bribed + ', "fought": ' + e.fought + ', "tallied": ' + e.tallied + '}';
  };
  Game.sha256 = FAD.sha256Hex;
})(globalThis.FAD);
