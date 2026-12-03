/*
 * fx.js — Efectos de la mesa (equivale a fad.ui.Fx): qué sonido, temblor o destello del tablero corresponde a cada
 * cartel, la música según el ánimo del Narrador, la música de combate (combate.mp3 con el reproductor del motor),
 * los colores de dado según el tipo de tirada y el efecto animado de cada cartel.
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, E = globalThis.GameEngine, audio = E.audio;
  audio.trackUrl = FAD.MUSIC_URL || 'combate.mp3';

  // ------------------------------------------------------------------ dados: estilos por tipo de tirada (DieStyle)
  E.Dice3D.defineStyles({
    IVORY: { body: '#F2EAD7', pip: '#7A1420' }, CRIMSON: { body: '#B3202D', pip: '#FFF3E0' }, SAPPHIRE: { body: '#2456A6', pip: '#EAF2FF' },
    GOLD: { body: '#D9A93A', pip: '#3B2A05' }, EMERALD: { body: '#1E8A5A', pip: '#EFFFF6' }, VIOLET: { body: '#6B3FA6', pip: '#F6EEFF' },
  });
  UI.dieStyleFor = function styleFor(label) {
    const l = label.toLowerCase();
    if (l.includes('ataque') || l.includes('hechizo')) return 'CRIMSON';
    if (l.includes('defensa') || l.includes('trampa') || l.includes('salvaci') || l.includes('miedo') || l.includes('mirada') || l.includes('aliento')) return 'SAPPHIRE';
    if (l.includes('xp')) return 'GOLD';
    if (l.includes('tesoro') || l.includes('moneda') || l.includes('gema') || l.includes('joya') || l.includes('soborno')) return 'EMERALD';
    if (l.includes('moral') || l.includes('reacci')) return 'VIOLET';
    return 'IVORY';
  }


  // ------------------------------------------------------------------ efecto animado de cada cartel (preset del motor)
  const FX = { spell_fireball: 'fireball', spell_lightning_bolt: 'lightning', spell_sleep: 'sleep', spell_blessing: 'blessing', spell_protect: 'protect', spell_escape: 'escape',
    heal: 'heal', potion: 'potion', rage: 'rage', attack: 'slash', ranged: 'ranged', death: 'death', victory: 'victory', treasure: 'treasure', trap: 'trap', xp: 'xp' };
  UI.bannerFx = (tag) => { const p = FX[tag]; return p && E.gfx.BannerFx.has(p) ? p : null; };

  /** Coordinador de efectos de la mesa (Fx.java): sonidos por cartel, temblor y destello del tablero, música por ánimo y de combate. */
  class Fx {
    constructor() { this.mood = 'CALM'; this.sound = true; this.music = true; this.shake = true; this.combatMusic = true; this.inCombat = false; this.stage_ = null; this.audio = audio; }
    stage(s) { this.stage_ = s; }
    configure(sound, music, shake) { E.ui.clickSound = sound; this.sound = sound; this.music = music; this.shake = shake; audio.sound = sound; audio.musicOn = music; if (!music) audio.stopMusic(); else if (!this.inCombat || !this.combatMusic) audio.setMood(this.mood); }
    setCombatMusic(on) { this.combatMusic = on; audio.trackOn = on; this.applyCombat(); }
    applyCombat() { if (this.inCombat && this.combatMusic) audio.startTrack(); else if (!this.inCombat && audio.trackPlaying() && !this.combatMusic) audio.stopTrack(); if (!this.combatMusic && audio.trackPlaying()) audio.stopTrack(); }
    combatActive() { return audio.trackPlaying(); }
    combatEnd() { this.inCombat = false; if (audio.trackPlaying()) audio.fadeTrack(); if (this.music) setTimeout(() => audio.setMood(this.mood), 900); }
    combat(on) { this.inCombat = on; this.applyCombat(); }
    shutdown() { this.inCombat = false; audio.stopTrack(); audio.stopMusic(); }
    onMood(m) { this.mood = m.name || m; if (this.music) audio.setMood(this.mood); }
    onCue(c) {
      const k = c.kind.name;
      let s = ({ DOOR: 'DOOR', SEARCH: 'DOOR', TRAP: 'TRAP', TREASURE: 'TREASURE', ENCOUNTER: 'HIT', MONSTER: 'HIT', ATTACK: 'HIT', RAGE: 'HIT', SPELL: 'SPELL', HEAL: 'HEAL', POTION: 'HEAL', DEATH: 'DEATH', VICTORY: 'VICTORY', END: 'VICTORY', XP: 'LEVEL', ROUND: 'MISS', DEFENSE: 'MISS', MORALE: 'MISS', REACTION: 'MISS', RETREAT: 'MISS' })[k] || null;
      const special = ({ spell_fireball: 'FIREBALL', spell_lightning_bolt: 'LIGHTNING', spell_sleep: 'SLEEP', spell_blessing: 'BLESSING', spell_protect: 'PROTECT', spell_escape: 'ESCAPE', potion: 'POTION', rage: 'RAGE', attack: 'SLASH', ranged: 'ARROW', trap: 'TRAP_ALARM', treasure: 'COINS' })[c.fx || ''];
      if (special) s = special;
      if (s && this.sound) audio.play(s);
      if (this.stage_) {
        if (this.shake && (k === 'DEATH' || k === 'MONSTER' || k === 'TRAP')) this.stage_.shake(k === 'DEATH' ? 14 : 7);
        if (k === 'SPELL') this.stage_.flash('#9B6BFF'); else if (k === 'TREASURE' || k === 'VICTORY') this.stage_.flash('#F5C542'); else if (k === 'DEATH') this.stage_.flash('#E5484D');
      }
    }
    turn() { if (this.sound) audio.play('TURN'); }
    dice() { if (this.sound) audio.play('DICE'); }
  }
  UI.Fx = Fx;
  UI.audio = audio;
})(globalThis.FAD);
