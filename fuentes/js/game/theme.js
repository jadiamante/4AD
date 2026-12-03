/*
 * theme.js — Identidad visual y textos de la interfaz del juego: paletas clara y oscura (los mismos colores que
 * fad.ui.Theme de la versión de escritorio), tipografías, retratos de héroes, textos de clases, objetos y armas
 * (fad.ui.ClassInfo), colores de cada tipo de cartel y dibujo de las entradas de la planilla de tiradas.
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, E = globalThis.GameEngine, el = UI.el;

  // ------------------------------------------------------------------ paletas (mismos colores que la versión Java)
  UI.THEMES = {
    dark: { dark: true, bg: '#0D1016', bg2: '#161B25', surface: '#1B2029', surface2: '#262C38', text: '#EDEAE3', sub: '#9A9BA3', line: '#333948', accent: '#E3A64A', accentText: '#20150A', good: '#30B26B', warn: '#F5A623', bad: '#E5484D', floor: '#4A4F58', floorCorr: '#3C4149', wall: '#0B0E12', door: '#A0642D' },
    light: { dark: false, bg: '#F4F1EA', bg2: '#E9E4D8', surface: '#FFFEFB', surface2: '#EDE8DD', text: '#231F1A', sub: '#6F675B', line: '#D9D2C3', accent: '#A85F00', accentText: '#FFFFFF', good: '#30B26B', warn: '#F5A623', bad: '#E5484D', floor: '#CFC9BC', floorCorr: '#BDB7AA', wall: '#3A3732', door: '#A0642D' },
  };
  /** Aplica el tema claro u oscuro con el motor (variables CSS y colores de botones y tarjetas). */
  UI.applyTheme = (dark) => E.ui.applyPalette(dark ? UI.THEMES.dark : UI.THEMES.light);
  // Tipografías del juego (incrustadas en game.js): Cinzel para títulos y carteles, Alegreya Sans para el texto.
  E.ui.fonts = { title: 'Cinzel, "Alegreya Sans", serif', body: '"Alegreya Sans", system-ui, sans-serif' };
  if (typeof document !== 'undefined') { document.documentElement.style.setProperty('--font-body', E.ui.fonts.body); document.documentElement.style.setProperty('--font-title', E.ui.fonts.title); }

  // ------------------------------------------------------------------ ilustraciones (incrustadas en game.js)
  // Retratos de héroes (h_<clase>) y cartas de enemigos (c_<id>); los retratos de monstruos salen de las cartas (cards.js).
  UI.art = (key) => { const a = FAD.ART && Object.prototype.hasOwnProperty.call(FAD.ART, key) ? FAD.ART[key] : null; return a || null; };
  UI.heroArt = (cls) => UI.art('h_' + cls.name);

  // ------------------------------------------------------------------ textos de clases y objetos (ClassInfo)
  const { HeroClass, Armor, Item, Weapon } = FAD;
  UI.ClassInfo = {
    summary(c) {
      const arm = c.maxArmor === Armor.NONE ? 'sin armadura' : c.maxArmor === Armor.LIGHT ? 'armadura ligera' : 'armadura ligera o pesada';
      return 'Vida base ' + c.baseLife + ' + nivel · oro inicial ' + c.goldDice + 'd6 · ' + arm + (c.shield ? ' y escudo' : ', sin escudo') + ' · nivel máximo ' + c.maxLevel + '.';
    },
    special(c) {
      return ({
        WARRIOR: 'Ataque +nivel. Cualquier arma, armadura ligera o pesada y escudo. Empieza con armadura ligera, escudo y arma de mano (puede cambiar escudo y arma por un arma a dos manos o un arco) (p.11).',
        CLERIC: 'Ataque +½ nivel (+nivel completo contra no-muertos). Curación 3 veces por aventura: d6 + nivel a sí mismo o a un compañero, en cualquier momento, incluso en combate (ese turno no ataca). Bendición 3 veces por aventura. Armadura ligera o pesada, escudo, arma de mano, a dos manos u honda (p.12).',
        ROGUE: 'Defensa +nivel. Ataque +nivel sólo contra secuaces cuando el grupo los supera en número (puñalada por la espalda). Si encabeza la marcha detecta y desarma trampas (d6 + nivel, p.77). Fuerza cerraduras (p.78) y suma su nivel en acertijos (p.39). Sólo armadura ligera; cualquier arma salvo las pesadas; sin escudo (p.13).',
        WIZARD: 'Prepara 2 + nivel hechizos antes de la aventura (puede repetir el mismo) y suma su nivel al lanzarlos y en acertijos; no al Ataque con armas. Los hechizos ganados al subir de nivel se usan de inmediato. Sin armadura ni escudo; sólo armas ligeras u honda (p.14).',
        BARBARIAN: 'Ataque +nivel y mucha vida. Ataque de Ira una vez por aventura: tira 3 dados y se queda con el mejor; contra un jefe causa 2 heridas. No usa armadura pesada, objetos mágicos, pergaminos ni pociones, pero acepta la Curación del clérigo y el agua bendita (p.15).',
        ELF: 'Ataque +nivel. Prepara 1 hechizo por nivel y suma su nivel al lanzarlos, sólo con armadura ligera y sin escudo embrazado (puede llevarlo a la espalda y perder un ataque para embrazarlo). +1 al Ataque y a los hechizos contra orcos. Nivel máximo 3 (p.16).',
        DWARF: 'Ataque +nivel (no con arcos ni hondas), +1 contra goblins; Defensa +1 contra trolls, ogros y gigantes. Huele el oro: d6 + nivel con 6 o más revela el tesoro de los monstruos antes de decidir si se ataca. Recibe primero una moneda de cada reparto; con 2 o más enanos el grupo no puede sobornar. Vende gemas y joyas 20 % más caro. Nivel máximo 4 (p.17).',
        HALFLING: 'Suerte = nivel + 1 puntos por aventura: repite un Ataque o una Defensa fallidos (vale el segundo resultado) o escapa de un combate sin recibir ataques. Defensa +nivel contra gigantes, trolls y ogros. Sólo armadura ligera, armas ligeras y hondas; sin escudo. Nivel máximo 3 (p.18).',
      })[c.name];
    },
    item(it) {
      switch (it.type.name) {
        case 'SCROLL': return 'Pergamino' + (it.spell ? ' con el hechizo ' + FAD.Game.spellName(it.spell) : '') + '. Lo puede leer cualquier héroe salvo el bárbaro (p.15); sólo los lanzadores de conjuros suman su nivel a la tirada (reglas de 2016, p.41, p.87).';
        case 'WAND_OF_SLEEP': return 'Varita de Sueño: ' + it.uses + ' usos. Sólo mago y elfo (suman su nivel).';
        case 'FIREBALL_STAFF': return 'Bastón de Bola de fuego: ' + it.uses + ' usos. Sólo el mago.';
        case 'RING_OF_TELEPORT': return 'Anillo de Teletransporte: evita una Defensa al salir de la sala. Un uso; después vale d6+1 gp.';
        case 'FOOLS_GOLD': return 'Oro de Tontos: sirve para sobornar al próximo monstruo que pida dinero.';
        case 'HEALING_POTION': return 'Poción de curación: restaura toda la vida. Es una acción libre. El bárbaro no puede usarla.';
        case 'GEM': return 'Gema: vale ' + it.value + ' gp al terminar la aventura.';
        case 'JEWELRY': return 'Joya: vale ' + it.value + ' gp al terminar la aventura.';
        case 'ARROW_OF_SLAYING': return 'Flecha de matar: mata de un tiro al jefe designado. Hace falta un arco.';
        case 'HOLY_SYMBOL': return 'Símbolo sagrado: el clérigo cura con +2.';
        case 'BOOK_OF_SKALITOS': return 'Libro de Skalitos (recompensa épica).';
        case 'BLADE_POISON': return 'Veneno de hoja (un uso).';
        case 'BANDAGE': return 'Venda: devuelve 1 vida a un héroe herido, fuera de combate.';
        case 'HOLY_WATER': return 'Agua bendita: sana a un héroe; el bárbaro la acepta aunque no use pociones.';
        default: return 'Anillo gastado: ya no tiene poder.';
      }
    },
    weapon(w) {
      const t = ({ HAND: 'arma de mano', LIGHT: 'arma ligera (-1 al ataque)', TWO_HANDED: 'arma a dos manos (+1 al ataque; ocupa 2 manos)', BOW: 'arco (a distancia)', SLING: 'honda (a distancia)' })[w.size().name];
      return t + (w.crushing() ? ', contundente' : '') + (w.magicBonus() !== 0 ? ', mágica +' + w.magicBonus() : '');
    },
  };
  UI.armorName = (a) => a === Armor.NONE ? 'ninguna' : a === Armor.LIGHT ? 'ligera' : 'pesada';
  void HeroClass; void Item; void Weapon;

  /** Color de cada tipo de cartel (Planilla.color). */
  UI.cueColor = (k) => {
    const th = UI.th;
    switch (k.name) {
      case 'DOOR': case 'SEARCH': return th.accent; case 'TRAP': case 'RETREAT': return th.warn; case 'TREASURE': case 'XP': return '#E0A800';
      case 'ENCOUNTER': case 'MONSTER': case 'ATTACK': case 'RAGE': return th.bad; case 'ROUND': return '#5B6B7F'; case 'SPELL': return '#8A5CF5';
      case 'HEAL': case 'POTION': case 'END': return th.good; case 'DEFENSE': return '#3E7FBF'; case 'MORALE': return '#C98A00';
      case 'DEATH': return '#555B66'; case 'VICTORY': return '#2F9E5B'; case 'REACTION': return '#D1672A'; default: return th.sub;
    }
  };
  /** Etiqueta legible de una tirada (SheetView.label): traduce etiquetas internas y marca el 6 que explota (p.8). */
  UI.rollLabel = (r) => {
    let l = r.label.replace('Ataque vs Mayor', 'Ataque contra jefe').replace('Ataque vs minions', 'Ataque contra secuaces');
    const multi = /\b\d*d6\d*\b/.test(l) || l.includes('d66');
    if (!multi && r.faces.length > 1 && r.faces[0] === 6) l += ' · el 6 explota y se vuelve a tirar (p.8)';
    return l;
  };
  /** Dibuja una entrada de planilla (cartel, sus dados y las líneas que explican el resultado). */
  UI.sheetEntry = (e, opts) => {
    opts = opts || {};
    const col = UI.cueColor(e.kind);
    if (e.header) return el('div.sh-head', { style: { color: col } }, el('span', { text: e.title + (e.sub ? ' · ' + e.sub : '') }));
    const box = el('div.sh-entry');
    box.append(el('div.sh-title', el('i', { style: { background: col } }), el('b', { text: e.title }), opts.noNum ? null : el('small', { text: '#' + e.n })));
    if (opts.sub && e.sub) box.append(el('div.sh-sub', { text: e.sub }));
    const limit = opts.reveal == null ? Infinity : opts.reveal;
    e.rolls.forEach((r, i) => {
      if (i >= limit) return;
      const row = el('div.sh-roll');
      r.faces.slice(0, 6).forEach(f => row.append(UI.dieSvg(f, 22)));
      row.append(el('span.lab', { text: UI.rollLabel(r) }), el('span.tot', { text: '= ' + r.total }));
      box.append(row);
    });
    if (opts.lines !== false && limit >= e.rolls.length) for (const t of e.lines) box.append(el('div.sh-line', { text: t }));
    return box;
  };
})(globalThis.FAD);
