/*
 * game2.js — Game, parte 2 de 5: pistas y secretos, puertas secretas, tesoro oculto, daño y derrota, trampas,
 * características y eventos especiales, tesoro, quests, experiencia, encuentros, reacciones, sobornos y comienzo del combate.
 */
(function (FAD) {
  'use strict';
  const { idiv, Tables, Monsters, HeroClass, Armor, Weapon, Item, TileCatalog, Placed, Dir, Cue, Enc, MapToken, ReactionTable, MonsterDef, Game } = FAD;
  const { Room, Spell, Quest, Feature, Event, Treasure, Magic, Complication, Trap, Epic, WanderKind, Chaos } = Tables;
  const { Phase, PromptKind } = Game;
  const Kind = MonsterDef.Kind;
  const End = FAD.mkEnum(['NONE', 'KILLED', 'FLED']);
  Game.End = End;

  Game.SECRET_PAY = 'Alguien pagará mucho por eso';

  Object.assign(Game.prototype, {
    initPart2() {
      /** Tesoros ocultos por descubrir con el secreto «Ubicación de un tesoro oculto» (p.71). */
      this.hiddenSpots = 0;
      /** Secreto «Alguien ha sido encarcelado» (p.73): 0 sin prisionero, 1 por aparecer, 2 encontrado, 3 liberado. */
      this.prisoner = 0; this.prisonerTile = -1;
      this.xpQueue = []; this.xpWhy = null;
      this.afterEnc = null; this.endState = End.NONE;
    },

    addClue() {
      let best = null;
      for (const h of this.party) if (h.alive() && (best == null || h.clues > best.clues)) best = h;
      if (best == null) return;
      best.clues++; this.mark(MapToken.Kind.CLUE, 'Pista');
      this.logLine('Pista', best.name + ' halla una pista (' + best.clues + '/3).');
      this.led('Pista', best.name + ' halla una pista (' + best.clues + '/3)' + (best.clues >= 3 ? ': con tres pistas descubre un gran secreto.' : '.'), 'p.71');
      if (this.gold500) { this.gold500 = false; this.addGold(500); this.logLine('Recompensa', 'Con la pista se halla el cofre de Kerrak Dar: +500 gp.'); }
      if (best.clues >= 3) { best.clues = 0; this.secretRevealed(best); }
    },
    /** B8 (p.71-74): con tres pistas el personaje tira XP y elige UNO de los secretos del libro. */
    secretRevealed(h) {
      this.logLine('Secreto', h.name + ' descubre un gran secreto: hace una tirada de XP y elige un efecto (p.71).');
      this.led('Secreto', h.name + ' reúne tres pistas: una tirada de XP y elige un efecto de secreto.', 'p.71');
      this.xpRollFor(h, 0);
      this.ask('Elige el secreto que descubrió ' + h.name);
      this.offer('s_weak', 'Debilidad de un monstruo (+2 al Ataque contra un jefe a elección)', () => {
        this.ask('¿La debilidad de qué jefe o monstruo extraño?');
        for (const d of Game.bossChoices()) this.offer('w_' + d.id, d.name, () => { this.weaknessTarget = d.id; this.secret(h, 'Debilidad de ' + d.name + ': +2 al Ataque de todo el grupo en ese combate'); this.exploreMenu(); });
      });
      this.offer('s_deal', 'Trato con un monstruo (pasan sin pelear, sin botín)', () => { this.dealNext = true; this.secret(h, 'Trato con un monstruo: se declara al encontrarlo (no bichos ni Jefe Final)'); this.exploreMenu(); });
      this.offer('s_hidden', 'Ubicación de un tesoro oculto (3d6 × 10 en la próxima sala vacía)', () => { this.hiddenSpots++; this.secret(h, 'Ubicación de un tesoro oculto: aparece en la próxima sala vacía que no sea la entrada'); this.exploreMenu(); });
      if (h.entity == null) this.offer('s_entity', 'Nombre verdadero de una entidad espiritual (ángel o demonio)', () => {
        this.ask('¿Con qué entidad está en contacto ' + h.name + '? (no se puede cambiar)');
        this.offer('e_angel', 'Ángel: cura por completo a un personaje o lo rescata de una trampilla', () => { h.entity = 'ANGEL'; this.secret(h, 'Nombre verdadero de un ángel (un solo uso en la campaña)'); this.exploreMenu(); });
        this.offer('e_demon', 'Demonio: 4 heridas a una criatura o mata hasta 6 secuaces', () => { h.entity = 'DEMON'; this.secret(h, 'Nombre verdadero de un demonio (un solo uso en la campaña)'); this.exploreMenu(); });
      });
      if (h.cls.castsSpells()) this.offer('s_spell', 'Nuevo hechizo (se suma a los preparados)', () => this.pickSpell(h, 'Nuevo hechizo', s => { h.spells.set(s, h.spells.getOrDefault(s, 0) + 1); this.secret(h, 'Nuevo hechizo: ' + Game.spellName(s)); }));
      if ((h.cls.castsSpells() || h.cls === HeroClass.CLERIC) && h.boostSpell == null && !h.boostHeal) this.offer('s_power', 'Aumentar el poder mágico o espiritual (+1 uso por aventura)', () => {
        this.ask('¿Qué uso aumenta ' + h.name + '? (una vez por personaje en la campaña)');
        if (h.cls === HeroClass.CLERIC) {
          this.offer('p_heal', 'Curación: +1 uso por aventura', () => { h.boostHeal = true; h.healsLeft++; this.secret(h, 'Poder espiritual: +1 Curación por aventura'); this.exploreMenu(); });
          this.offer('p_bless', 'Bendición: +1 uso por aventura', () => { h.boostSpell = Spell.BLESSING; h.blessingsLeft++; this.secret(h, 'Poder espiritual: +1 Bendición por aventura'); this.exploreMenu(); });
        } else for (const s of Game.spellsFor(h)) this.offer('p_' + s.name, Game.spellName(s) + ': +1 uso por aventura', () => { h.boostSpell = s; h.spells.set(s, h.spells.getOrDefault(s, 0) + 1); this.secret(h, 'Poder mágico: +1 ' + Game.spellName(s) + ' por aventura'); this.exploreMenu(); });
      });
      if (h.cls !== HeroClass.BARBARIAN && !h.cls.castsSpells()) this.offer('s_scroll', 'Ubicación de un pergamino (hechizo a elección)', () => {
        this.ask('¿Qué hechizo tiene el pergamino?');
        for (const s of Spell.values()) this.offer('sc_' + s.name, Game.spellName(s), () => { h.items.push(new Item(Item.Type.SCROLL, 'Pergamino: ' + Game.spellName(s), 100, 1, s)); this.secret(h, 'Ubicación de un pergamino: ' + Game.spellName(s)); this.exploreMenu(); });
      });
      if (!h.recipeKnown) this.offer('s_recipe', 'Receta para una poción (tras matar 2 jefes y pagar 50 po)', () => { h.recipeKnown = true; this.secret(h, 'Receta para una poción: con 2 jefes vencidos y 50 po, una poción por 50 po antes de cada aventura'); this.exploreMenu(); });
      if (!h.terror) this.offer('s_terror', 'Secreto terrorífico (la moral del monstruo falla sola)', () => { h.terror = true; this.secret(h, 'Secreto terrorífico: un monstruo que tira moral en su presencia la falla (no Jefe Final)'); this.exploreMenu(); });
      this.offer('s_pay', 'Alguien pagará mucho (joyas y gemas ×3 al salir)', () => { this.secret(h, Game.SECRET_PAY); this.exploreMenu(); });
      if (!h.enemyKnown) this.offer('s_enemy', 'Tu enemigo está en la mazmorra (Señor del Caos, +1 al Ataque)', () => { h.enemyKnown = true; this.secret(h, 'Tu enemigo está en la mazmorra: un jefe puede cambiarse por un Señor del Caos, con +1 al Ataque'); this.exploreMenu(); });
      if (this.prisoner === 0) this.offer('s_prisoner', 'Alguien ha sido encarcelado (rescatarlo da un premio)', () => { this.prisoner = 1; this.secret(h, 'Alguien ha sido encarcelado: aparece en una sala con secuaces o un jefe'); this.exploreMenu(); });
      if ((h.cls === HeroClass.BARBARIAN || h.cls === HeroClass.DWARF) && !h.dragonSlayer) this.offer('s_dragon', 'Linaje de asesinos de dragones (+1 Ataque y Defensa contra dragones)', () => { h.dragonSlayer = true; this.secret(h, 'Linaje de asesinos de dragones'); this.exploreMenu(); });
      if (!h.dietKnown) this.offer('s_diet', 'Dieta secreta (+1 vida en la aventura pagando antes de salir)', () => { h.dietKnown = true; this.secret(h, 'Dieta secreta: ' + (h.cls === HeroClass.HALFLING ? 50 : 100) + ' po antes de cada aventura dan +1 vida'); this.exploreMenu(); });
    },
    secret(h, text) { h.secrets.push(text); this.logLine('Secreto', h.name + ': ' + text + '.'); this.led('Secreto', h.name + ' elige: ' + text + '.', 'p.71-74'); },
    pickSpell(h, why, then) {
      this.ask(why + ': ¿qué hechizo elige ' + h.name + '?');
      for (const s of Game.spellsFor(h)) this.offer('sp_' + s.name, Game.spellName(s), () => { then(s); this.exploreMenu(); });
    },
    /** Entidad espiritual en combate (p.71-72). */
    useEntityInCombat(i) {
      const h = this.party[i], e = this.cur;
      if (h.entity == null || h.entityUsed || e == null) return false;
      h.entityUsed = true;
      if (h.entity === 'DEMON') {
        this.logLine('Secreto', h.name + ' pronuncia el nombre verdadero del demonio (único uso en la campaña, p.72).');
        if (e.boss()) this.woundBoss(4, h); else this.killMinions(Math.min(6, e.count), true);
      } else {
        let t = -1; for (const j of this.activeIdx()) if (t < 0 || this.party[j].maxLife - this.party[j].life > this.party[t].maxLife - this.party[t].life) t = j;
        if (t < 0) { h.entityUsed = false; return false; }
        const x = this.party[t]; x.life = x.maxLife; x.lame = false;
        this.logLine('Secreto', h.name + ' llama al ángel: ' + x.name + ' recupera toda su vida (único uso en la campaña, p.71).');
      }
      return true;
    },
    /** Ángel fuera de combate: cura por completo a un personaje (p.71). */
    useAngel(holder, target) { return this.wrap(false, false, false, this.heroLabel(holder) + ' llama al ángel', g => g.useAngel(holder, target), ['angel', holder, target], () => this.useAngelImpl(holder, target)); },
    useAngelImpl(holder, target) {
      const P = this.party;
      if (this._phase === Phase.COMBAT || this._phase === Phase.SETUP || holder < 0 || target < 0 || holder >= P.length || target >= P.length) return false;
      const h = P[holder], t = P[target];
      if (h.entity !== 'ANGEL' || h.entityUsed || !h.active() || !t.alive() || t.life >= t.maxLife) return false;
      h.entityUsed = true; t.life = t.maxLife; t.lame = false;
      this.logLine('Secreto', h.name + ' llama al ángel: ' + t.name + ' recupera toda su vida (único uso en la campaña, p.71).'); return true;
    },
    secretDoor() {
      const here = this.currentTile();
      let nd = null;
      outer:
      for (const k of here.cells) {
        const x = Placed.kx(k), y = Placed.ky(k);
        for (const d of Dir.values()) {
          if (this.map.ownerAt(x + d.dx, y + d.dy) !== -1) continue;
          let has = false; for (const e of here.doors) if (e.x === x && e.y === y && e.dir === d) has = true;
          if (has) continue;
          nd = new Placed.PDoor(x, y, d); break outer;
        }
      }
      if (nd == null) { this.logLine('Puerta secreta', 'No hay espacio para otra puerta.'); this.exploreMenu(); return; }
      here.doors.push(nd);
      const r6 = this.d6('¿Atajo seguro? (6)');
      const sh = this.dice.d66('Forma de la sala secreta (d66)');
      const p = this.map.place(TileCatalog.byD66(sh.total), here, nd);
      if (p == null) { this.logLine('Puerta secreta', 'Detrás sólo hay roca.'); this.exploreMenu(); return; }
      p.secret = true; this.stats.rooms++;
      if (r6 === 6) { this.shortcutTile = p.index; this.logLine('Puerta secreta', '¡Un atajo seguro para salir de la mazmorra!'); }
      const t = this.dice.twoD6('Contenido de la sala secreta').total;
      const room = Tables.roomContents(t, p.corridor());
      this.logLine('Puerta secreta', 'Espían la sala: ' + this.roomHint(room) + '. ¿Entrar?');
      this.ask('Sala secreta: ' + this.roomHint(room));
      this.offer('enter', 'Entrar (los monstruos quedan sorprendidos; tesoro ×2)', () => { this.curTile = p.index; p.visited = true; this.tileRoom.set(p.index, room); this.resolveRoom(p, room, false, true); });
      this.offer('skip', 'Dejarla en paz', () => this.exploreMenu());
    },
    roomHint(r) {
      switch (r) {
        case Room.TREASURE: case Room.TRAPPED_TREASURE: return 'hay un tesoro'; case Room.SPECIAL_EVENT: return 'algo extraño sucede'; case Room.EMPTY_FEATURE: return 'una sala con algo especial';
        case Room.VERMIN: return 'alimañas'; case Room.MINIONS: return 'esbirros'; case Room.WEIRD: return 'un monstruo raro'; case Room.BOSS: return 'un jefe'; case Room.DRAGON: return 'la guarida de un dragón'; default: return 'parece vacía';
      }
    },
    hiddenTreasure() {
      const c = this.d6('Complicación del tesoro oculto');
      const cx = Tables.complication(c);
      const pay = () => { const g = this.dice.nd6('3d6', 3).total * this.dice.nd6('3d6', 3).total; this.addGold(g); this.logLine('Tesoro oculto', '+' + g + ' gp.'); this.exploreMenu(); };
      switch (cx) {
        case Complication.ALARM: this.logLine('Tesoro oculto', '¡Una alarma atrae monstruos errantes!'); this.wanderingThen(false, pay); break;
        case Complication.TRAP: {
          this.logLine('Tesoro oculto', 'El oro está protegido por una trampa de nivel ' + c + '.');
          let rogue = this.firstOf(HeroClass.ROGUE);
          if (rogue != null && !Game.canDisarm(rogue)) { this.logLine('Tesoro oculto', rogue.name + ' no puede desarmar la trampa con un arma a dos manos (FAQ p.84).'); rogue = null; }
          let ok = false;
          if (rogue != null) { const s = this.res.strictCheck('Desarmar trampa (' + rogue.name + ')', rogue.level, c); ok = s.success; this.logLine('Tesoro oculto', ok ? rogue.name + ' desarma la trampa (' + s.total + ' > ' + c + ', p.77).' : rogue.name + ' falla al desarmarla.'); }
          if (!ok) {
            const v = this.party[this.pickFrom(this.activeIdx())];
            const sv = this.res.save('Salvación vs trampa (' + v.name + ')', 0, c);
            if (!sv.success) this.damage(v, sv.roll.natural() === 1 ? 2 : 1, 'la trampa');
            else this.logLine('Tesoro oculto', v.name + ' esquiva la trampa.');
          }
          if (!this.checkDefeat()) pay();
          break;
        }
        case Complication.GHOST: {
          const lvl = this.dice.d3('Nivel del fantasma').total + 1;
          this.logLine('Tesoro oculto', '¡Un fantasma de nivel ' + lvl + ' protege el oro!');
          const cl = this.firstOf(HeroClass.CLERIC);
          let banned = false;
          if (cl != null) { const s = this.res.save('Desterrar fantasma (clérigo)', cl.level, lvl); banned = s.success; }
          if (banned) this.logLine('Tesoro oculto', 'El clérigo destierra al fantasma.'); else { this.logLine('Tesoro oculto', 'Todos los héroes pierden 1 vida.'); for (const h of this.party.slice()) if (h.alive()) this.damage(h, 1, 'el fantasma'); }
          if (!this.checkDefeat()) pay();
          break;
        }
      }
    },
    firstOf(c) { for (const h of this.party) if (h.active() && h.cls === c) return h; return null; },

    // ---------------------------------------------------------------- daño y derrota
    damage(h, n, src) {
      if (!h.alive() || n <= 0) return;
      h.life -= n;
      if (h.life <= 0) { h.life = 0; this.heroDies(h, src); }
      else this.logLine('Daño', h.name + ' pierde ' + n + ' vida' + (n > 1 ? 's' : '') + ' por ' + src + ' (' + h.life + '/' + h.maxLife + ').');
    },
    heroDies(h, src) {
      h.dead = true; h.life = 0;
      this.cue(Cue.Kind.DEATH, h.name + ' ha caído', 'por ' + src + (this.livingCount() > 0 ? ' · su cuerpo se puede cargar para el rito (p.56)' : ''), this.party.indexOf(h));
      this.logLine('Muerte', h.name + ' (' + h.cls.label + ') muere por ' + src + '.');
      // p.56: aviso de las opciones sobre el cuerpo, que de otro modo sólo aparecen en los menús.
      if (this.livingCount() > 0)
        this.logLine('Caídos', 'El cuerpo de ' + h.name + ' se puede cargar para sacarlo de la mazmorra y pedir a la iglesia el rito de resurrección ('
          + Game.RESURRECTION_COST + ' gp, d6 ≤ nivel ' + h.level + '): opción «Cargar el cuerpo» fuera de combate; quien lo carga va a la retaguardia y no se defiende.'
          + (this._phase === Phase.COMBAT ? ' En combate, un compañero puede tomar sus pergaminos, pociones, armas y escudo renunciando a su ataque.' : '') + ' (p.56)');
      const idx = this.party.indexOf(h);
      for (const o of this.party) if (o.alive() && h.clues > 0 && o !== h) { o.clues += h.clues; h.clues = 0; break; }
      if (idx === this.lanternBearer_) {
        if (this._phase === Phase.COMBAT) { this.lanternOut_ = true; this.logLine('Luz', '¡La linterna cae al suelo! Todos tienen -2 hasta recogerla.'); }
        else this.reassignLantern();
      }
      if (this.cur != null && this.cur.def.has('MUMMY_CONTAGION') && !this.cur.clone) {
        const m = new Enc(Monsters.BOSSES[0], 1); m.clone = true; m.treasureRolls = 0; m.name = 'Momia (' + h.name + ')';
        this.queue.push(m); this.logLine('Muerte', h.name + ' se levanta como otra momia: habrá que vencerla.');
      }
    },
    reassignLantern() {
      this.lanternOut_ = false;
      for (let i = 0; i < this.party.length; i++) if (this.party[i].active()) { this.lanternBearer_ = i; this.logLine('Luz', this.party[i].name + ' recoge la linterna.'); return; }
    },
    checkDefeat() {
      if (this._phase === Phase.GAME_OVER) return true;
      for (const h of this.party) if (h.active()) return false;
      this._outcome = Game.Outcome.DEFEAT; this._phase = Phase.GAME_OVER; this.clearPrompt();
      this.logLine('Fin', 'Todos los héroes han caído. La oscuridad vence.');
      return true;
    },
    heal(h, n) { if (!h.alive() || n <= 0) return; const b = h.life; h.life = Math.min(h.maxLife, h.life + n); if (h.life > b) { h.lame = false; this.logLine('Curación', h.name + ' recupera ' + (h.life - b) + ' vida(s) (' + h.life + '/' + h.maxLife + ').'); } },

    // ---------------------------------------------------------------- TRAMPAS (p.58-60)
    trap(after) {
      this.cue(Cue.Kind.TRAP, '¡Una trampa!', 'Se tira en la tabla de trampas', -1);
      const r = this.d6('Tabla de trampas'), t = Tables.trap(r), lvl = Tables.trapLevel(t);
      this.mark(MapToken.Kind.TRAP, this.trapName(t) + ' (nivel ' + lvl + ')');
      const act = this.activeIdx();
      if (act.length === 0) { after(); return; }
      const lead = this.party[act[0]];
      if (lead.cls === HeroClass.ROGUE && !Game.canDisarm(lead)) this.logLine('Trampa', lead.name + ' lleva un arma a dos manos y no puede desarmar trampas (FAQ p.84).');
      else if (lead.cls === HeroClass.ROGUE) {
        const d = this.res.strictCheck('Detectar trampa (pícaro líder)', lead.level, lvl);
        if (d.success) { this.logLine('Trampa', '¡' + lead.name + ' detecta y desarma la trampa (' + this.trapName(t) + ' nivel ' + lvl + ')!'); after(); return; }
        this.logLine('Trampa', lead.name + ' no detecta la trampa a tiempo.');
      }
      this.stats.trapsSprung++;
      this.logLine('Trampa', '¡' + this.trapName(t) + ' (nivel ' + lvl + ')!');
      switch (t) {
        case Trap.DART: { const v = this.party[this.pickFrom(act)]; this.trapDefense(v, lvl, 1, true); break; }
        case Trap.GAS: for (const i of act) this.trapDefense(this.party[i], lvl, 1, false); break;
        case Trap.SPEARS: { const pool = act.slice(); for (let k = 0; k < 2 && pool.length; k++) { const j = pool.splice(this.dice.pick(Math.min(pool.length, 6)), 1)[0]; this.trapDefense(this.party[j], lvl, 1, true); } break; }
        case Trap.BLOCK: { const v = this.party[act[act.length - 1]]; this.trapDefense(v, lvl, 2, true); break; }
        case Trap.TRAPDOOR: {
          const m = (lead.armor === Armor.LIGHT ? -1 : lead.armor === Armor.HEAVY ? -2 : 0) + (lead.cls === HeroClass.HALFLING || lead.cls === HeroClass.ELF ? 1 : 0) + (lead.cls === HeroClass.ROGUE ? lead.level : 0) - (lead.lame ? 2 : 0);
          const s = this.res.save('Trampilla (' + lead.name + ')', m, lvl);
          let angel = null; for (const x of this.party) if (x.active() && x.entity === 'ANGEL' && !x.entityUsed) angel = x;
          if (s.success) this.logLine('Trampa', lead.name + ' evita la trampilla (' + s.total + ' ≥ ' + lvl + ', p.75).');
          else if (act.length <= 1 && angel != null) { angel.entityUsed = true; this.damage(lead, 1, 'caer por la trampilla'); this.logLine('Secreto', 'El ángel rescata a ' + lead.name + ' del foso (p.71).'); }
          else if (act.length <= 1) { this.logLine('Trampa', lead.name + ' cae solo en la trampilla…'); this.damage(lead, lead.life, 'la caída (sin ayuda)'); }
          else this.damage(lead, 1, 'caer por la trampilla (otro héroe lo ayuda a salir)');
          break;
        }
        case Trap.BEAR_TRAP: {
          const m = (lead.cls === HeroClass.HALFLING || lead.cls === HeroClass.ELF ? 1 : 0) + (lead.cls === HeroClass.ROGUE ? lead.level : 0) - (lead.lame ? 2 : 0);
          const s = this.res.save('Trampa de oso (' + lead.name + ')', m, lvl + 1);
          if (s.success) this.logLine('Trampa', lead.name + ' evita la trampa de oso.');
          else { this.damage(lead, 1, 'la trampa de oso'); if (lead.alive()) { lead.lame = true; this.logLine('Trampa', lead.name + ' cojea: -1 a Ataque y Defensa hasta curarse.'); } }
          break;
        }
      }
      if (!this.checkDefeat()) after();
    },
    trapName(t) { return ({ DART: 'Dardo', GAS: 'Gas venenoso', TRAPDOOR: 'Trampilla', BEAR_TRAP: 'Trampa de oso', SPEARS: 'Lanzas', BLOCK: 'Bloque de piedra' })[t.name]; },
    trapDefense(v, lvl, dmg, armorAndShield) {
      let m = this.defenseMod(v, null, armorAndShield);
      if (!armorAndShield) m -= v.armor.defense;
      const d = this.res.defense(m, lvl);
      if (d.success) this.logLine('Trampa', v.name + ' esquiva (' + d.total + ' vs ' + lvl + ').'); else this.damage(v, dmg, 'la trampa');
    },

    // ---------------------------------------------------------------- CARACTERÍSTICAS Y EVENTOS ESPECIALES (p.32-33)
    specialFeature() {
      const f = Tables.specialFeature(this.d6('Característica especial'));
      this.mark(MapToken.Kind.FEATURE, ({ FOUNTAIN: 'Fuente', BLESSED_TEMPLE: 'Templo bendito', ARMORY: 'Armería', CURSED_ALTAR: 'Altar maldito', STATUE: 'Estatua', PUZZLE_ROOM: 'Caja de puzzle' })[f.name]);
      switch (f) {
        case Feature.FOUNTAIN:
          if (!this.fountainUsed) { this.fountainUsed = true; for (const h of this.party) if (h.alive() && h.life < h.maxLife) this.heal(h, 1); this.logLine('Sala', 'Fuente: los heridos recuperan 1 vida.'); } else this.logLine('Sala', 'Otra fuente: sin efecto.');
          this.resume(); break;
        case Feature.BLESSED_TEMPLE:
          for (const i of this.activeIdx()) if (this.party[i].cursed) { this.party[i].cursed = false; this.logLine('Sala', this.party[i].name + ' queda libre de su maldición al entrar al templo (p.39).'); }
          this.ask('Templo bendito: ¿quién recibe +1 al Ataque contra no-muertos y demonios?');
          for (const i of this.activeIdx()) { const h = this.party[i]; this.offer('tmp_' + i, h.name + ' (' + h.cls.label + ')', () => { h.blessedTemple = true; this.logLine('Sala', 'Templo bendito: ' + h.name + ' tiene +1 contra no-muertos y demonios hasta que mate a uno (p.70).'); this.resume(); }); }
          break;
        case Feature.ARMORY: this.armoryTiles.add(this.curTile); this.logLine('Sala', 'Armería: cada personaje puede cambiar sus armas dentro de las permitidas para su clase (p.70).'); this.resume(); break;
        case Feature.CURSED_ALTAR: { const h = this.party[this.pickFrom(this.activeIdx())]; h.cursed = true; this.logLine('Sala', 'Altar maldito: ' + h.name + ' queda maldito (-1 Defensa). Se rompe con Bendición, un templo bendito o matando solo a un jefe.'); this.resume(); break; }
        case Feature.STATUE:
          this.logLine('Sala', 'Una estatua. ¿Se toca?');
          this.ask('Estatua misteriosa', 'touch', 'Tocar la estatua', 'leave', 'Dejarla en paz');
          this.on('touch', () => {
            const r = this.d6('Estatua (1-3 despierta)');
            if (r <= 3) { this.logLine('Sala', '¡La estatua cobra vida!'); this.startEncounter(new Enc(Monsters.STATUE, 1), false, false, null); }
            else { const g = this.dice.nd6('3d6', 3).total * 10; this.addGold(g); this.logLine('Sala', 'La estatua se rompe: +' + g + ' gp.'); this.resume(); }
          });
          this.on('leave', () => this.resume());
          break;
        case Feature.PUZZLE_ROOM: { const lvl = this.d6('Nivel del puzzle'); this.puzzle(lvl); break; }
      }
    },
    puzzle(lvl) {
      this.ask('Caja de puzzle (nivel ' + lvl + '): ¿quién intenta resolverla?');
      for (const i of this.activeIdx()) {
        const h = this.party[i], hi = i;
        this.offer('try:' + i, h.name + ' intenta (' + (this.bonusPuzzle(h) > 0 ? '+' + this.bonusPuzzle(h) + ' por ser ' + h.cls.label.toLowerCase() : 'sin bono') + ', vida ' + h.life + ')', () => this.tryPuzzle(lvl, this.party[hi]));
      }
      this.offer('leave', 'Dejarla', () => this.resume());
    },
    tryPuzzle(lvl, best) {
      const s = this.res.save('Puzzle (' + best.name + ')', this.bonusPuzzle(best), lvl);
      if (s.success) { this.logLine('Sala', '¡' + best.name + ' abre la caja!'); this.rollTreasure(0, 1, 1, false); this.resume(); }
      else { this.damage(best, 1, 'el puzzle'); if (!this.checkDefeat()) { this.logLine('Sala', 'El puzzle resiste.'); this.puzzle(lvl); } }
    },
    bonusPuzzle(h) { return h.cls === HeroClass.WIZARD || h.cls === HeroClass.ROGUE ? h.level : 0; },
    specialEvent() {
      let ev;
      do { ev = Tables.specialEvent(this.d6('Evento especial')); } while (ev === Event.HEALER && this.healerUsed);
      switch (ev) { case Event.GHOST: this.mark(MapToken.Kind.EVENT, 'Fantasma'); break; case Event.LADY_IN_WHITE: this.mark(MapToken.Kind.EVENT, 'Dama de Blanco'); break; case Event.HEALER: this.mark(MapToken.Kind.EVENT, 'Sanador errante'); break; case Event.ALCHEMIST: this.mark(MapToken.Kind.EVENT, 'Alquimista errante'); break; default: break; }
      switch (ev) {
        case Event.GHOST:
          this.logLine('Evento', 'Un fantasma atraviesa al grupo (salvación de miedo nivel 4).');
          for (const h of this.party.slice()) if (h.active()) { const s = this.res.save('Miedo (' + h.name + ')', h.cls === HeroClass.CLERIC ? h.level : 0, 4); if (!s.success) this.damage(h, 1, 'el fantasma'); }
          if (!this.checkDefeat()) this.resume();
          break;
        case Event.WANDERING_ATTACK: this.logLine('Evento', '¡Monstruos errantes atacan! (tabla propia del evento, p.40)'); this.wandering(true); break;
        case Event.LADY_IN_WHITE:
          if (this.ladyUsed) { this.logLine('Evento', 'La Dama de Blanco ya no vuelve a aparecer.'); this.resume(); return; }
          this.ladyUsed = true;
          this.ask('Una Dama de Blanco pide una misión', 'accept', 'Aceptar la quest', 'refuse', 'Rechazarla');
          this.on('accept', () => { this.startQuest(); this.resume(); });
          this.on('refuse', () => { this.logLine('Evento', 'La dama desaparece.'); this.resume(); });
          break;
        case Event.TRAP: this.trap(() => this.resume()); break;
        case Event.HEALER: {
          this.healerUsed = true;
          let need = 0; for (const h of this.party) if (h.alive()) need += h.maxLife - h.life;
          const cost = need * 10;
          this.logLine('Evento', 'Un sanador errante: 10 gp por vida curada.');
          this.ask('Sanador errante (te debe ' + cost + ' gp curar todo)', 'heal', 'Curar cuanto alcance el oro', 'no', 'No, gracias');
          this.on('heal', () => { for (const h of this.party) while (h.alive() && h.life < h.maxLife && this.spendable() >= 10) { this.spendGold(10); this.heal(h, 1); } this.resume(); });
          this.on('no', () => this.resume());
          break;
        }
        case Event.ALCHEMIST:
          if (this.alchemistUsed) { this.logLine('Evento', 'El alquimista ya no vuelve: se trata como Trampa.'); this.trap(() => this.resume()); return; }
          this.alchemistUsed = true;
          this.logLine('Evento', 'Un alquimista errante: poción 50 gp (una por miembro) o dosis de veneno 30 gp.');
          this.ask('Alquimista errante', 'potions', 'Comprar pociones (50 gp c/u, una por héroe)', 'poison', 'Comprar una dosis de veneno (30 gp)', 'no', 'No, gracias');
          this.on('potions', () => { for (const h of this.party) if (h.alive() && h.cls !== HeroClass.BARBARIAN && this.spendable() >= 50) { this.spendGold(50); h.items.push(new Item(Item.Type.HEALING_POTION, 'Poción de curación', 50, 1, null)); this.logLine('Evento', h.name + ' compra una poción.'); } this.resume(); });
          this.on('poison', () => { if (this.spendable() >= 30) { this.spendGold(30); this.assignLoot(new Item(Item.Type.BLADE_POISON, 'Veneno de hoja', 0, 1, null)); } this.resume(); });
          this.on('no', () => this.resume());
          break;
      }
    },

    // ---------------------------------------------------------------- TESORO (p.34, p.41-42)
    rollTreasure(mod, rolls, mult, noMagic) { this.giveLoot(this.rollLoot(mod, rolls, mult, noMagic ? 1 : 0)); },
    /** Tira la Tabla de Tesoros (p.41) y la de Tesoros Mágicos (p.42) y devuelve el resultado sin entregarlo. */
    rollLoot(mod, rolls, mult, noMagic) {
      const out = [], L = Enc.Loot;
      for (let i = 0; i < rolls; i++) {
        const base = this.d6('Tesoro (d6' + (mod !== 0 ? (mod > 0 ? '+' : '') + mod : '') + ')');
        const t = Tables.treasure(base + mod);
        switch (t) {
          case Treasure.NOTHING: out.push(new L('none', 0, null, 'Sin tesoro (' + (base + mod) + ')', 0, 0, null, null)); break;
          case Treasure.GOLD_D6: out.push(Game.goldLoot(this.d6('Monedas (d6)') * mult)); break;
          case Treasure.GOLD_2D6: out.push(Game.goldLoot(this.dice.twoD6('Monedas (2d6)').total * mult)); break;
          case Treasure.SCROLL: { const s = Tables.randomSpell(this.d6('Hechizo del pergamino')); out.push(new L('item', 0, 'SCROLL', 'Pergamino: ' + Game.spellName(s), 100, 1, s.name, null)); break; }
          case Treasure.GEM: { const v = this.dice.twoD6('Gema (2d6)').total * 5 * mult; out.push(new L('item', 0, 'GEM', 'Gema (' + v + ' gp)', v, 1, null, null)); break; }
          case Treasure.JEWELRY: { const v = this.dice.nd6('Joya (3d6)', 3).total * 10 * mult; out.push(new L('item', 0, 'JEWELRY', 'Joya (' + v + ' gp)', v, 1, null, null)); break; }
          case Treasure.MAGIC:
            if (noMagic === 1) out.push(Game.goldLoot(this.dice.d6xd6('Los orcos no tienen magia: d6×d6 gp').total));
            else if (noMagic === 2) { const a = this.dice.twoD6('El Orco Brutal no tiene magia: 2d6').total; out.push(Game.goldLoot(a * this.d6('× d6'))); }
            else { out.push(this.rollMagic()); if (mult === 3) out.push(this.rollMagic()); }
            break;
        }
      }
      return out;
    },
    rollMagic() {
      const m = Tables.magicTreasure(this.d6('Tesoro mágico')), L = Enc.Loot;
      switch (m) {
        case Magic.WAND_OF_SLEEP: return new L('item', 0, 'WAND_OF_SLEEP', 'Varita de Sueño (3 usos)', 300, 3, null, null);
        case Magic.RING_OF_TELEPORT: return new L('item', 0, 'RING_OF_TELEPORT', 'Anillo de Teletransporte', 50, 1, null, null);
        case Magic.FOOLS_GOLD: return new L('item', 0, 'FOOLS_GOLD', 'Oro de Tontos', 0, 1, null, null);
        case Magic.HEALING_POTION: return new L('item', 0, 'HEALING_POTION', 'Poción de curación', 50, 1, null, null);
        case Magic.FIREBALL_STAFF: return new L('item', 0, 'FIREBALL_STAFF', 'Bastón de Bola de fuego (2 usos)', 200, 2, null, null);
        default: {
          const k = this.d6('Tipo de arma mágica');
          return new L('weapon', 0, null, 'arma mágica', 0, 0, null, k === 1 ? 'LIGHT:1:Maza ligera' : k === 2 ? 'LIGHT:0:Daga' : k === 3 ? 'HAND:1:Maza' : k <= 5 ? 'HAND:0:Espada' : 'BOW:0:Arco');
        }
      }
    },
    giveLoot(loot) {
      this.cue(Cue.Kind.TREASURE, '¡Tesoro!', 'Se tira en la tabla de tesoro', -1); this.mark(MapToken.Kind.TREASURE, 'Tesoro hallado');
      for (const l of loot) {
        this.stats.treasures++;
        switch (l.kind) {
          case 'gold': this.addGold(l.gold); this.logLine('Tesoro', '+' + l.gold + ' gp.'); break;
          case 'item': this.assignLoot(new Item(Item.Type.valueOf(l.itemType), l.name, l.value, l.uses, l.spell == null ? null : Spell.valueOf(l.spell))); break;
          case 'weapon': this.giveMagicWeapon(l.weapon); break;
          default: this.logLine('Tesoro', l.name + '.');
        }
      }
    },
    giveMagic() { this.giveLoot([this.rollMagic()]); },
    giveMagicWeapon(spec) {
      const i1 = spec.indexOf(':'), i2 = spec.indexOf(':', i1 + 1);
      const p = [spec.substring(0, i1), spec.substring(i1 + 1, i2), spec.substring(i2 + 1)];
      const w = new Weapon(p[2], Weapon.Size.valueOf(p[0]), p[1] === '1', 0, false).withMagic(1);
      let owner = null;
      for (const h of this.party) if (h.alive() && h.cls !== HeroClass.BARBARIAN && Game.canUse(h.cls, w) && h.weapons.reduce((a, x) => a + x.slots(), 0) + w.slots() <= 3) { owner = h; break; }
      if (owner == null) { const g = this.dice.d6xd6('Nadie puede usar el arma mágica: d6×d6 gp').total; this.addGold(g); this.logLine('Tesoro', 'Arma mágica sin dueño posible: se vende por ' + g + ' gp.'); }
      else { owner.weapons.push(w); if (owner.weapon == null || owner.weapon.size() === w.size()) owner.weapon = w; this.logLine('Tesoro', w.name() + ' → ' + owner.name + '.'); }
    },

    // ---------------------------------------------------------------- QUESTS (p.39-40)
    startQuest() {
      if (this.quest_ != null) { this.logLine('Quest', 'Ya hay una quest en curso: la oferta se ignora.'); return; }
      const q = Tables.quest(this.d6('Tabla de quests'));
      this.quest_ = q; this.questTile = this.curTile; this.questHave = false; this.questPeace = 0; this.questBoss = null; this.questItem = null;
      switch (q) {
        case Quest.HEAD: case Quest.ALIVE: this.questBoss = Monsters.BOSSES[this.dice.d6('Jefe de la quest').total - 1]; this.logLine('Quest', (q === Quest.HEAD ? '«¡Tráeme su cabeza!»' : '«¡Lo quiero vivo!»') + ' Objetivo: ' + this.questBoss.name + '.'); break;
        case Quest.GOLD: { let need = this.d6('Oro de la quest (d6×50)') * 50; const have = this.wealth(); if (have >= need) need *= 2; this.questNeed = need; this.logLine('Quest', '«¡Tráeme oro!» Hacen falta ' + need + ' gp de tesoro.'); break; }
        case Quest.ITEM: this.questItem = Tables.magicTreasure(this.d6('Objeto de la quest')); this.logLine('Quest', '«¡Tráeme eso!»: ' + this.questItem + '. Cada jefe vencido tiene 1/6 de llevarlo.'); break;
        case Quest.PEACE: this.logLine('Quest', '«¡Que la paz sea tu camino!»: 3 encuentros resueltos sin violencia.'); break;
        case Quest.SLAY_ALL: this.logLine('Quest', '«¡Mata a todos!»: toda la mazmorra trazada y sus ocupantes muertos.'); break;
      }
    },
    wealth() { let w = this.spendable(); for (const h of this.party) for (const i of h.items) if (i.type === Item.Type.GEM || i.type === Item.Type.JEWELRY) w += i.value; return w; },
    checkQuestHere() {
      if (this.quest_ == null || this.curTile !== this.questTile) return;
      let ok;
      switch (this.quest_) {
        case Quest.HEAD: case Quest.ALIVE: case Quest.ITEM: ok = this.questHave; break;
        case Quest.GOLD: ok = this.wealth() >= this.questNeed; break;
        case Quest.PEACE: ok = this.questPeace >= 3; break;
        default: { let clear = this.map.usableDoorCount() === 0; for (const k of this.tileEnc.keys()) if (k !== this.questTile) clear = false; ok = clear; }
      }
      if (!ok) return;
      this.logLine('Quest', '¡Quest completada! Se tira en la tabla de Recompensas Épicas.');
      this.quest_ = null; this.questHave = false;
      this.epicReward();
      this.xpAuto(0, 'Quest completada');
    },
    epicReward() {
      let e, guard = 0;
      do { e = Tables.epic(this.d6('Recompensa épica')); } while (this.epicUsed.has(e) && ++guard < 50);
      this.epicUsed.add(e);
      switch (e) {
        case Epic.BOOK_OF_SKALITOS: {
          // p.51: el libro entero lo lleva un solo personaje; el grupo puede arrancar las páginas más tarde (tearBook).
          const book = new Item(Item.Type.BOOK_OF_SKALITOS, 'Libro de Skalitos', Game.BOOK_PRICE, Game.BOOK_FULL, null); this.assignLoot(book);
          this.logLine('Recompensa', 'El Libro de Skalitos cuenta como un pergamino de cada uno de los seis hechizos. Se puede llevar entero o arrancar sus páginas y repartirlas como pergaminos (p.51).');
          break;
        }
        case Epic.GOLD_OF_KERRAK_DAR: this.gold500 = true; this.logLine('Recompensa', 'Oro de Kerrak Dar: con la próxima pista se hallará un cofre con 500 gp.'); break;
        case Epic.ENCHANTED_WEAPON: for (const h of this.party) if (h.alive() && h.weapon != null) { const w = h.weapon.enchanted(); h.weapons[FAD.indexOfEq(h.weapons, h.weapon)] = w; h.weapon = w; this.logLine('Recompensa', 'Arma encantada: ' + h.name + ' tira dos dados de Ataque y elige el mejor.'); break; } break;
        case Epic.SHIELD_OF_WARNING: {
          let t = null; for (const h of this.party) if (h.alive() && h.shield) { t = h; break; }
          if (t == null) for (const h of this.party) if (h.alive() && h.cls.shield) { t = h; t.shield = true; break; }
          if (t != null) { t.shieldOfWarning = true; this.logLine('Recompensa', 'Escudo de Advertencia → ' + t.name + '.'); }
          break;
        }
        case Epic.ARROW_OF_SLAYING: { const it = new Item(Item.Type.ARROW_OF_SLAYING, 'Flecha de matar', this.dice.nd6('3d6', 3).total * 15, 1, null); it.target = Monsters.BOSSES[this.dice.d6('Jefe de la flecha').total - 1].id; this.assignLoot(it); this.logLine('Recompensa', 'Flecha de matar contra: ' + Monsters.byId(it.target).name + '.'); break; }
        case Epic.HOLY_SYMBOL: { const it = new Item(Item.Type.HOLY_SYMBOL, 'Símbolo sagrado de curación (+2)', 700, 1, null); this.assignLoot(it); this.logLine('Recompensa', 'Símbolo sagrado: el clérigo cura con +2.'); break; }
      }
    },

    // ---------------------------------------------------------------- EXPERIENCIA (p.45, 57, 62)
    xpAuto(mod, why) { this.xpQueue.push([mod, why]); this.logLine('XP', why + ' → tirada de XP pendiente.'); },
    xpEligible() { const out = []; for (let i = 0; i < this.party.length; i++) { const h = this.party[i]; if (!h.alive() || h.level >= h.cls.maxLevel || i === this.lastLevelUp) continue; out.push(h); } return out; },
    coopTable() { const o = new Set(); for (const p of this.heroPlayer) if (p >= 0) o.add(p); return o.size > 1; },
    drainXp(then) {
      while (this.xpQueue.length) {
        const q = this.xpQueue[0], mod = q[0], why = q[1];
        const el = this.xpEligible();
        if (el.length === 0) { this.xpQueue.shift(); this.logLine('XP', why + ': ningún héroe puede subir de nivel ahora (máximo de nivel, o es el último que subió: no se repite seguido, p.57).'); this.led('XP', why + ': ningún héroe elegible (nivel máximo, o ya subió el último; no se puede subir al mismo dos veces seguidas).', 'p.57, p.81'); continue; }
        if (el.length === 1) { this.xpQueue.shift(); this.xpWhy = why + ' (único héroe elegible)'; this.xpRollFor(el[0], mod); continue; }
        if (this.coopTable()) {
          const n = el.length; let r; do { r = this.d6('Sorteo de la tirada de XP'); } while (n === 4 && r > 4 || n === 5 && r > 5);
          const pick = el[(r - 1) % n]; this.xpQueue.shift(); this.xpWhy = why + ' (sorteado entre ' + n + ' héroes con un d6 = ' + r + ', modo cooperativo)'; this.xpRollFor(pick, mod); continue;
        }
        this.ask('Tirada de XP: ' + why + '. ¿A qué héroe se la das?');
        for (const h of el) this.offer('xp_' + this.party.indexOf(h), h.name + ' (' + h.cls.label + ', nivel ' + h.level + ')', () => { this.xpQueue.shift(); this.xpWhy = why + ' (a elección del jugador)'; this.xpRollFor(h, mod); this.drainXp(then); });
        return;
      }
      if (then != null) then();
    },
    xpRollFor(h, mod) {
      this.stats.xpRolls++; const why = this.xpWhy != null ? this.xpWhy : 'Secreto descubierto'; this.xpWhy = null; const lvBefore = h.level;
      this.cue(Cue.Kind.XP, 'Tirada de experiencia: ' + h.name, '¿Sube de nivel?', this.party.indexOf(h));
      const x = this.res.xpRoll(h.level, mod, this.settings.xpExplodes);
      if (x.levelUp && h.level < h.cls.maxLevel) {
        h.levelUp(); this.lastLevelUp = this.party.indexOf(h); this.stats.levelUps++;
        if (h.cls.castsSpells()) this.spellPicks.push(this.party.indexOf(h));
        this.logLine('XP', h.name + ' sube a nivel ' + h.level + ' (' + x.total + ' > ' + (h.level - 1) + ').');
        this.led('XP', why + '. ' + h.name + ' tira ' + x.total + (mod !== 0 ? ' (modificador ' + mod + ')' : '') + ' contra nivel ' + lvBefore + ' → sube a nivel ' + h.level + '.', 'p.57');
      } else {
        this.logLine('XP', h.name + ' no sube de nivel (' + x.total + ' vs nivel ' + h.level + ').');
        this.led('XP', why + '. ' + h.name + ' tira ' + x.total + (mod !== 0 ? ' (modificador ' + mod + ')' : '') + ' contra nivel ' + h.level + ' → ' + (h.level >= h.cls.maxLevel ? 'ya está en su nivel máximo.' : 'no sube (debe superar su nivel).'), 'p.57');
      }
    },

    // ---------------------------------------------------------------- ENCUENTROS (p.22-24, 48)
    wandering(eventTable) { this.wanderingThen(eventTable, null); },
    /** eventTable = true cuando los errantes vienen del Evento Especial 2 (A16, p.40). */
    wanderingThen(eventTable, after) {
      this.afterEnc = after;
      this.stats.wanderingEncounters++;
      let d;
      for (;;) {
        const k = eventTable ? Tables.eventWandering(this.d6('Errantes del evento (1-3 bichos, 4 secuaces, 5 extraño, 6 jefe)')) : Tables.wandering(this.d6('Errantes (1-2 bichos, 3-4 secuaces, 5 extraño, 6 jefe)'));
        switch (k) {
          case WanderKind.VERMIN: d = Monsters.VERMIN[this.dice.d6('Alimañas errantes').total - 1]; break;
          case WanderKind.MINIONS: d = Monsters.MINIONS[this.dice.d6('Esbirros errantes').total - 1]; break;
          case WanderKind.WEIRD: d = Monsters.WEIRD[this.dice.d6('Raro errante').total - 1]; break;
          default:
            // p.69: si en la Tabla de Jefe sale un Dragón, se vuelve a tirar en esa misma tabla (nunca es el Jefe Final).
            do d = Monsters.BOSSES[this.dice.d6('Jefe errante').total - 1]; while (d.has('DRAGON'));
        }
        break;
      }
      const e = this.makeEnc(d);
      if (e.def.isBossLike()) { this.bossesMet_++; this.led('Errante', 'Monstruo errante: ' + e.name + (e.def.isBossLike() ? ' (jefe/raro; total hallados ' + this.bossesMet_ + ').' : '.'), 'p.69'); }
      this.startEncounter(e, true, false, null);
    },
    startEncounter(e, wanderingFlag, secret, unused) {
      e.wandering = wanderingFlag; e.tile = this.curTile;
      this.cur = e; this._phase = Phase.ENCOUNTER; this.round_ = 0; this.endState = End.NONE; this.noShieldFirst = false; this.firstDefenseDone = false;
      this.away.clear(); this.queue.length = 0;
      if (!wanderingFlag) this.tileEnc.set(this.curTile, e);
      if (e.def.has('TROLL') && this.hasClass(HeroClass.DWARF)) e.noMorale = true;
      if (this.prisoner === 1 && !wanderingFlag && (e.def.kind === Kind.MINION || e.boss())) { this.prisoner = 2; this.prisonerTile = this.curTile; this.logLine('Secreto', '¡El prisionero está encadenado en esta sala! Venciendo a sus guardias se lo libera (p.73).'); }
      if (secret) { e.secretSurprise = true; e.surpriseDrop = e.level > 1 ? 1 : 0; e.level -= e.surpriseDrop; }
      this.cue(Cue.Kind.ENCOUNTER, wanderingFlag ? '¡Monstruos errantes!' : e.boss() ? '¡Aparece un jefe!' : '¡Enemigos a la vista!', e.summary(), -1); if (this.cues.length) this.cues[this.cues.length - 1].enemy = e.def.id;
      this.logLine('Encuentro', '¡' + (wanderingFlag ? 'Monstruos errantes: ' : '') + e.summary() + '!');
      const dw = this.firstOf(HeroClass.DWARF);
      if (dw != null && !wanderingFlag && e.treasureRolls > 0 && e.loot == null) {
        const s = this.res.save('Olfato de oro (' + dw.name + ')', dw.level, 6);
        if (s.success) {
          e.loot = this.rollLoot(e.treasureMod, e.treasureRolls, e.isFinal ? 3 : 1, Game.noMagicKind(e));
          this.logLine('Encuentro', dw.name + ' huele el oro (' + s.total + ' ≥ 6): el tesoro de ' + e.name + ' es ' + e.loot.map(l => l.name).join(', ') + ' (p.17).');
        }
      }
      if (e.def.has('GREMLINS')) { this.gremlins(); return; }
      if (wanderingFlag) { e.monstersFirst = true; this.noShieldFirst = true; this.logLine('Encuentro', '¡Los errantes sorprenden al grupo y atacan primero (sin bono de escudo)!'); this.beginCombat(); return; }
      if (e.def.has('SURPRISE_1IN6') && this.d6('¿Sorprenden los goblins? (1)') === 1) {
        this.logLine('Encuentro', '¡Los goblins sorprenden al grupo y actúan primero!'); e.monstersFirst = true; this.reaction(e, false); return;
      }
      this.encounterChoice(e);
    },
    encounterChoice(e) {
      this._phase = Phase.ENCOUNTER; this.cur = e;
      this.ask('Ante ' + e.summary(), 'attack', 'Atacar de inmediato', 'wait', 'Esperar y ver su reacción');
      this.promptKind = PromptKind.ENCOUNTER;
      this.on('attack', () => this.beginCombat());
      this.on('wait', () => this.reaction(e, false));
      if (this.dealNext && e.def.kind !== Kind.VERMIN && !e.isFinal && !e.wandering) this.offer('deal', 'Usar el trato (pasan sin pelear, sin botín, p.71)', () => {
        this.dealNext = false; this.promptKind = PromptKind.NONE; this.bribedTiles.add(e.tile); e.bribed = true; this.questPeace++; this.tallyMinions(e);
        this.logLine('Trato', 'El grupo declara su trato con la criatura: los deja pasar, sin botín (p.71).'); this.finishEnc();
      });
      let foe = null; for (const h of this.party) if (h.active() && h.enemyKnown) foe = h;
      if (foe != null && e.def.kind === Kind.BOSS && !e.def.has('CHAOS_POWERS') && !e.nemesis) {
        const fh = foe;
        this.offer('nemesis', 'Es el enemigo de ' + fh.name + ': cambiarlo por un Señor del Caos (+1 al Ataque, p.73)', () => {
          fh.enemyKnown = false; const n = new Enc(Monsters.BOSSES[4], 1); n.tile = e.tile; n.nemesis = true; n.wandering = e.wandering;
          if (e.isFinal) { n.isFinal = true; n.life++; n.maxLife++; n.attacks++; n.noMorale = true; n.name = n.name + ' (JEFE FINAL)'; }
          if (this.tileEnc.get(e.tile) === e) this.tileEnc.set(e.tile, n);
          this.logLine('Secreto', '¡Es el Señor del Caos que persigue a ' + fh.name + '! Todo el grupo ataca a +1 en este combate (p.73).');
          this.encounterChoice(n);
        });
      }
    },
    revisitEnc(e) {
      this.cur = e; this._phase = Phase.ENCOUNTER; this.endState = End.NONE; this.round_ = 0; this.away.clear(); this.queue.length = 0;
      this.logLine('Encuentro', 'Los monstruos siguen aquí: ' + e.summary() + '.');
      if (!e.bribed) { this.encounterChoice(e); return; }
      this.ask(e.name + ' fue sobornado' + (e.bribePaid > 0 ? ' con ' + e.bribePaid + ' gp' : ''), 'reroll', 'Tirar otra vez su reacción', 'attack', 'Atacarlo' + (e.bribePaid > 0 ? ' (al vencerlo se recuperan ' + e.bribePaid + ' gp)' : ''));
      this.on('reroll', () => this.reaction(e, true));
      this.on('attack', () => { e.bribed = false; this.bribedTiles.delete(e.tile); this.logLine('Encuentro', 'El grupo decide atacar al monstruo sobornado (p.54).'); this.beginCombat(); });
    },
    /** D4 (p.44, FAQ p.89): un monstruo que huye cuenta como derrotado. */
    creditEscape(e, why) {
      if (e.tallied) return;
      if (e.def.isBossLike()) { if (!e.def.has('NO_COMBAT')) { e.tallied = true; this.xpAuto(0, e.name + ' ' + why + ': cuenta como derrotado (p.89)'); } }
      else this.tallyMinions(e);
    },
    tallyMinions(e) {
      if (e.tallied) return;
      if (!(e.def.kind === Kind.MINION || (e.def.kind === Kind.VERMIN && this.settings.verminCountsForTally))) return;
      e.tallied = true; this.minionTally_++; this.stats.minionEncounters++;
      this.led('Esbirros', 'Encuentro con ' + (e.def.kind === Kind.MINION ? 'esbirros' : 'bichos') + ' superado: ' + e.name + '. Casilla ' + this.minionTally_ + ' de 10.', 'p.44');
      if (this.minionTally_ >= 10) { this.minionTally_ = 0; this.led('Esbirros', 'Se completan 10 encuentros con esbirros: tirada de XP con −1 y la cuenta vuelve a cero.', 'p.44, p.57'); this.xpAuto(-1, '10 encuentros con esbirros'); }
    },
    reaction(e, revisit) {
      const T = ReactionTable.Type;
      this.cue(Cue.Kind.REACTION, '¿Cómo reaccionan?', e.name + ': tirada de reacción', -1);
      const r = this.d6('Reacción: ' + e.name);
      let rx = e.def.reactions.at(r);
      if (rx == null) { this.undefinedReaction(e, r); return; }
      if (e.def.has('TROLL') && this.hasClass(HeroClass.DWARF)) rx = new ReactionTable.Reaction(T.FIGHT_TO_DEATH, null, 0);
      this.logLine('Reacción', e.name + ' (d6=' + r + '): ' + this.rxName(rx) + '.');
      if (revisit && rx.type !== T.BRIBE) { this.logLine('Reacción', 'La criatura deja pasar al grupo sin pedir nada.'); this.finishEnc(); return; }
      switch (rx.type) {
        case T.FLEE: this.logLine('Reacción', 'Huye: desaparece y no se puede saquear (p.29).'); this.creditEscape(e, 'huye'); this.tileEnc.delete(e.tile); this.cur = null; this.finishEnc(); break;
        case T.FLEE_IF_OUTNUMBERED:
          if (e.count < this.livingCount()) { this.logLine('Reacción', 'Están en minoría: huyen y no se pueden saquear (p.29).'); this.creditEscape(e, 'huye'); this.tileEnc.delete(e.tile); this.cur = null; this.finishEnc(); }
          else { e.monstersFirst = true; this.beginCombat(); }
          break;
        case T.BRIBE: this.bribe(e, rx); break;
        case T.FIGHT: e.monstersFirst = true; this.beginCombat(); break;
        case T.FIGHT_TO_DEATH: e.noMorale = true; e.monstersFirst = true; this.beginCombat(); break;
        case T.SLEEPING:
          e.sleeping = true; this.logLine('Reacción', '¡El dragón duerme! Todos atacan a +2 en su primer ataque.');
          this.ask('El dragón duerme', 'attack', 'Atacar al dragón dormido', 'leave', 'Retirarse en silencio');
          this.on('attack', () => this.beginCombat());
          this.on('leave', () => { const t = this.map.tiles[this.curTile]; if (t.parent < 0) { this.exploreMenu(); return; } this.curTile = t.parent; this.cur = null; this.resume(); });
          break;
        case T.QUEST:
          this.ask(e.name + ' ofrece una quest', 'accept', 'Aceptar', 'refuse', 'Rechazar');
          this.on('accept', () => { this.tileEnc.delete(e.tile); this.questTile = -1; this.startQuest(); if (this.quest_ != null) this.questTile = e.tile; this.cur = null; this.finishEnc(); });
          this.on('refuse', () => { this.logLine('Reacción', 'El monstruo se va.'); this.tileEnc.delete(e.tile); this.cur = null; this.finishEnc(); });
          break;
      }
    },
    /** PEND-01: el Core no define esta fila; se pide una decisión manual NO oficial. */
    undefinedReaction(e, r) {
      this.logLine('NO OFICIAL', 'Reacción no definida en el Core: ' + e.name + ' con d6=' + r + ' (sin resolución en el libro). Se requiere decisión manual.');
      this.ask('Reacción sin resolución en el libro (' + e.name + ', d6=' + r + '): decisión manual NO oficial',
        'm_fight', 'Que pelee (decisión manual, no oficial)', 'm_ftd', 'Que pelee a muerte (decisión manual, no oficial)', 'm_flee', 'Que huya (decisión manual, no oficial)');
      this.on('m_fight', () => { this.logLine('NO OFICIAL', 'El usuario decidió: pelea.'); e.monstersFirst = true; this.beginCombat(); });
      this.on('m_ftd', () => { this.logLine('NO OFICIAL', 'El usuario decidió: pelea a muerte.'); e.noMorale = true; e.monstersFirst = true; this.beginCombat(); });
      this.on('m_flee', () => { this.logLine('NO OFICIAL', 'El usuario decidió: huye (sin botín).'); this.tileEnc.delete(e.tile); this.cur = null; this.finishEnc(); });
    },
    rxName(rx) { return ({ FLEE: 'Huye', FLEE_IF_OUTNUMBERED: 'Huye si son menos', BRIBE: 'Pide soborno', FIGHT: 'Pelea', FIGHT_TO_DEATH: 'Pelea a muerte', QUEST: 'Ofrece una quest', SLEEPING: 'Durmiendo' })[rx.type.name]; },
    bribe(e, rx) {
      const B = ReactionTable.BribeKind;
      let cost;
      switch (rx.bribe) {
        case B.PER_CREATURE: cost = rx.gp * e.count; break;
        case B.PER_CREATURE_D6: { let t = 0; for (let left = e.count; left > 0; left -= 6) t += this.dice.nd6('Soborno (d6 por criatura)', Math.min(6, left)).total; cost = t; break; }
        case B.TOTAL: cost = rx.gp; break;
        case B.TOTAL_D6: cost = this.d6('Soborno (d6 gp)'); break;
        case B.TOTAL_6D6: cost = this.dice.nd6('Soborno (6d6)', 6).total; break;
        default: cost = Math.max(100, this.spendable());
      }
      let dwarves = 0; for (const h of this.party) if (h.alive() && h.cls === HeroClass.DWARF) dwarves++;
      this.logLine('Soborno', e.name + ' pide ' + cost + ' gp.');
      this.ask(e.name + ' pide ' + cost + ' gp (tienes ' + this.spendable() + ')');
      const c = cost;
      let fools = false; for (const h of this.party) if (h.alive() && h.firstItem(Item.Type.FOOLS_GOLD) != null && !e.def.has('IRON_EATER')) fools = true;
      if (dwarves >= 2) this.logLine('Soborno', 'Con 2 o más enanos no se puede sobornar.');
      else {
        if (this.spendable() >= c) this.offer('pay', 'Pagar ' + c + ' gp', () => { this.spendGold(c); e.bribePaid = c; this.paidBribe(e); });
        if (fools) this.offer('fools', 'Usar el Oro de Tontos', () => { for (const h of this.party) { const it = h.firstItem(Item.Type.FOOLS_GOLD); if (it != null) { FAD.removeVal(h.items, it); break; } } this.paidBribe(e); });
        if (rx.bribe === B.DRAGON) for (const h of this.party) {
          if (!h.alive()) continue; let mi = null; for (const it of h.items) if (it.magical()) { mi = it; break; }
          if (mi != null) { const gift = mi, owner = h; this.offer('dragon_item', 'Entregarle ' + gift.name + ' (de ' + owner.name + ')', () => { FAD.removeVal(owner.items, gift); this.logLine('Soborno', 'El dragón acepta ' + gift.name + ' (p.47).'); this.paidBribe(e); }); break; }
        }
      }
      this.offer('refuse', 'Negarse (pelean primero)', () => { e.monstersFirst = true; this.beginCombat(); });
    },
    paidBribe(e) {
      this.logLine('Soborno', 'Pagado: ' + e.name + ' se aparta. (No hay botín.)');
      e.bribed = true; this.bribedTiles.add(e.tile); this.questPeace++; this.cur = null;
      this.tallyMinions(e);
      this.finishEnc();
    },
    gremlins() {
      const n = this.d6('Objetos robados (d6+3)') + 3;
      this.logLine('Encuentro', '¡Los gremlins invisibles roban ' + n + ' objetos!');
      for (let k = 0; k < n; k++) {
        if (!this.steal()) { this.logLine('Encuentro', 'No queda nada que robar: los gremlins dejan una nota de agradecimiento (una pista).'); this.addClue(); break; }
      }
      this.tileEnc.delete(this.curTile); this.cur = null; this.finishEnc();
    },
    steal() {
      const IT = Item.Type;
      for (const h of this.party) for (const i of h.items) if (i.magical() && i.type !== IT.SCROLL && i.type !== IT.HEALING_POTION) { FAD.removeVal(h.items, i); this.logLine('Robo', i.name + ' de ' + h.name); return true; }
      for (const h of this.party) { const i = h.firstItem(IT.SCROLL); if (i != null) { FAD.removeVal(h.items, i); this.logLine('Robo', i.name + ' de ' + h.name); return true; } }
      for (const h of this.party) { const i = h.firstItem(IT.HEALING_POTION); if (i != null) { FAD.removeVal(h.items, i); this.logLine('Robo', 'una poción de ' + h.name); return true; } }
      for (const h of this.party) if (h.alive() && h.weapons.length > 1) { const w = h.weapons[h.weapons.length - 1]; if (w !== h.weapon) { h.weapons.splice(FAD.indexOfEq(h.weapons, w), 1); this.logLine('Robo', w.name() + ' de ' + h.name); return true; } }
      for (const h of this.party) for (const i of h.items) if (i.type === IT.GEM || i.type === IT.JEWELRY) { FAD.removeVal(h.items, i); this.logLine('Robo', i.name + ' de ' + h.name); return true; }
      if (this.spendable() > 0) { const t = this.loseGold(10); this.logLine('Robo', t + ' gp'); return true; }
      return false;
    },

    // ---------------------------------------------------------------- COMBATE (p.48-53)
    beginCombat() {
      const e = this.cur; this._phase = Phase.COMBAT; this.round_ = 0; this.endState = End.NONE;
      if (!e.fought) { e.fought = true; this.battleStart(e); }
      if (this.checkDefeat()) return;
      this.combatPrompt();
    },
    battleStart(e) {
      if (e.def.has('GAZE_STONE')) {
        for (const h of this.party.slice()) if (h.active()) { const s = this.res.save('Mirada de Medusa (' + h.name + ')', h.cls === HeroClass.ROGUE ? idiv(h.level, 2) : 0, 4); if (!s.success) { h.petrified = true; this.logLine('Combate', h.name + ' se convierte en piedra (hasta una Bendición).'); } }
      }
      if (e.def.has('GAZE_LIFE')) for (const h of this.party.slice()) if (h.active()) { const s = this.res.save('Mirada del Catoblepas (' + h.name + ')', 0, 4); if (!s.success) this.damage(h, 1, 'la mirada del catoblepas'); }
      if (e.def.has('CHAOS_POWERS')) {
        e.chaos = Tables.chaosPower(this.d6('Poderes del Señor del Caos'));
        this.logLine('Combate', 'Poder del Señor del Caos: ' + ({ NONE: 'ninguno', EVIL_EYE: 'mal de ojo', ENERGY_DRAIN: 'drenaje de energía', HELLFIRE: 'estallido infernal' })[e.chaos.name] + '.');
        if (e.chaos === Chaos.EVIL_EYE) for (const h of this.party) if (h.active()) { const s = this.res.save('Mal de ojo (' + h.name + ')', 0, 4); if (!s.success) { h.evilEye = true; this.logLine('Combate', h.name + ' sufre -1 a todas sus Defensas.'); } }
        if (e.chaos === Chaos.HELLFIRE) for (const h of this.party.slice()) if (h.active()) { const s = this.res.save('Estallido infernal (' + h.name + ')', h.cls === HeroClass.CLERIC ? idiv(h.level, 2) : 0, 6); if (!s.success) this.damage(h, 2, 'el estallido infernal'); }
      }
    },
    /** Huida (p.66): el grupo escapa hacia la zona anterior; no necesita puerta. */
    canFlee() { const t = this.currentTile(); return t != null && t.parent >= 0 && this.cur != null && !this.cur.webs && !this.cur.def.has('NO_COMBAT'); },
    /** Retirada (p.66): además hace falta una puerta que cerrar entre el grupo y los monstruos; con una abertura no hay retirada. */
    canWithdraw() { return this.canFlee() && this.map.doorToParent(this.currentTile()); },
    combatPrompt() {
      this._phase = Phase.COMBAT;
      this.ask('Combate — ronda ' + (this.round_ + 1) + ': ' + this.cur.summary());
      this.promptKind = PromptKind.COMBAT;
      this.offer('round', 'Resolver la ronda', () => this.playRound());
      if (this.canFlee()) {
        if (this.canWithdraw()) this.offer('withdraw', 'Retirada ordenada (cada monstruo golpea una vez, +1 a la Defensa)', () => this.retreat(false, false));
        this.offer('flee', 'Huida (cada monstruo golpea una vez, sin escudo)', () => this.retreat(true, false));
        const lh = this.luckyHalfling();
        if (lh != null && this.activeIdx().includes(this.party.indexOf(lh))) this.offer('flee_luck', 'Huida: ' + lh.name + ' gasta 1 de Suerte y escapa sin recibir ataques (quedan ' + lh.luck + ', p.18)', () => this.retreat(true, true));
      }
    },
    retreat(flee, useLuck) {
      const e = this.cur;
      this.cue(Cue.Kind.RETREAT, flee ? '¡El grupo huye!' : 'El grupo se retira', 'Cada monstruo golpea una vez', -1);
      this.logLine('Combate', flee ? '¡El grupo huye!' : 'El grupo se retira.');
      const spared = new Set();
      const lucky = flee && useLuck ? this.luckyHalfling() : null;
      if (lucky != null && this.activeIdx().includes(this.party.indexOf(lucky))) { lucky.luck--; spared.add(this.party.indexOf(lucky)); this.logLine('Combate', lucky.name + ' gasta un punto de Suerte: escapa sin recibir ataques (p.18).'); }
      const n = e.def.isMinionLike() ? e.count : e.attacks;
      for (const s of spared) this.away.add(s);
      if (!e.def.has('NO_COMBAT')) for (const t of this.assignTargets(n, flee, false)) this.monsterAttack(t, e, !flee, e.def.damage, flee ? 0 : 1);
      for (const s of spared) this.away.delete(s);
      if (this.checkDefeat()) return;
      this.leaveFallenBehind(this.curTile);
      this.endCombatCleanup();
      const t = this.map.tiles[this.curTile];
      if (e.wandering) this.cur = null;
      this.curTile = t.parent; this.cur = null;
      this.logLine('Combate', 'El grupo regresa a ' + (this.map.tiles[this.curTile].corridor() ? 'el pasillo' : 'la sala') + ' #' + (this.curTile + 1) + '.');
      this._phase = Phase.EXPLORE;
      this.resume();
    },
    /**
     * p.66 y FAQ p.83: al escapar de una sala, los caídos que nadie carga quedan allí con su equipo y su tesoro; no se reparten
     * hasta volver a entrar y vencer a los monstruos (recoverFallen). Un caído que ya se cargaba sigue con su portador.
     */
    leaveFallenBehind(tile) {
      for (let i = 0; i < this.party.length; i++) { const h = this.party[i];
        if (!h.dead || this.carrying.has(i) || this.bodiesOut.has(i) || h.lootLeftAt >= 0) continue;
        h.lootLeftAt = tile;
        this.logLine('Caídos', 'El cuerpo de ' + h.name + ' queda en la sala #' + (tile + 1) + ' con su equipo y su tesoro: hay que volver y vencer a los monstruos para recuperarlo (p.66).');
      }
    },
    /** Recupera lo que quedó en la sala cuando el grupo vuelve y ya no hay monstruos en ella (p.66). */
    recoverFallen(tile) {
      if (tile < 0 || this.tileEnc.has(tile)) return;
      for (const h of this.party) if (h.lootLeftAt === tile) { h.lootLeftAt = -1; this.logLine('Caídos', 'El grupo recupera el cuerpo de ' + h.name + ', su equipo y su tesoro (p.66).'); }
    },
    /** FAQ p.83: el equipo de un compañero se puede tomar si está vivo, o si su cuerpo está con el grupo y no fue ya repartido. */
    canTakeFrom(a, from) { return a.alive() || (!this.bodiesOut.has(from) && a.lootLeftAt < 0); },
    /** ¿El cuerpo de este caído quedó abandonado en una sala? (p.66) Devuelve la sala, o -1. */
    fallenLeftAt(hero) { return hero < 0 || hero >= this.party.length ? -1 : this.party[hero].lootLeftAt; },
    endCombatCleanup() {
      for (const h of this.party) { h.protect = false; h.evilEye = h.evilEye && this.cur != null && this.endState !== End.KILLED; }
      this.away.clear(); this.poisonedThisFight.clear(); this.firstOrder.length = 0;
      if (this.lanternOut_) this.reassignLantern();
    },
    /** Si todos los héroes en pie están fuera de la sala (Anillo/Escape), el grupo se reúne atrás y el encuentro queda pendiente. */
    groupGone() {
      if (this.activeIdx().length) return false;
      for (const h of this.party) if (h.active()) {
        this.logLine('Combate', 'Los héroes que quedaban se han puesto a salvo: el grupo se reúne fuera de la sala.');
        const e = this.cur; this.endCombatCleanup();
        const t = this.map.tiles[this.curTile];
        let onlySeparated = true; for (let i = 0; i < this.party.length; i++) if (this.party[i].active() && !this.separated.has(i)) onlySeparated = false;
        if (onlySeparated) { this.curTile = 0; this.atEntrance(); }
        else if (t.parent >= 0) this.curTile = t.parent;
        if (e != null && e.wandering) this.tileEnc.delete(e.tile);
        this.cur = null; this._phase = Phase.EXPLORE; this.resume();
        return true;
      }
      return false;
    },
    playRound() {
      if (this.groupGone()) return;
      const e = this.cur;
      this.round_++; this.stats.rounds++;
      this.cue(Cue.Kind.ROUND, 'Ronda ' + this.round_, e.summary(), -1);
      const acted = new Set();
      // CORE p.29, p.61, p.69: si los monstruos van primero (reacción «Lucha», sorpresa, errantes), en la primera ronda atacan
      // ellos y después actúan los héroes, salvo arcos y hondas, que disparan una vez antes (p.20, p.23); sólo se usan en el primer turno (p.62).
      if (e.monstersFirst && this.round_ === 1) {
        this.heroPhase(acted, true);
        if (this.endState === End.NONE) this.monsterPhase();
        if (this.endState === End.NONE && !this.checkDefeat()) this.heroPhase(acted, false);
      } else {
        this.heroPhase(acted, false);
        if (this.endState === End.NONE) this.monsterPhase();
      }
      if (e.secretSurprise && this.round_ === 1) { e.level += e.surpriseDrop; e.surpriseDrop = 0; e.secretSurprise = false; }
      if (this.checkDefeat()) return;
      if (this.endState !== End.NONE) { this.combatOver(); return; }
      if (this.groupGone()) return;
      this.combatPrompt();
    },
  });
  Game.goldLoot = (g) => new Enc.Loot('gold', g, null, g + ' gp', 0, 0, null, null);
  Game.noMagicKind = (e) => e.def.has('NO_MAGIC_2D6') ? 2 : e.def.has('NO_MAGIC') ? 1 : 0;
  Game.spellName = (s) => ({ BLESSING: 'Bendición', FIREBALL: 'Bola de fuego', LIGHTNING_BOLT: 'Rayo', SLEEP: 'Sueño', ESCAPE: 'Escape', PROTECT: 'Protección' })[s.name];
  Game.prototype.spellName = Game.spellName;
  Game.bossChoices = () => { const l = Monsters.BOSSES.slice(); for (const d of Monsters.WEIRD) if (!d.has('NO_COMBAT')) l.push(d); return l; };
  Game.spellsFor = (h) => Tables.Spell.values().filter(s => s !== Spell.BLESSING || h.cls === HeroClass.WIZARD);
})(globalThis.FAD);
