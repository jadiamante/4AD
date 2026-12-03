/*
 * table.js — Sesión de mesa (fad.table.TableSession) y Narrador (fad.master.Narrador).
 * La mesa gestiona jugador activo, pase de turno, propuesta, deliberación, votación por mayoría, CPU y deshacer
 * por votación unánime; no toca reglas: al confirmar llama a Game.choose / setAction.
 * El Narrador cuenta y explica cada suceso en cuatro partes (qué pasó, por qué, dónde está la regla y qué significa).
 */
(function (FAD) {
  'use strict';
  const { mkEnum, Game } = FAD;

  const Stage = mkEnum(['IDLE', 'DELIBERATING', 'READY']);
  const Vote = mkEnum(['PENDING', 'AGREE', 'OBJECT']);

  class TableSession {
    constructor(game, names) {
      if (names.length === 0 || names.length > 4) throw new Error('entre 1 y 4 jugadores humanos');
      this.game = game; this.players = []; this.quickMode = false; this.passScreen = true;
      this.active_ = 0; this.proposal_ = null; this.proposer_ = -1; this.stage_ = Stage.IDLE; this.votes = new Map();
      this.awaitingPass_ = false; this.tableLog_ = []; this.onRewind = null;
      this.undoScope_ = Game.UndoScope.LAST; this.undoBy = -1; this.undoReason_ = ''; this.undoDesc = []; this.undoVotes = new Map();
      for (let i = 0; i < names.length; i++) this.players.push({ id: i, name: names[i], color: TableSession.COLORS[i] });
      this.heroReady_ = new Array(Math.max(4, game.party.length)).fill(false);
      this.autoAssign();
    }
    autoAssign() { for (let i = 0; i < this.game.party.length; i++) this.game.assignHeroPlayer(i, i % this.players.length); }
    ownerOf(hero) { const o = this.game.heroPlayerOf(hero); return o < 0 ? TableSession.CPU : o % this.players.length; }
    isCpu(hero) { return this.ownerOf(hero) === TableSession.CPU; }
    ownerName(hero) { return this.isCpu(hero) ? 'CPU' : this.players[this.ownerOf(hero)].name; }
    ownerColor(hero) { return this.isCpu(hero) ? TableSession.CPU_COLOR : TableSession.COLORS[this.ownerOf(hero)]; }
    active() { return this.players[this.active_]; }
    activeIndex() { return this.active_; }
    setActive(i) { if (i >= 0 && i < this.players.length) this.active_ = i; }
    restoreLog(lines) { this.tableLog_.length = 0; for (const l of lines) this.tableLog_.push({ seq: this.tableLog_.length + 1, text: l }); }
    stage() { return this.stage_; }
    proposal() { return this.proposal_; }
    proposer() { return this.proposer_; }
    awaitingPass() { return this.awaitingPass_; }
    tableLog() { return this.tableLog_; }
    voteOf(p) { return this.votes.has(p) ? this.votes.get(p) : Vote.PENDING; }
    solo() { return this.players.length === 1; }
    note(t) { this.tableLog_.push({ seq: this.tableLog_.length + 1, text: t }); }

    propose(playerId, optionId) {
      if (this.awaitingPass_ || playerId !== this.active_) return false;
      const opt = this.game.options().find(o => o.id === optionId);
      if (!opt) return false;
      this.proposal_ = optionId; this.proposer_ = playerId; this.votes.clear();
      this.note(this.players[playerId].name + ' propone: ' + opt.label);
      if (this.solo() || this.quickMode) this.stage_ = Stage.READY;
      else { this.stage_ = Stage.DELIBERATING; for (const p of this.players) if (p.id !== playerId) this.votes.set(p.id, Vote.PENDING); }
      return true;
    }
    agree(p) { return this.vote(p, Vote.AGREE); }
    object(p) { return this.vote(p, Vote.OBJECT); }
    vote(playerId, v) {
      if (this.stage_ !== Stage.DELIBERATING || playerId === this.proposer_ || !this.votes.has(playerId)) return false;
      this.votes.set(playerId, v);
      this.note(this.players[playerId].name + (v === Vote.AGREE ? ' está de acuerdo.' : ' objeta la propuesta.'));
      if ([...this.votes.values()].every(x => x === Vote.AGREE)) this.stage_ = Stage.READY;
      return true;
    }
    pendingVoters() { const n = []; for (const [k, v] of this.votes) if (v === Vote.PENDING) n.push(this.players[k].name); return n; }
    agreeAllPending(byPlayer) {
      if (this.stage_ !== Stage.DELIBERATING) return false;
      const p = this.pendingVoters(); if (p.length === 0) return false;
      for (const [k, v] of this.votes) if (v === Vote.PENDING) this.votes.set(k, Vote.AGREE);
      this.note('Acuerdo verbal de la mesa (' + p.join(', ') + '), registrado por ' + this.players[byPlayer].name + '.');
      if ([...this.votes.values()].every(x => x === Vote.AGREE)) this.stage_ = Stage.READY;
      return true;
    }
    withdraw() { if (this.stage_ !== Stage.IDLE) this.note('Se retira la propuesta.'); this.reset(); }
    confirm(playerId) { if (this.stage_ !== Stage.READY || playerId !== this.proposer_) return false; return this.execute(false); }
    votesFor() { return 1 + [...this.votes.values()].filter(x => x === Vote.AGREE).length; }
    votesAgainst() { return [...this.votes.values()].filter(x => x === Vote.OBJECT).length; }
    hasObjection() { return this.stage_ === Stage.DELIBERATING && this.votesAgainst() > 0; }
    allVoted() { return this.stage_ === Stage.DELIBERATING && ![...this.votes.values()].some(x => x === Vote.PENDING); }
    /** Regla de la mesa [INF]: gana la mayoría (el proponente vota a favor); en empate, 1d6 por bando con los dados de la mesa. */
    resolveDisagreement() {
      if (!this.allVoted()) return null;
      const f = this.votesFor(), a = this.votesAgainst(), who = this.players[this.proposer_].name;
      if (f > a) { this.note('Mayoría a favor (' + f + ' a ' + a + '): se ejecuta la propuesta de ' + who + '.'); const r = 'Gana la propuesta por mayoría (' + f + ' a ' + a + ').'; this.execute(false); return r; }
      if (a > f) { this.note('Mayoría en contra (' + a + ' a ' + f + '): se descarta la propuesta de ' + who + '.'); this.reset(); return 'La propuesta se descarta por mayoría en contra (' + a + ' a ' + f + '). Propongan otra opción.'; }
      let rf, ra, sb = 'Empate ' + f + ' a ' + a + '. Desempate con dados: ';
      const tie = () => 1 + Math.floor(Math.random() * 6);
      do { rf = tie(); ra = tie(); sb += 'a favor ' + rf + ' · en contra ' + ra + '; '; } while (rf === ra);
      if (rf > ra) { sb += 'gana la propuesta.'; this.note(sb); this.execute(false); }
      else { sb += 'se descarta la propuesta. Propongan otra opción.'; this.note(sb); this.reset(); }
      return sb;
    }
    override(playerId) { if (this.stage_ !== Stage.DELIBERATING || playerId !== this.proposer_) return false; return this.execute(true); }
    execute(forced) {
      const id = this.proposal_;
      if (forced) this.note(this.players[this.proposer_].name + ' mantiene su decisión pese a las objeciones.');
      this.note('Confirmado por la mesa.');
      this.reset();
      this.game.choose(id);
      this.heroReady_.fill(false);
      this.rotate();
      return true;
    }
    reset() { this.proposal_ = null; this.proposer_ = -1; this.stage_ = Stage.IDLE; this.votes.clear(); }
    rotate() {
      if (this.players.length === 1) return;
      this.active_ = (this.active_ + 1) % this.players.length;
      this.awaitingPass_ = this.passScreen;
      this.note('Turno de ' + this.players[this.active_].name + '.');
    }
    acknowledgePass(playerId) { if (!this.awaitingPass_ || playerId !== this.active_) return false; this.awaitingPass_ = false; return true; }
    passTo(playerId) {
      if (playerId < 0 || playerId >= this.players.length || playerId === this.active_ || this.stage_ !== Stage.IDLE) return false;
      this.active_ = playerId; this.awaitingPass_ = this.passScreen && this.players.length > 1; this.note('Turno de ' + this.players[this.active_].name + '.');
      return true;
    }
    setHeroAction(playerId, hero, a) {
      if (this.game.phase() !== Game.Phase.COMBAT || this.ownerOf(hero) !== playerId || !this.game.party[hero].active()) return false;
      this.game.setAction(hero, a); this.heroReady_[hero] = true;
      this.note(this.players[playerId].name + ' decide por ' + this.game.party[hero].name + '.');
      return true;
    }
    heroReady(playerId, hero) { if (this.game.phase() !== Game.Phase.COMBAT || this.ownerOf(hero) !== playerId) return false; this.heroReady_[hero] = true; return true; }
    isHeroReady(hero) { return this.isCpu(hero) || this.heroReady_[hero]; }
    roundReady() {
      if (this.quickMode || this.solo()) return true;
      for (let i = 0; i < this.game.party.length; i++) if (this.game.party[i].active() && !this.isHeroReady(i)) return false;
      return true;
    }
    // ---------------------------------------------------------------- deshacer por votación unánime
    undoPending() { return this.undoBy >= 0; }
    undoRequester() { return this.undoBy; }
    undoReason() { return this.undoReason_; }
    undoDescription() { return this.undoDesc; }
    undoVoteOf(p) { return this.undoVotes.has(p) ? this.undoVotes.get(p) : Vote.PENDING; }
    canRequestUndo() { return this.stage_ === Stage.IDLE && this.undoBy < 0 && this.game.canUndo(); }
    undoScope() { return this.undoScope_; }
    requestUndo(player, reason, scope = Game.UndoScope.LAST) {
      if (!this.canRequestUndo() || player < 0 || player >= this.players.length || !this.game.canUndo(scope)) return false;
      this.undoScope_ = scope;
      this.undoBy = player; this.undoReason_ = FAD.isBlank(reason) ? '(sin motivo indicado)' : reason.trim();
      this.undoDesc = this.game.undoDrops(scope).map(st => st.desc);
      this.undoVotes.clear(); for (const p of this.players) if (p.id !== player) this.undoVotes.set(p.id, Vote.PENDING);
      this.note(this.players[player].name + ' pide deshacer: ' + this.undoDesc.join('; ') + '. Motivo: ' + this.undoReason_);
      return this.checkUndo();
    }
    undoVote(player, agree) {
      if (this.undoBy < 0 || !this.undoVotes.has(player)) return false;
      this.undoVotes.set(player, agree ? Vote.AGREE : Vote.OBJECT); this.note(this.players[player].name + (agree ? ' está de acuerdo con deshacer.' : ' NO está de acuerdo con deshacer.'));
      return this.checkUndo();
    }
    cancelUndo() { if (this.undoBy >= 0) { this.note('Se retiró el pedido de deshacer.'); this.clearUndo(); } }
    clearUndo() { this.undoBy = -1; this.undoReason_ = ''; this.undoDesc = []; this.undoVotes.clear(); }
    names(v) { const n = []; for (const [k, x] of this.undoVotes) if (x === v) n.push(this.players[k].name); return n.length === 0 ? 'nadie' : n.join(', '); }
    checkUndo() {
      const vals = [...this.undoVotes.values()];
      if (vals.includes(Vote.OBJECT)) {
        const txt = 'Pedido de deshacer RECHAZADO. Lo solicitó ' + this.players[this.undoBy].name + ' (' + this.undoDesc.length + ' paso(s): ' + this.undoDesc.join('; ') + '). Motivo: ' + this.undoReason_ + '. A favor: ' + this.players[this.undoBy].name + (vals.includes(Vote.AGREE) ? ', ' + this.names(Vote.AGREE) : '') + '. En contra: ' + this.names(Vote.OBJECT) + '. La partida sigue igual.';
        this.note(txt); this.game.note('Deshacer', txt); this.clearUndo(); return false;
      }
      if (vals.includes(Vote.PENDING)) return false;
      const lines = this.game.undoLogLines(this.undoScope_), desc = this.undoDesc, by = this.players[this.undoBy].name, reason = this.undoReason_;
      const who = this.players[this.undoBy].name + (this.undoVotes.size === 0 ? '' : ', ' + this.names(Vote.AGREE));
      const ng = this.game.rewound(this.undoScope_); if (ng == null) { this.clearUndo(); return false; }
      let sb = 'Jugada DESHECHA por unanimidad (' + who + '). La pidió ' + by + '. Motivo: ' + reason + '. Se anuló: ' + desc.join('; ') + '.';
      if (lines.length) { sb += ' Historial anulado: '; for (let i = 0; i < Math.min(lines.length, 10); i++) sb += (i === 0 ? '' : ' | ') + lines[i]; if (lines.length > 10) sb += ' | … (' + (lines.length - 10) + ' líneas más)'; }
      ng.note('Deshacer', sb); this.note(sb);
      this.rebind(ng); this.clearUndo();
      if (this.onRewind != null) this.onRewind(ng);
      return true;
    }
    rebind(g) { this.game = g; this.stage_ = Stage.IDLE; this.proposal_ = null; this.proposer_ = -1; this.votes.clear(); this.awaitingPass_ = false; this.heroReady_.fill(false); }
  }
  TableSession.Stage = Stage; TableSession.Vote = Vote;
  TableSession.CPU = -1; TableSession.CPU_COLOR = 0x8B98A5;
  TableSession.COLORS = [0xE5484D, 0x3E8BFF, 0x30B26B, 0xF5A623];
  FAD.TableSession = TableSession;

  // ================================================================== NARRADOR
  const Mood = mkEnum(['CALM', 'TENSION', 'COMBAT', 'VICTORY', 'DEATH', 'TREASURE', 'DANGER', 'MAGIC']);
  const STYLES = new Map();
  const st = (cat, mood, rule, why, next, ...stories) => STYLES.set(cat, { mood, rule, why, next, stories });
  const M = Mood;
  st('Aventura', M.CALM, 'p.7, p.52-55', 'La mazmorra se genera sola, sala por sala, con las tablas del libro; la misión por defecto es hallar y vencer al Jefe Final.', 'Abran puertas para descubrir la mazmorra; cuando no queden puertas, la última sala trae al Jefe Final.', 'Las antorchas chisporrotean y el grupo cruza el umbral.', 'Un aire frío sube desde las profundidades.', 'La aventura comienza.');
  st('Preparación', M.CALM, 'p.9-18', 'Cada clase define vida, armadura, armas y habilidades; el oro inicial se tira según la clase.', 'Revisen el equipo de cada héroe antes de entrar.', 'Cada héroe revisa su equipo antes de la marcha.');
  st('Tienda', M.CALM, 'p.19-24', 'El equipo se compra a precio de lista y se vende a la mitad; las armas y armaduras dependen de la clase.', 'El oro que no se gasta lo conserva cada héroe.', 'El tendero cuenta las monedas con desconfianza.');
  st('Mapa', M.TENSION, 'p.32-37, p.52', 'Al abrir una puerta se tira d66 para la forma de la nueva sala o pasillo y se dibuja en el mapa.', 'La nueva zona puede traer monstruos, tesoro o nada: se tira su contenido.', 'Una puerta cruje y revela un nuevo espacio.', 'El grupo avanza con cautela.', 'Las sombras se retiran un instante.');
  st('Sala', M.TENSION, 'p.38-39', 'El contenido de cada sala sale de la tabla de 2d6 (en pasillos algunas filas cambian).', 'Si está vacía se puede buscar; si hay algo especial, el grupo decide si interactúa.', 'El grupo examina la estancia.', 'Los pasos resuenan en la piedra.');
  st('Camino', M.CALM, 'p.54', 'Volver sobre los propios pasos cuesta una tirada por cada zona cruzada: con un 1 aparecen monstruos errantes.', 'Cuanto más lejos esté la salida, más riesgo al retirarse.', 'El grupo desanda lo andado.');
  st('Errantes', M.DANGER, 'p.69', 'Los monstruos errantes salen de su propia tabla y atacan primero: no se tira reacción.', 'Prepárense para pelear: el monstruo actúa antes que el grupo.', 'Algo se mueve en la oscuridad detrás del grupo.', '¡No están solos!');
  st('Encuentro', M.DANGER, 'p.26-29, p.61', 'Al ver monstruos el grupo puede atacar primero o esperar su reacción (tabla de cada criatura).', 'Atacar ya da la iniciativa; esperar puede evitar la pelea (soborno, huida, trato).', 'Ojos brillan entre las sombras.', 'Una amenaza se alza ante el grupo.');
  st('Reacción', M.TENSION, 'p.29-31', 'La reacción de cada monstruo sale de un d6 en su propia tabla: huir, sobornar, pelear, luchar hasta la muerte…', 'La reacción decide si hay pelea y si los monstruos prueban la moral.', 'Las criaturas deciden su actitud.', 'Todo depende de un golpe de dados.');
  st('Soborno', M.TENSION, 'p.29-30', 'Pagar el soborno pedido deja pasar al grupo; el encuentro cuenta como superado.', 'El oro se descuenta de los héroes que lo llevan.', 'El oro cambia de manos.');
  st('Trato', M.CALM, 'p.72', 'El secreto «Trato con un monstruo» permite pasar sin pelear, pero sin botín.', 'El grupo sigue sin heridas ni tesoro de ese encuentro.', 'Un pacto silencioso evita la sangre.');
  st('Combate', M.COMBAT, 'p.25-28, p.61-67', 'Los monstruos no tiran dados: los héroes tiran Ataque contra su nivel y Defensa contra su nivel. Si el grupo ataca de inmediato, actúa primero; si espera y los monstruos luchan, ellos van primero en la primera ronda.', 'Cada héroe elige su acción y el grupo decide en qué orden atacan; luego se resuelve la ronda.', 'El acero canta.', 'La batalla se enciende.');
  st('Ataque', M.COMBAT, 'p.8, p.25, p.61', 'Ataque = d6 + modificadores; si iguala o supera el nivel del monstruo, lo hiere (contra secuaces mata uno, más si sobra).', 'Un 6 explota: se suma y se vuelve a tirar.', 'Un golpe corta el aire.', 'La hoja busca carne.', 'Los héroes cargan.');
  st('Defensa', M.COMBAT, 'p.63-65', 'Defensa = d6 + armadura y escudo; hay que SUPERAR el nivel del monstruo (un 1 siempre falla, un 6 siempre salva).', 'Cada defensa fallida cuesta vida.', 'Se levantan las guardias.', 'El enemigo ataca.');
  st('Daño', M.DANGER, 'p.63-65', 'Cada defensa fallida quita una vida (o lo que indique el monstruo).', 'Con 0 vidas el héroe cae.', 'La sangre mancha la piedra.');
  st('Herida', M.COMBAT, 'p.25-27', 'Los jefes tienen puntos de vida: cada ataque exitoso les quita uno.', 'Cuando llegan a 0, el jefe cae.', 'El monstruo vacila.');
  st('Moral', M.TENSION, 'p.27', 'Los secuaces que pierden más de la mitad prueban la moral; si fallan, huyen.', 'Un monstruo que huye cuenta como vencido, pero no deja tesoro.', 'El miedo y el valor se disputan el campo.');
  st('Muerte', M.DEATH, 'p.56', 'Un héroe sin vidas cae; un compañero puede cargar su cuerpo o tomar su equipo.', 'Sólo se puede resucitar a quien se saca de la mazmorra.', 'Un silencio pesado cae sobre el grupo.', 'La oscuridad reclama a otro valiente.');
  st('Caídos', M.DEATH, 'p.56-57', 'Quien carga un cuerpo va a la retaguardia y es golpeado automáticamente; en la entrada se deja el cuerpo fuera.', 'Al salir, la iglesia puede intentar el rito (1000 po, d6 ≤ nivel).', 'El grupo carga con su pérdida.');
  st('Hechizo', M.MAGIC, 'p.59-60', 'Cada hechizo preparado se usa una vez; el mago suma su nivel a la tirada.', 'Los hechizos no gastados se pierden al terminar la aventura.', 'El aire vibra de magia.', 'Las palabras antiguas resuenan.');
  st('Curación', M.CALM, 'p.12, p.19-22', 'Curaciones del clérigo, pociones y vendas devuelven vida (nunca más que el máximo).', 'Cada héroe puede beber una sola poción por aventura.', 'Un respiro entre el dolor.');
  st('Suerte', M.MAGIC, 'p.18', 'El halfling gasta un punto de Suerte para repetir una tirada (no la de XP).', 'Tiene tantos puntos como su nivel + 1 por aventura.', 'La fortuna guiña un ojo.');
  st('Trampa', M.DANGER, 'p.75-76', 'Cada trampa tiene un nivel: el héroe que la activa tira para evitarla.', 'Algunas trampas hieren a todos; un pícaro puede desarmar las de un tesoro.', 'Un chasquido bajo los pies…', 'El suelo guardaba un secreto.');
  st('Tesoro', M.TREASURE, 'p.41-42, p.67', 'El tesoro sale de su tabla (d6 + modificador del monstruo); el mágico, de la tabla de tesoros mágicos.', 'Repartan el botín: más de 200 po sobrecargan a un héroe.', 'Algo brilla entre el polvo.', 'La fortuna sonríe, por una vez.');
  st('Recompensa', M.TREASURE, 'p.51', 'Las recompensas épicas ocurren una sola vez por campaña.', 'Anótenla: si vuelve a salir, se tira otra.', 'Una recompensa legendaria.');
  st('Quest', M.TENSION, 'p.50', 'El jefe puede ofrecer una misión; cumplirla da una recompensa épica y una tirada de XP.', 'Una misión sin cumplir al salir fracasa, sin castigo.', 'Una promesa pesa sobre el grupo.');
  st('XP', M.VICTORY, 'p.57-58', 'Tirada de XP: d6 mayor que el nivel actual sube un nivel; no se repite con el mismo héroe dos veces seguidas.', 'Al subir, gana vida (y hechizos si es lanzador).', 'La experiencia endurece a los héroes.');
  st('Pista', M.TENSION, 'p.71', 'Las pistas se anotan en la Hoja de Aventura del héroe; con tres se descubre un gran secreto.', 'El secreto se elige de una lista (y da una tirada de XP).', 'Una pista se une a las demás.');
  st('Secreto', M.MAGIC, 'p.71-74', 'Con tres pistas el héroe elige uno de los secretos del libro: valen para toda la campaña.', 'Algunos se usan una sola vez; otros, en cada aventura.', 'Un secreto largamente oculto sale a la luz.');
  st('Búsqueda', M.TENSION, 'p.68', 'En una sala vacía se puede buscar una vez (d6; en pasillo, −1).', 'Puede salir una pista, una puerta secreta, un tesoro oculto o monstruos errantes.', 'Los dedos recorren la piedra buscando.');
  st('Tesoro oculto', M.TREASURE, 'p.70', 'El tesoro oculto suele estar protegido: se tira la complicación (trampa, alarma, fantasma).', 'Un pícaro puede desarmar la trampa si supera su nivel.', 'Tras el muro había algo escondido.');
  st('Puerta secreta', M.TENSION, 'p.70', 'La puerta secreta lleva a una sala nueva; con un 6 es un atajo seguro hacia la salida.', 'Los monstruos de una sala secreta quedan sorprendidos y el tesoro se duplica.', 'Un panel cede con un susurro.');
  st('Puertas', M.TENSION, 'p.77', 'Una puerta cerrada se fuerza (pícaro), se derriba superando su nivel o la rompe un mago con un hechizo.', 'Con un 1 al derribarla, el ruido atrae errantes.', 'La cerradura no cede sin pelea.');
  st('Evento', M.TENSION, 'p.40', 'Los eventos especiales salen de su propia tabla (fantasma, errantes, dama blanca, trampa, sanador, alquimista).', 'Algunos ayudan y otros complican: lean el efecto.', 'Algo inesperado ocurre.');
  st('Luz', M.DANGER, 'p.19-21, p.85', 'Sin la linterna todos tienen −2; recogerla del suelo cuesta el ataque de ese turno.', 'El portador de la linterna no puede usar escudo con esa mano.', 'La llama parpadea.');
  st('Robo', M.DANGER, 'p.48-49', 'Algunas criaturas roban en vez de pelear.', 'Revisen qué se llevaron.', 'Manos invisibles tantean las mochilas.');
  st('Marcha', M.CALM, 'p.62', 'El orden de marcha decide quién pelea en primera fila en salas y pasillos.', 'Sólo se cambia sin monstruos en la zona.', 'El grupo se recoloca.');
  st('Equipo', M.CALM, 'p.19-24, p.56', 'El equipo se pasa entre héroes fuera de combate; el de un caído puede recogerse.', 'Cada héroe lleva su propio oro (más de 200 po sobrecargan).', 'Cada cual ajusta su equipo.');
  st('Armería', M.CALM, 'p.39', 'En la armería cada héroe puede cambiar sus armas por otras permitidas para su clase.', 'Las armas mágicas se conservan.', 'Hileras de acero esperan dueño.');
  st('Iglesia', M.CALM, 'p.20, p.56-57', 'La iglesia cobra 100 po por una Bendición (quita maldición o piedra) y 1000 po por el rito de resurrección.', 'El rito se intenta una vez: d6 ≤ nivel del caído.', 'Las campanas resuenan sobre la ciudad.');
  st('Campaña', M.CALM, 'p.82 (punto 16), p.51, p.57', 'En una campaña los héroes conservan nivel, equipo y tesoro; las heridas se curan entre aventuras.', 'Se arrastran el contador de esbirros y las recompensas épicas ya obtenidas.', 'Una nueva aventura espera.');
  st('Deshacer', M.TENSION, 'Regla de la mesa: el libro no define deshacer; aquí exige acuerdo de todos y queda asentado', 'La mesa acordó volver atrás una jugada.', 'Lo anulado queda anotado en el historial.', 'La mesa vuelve atrás: el tiempo se pliega sobre sí mismo.');
  st('Fin', M.VICTORY, 'p.54-55, p.82', 'La aventura termina al salir de la mazmorra o cuando no queda ningún héroe en pie.', 'Entre aventuras: iglesia, tienda y nuevos reclutas.', 'Termina la aventura.');
  st('NO OFICIAL', M.TENSION, 'Laguna del libro (decisión manual)', 'El libro no resuelve este caso: decide la mesa.', 'La decisión queda registrada como no oficial.', 'El libro calla en este punto; la mesa decide.');

  /** Narrador: cuenta lo que pasa y explica por qué, sin arbitrar nada. */
  class Narrador {
    constructor() { this.cursor = 0; }
    skipTo(n) { this.cursor = Math.max(0, n); }
    narrate(e) {
      const s = STYLES.get(e.cat);
      if (!s) return { seq: e.seq, mood: Mood.CALM, story: '', fact: e.text, why: '', rule: '', next: '', unofficial: false };
      const story = s.stories[FAD.floorMod(e.seq * 7 + e.text.length, s.stories.length)];
      let m = s.mood; const t = e.text;
      if (t.includes('¡Victoria!') || t.includes('sube a nivel')) m = Mood.VICTORY;
      if (t.includes('muere')) m = Mood.DEATH;
      return { seq: e.seq, mood: m, story, fact: t, why: s.why, rule: s.rule, next: s.next, unofficial: e.cat === 'NO OFICIAL' || t.includes('no oficial') };
    }
    narrateNew(g) { const out = [], log = g.log(); for (; this.cursor < log.length; this.cursor++) out.push(this.narrate(log[this.cursor])); return out; }
    why(e) {
      const n = this.narrate(e);
      let b = 'Qué pasó: ' + n.fact;
      if (n.why) b += '\nPor qué: ' + n.why;
      if (n.rule) b += '\nRegla: ' + (n.rule.startsWith('p.') ? 'CORE ' + n.rule : n.rule);
      if (n.next) b += '\nPara el grupo: ' + n.next;
      return b;
    }
    guide(g, t) {
      if (g.phase() === Game.Phase.GAME_OVER) { const o = g.outcome(); return o === Game.Outcome.VICTORY ? '¡Victoria! Los héroes salen con vida de la mazmorra.' : o === Game.Outcome.DEFEAT ? 'Derrota: no queda ningún héroe en pie.' : 'El grupo se retira de la mazmorra.'; }
      if (t.awaitingPass()) return 'Pasen el dispositivo a ' + t.active().name + '.';
      let sb = 'Turno de ' + t.active().name + '. ';
      switch (t.stage()) {
        case Stage.IDLE: sb += g.phase() === Game.Phase.COMBAT ? 'Cada jugador decide por sus héroes y luego se resuelve la ronda.' : 'Decidan: ' + g.title(); break;
        case Stage.DELIBERATING: sb += 'La mesa delibera: los demás pueden estar de acuerdo u objetar.'; break;
        case Stage.READY: sb += 'Propuesta lista: confirmen cuando quieran.'; break;
      }
      return sb;
    }
  }
  Narrador.Mood = Mood;
  FAD.Narrador = Narrador;
})(globalThis.FAD);
