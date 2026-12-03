/*
 * prelude.js — Enlace del juego con el motor: el espacio de nombres FAD hereda de GameEngine (utilidades, JSON,
 * SplittableRandom, almacenamiento) y FAD.UI hereda de GameEngine.ui (kit de interfaz). Así el juego llama al motor
 * con sus propios nombres y agrega encima sólo sus reglas, contenidos y pantallas.
 */
(function (root) {
  'use strict';
  const E = root.GameEngine;
  if (!E || !E.mkEnum) throw new Error('Falta game-engine.js: debe cargarse antes que game.js.');
  const FAD = root.FAD = Object.create(E);
  FAD.UI = Object.create(E.ui || {});
})(typeof globalThis !== 'undefined' ? globalThis : window);
