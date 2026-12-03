/*
 * styles.js — Hoja de estilos base del motor: tipografía y escala en rem (la fuente raíz la fija GameEngine.device),
 * fondo de ventana, botones con degradado, sombra y filo de luz, tarjetas redondeadas, campos de texto, ventanas modales,
 * menús emergentes, etiquetas flotantes, avisos, cartel a pantalla completa, pestañas segmentadas y barras de
 * desplazamiento finas. Los colores salen de las variables CSS que publica GameEngine.ui.applyPalette.
 * Adaptación por dispositivo con [data-device] (phone, tablet, desktop, tv) y [data-input] (touch, mouse, remote).
 */
(function (E) {
  'use strict';
  E.ui.addStyles('ge-base', `
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
html, body { margin: 0; height: 100%; }
body { background: var(--bg); color: var(--text); font-family: var(--font-body, system-ui, sans-serif); font-size: 1rem; line-height: 1.4;
  -webkit-tap-highlight-color: transparent; overflow: hidden; overscroll-behavior: none; }
#app { position: fixed; inset: 0; display: flex; flex-direction: column; min-height: 0;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  background: radial-gradient(ellipse 80% 80% at 15% -10%, var(--glow), transparent 70%), linear-gradient(var(--bg2), var(--bg)); }
h1, h2, h3, h4 { margin: .2em 0 .45em; line-height: 1.2; }
p { margin: .35em 0; }
.sub { color: var(--sub); } .small { font-size: .86em; } .accent { color: var(--accent); } .good { color: var(--good); } .warn { color: var(--warn); } .bad { color: var(--bad); }
.para { margin: .35em 0; }
.row { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; margin: .375rem 0; }
.scroll { overflow: auto; min-height: 0; flex: 1 1 auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
img { -webkit-user-drag: none; user-select: none; }

/* ---- barras de desplazamiento finas */
* { scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
::-webkit-scrollbar { width: .5rem; height: .5rem; } ::-webkit-scrollbar-thumb { background: var(--line); border-radius: .25rem; } ::-webkit-scrollbar-track { background: transparent; }

/* ---- botones: degradado vertical, sombra inferior, filo de luz interior y anillo de foco */
.btn { --b-top: var(--btn-top); --b-bot: var(--btn-bot); --b-top-h: var(--btn-top-h); --b-bot-h: var(--btn-bot-h); --b-edge: var(--btn-edge); --b-fg: var(--btn-fg); --b-shine: var(--btn-shine);
  position: relative; isolation: isolate; display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 2.625rem; margin: .1875rem 0;
  padding: .45rem 1rem; max-width: 100%; border: 1px solid var(--b-edge); border-radius: .5rem; color: var(--b-fg); background: linear-gradient(var(--b-top), var(--b-bot));
  box-shadow: 0 2px 0 rgba(0,0,0,.27), inset 0 0 0 1px var(--b-shine); font: 700 .98rem/1.15 var(--font-body, system-ui, sans-serif); text-align: center; cursor: pointer;
  user-select: none; -webkit-user-select: none; touch-action: manipulation; transition: transform .06s; }
[data-theme="light"] .btn { box-shadow: 0 2px 0 rgba(0,0,0,.13), inset 0 0 0 1px var(--b-shine); }
.btn::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: linear-gradient(var(--b-top-h), var(--b-bot-h)); opacity: 0; transition: opacity .16s ease-out; }
.btn.primary { --b-top: var(--pri-top); --b-bot: var(--pri-bot); --b-top-h: var(--pri-top-h); --b-bot-h: var(--pri-bot-h); --b-edge: var(--pri-edge); --b-fg: var(--pri-fg); --b-shine: var(--pri-shine); }
.btn.primary, .btn.tinted { text-shadow: 0 1px 0 rgba(0,0,0,.2); }
.btn.primary.tinted { --b-fg: #FFFFFF; }
.btn:hover:not([disabled])::before, .btn:focus-visible::before { opacity: 1; }
.btn:active:not([disabled]) { transform: translateY(1px); box-shadow: 0 1px 0 rgba(0,0,0,.2), inset 0 0 0 1px var(--b-shine); filter: brightness(.9); }
.btn:focus { outline: none; } .btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.btn[disabled] { cursor: default; opacity: .45; box-shadow: none; }
.btn .lbl { overflow: hidden; text-overflow: ellipsis; }
.btn.small { min-height: 2.125rem; padding: .3rem .7rem; font-size: .9rem; border-radius: .4375rem; }
.khint { flex: none; display: inline-grid; place-items: center; width: 1.25rem; height: 1.25rem; border-radius: .22rem; font: 700 .75rem/1 var(--font-body, sans-serif);
  background: color-mix(in srgb, currentColor 16%, transparent); border: 1px solid color-mix(in srgb, currentColor 43%, transparent); opacity: .85; text-shadow: none; }
@supports not (background: color-mix(in srgb, red 10%, transparent)) { .khint { background: rgba(127,127,127,.18); border-color: rgba(127,127,127,.5); } }
/* La marca de tecla va dentro del contenido del botón (elemento flex con su propio espacio): no depende del relleno del
   botón, así ningún estilo que lo cambie (botones chicos, fichas, barras) puede hacer que se encime con el texto. */
.btn .khint { position: static; margin-left: -.15rem; }
.linklike { background: none; border: 0; padding: 0; font: inherit; color: inherit; cursor: pointer; text-align: left; font-weight: 700; }
.linklike:hover u, .linklike:focus-visible u { color: var(--accent); } .linklike:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: .25rem; }

/* ---- tarjetas */
.card { position: relative; background: linear-gradient(var(--card-top), var(--surface)); border: 1px solid var(--line); border-radius: .6875rem; padding: .75rem .875rem; margin: 0 0 .625rem;
  box-shadow: inset 0 0 0 1px var(--card-shine), 0 3px 10px -3px var(--shadow); }

/* ---- campos */
input[type=text], input[type=number], input[type=search], textarea, select { background: var(--surface2); color: var(--text); border: 1px solid var(--line); border-radius: .5rem;
  padding: .45rem .6rem; font: inherit; min-width: 0; min-height: 2.5rem; }
input:focus, textarea:focus, select:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
input[type=radio], input[type=checkbox] { accent-color: var(--accent); width: 1.1rem; height: 1.1rem; margin: .15rem 0 0; flex: none; }
label.toggle { display: flex; gap: .5rem; align-items: flex-start; margin: .3rem 0; cursor: pointer; }

/* ---- pestañas segmentadas */
.seg { display: flex; gap: .25rem; } .seg .btn { flex: 1 1 0; min-width: 0; margin: 0; padding-left: .4rem; padding-right: .4rem; }

/* ---- retratos */
.portrait { flex: none; position: relative; border-radius: .4375rem; overflow: hidden; background: #F5F0E4; display: grid; place-items: center; box-shadow: 3px 4px 0 rgba(0,0,0,.35); }
.portrait img { width: calc(100% - 8px); height: calc(100% - 8px); object-fit: contain; display: block; }
.portrait span { font-weight: 700; font-size: 1.5em; color: #7A4B0C; }
.die { display: inline-flex; flex: none; }

/* ---- ventanas modales */
.modal-back { position: fixed; inset: 0; z-index: 200; background: rgba(0,0,0,.55); display: grid; place-items: center; padding: max(.875rem, env(safe-area-inset-top)) .875rem max(.875rem, env(safe-area-inset-bottom)); animation: ge-fade .15s; }
.modal { background: var(--surface); color: var(--text); border: 1px solid var(--line); border-radius: .875rem; box-shadow: 0 18px 60px rgba(0,0,0,.5), inset 0 0 0 1px var(--card-shine);
  width: min(40rem, 100%); max-height: 100%; display: flex; flex-direction: column; overflow: hidden; }
.modal.wide { width: min(62rem, 100%); } .modal.full { width: min(75rem, 100%); height: min(49rem, 100%); }
.modal-head { display: flex; align-items: center; gap: .625rem; padding: .75rem 1rem .375rem; } .modal-head h2 { margin: 0; flex: 1; font-size: 1.3rem; }
.modal-head .x { background: none; border: 0; color: var(--sub); font-size: 1.75rem; line-height: 1; cursor: pointer; min-width: 2.5rem; min-height: 2.5rem; border-radius: .5rem; }
.modal-head .x:hover, .modal-head .x:focus-visible { color: var(--text); background: var(--surface2); outline: none; }
.modal-body { padding: .5rem 1rem; overflow: auto; flex: 1 1 auto; min-height: 0; overscroll-behavior: contain; }
.modal-foot { display: flex; gap: .5rem; justify-content: flex-end; padding: .625rem 1rem .875rem; flex-wrap: wrap; } .modal-foot:empty { display: none; }
@keyframes ge-fade { from { opacity: 0; } }
[data-device="phone"] .modal-back { padding: 0; place-items: stretch; }
[data-device="phone"] .modal, [data-device="phone"] .modal.wide, [data-device="phone"] .modal.full { width: 100%; height: 100%; max-height: none; border-radius: 0; border: 0;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
[data-device="phone"] .modal-foot .btn { flex: 1 1 auto; }

/* ---- menú emergente */
.popup { position: fixed; z-index: 400; background: var(--surface); border: 1px solid var(--line); border-radius: .625rem; padding: .3rem; box-shadow: 0 8px 30px var(--shadow);
  max-width: min(28rem, 94vw); max-height: 70vh; overflow: auto; display: flex; flex-direction: column; }
.popup hr { border: 0; border-top: 1px solid var(--line); margin: .25rem 0; width: 100%; }
.pop-head { padding: .3rem .625rem; color: var(--sub); font-size: .85rem; }
.pop-item { background: none; border: 0; color: var(--text); font: inherit; text-align: left; padding: .45rem .75rem; border-radius: .375rem; cursor: pointer; min-height: 2.25rem; }
.pop-item:hover:not([disabled]), .pop-item:focus { background: var(--accent); color: var(--accent-text); outline: none; } .pop-item[disabled] { opacity: .5; cursor: default; }
[data-input="touch"] .pop-item { min-height: 2.75rem; }

/* ---- etiqueta flotante y avisos */
.ge-tip { position: absolute; z-index: 5; pointer-events: none; display: none; max-width: min(20rem, 90%); padding: .35rem .55rem; border-radius: .375rem; font-size: .85rem;
  background: var(--surface); color: var(--text); border: 1px solid var(--line); box-shadow: 0 4px 14px var(--shadow); }
#ge-toasts { position: fixed; bottom: calc(1rem + env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%); z-index: 500; display: flex; flex-direction: column; gap: .375rem; align-items: center; pointer-events: none; }
.toast { background: var(--surface); border: 1px solid var(--line); border-left: 4px solid var(--accent); color: var(--text); padding: .55rem .875rem; border-radius: .5625rem;
  box-shadow: 0 6px 22px var(--shadow); max-width: min(35rem, 92vw); transition: opacity .4s, transform .4s; }
.toast.warn { border-left-color: var(--warn); } .toast.bad { border-left-color: var(--bad); } .toast.good { border-left-color: var(--good); } .toast.out { opacity: 0; transform: translateY(8px); }

/* ---- cartel a pantalla completa */
.overlay { position: fixed; inset: 0; z-index: 300; cursor: pointer; touch-action: none; } .overlay canvas { width: 100%; height: 100%; display: block; }

/* ---- entrada por toque: objetivos más grandes */
[data-input="touch"] .btn { min-height: 2.875rem; }
[data-input="touch"] .khint { display: none; } [data-input="touch"] .btn.small { min-height: 2.5rem; }
/* ---- TV y control remoto: foco muy visible, sin depender del puntero */
[data-input="remote"] .btn:focus, [data-input="remote"] .pop-item:focus, [data-input="remote"] [tabindex]:focus, [data-input="remote"] .linklike:focus { outline: .2rem solid var(--accent); outline-offset: .2rem; }
[data-input="remote"] .btn:focus::before { opacity: 1; }
[data-input="remote"] .btn:focus { transform: scale(1.03); }
[data-input="remote"] * { cursor: none; }
.ge-reduced-motion *, .ge-reduced-motion *::before { animation: none !important; transition: none !important; }
`);
})(globalThis.GameEngine);
