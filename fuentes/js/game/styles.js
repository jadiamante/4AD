/*
 * styles.js — Hoja de estilos del juego: portada (TitlePanel), asistente y tienda (SetupPanel), resultados, mesa de juego
 * con las proporciones de GamePanel (columnas de 310 y 390 px, planilla de 230 px, historial de 190 px, decisión al 60 %
 * del alto), tarjetas de héroe y enemigo, planilla, ventana del dado, fichas, mochila, hoja de registro y diálogos.
 * Todo en rem: la escala la fija el motor según el dispositivo (celular, tablet, escritorio o TV).
 */
(function (FAD) {
  'use strict';
  GameEngine.ui.addStyles('fad-game', `
h1, h2, h3, h4 { font-family: var(--font-title); font-weight: 700; letter-spacing: .02em; }
h1 { font-size: 1.9rem; } h2 { font-size: 1.35rem; } h3 { font-size: 1.06rem; } h4 { font-size: .95rem; margin-top: .8em; }
.card > h3:first-child { margin-top: 0; }
.big { font-size: 1.2em; }
.row.between { justify-content: space-between; } .row.nav { justify-content: flex-end; margin-top: 1rem; }
label.fld { display: flex; flex-direction: column; gap: .2rem; font-size: .9em; color: var(--sub); }

/* ================================================================ portada (TitlePanel) */
.title-screen { --pw: clamp(4.375rem, 11.11vw, 7.5rem); flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: safe center; gap: .5rem;
  padding: 1.375rem 1rem 1rem; overflow: auto; min-height: 0;
  background: radial-gradient(circle max(16.25rem, min(55vw, 38.75rem)) at 50% 22%, rgba(227,166,74,.27), transparent 100%), linear-gradient(#1B1420, #0A0D12); }
[data-theme="light"] .title-screen { background: radial-gradient(circle max(16.25rem, min(55vw, 38.75rem)) at 50% 22%, rgba(168,95,0,.35), transparent 100%), linear-gradient(#F1E9D8, #D9CDB4); }
.title-top { display: flex; flex-direction: column; align-items: center; gap: 0; }
.title-pics { display: flex; gap: .875rem; justify-content: center; margin-bottom: 1.4rem; }
.title-pics .portrait { width: var(--pw); height: calc(var(--pw) * 1.3); border-radius: .4375rem; }
.title-text { font: 700 clamp(1rem, min(6.67vw, calc((100vw - 2.5rem) / 16.5)), 3.75rem)/1.1 var(--font-title); white-space: nowrap; color: #F2C14E; text-shadow: 3px 3px 0 rgba(0,0,0,.47); text-align: center; margin: 0; letter-spacing: .01em; }
[data-theme="light"] .title-text { color: #7A4B0C; }
.title-sub { color: var(--text); text-align: center; font-size: 1.35rem; margin-top: .875rem; }
.title-menu { display: flex; flex-direction: column; gap: .625rem; width: min(17.5rem, 100%); margin: 1.25rem 0 .5rem; }
.title-menu .btn { width: 100%; min-height: clamp(2.125rem, 6.2vh, 3.25rem); margin: 0; }
.title-foot { text-align: center; display: flex; flex-direction: column; gap: .2rem; margin-top: auto; padding-top: .75rem; }
.title-foot .foot-name { color: var(--accent); font: 700 1rem var(--font-title); letter-spacing: .03em; }
.title-foot .foot-ver { color: var(--text); font-size: 1.01rem; font-weight: 700; }
.title-foot > div:last-child { color: var(--sub); font-size: .81rem; max-width: 48rem; }
@media (max-height: 560px) { .title-pics { display: none; } .title-sub { margin-top: .4rem; font-size: 1.1rem; } }
[data-device="phone"] .title-sub { font-size: 1.05rem; }
[data-device="tv"] .title-menu { width: min(22rem, 100%); }

/* ================================================================ asistente, tienda y resultados */
.setup-screen, .results-screen { flex: 1; overflow: auto; padding: 1.25rem .875rem 2.5rem; min-height: 0; }
.setup-col, .results-screen > * { max-width: 54rem; margin: 0 auto; }
[data-device="tv"] .setup-col, [data-device="tv"] .results-screen > * { max-width: 64rem; }
.brand { color: var(--accent); margin-bottom: 0; }
.steps { display: flex; gap: .5rem; flex-wrap: wrap; margin: .625rem 0 .875rem; color: var(--sub); }
.steps .on { color: var(--accent); font-weight: 700; } .steps .sep { opacity: .6; }
.chips .btn { padding: .3rem .625rem; }
.dot { width: .75rem; height: .75rem; border-radius: 50%; display: inline-block; flex: none; }
.shop-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr)); gap: .5rem; margin: .5rem 0; }
.shop-tile { background: var(--surface2); border: 1px solid var(--line); border-radius: .625rem; padding: .55rem .7rem; color: var(--text); font: inherit; text-align: left; cursor: pointer; min-height: 3rem; }
.shop-tile:hover, .shop-tile:focus-visible { border-color: var(--accent); outline: none; } .shop-tile.no { opacity: .5; cursor: default; }
.shop-top { display: flex; justify-content: space-between; gap: .5rem; } .price { color: var(--accent); font-weight: 700; white-space: nowrap; }
.shop-why { color: var(--sub); font-size: .85em; margin-top: .2rem; }
.stat-table { display: grid; grid-template-columns: auto auto; gap: .25rem 1.125rem; justify-content: start; margin: .5rem 0; }

/* ================================================================ mesa de juego (GamePanel) */
.game-screen { flex: 1; display: flex; flex-direction: column; min-height: 0; }
.header { display: flex; align-items: center; justify-content: space-between; gap: .625rem; min-height: 3.625rem; padding: .3125rem .75rem; flex-wrap: wrap;
  background: linear-gradient(var(--bg2), color-mix(in srgb, var(--bg2) 70%, var(--bg))); border-bottom: 1px solid var(--line); }
@supports not (background: color-mix(in srgb, red 10%, transparent)) { .header { background: var(--bg2); } }
.who { display: flex; gap: .625rem; align-items: center; min-width: 0; } .who > div { display: flex; flex-direction: column; min-width: 0; } .who small { color: var(--sub); }
.who b { font-size: 1.05rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.avatar { width: 2.25rem; height: 2.25rem; border-radius: 50%; display: grid; place-items: center; color: #fff; font-weight: 700; flex: none; box-shadow: inset 0 0 0 2px rgba(255,255,255,.25); }
.tools { display: flex; gap: .375rem; align-items: center; flex-wrap: wrap; } .grp { display: inline-flex; gap: .125rem; }
.tools .btn { min-height: 2.75rem; margin: 0; } .tools .btn.small { min-height: 2.75rem; padding: .3rem .75rem; }
.brand-head { display: flex; flex-direction: column; align-items: center; text-align: center; line-height: 1.15; margin: 0 auto; }
.brand-head b { font-family: var(--font-title); color: var(--accent); font-size: 1.05rem; letter-spacing: .04em; } .brand-head small { color: var(--sub); }
.body { flex: 1; min-height: 0; display: flex; gap: .625rem; padding: .625rem; }
.col { display: flex; flex-direction: column; min-height: 0; min-width: 0; gap: .625rem; }
.col > .card, .page > .card, .lower > .card { margin: 0; display: flex; flex-direction: column; min-height: 0; }
/* 0 · ancho: columnas de 310 y 390 px; planilla 230 px; historial 190 px; decisión al 60 % del alto (mínimo 330 px) */
.body.mode0 .left { width: 19.375rem; flex: none; } .body.mode0 .mid { flex: 1 1 auto; } .body.mode0 .right { width: 24.375rem; flex: none; }
.body.mode0 .party { flex: 1 1 auto; } .body.mode0 .logc { flex: 0 0 11.875rem; }
.body.mode0 .board { flex: 1 1 auto; } .body.mode0 .planilla { flex: 0 0 14.375rem; }
.body.mode0 .master { flex: 1 1 auto; min-height: 6rem; } .body.mode0 .decision { flex: 0 0 max(20.625rem, 60%); max-height: calc(100% - 6.6rem); }
/* 1 · medio: derecha = max(340 px, 40 %); decisión 58 % y tarjeta inferior 42 %; planilla 170 px */
.body.mode1 .mid { flex: 1 1 auto; } .body.mode1 .right { width: max(21.25rem, 40%); flex: none; }
.body.mode1 .board { flex: 1 1 auto; } .body.mode1 .planilla { flex: 0 0 10.625rem; }
.body.mode1 .decision { flex: 58 1 0; } .lower { flex: 42 1 0; display: flex; flex-direction: column; min-height: 0; gap: .375rem; }
.lower > .card { flex: 1 1 auto; }
/* 2 · angosto: pestañas; en «Mesa», el mapa arriba y la decisión abajo (320 px) */
.body.mode2 { flex-direction: column; padding: .375rem; gap: .375rem; }
.page { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: .375rem; }
.page > .card { flex: 1 1 auto; } .body.mode2 .page > .board { flex: 1 1 auto; min-height: 11rem; } .body.mode2 .page > .decision { flex: 0 1 20rem; min-height: 12rem; }
/* 3 · celular apaisado: mapa | pestañas */
.body.mode3 { padding: .375rem; gap: .375rem; } .body.mode3 .mid { flex: 1 1 52%; } .body.mode3 .right { flex: 1 1 48%; } .body.mode3 .board { flex: 1 1 auto; }
.tabs .btn { min-height: 2.375rem; }
.credit { text-align: center; font-size: .8rem; color: var(--sub); padding: .25rem .5rem; background: var(--bg2); border-top: 1px solid var(--line); }
.credit b { color: var(--accent); font-family: var(--font-title); }
[data-layout="narrow"] .credit .based, [data-layout="landscape"] .credit .based { display: none; }
[data-layout="landscape"] .credit { padding: .1rem .5rem; font-size: .7rem; }
[data-layout="landscape"] .header { min-height: 2.75rem; padding: .15rem .5rem; } [data-layout="landscape"] .tools .btn { min-height: 2.25rem; }
[data-layout="narrow"] .header, [data-layout="landscape"] .header { flex-wrap: nowrap; } [data-layout="narrow"] .who small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* ---- tablero */
.board { position: relative; background: var(--bg2); border: 1px solid var(--line); border-radius: .6875rem; overflow: hidden; min-height: 10rem; touch-action: none;
  box-shadow: inset 0 0 0 1px var(--card-shine), 0 3px 10px -3px var(--shadow); }
.board canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: grab; outline: none; }
.board:has(canvas:focus-visible), .board.map-mode { outline: 3px solid var(--accent); outline-offset: 2px; }
.board-flash { position: absolute; inset: 0; pointer-events: none; opacity: 0; }
.board .ge-tip { background: rgba(0,0,0,.82); color: #fff; border-color: rgba(255,255,255,.15); }

/* ---- decisión */
.decision > .scroll { padding-right: .125rem; }
.decision .opts { display: flex; flex-direction: column; gap: .375rem; margin: .5rem 0; padding: .2rem .25rem; }
[data-input="remote"] .decision .opts, [data-input="remote"] .decision .row, [data-input="remote"] .hero-card .row { padding: .35rem .5rem; } .decision .opts .btn { width: 100%; margin: 0; }
/* Botones de ancho completo (opciones de decisión y menú de portada): la marca de tecla queda anclada al borde izquierdo y
   el relleno izquierdo reserva su lugar. Selectores con más peso que cualquier otro relleno. */
.decision .opts > .btn.keyed .khint, .title-menu > .btn.keyed .khint { position: absolute; left: .5625rem; top: 50%; transform: translateY(-50%); margin: 0; }
.decision .opts > .btn.keyed, .title-menu > .btn.keyed { padding-left: 2.4rem; padding-right: 1.2rem; }
[data-input="touch"] .decision .opts > .btn.keyed, [data-input="touch"] .title-menu > .btn.keyed { padding-left: 1rem; padding-right: 1rem; }
.decision .opts .btn.linked { outline: 2px solid var(--accent); outline-offset: 2px; }
.decision .opts .btn.linked::before { opacity: 1; }
.decision > .scroll > .btn { width: 100%; }
.decision .row .btn { flex: 1 1 auto; }
.vote { border-left: 3px solid var(--line); padding: .25rem .5rem; margin: .375rem 0; }
.hero-act { border-left: 4px solid var(--line); background: var(--surface2); border-radius: .5rem; padding: .45rem .55rem; margin: .375rem 0; }
.hero-act .row .btn { flex: 0 1 auto; }
.enemy-card { display: flex; gap: .625rem; align-items: flex-start; width: 100%; text-align: left; background: var(--surface2); border: 1px solid var(--bad); border-radius: .625rem; padding: .5rem;
  color: var(--text); font: inherit; cursor: pointer; margin: .375rem 0; }
.enemy-card:hover, .enemy-card:focus-visible { filter: brightness(1.08); outline: 2px solid var(--accent); outline-offset: 1px; }

/* ---- grupo */
.hero-card { --pc: var(--accent); border-left: 4px solid var(--pc); background: var(--surface2); border-radius: .5625rem; padding: .5rem .625rem; margin: 0 0 .5rem; }
.hc-top { display: flex; gap: .5625rem; align-items: center; } .hc-txt { min-width: 0; } .hc-sub { font-size: .88em; }
.hero-card .portrait { width: 2.5rem !important; height: 2.5rem !important; }
.gear { font-size: .84em; color: var(--sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lifebar { height: .375rem; background: var(--line); border-radius: .1875rem; overflow: hidden; margin: .3rem 0; } .lifebar i { display: block; height: 100%; transition: width .3s; }
.hero-card .row .btn { flex: 1 1 auto; margin: 0; }

/* ---- Narrador, historial y planilla */
.narr-row { border-left: 3px solid var(--mood); padding: .25rem .5625rem; margin: 0 0 .5rem; display: flex; flex-direction: column; gap: .125rem; }
.log { font-size: .86em; } .log > div { padding: .0625rem 0; } .log .cat { color: var(--accent); font-weight: 700; }
.sheet { display: flex; flex-direction: column; gap: .375rem; }
.sh-entry { background: var(--surface2); border-radius: .5rem; padding: .375rem .5625rem; }
.sh-title { display: flex; gap: .4375rem; align-items: center; } .sh-title i { width: .5625rem; height: .5625rem; border-radius: 2px; flex: none; } .sh-title small { margin-left: auto; color: var(--sub); }
.sh-head { font-weight: 700; font-size: .85em; text-transform: uppercase; letter-spacing: .04em; margin-top: .25rem; }
.sh-sub { color: var(--sub); font-size: .85em; } .sh-line { color: var(--sub); font-size: .85em; }
.sh-roll { display: flex; align-items: center; gap: .3125rem; flex-wrap: wrap; margin: .1875rem 0; } .sh-roll .lab { font-size: .85em; color: var(--sub); } .sh-roll .tot { font-weight: 700; }
[data-device="tv"] .sh-roll .die svg, [data-device="tv"] .dice-sheet .die svg { width: 1.6rem; height: 1.6rem; }

/* ---- fichas, mochila, registro y diálogos */
.sheet-body .card { background: var(--surface2); }
/* Cartas de enemigos (ficha del monstruo y Bestiario): esquinas redondeadas, fondo blanco y borde de la mesa como en Java. */
.card-view { border-radius: .875rem; overflow: hidden; background: #FFFFFF; border: 1px solid var(--line); line-height: 0; }
.card-view img { width: 100%; height: auto; display: block; }
.monster-sheet { display: flex; gap: 1rem; align-items: flex-start; }
.monster-sheet .monster-card { flex: 0 1 23.75rem; min-width: 12rem; }
.monster-sheet .sheet-body { flex: 1 1 18rem; min-width: 0; }
[data-device="phone"] .monster-sheet, [data-orient="portrait"] .monster-sheet { flex-direction: column; align-items: stretch; }
[data-device="phone"] .monster-sheet .monster-card, [data-orient="portrait"] .monster-sheet .monster-card { flex: none; align-self: center; width: min(23.75rem, 100%); }
.bestiary h3 { margin: 1rem 0 .375rem; }
.pueblo h3 { margin: 1rem 0 .25rem; } .pueblo h3:first-of-type { margin-top: .75rem; } .pueblo p { margin: .25rem 0; }
.pueblo-row { padding: .25rem 0; gap: .75rem; }
.bestiary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .75rem; }
[data-device="tablet"] .bestiary-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
[data-device="phone"] .bestiary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.bestiary-cell { display: flex; flex-direction: column; gap: .25rem; align-items: stretch; text-align: left; background: none; border: 0; padding: .25rem; border-radius: 1rem; cursor: pointer; color: inherit; font: inherit; }
.bestiary-cell:hover .card-view, .bestiary-cell:focus-visible .card-view { outline: 2px solid var(--accent); outline-offset: 2px; }
.bestiary-cell .card-view { max-width: none !important; }
.undo-opts { margin-bottom: .5rem; } .undo-text { white-space: pre-wrap; background: var(--surface2); border-radius: .5rem; padding: .5rem .625rem; font: .88em/1.4 ui-monospace, monospace; max-height: 14rem; overflow: auto; }
.inventory .tabs { margin-bottom: .5rem; } .inv-body { border-top: 1px solid var(--line); padding-top: .375rem; }
.inventory input[type=number] { width: 8ch; }
.ledger .boxes { display: flex; gap: .25rem; flex-wrap: wrap; } .ledger .boxes span { width: 1.875rem; height: 1.875rem; border: 1px solid var(--line); border-radius: .375rem; display: grid; place-items: center; color: var(--sub); }
.ledger .boxes span.on { background: var(--accent); color: var(--accent-text); border-color: transparent; font-weight: 700; }
.led-row { display: grid; grid-template-columns: 7rem 1fr auto; gap: .625rem; padding: .3rem 0; border-bottom: 1px solid var(--line); font-size: .92em; }
[data-device="phone"] .led-row { grid-template-columns: 1fr; gap: .125rem; }
.settings .row > span:first-child { min-width: 9.5rem; }
.about { text-align: center; }
.catalog { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: .5rem; } .catalog canvas { width: 100%; height: auto; border-radius: .5rem; background: var(--bg2); }
.save-list { display: flex; flex-direction: column; gap: .375rem; margin: .5rem 0; max-height: 55vh; overflow: auto; }
[data-device="phone"] .save-list { max-height: none; }
.save-row { display: flex; gap: .625rem; align-items: center; justify-content: space-between; background: var(--surface2); border: 1px solid transparent; border-radius: .625rem; padding: .5rem .625rem; flex-wrap: wrap; }
.save-row.pick { cursor: pointer; } .save-row.sel { border-color: var(--accent); }
.save-txt { min-width: 0; flex: 1; } .save-top { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; } .save-btns { display: flex; gap: .375rem; flex-wrap: wrap; }
.chip { font-size: .78em; padding: .0625rem .5rem; border-radius: .625rem; color: #fff; }
.name-in { flex: 1; min-width: 10rem; }
.pack-row { border-bottom: 1px solid var(--line); padding: .375rem 0; }
.workshop .row { align-items: flex-end; } .mon-list { margin: .375rem 0; padding-left: 1.25rem; }
.tile-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr)); gap: .375rem; }
.tile-btn { padding: .25rem; background: var(--surface2); border: 1px solid var(--line); border-radius: .5rem; cursor: pointer; } .tile-btn:focus-visible, .tile-btn:hover { border-color: var(--accent); outline: none; } .tile-btn canvas { width: 100%; height: auto; display: block; }
.ask-dice { display: flex; gap: .5rem; flex-wrap: wrap; justify-content: center; margin: .625rem 0; }
.ask-die { width: 4rem; height: 4rem; font: 700 1.6rem var(--font-title); border-radius: .75rem; border: 1px solid var(--line); background: var(--surface2); color: var(--text); cursor: pointer; }
.ask-die:hover, .ask-die:focus-visible { border-color: var(--accent); color: var(--accent); outline: 2px solid var(--accent); outline-offset: 1px; }

/* ---- ventana del dado grande (DiceWindow) */
.dice-modal .modal { overflow: hidden; }
.dice-stage { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 26rem; cursor: pointer; user-select: none; }
[data-device="phone"] .dice-stage { min-height: 0; }
.dice-modal .modal-body { padding: 0; display: flex; } .dice-modal .modal-body > .dice-stage { flex: 1; }
.dice-bar { height: .375rem; background: var(--kind); flex: none; }
.dice-head { padding: .75rem 1.125rem .25rem; } .dice-head h2 { color: var(--kind); margin: 0; }
.dice-main { flex: 1; display: flex; gap: .75rem; padding: .5rem 1.125rem; min-height: 0; }
.dice-left { flex: 1.6; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.dice-canvas { flex: 1; width: 100%; min-height: 12rem; border-radius: .75rem; background: radial-gradient(circle at 50% 40%, var(--surface2), var(--bg)); }
/* Rótulo y total con alto fijo (una línea cada uno): el espacio queda reservado aunque estén vacíos o «Rodando…», así el
   lienzo de los dados no cambia de tamaño al aparecer o desaparecer el número. */
.dice-label { flex: none; height: 1.5rem; line-height: 1.5rem; margin-top: .375rem; color: var(--sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dice-total { flex: none; display: flex; gap: .625rem; align-items: baseline; height: 2.75rem; line-height: 1; overflow: hidden; white-space: nowrap; }
.dice-total b { font: 700 2.2rem/1.15 var(--font-title); } .dice-total span { overflow: hidden; text-overflow: ellipsis; } .rolling { color: var(--sub); font-style: italic; }
.dice-right { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.dice-sheet-title { font: 700 .85rem var(--font-title); letter-spacing: .12em; color: var(--sub); margin-bottom: .25rem; } .dice-sheet { flex: 1; overflow: auto; }
.dice-hint { text-align: center; color: var(--sub); font-size: .85rem; padding: .5rem; }
[data-device="phone"] .dice-main, [data-orient="portrait"][data-device="tablet"] .dice-main { flex-direction: column; } [data-device="phone"] .dice-right { flex: none; max-height: 34%; }
`);
})(globalThis.FAD);
