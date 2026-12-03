/*
 * cards.js — Cartas de los enemigos (fad.ui.MonsterCards, fad.ui.Art y fad.ui.Bestiary de la versión de escritorio 1.3.2).
 *
 * Una carta por fila de las tablas de monstruos del CORE (Bichos p.43, Secuaces p.44-45, Jefes p.46-47, Extraños p.48-49),
 * incrustada en game.js como c_<id>. El motor juega con los datos del CORE (FAD.Monsters); este catálogo transcribe lo
 * impreso en cada carta para avisar en la ficha cuando difiere del CORE con fe de erratas.
 *
 * El retrato de cada enemigo es un recorte de la ilustración de su carta (mismas proporciones que Art.cardArt de Java). Los
 * recortes se generan una vez al arrancar en un lienzo y se sirven como blob: PNG (sin recomprimir); si el navegador no
 * puede generarlos, se muestra la inicial del monstruo como con cualquier retrato faltante.
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, el = UI.el;

  const card = (id, title, level, count, life, attacks, treasureRolls, treasureMod, react) => Object.freeze({ id, title, level, count, life, attacks, treasureRolls, treasureMod, react });
  const CARDS = Object.freeze([
    // Bichos y alimañas (p.43)
    card('rats', 'Ratas', 1, '3d6', 0, 0, 0, 0, '1-3:FLEE;4-6:FIGHT'),
    card('bats', 'Murciélagos vampiro', 1, '3d6', 0, 0, 0, 0, '1-3:FLEE;4-6:FIGHT'),
    card('swarmlings', 'Grupo de goblins', 3, '2d6', 0, 0, 1, -1, '1:FLEE;2-3:FLO;4:BRIBE5;5-6:FIGHT'),
    card('centipedes', 'Ciempiés gigantes', 3, 'd6', 0, 0, 0, 0, '1:FLEE;2-3:FLO;4-6:FIGHT'),
    card('frogs', 'Ranas vampiro', 4, 'd6', 0, 0, 1, -1, '1:FLEE;2-4:FIGHT;5-6:FTD'),
    card('skelrats', 'Ratas esqueléticas', 3, '2d6', 0, 0, 0, 0, '1-2:FLEE;3-6:FIGHT'),
    // Secuaces y esbirros (p.44-45)
    card('skelzomb', 'Esqueletos o Zombies', 3, 'd6+2', 0, 0, 0, 0, '1-6:FTD'),
    card('goblins', 'Goblins', 3, 'd6+3', 0, 0, 1, -1, '1:FLO;2-3:BRIBE5;4-6:FIGHT'),
    card('hobgoblins', 'Hobgoblins', 4, 'd6', 0, 0, 1, 1, '1:FLO;2-3:BRIBE10;4-5:FIGHT;6:FTD'),
    card('orcs', 'Orcos', 4, 'd6+1', 0, 0, 1, 0, '1-2:BRIBE10;3-5:FIGHT;6:FTD'),
    card('trolls', 'Trolls', 5, 'd3', 0, 0, 1, 0, '1-2:FIGHT;3-6:FTD'),
    card('fungi', 'Fungis', 3, '2d6', 0, 0, 1, 0, '1-2:BRIBED6;3-6:FIGHT'),
    // Jefes (p.46-47)
    card('mummy', 'Momia', 5, '1', 4, 2, 1, 2, '1-6:FIGHT'),
    card('orcbrute', 'Orco brutal', 5, '1', 5, 2, 1, 1, '1:BRIBET50;2-5:FIGHT;6:FTD'),
    card('ogre', 'Ogro', 5, '1', 6, 1, 1, 0, '1:BRIBET30;2-3:FIGHT;4-6:FTD'),
    card('medusa', 'Medusa', 4, '1', 4, 1, 1, 1, '1:BRIBE6D6;2:QUEST;3-5:FIGHT;6:FTD'),
    card('chaoslord', 'Señor del Caos', 6, '1', 4, 3, 2, 1, '1:FLO;2:FIGHT;3-6:FTD'),
    card('dragon', 'Dragón pequeño', 6, '1', 5, 2, 3, 1, '1:SLEEP;2-3:BRIBEDRAGON;4-5:FIGHT;6:QUEST'),
    // Monstruos extraños (p.48-49). La carta del Minotauro trae la tabla sin la fe de erratas: no cubre el 5.
    card('minotaur', 'Minotauro', 5, '1', 4, 2, 1, 0, '1-2:BRIBET60;3-4:FIGHT;6:FTD'),
    card('ironeater', 'Plaga del hierro', 3, '1', 4, 3, 0, 0, '1:FLEE;2-3:BRIBED6TOTAL;4-6:FIGHT'),
    card('chimera', 'Quimera', 5, '1', 6, 3, 1, 0, '1:BRIBET50;2-6:FIGHT'),
    card('catoblepas', 'Catoblepas', 4, '1', 4, 1, 1, 1, '1:FLEE;2-6:FIGHT'),
    card('spider', 'Araña gigante', 5, '1', 3, 2, 2, 0, '1-6:FIGHT'),
    card('gremlins', 'Gremlins invisibles', 0, '1', 0, 0, 0, 0, '1-6:FIGHT')]);

  /** Diferencias conocidas entre la carta impresa y el CORE con fe de erratas (manda el CORE). */
  const DIFFERENCES = Object.freeze({
    minotaur: 'La carta trae la tabla de reacciones original: 1-2 soborno, 3-4 lucha, 6 a muerte (sin el 5). '
      + 'La fe de erratas del CORE (p.48) la corrige a 3-5 lucha, y así juega el motor.',
  });

  const MonsterCards = FAD.MonsterCards = {
    CARDS,
    /** Esqueletos y zombis usan la carta de su fila (Esqueletos o Zombies). */
    canonical(id) { return id === 'skeletons' || id === 'zombies' ? 'skelzomb' : id; },
    card(id) { const k = MonsterCards.canonical(id); return CARDS.find(c => c.id === k) || null; },
    difference(id) { return Object.prototype.hasOwnProperty.call(DIFFERENCES, MonsterCards.canonical(id)) ? DIFFERENCES[MonsterCards.canonical(id)] : null; },
    /** Definición del motor de una carta (la que se usa en juego). */
    def(c) { return FAD.Monsters.byId(c.id); },
  };

  // ------------------------------------------------------------------ imágenes: carta completa y retrato recortado
  /** Carta del enemigo (data: URL), o null si no tiene carta (p. ej., la Estatua viviente). */
  UI.cardArt = (id) => id == null ? null : UI.art('c_' + MonsterCards.canonical(id));
  /** Recorte del recuadro de la ilustración, en fracciones de la carta (Art.cardArt de Java). */
  const CROP = Object.freeze({ x0: 0.078, x1: 0.927, y0: 0.180, y1: 0.602 });
  const portraits = new Map();
  /** Retrato del monstruo: la ilustración de su carta, o null (se muestra la inicial). */
  UI.monsterArt = (id) => id == null ? null : (portraits.get(MonsterCards.canonical(id)) || null);

  const cropOne = (id) => new Promise((resolve) => {
    const src = UI.art('c_' + id); if (!src || typeof Image === 'undefined' || typeof document === 'undefined') { resolve(); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight;
        const x0 = Math.trunc(w * CROP.x0), x1 = Math.trunc(w * CROP.x1), y0 = Math.trunc(h * CROP.y0), y1 = Math.trunc(h * CROP.y1);
        const cv = document.createElement('canvas'); cv.width = x1 - x0; cv.height = y1 - y0;
        cv.getContext('2d').drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
        cv.toBlob((b) => { if (b) portraits.set(id, URL.createObjectURL(b)); resolve(); }, 'image/png');
      } catch (e) { resolve(); }
    };
    img.onerror = () => resolve();
    img.src = src;
  });
  /**
   * Genera los retratos recortados de todas las cartas. El arranque espera a que terminen (con un tope de tiempo) para que el
   * primer encuentro ya muestre la ilustración; una carta que falla deja la inicial del monstruo.
   */
  UI.prepareMonsterArt = () => {
    const all = Promise.all(CARDS.map(c => cropOne(c.id)));
    return Promise.race([all, new Promise(r => setTimeout(r, 4000))]).catch(() => {});
  };

  /**
   * Carta con esquinas redondeadas y borde de la mesa (Fichas.cardView). El ancho se da en px de referencia y se convierte a
   * rem para que escale con el dispositivo; nunca supera el ancho de su contenedor.
   */
  UI.cardView = (id, width) => {
    const src = UI.cardArt(id); if (!src) return null;
    return el('div.card-view', { style: { width: '100%', maxWidth: (width / 16) + 'rem' } }, el('img', { src, alt: 'Carta de ' + (MonsterCards.card(id) || { title: id }).title, draggable: 'false' }));
  };

  // ------------------------------------------------------------------ Bestiario (fad.ui.Bestiary)
  const GROUPS = [['Bichos y alimañas (p.43)', 'VERMIN'], ['Secuaces y esbirros (p.44-45)', 'MINION'], ['Jefes (p.46-47)', 'BOSS'], ['Monstruos extraños (p.48-49)', 'WEIRD']];
  /** Todas las cartas agrupadas por tabla del CORE; un clic abre la ficha del monstruo. Sólo consulta: no toca la partida. */
  UI.bestiary = function () {
    const body = el('div.bestiary',
      el('p.sub', { text: 'Clic en una carta para ver su ficha. Los datos de juego son los del CORE con fe de erratas; si una carta impresa difiere, la ficha lo indica.' }));
    for (const [title, kind] of GROUPS) {
      body.append(el('h3', { text: title }));
      const grid = el('div.bestiary-grid');
      for (const c of CARDS) {
        const def = MonsterCards.def(c); if (!def || def.kind.name !== kind) continue;
        grid.append(el('button.bestiary-cell', { type: 'button', title: 'Ver la ficha de ' + def.name, onclick: () => UI.monsterSheet(def, null) },
          UI.cardView(c.id, 190) || el('b', { text: c.title }), el('span.sub', { text: def.name })));
      }
      body.append(grid);
    }
    UI.modal({ title: 'Bestiario: cartas de los enemigos', content: body, full: true, buttons: [{ label: 'Cerrar', primary: true }] });
  };
})(globalThis.FAD);
