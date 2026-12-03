/*
 * board.js — Tablero central (equivale a fad.ui.BoardView): casillas, puertas, fichas de héroes, enemigos y marcadores,
 * números de sección, ruta prevista, leyenda y barra de estado. Zoom con rueda o pellizco, arrastre, doble clic para
 * centrar, clic en una sección para elegir sus puertas, clic directo en una puerta para abrirla (enlazado con los botones
 * de la decisión: al pasar el mouse por una puerta se resalta su botón y se dibuja la ruta), descripción de cada ficha,
 * puerta y sección al pasar el mouse.
 * Durante la presentación de una jugada el tablero queda "retenido" mostrando el estado anterior (no adelanta resultados).
 */
(function (FAD) {
  'use strict';
  const UI = FAD.UI, { Placed, Dir, MapToken } = FAD, el = UI.el;
  const K = MapToken.Kind;

  class Board {
    constructor(app) {
      this.app = app; this.zoom = 1; this.panX = 0; this.panY = 0; this.userMoved = false; this.lastCell = 40; this.offX = 0; this.offY = 0; this.viewCell = -1; this.viewCx = 0; this.viewCy = 0; this.labels = [];
      this.prevPath = []; this.prevDoorTile = -1; this.prevDoorIdx = -1; this.showLegend = false; this.hits = []; this.doorHits = []; this.held = false; this.onTile = null; this.onDoor = null; this.doorInfo = null; this.onDoorHover = null; this.hoverDoor = null;
      this.root = el('div.board');
      this.canvas = el('canvas'); this.flashEl = el('div.board-flash');
      this.root.append(this.canvas, this.flashEl); this.tipObj = new UI.Tooltip(this.root); this.armedDoor = null;
      this.installInput();
      this.ro = new ResizeObserver(() => this.repaint()); this.ro.observe(this.root);
    }
    get game() { return this.app.game; }
    get table() { return this.app.table; }
    // ------------------------------------------------------------------ entrada
    installInput() {
      // Gestos del motor: arrastre y pellizco mueven la cámara, la rueda hace zoom, toque o clic eligen, doble toque centra,
      // pulsación larga (toque) muestra la etiqueta de la ficha. Con control remoto el tablero toma las flechas al tener el foco.
      const zoomBy = (f) => { this.zoom = Math.max(.4, Math.min(4, this.zoom * f)); this.userMoved = true; this.repaint(); };
      GameEngine.input.gestures(this.canvas, {
        pan: (dx, dy) => { this.panX += dx; this.panY += dy; this.userMoved = true; this.tipObj.hide(); this.repaint(); },
        zoom: (f) => zoomBy(f),
        tap: (x, y, ev, type) => this.click(x, y, ev, type),
        doubleTap: () => this.recenter(),
        longPress: (x, y) => this.hover(x, y, true),
        hover: (x, y) => this.hover(x, y),
        leave: () => { this.tipObj.hide(); this.setHoverDoor(null); },
      });
      // Teclado y control remoto: el mapa es una parada más de la navegación con flechas. Con OK se entra en «modo mapa»
      // (las flechas lo mueven, + y − hacen zoom, OK abre el menú de la sección actual) y con Atrás o Esc se sale.
      this.canvas.tabIndex = 0; this.mapMode = false;
      this.canvas.setAttribute('aria-label', 'Mapa de la mazmorra. OK para moverlo con las flechas');
      const setMode = (on) => { this.mapMode = on; if (on) { this.canvas.dataset.arrows = 'own'; this.tipObj.show('Modo mapa: flechas = mover · + / − = zoom · OK = puertas de la sección actual · Atrás = salir', 12, 40, 4000); } else { delete this.canvas.dataset.arrows; this.tipObj.hide(); } this.root.classList.toggle('map-mode', on); };
      this.canvas.addEventListener('blur', () => { if (this.mapMode) setMode(false); });
      this.canvas.addEventListener('keydown', (e) => {
        const k = e.key, step = 60 * (GameEngine.device ? GameEngine.device.scale : 1), back = k === 'Escape' || k === 'Backspace' || k === 'GoBack' || k === 'BrowserBack' || e.keyCode === 10009 || e.keyCode === 461;
        if (!this.mapMode) { if (k === 'Enter' || k === ' ') { setMode(true); e.preventDefault(); e.stopPropagation(); } return; }
        if (back) setMode(false);
        else if (k === 'ArrowLeft') this.panBy(step, 0); else if (k === 'ArrowRight') this.panBy(-step, 0); else if (k === 'ArrowUp') this.panBy(0, step); else if (k === 'ArrowDown') this.panBy(0, -step);
        else if (k === '+' || k === '=') zoomBy(1.25); else if (k === '-') zoomBy(.8);
        else if ((k === 'Enter' || k === ' ') && this.game && this.onTile) { const cur = this.game.currentTile(); if (cur) this.onTile(cur.index, this.canvas); }
        else return;
        e.preventDefault(); e.stopPropagation();
      });
    }
    click(x, y, ev, type) {
      const lg = this.legendBox; if (lg && x >= lg[0] && x <= lg[0] + lg[2] && y >= lg[1] && y <= lg[1] + lg[3]) { this.showLegend = !this.showLegend; this.repaint(); return; }
      const dh = this.doorAt(x, y);
      if (dh && this.onDoor) {
        const info = this.doorInfo ? this.doorInfo(dh.tile, dh.idx) : null;
        // Con el dedo no hay «pasar por encima»: el primer toque en una puerta muestra su etiqueta, su ruta y su botón;
        // el segundo toque sobre la misma puerta la elige.
        if (info && info.id && type === 'touch' && this.armedDoor !== info.id) { this.armedDoor = info.id; this.setHoverDoor(info.id); this.tipObj.show(info.label + ' · toca de nuevo para elegirla', x, y, 3500); return; }
        if (info && info.id) { this.armedDoor = null; this.setHoverDoor(null); this.tipObj.hide(); this.onDoor(info.id, ev); return; }
        if (type === 'touch') { this.hover(x, y, true); return; }
      }
      this.armedDoor = null;
      if (type === 'touch') { const px = x - this.offX, py = y - this.offY; for (const h of this.hits) if (Math.hypot(px - h.x, py - h.y) <= h.r) { this.tipObj.show(h.tip, x, y, 3000); return; } }
      const tx = Math.floor((x - this.offX) / this.lastCell), ty = Math.floor((y - this.offY) / this.lastCell);
      const ow = this.game.map.ownerAt(tx, ty);
      if (ow >= 0 && this.onTile) this.onTile(ow, ev);
    }
    hover(x, y, touch) {
      if (this.held) { this.tipObj.hide(); return; }
      const px = x - this.offX, py = y - this.offY;
      const show = (txt, cur) => { this.tipObj.show(txt, x, y, touch ? 3000 : 0); this.canvas.style.cursor = cur; };
      const dh = this.doorAt(x, y);
      if (dh) {
        const info = this.doorInfo ? this.doorInfo(dh.tile, dh.idx) : null;
        if (info && info.id) { this.setHoverDoor(info.id); show(info.label + (GameEngine.device.remote ? '' : ' · clic para elegirla'), 'pointer'); return; }
        this.setHoverDoor(null); show(info && info.text ? info.text : 'Puerta', 'help'); return;
      }
      this.setHoverDoor(null);
      for (const h of this.hits) if (Math.hypot(px - h.x, py - h.y) <= h.r) { show(h.tip, 'help'); return; }
      const ow = this.game ? this.game.map.ownerAt(Math.floor(px / this.lastCell), Math.floor(py / this.lastCell)) : -1;
      if (ow >= 0) { const pl = this.game.map.tiles[ow]; show((pl.corridor() ? 'Pasillo' : 'Sala') + ' #' + (ow + 1) + (ow === 0 ? ' (entrada)' : '') + (pl === this.game.currentTile() ? ' · aquí' : '') + (GameEngine.device.remote ? '' : ' · clic para ver sus puertas'), 'pointer'); return; }
      this.tipObj.hide(); this.canvas.style.cursor = 'grab';
    }
    /** Puerta bajo el puntero (coordenadas del lienzo), o null. */
    doorAt(x, y) {
      const px = x - this.offX, py = y - this.offY; let best = null, bd = 1e9;
      for (const d of this.doorHits) { const k = Math.hypot(px - d.x, py - d.y); if (k <= d.r && k < bd) { bd = k; best = d; } }
      return best;
    }
    /** Enlaza la puerta resaltada en el mapa con el botón de la decisión y la ruta prevista. */
    setHoverDoor(id) {
      if (id === this.hoverDoor) return;
      this.hoverDoor = id; if (this.onDoorHover) this.onDoorHover(id);
    }
    zoomBy(f) { this.zoom = Math.max(.4, Math.min(4, this.zoom * f)); this.userMoved = true; this.repaint(); }
    panBy(dx, dy) { this.panX += dx; this.panY += dy; this.userMoved = true; this.repaint(); }
    recenter() { this.zoom = 1; this.panX = this.panY = 0; this.userMoved = false; this.repaint(); }
    preview(path, doorTile, doorIdx) { this.prevPath = path || []; this.prevDoorTile = doorTile; this.prevDoorIdx = doorIdx; this.repaint(); }
    clearPreview() { if (this.prevPath.length || this.prevDoorTile >= 0) { this.prevPath = []; this.prevDoorTile = -1; this.prevDoorIdx = -1; this.repaint(); } }
    hold(on) { this.held = on; if (!on) this.repaint(); }
    /** Libera el observador de tamaño y el cuadro pendiente al salir de la partida. */
    dispose() { if (this.ro) this.ro.disconnect(); if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } if (this.fxRaf) { cancelAnimationFrame(this.fxRaf); this.fxRaf = 0; } this.held = true; this.tipObj.hide(); }
    // ------------------------------------------------------------------ efectos (Fx.Stage)
    // Temblor y destello comparten un solo bucle (BoardView.fxTimer de Java): decaen 0,86 y 0,90 por cuadro de 60 cps medidos
    // en tiempo real, así se ven igual en pantallas de 60, 120 o 144 Hz. Un temblor nuevo toma la mayor amplitud.
    shake(a) { this.shakeAmp = Math.max(this.shakeAmp || 0, a); this.runFx(); }
    flash(col) { this.flashEl.style.background = col; this.flashA = .45; this.runFx(); }
    runFx() {
      if (this.fxRaf) return;
      const clock = GameEngine.anim.clock(), A = GameEngine.anim, c = this.canvas, f = this.flashEl;
      const step = () => {
        const dt = clock.tick();
        this.shakeAmp = (this.shakeAmp || 0) * A.decay(.86, dt); this.flashA = (this.flashA || 0) * A.decay(.90, dt);
        if (this.shakeAmp < .3 && this.flashA < .02) { this.shakeAmp = 0; this.flashA = 0; c.style.transform = ''; f.style.opacity = '0'; this.fxRaf = 0; return; }
        const k = this.shakeAmp;
        c.style.transform = k >= .3 ? 'translate(' + ((Math.random() - .5) * 2 * k).toFixed(1) + 'px,' + ((Math.random() - .5) * 2 * k).toFixed(1) + 'px)' : '';
        f.style.opacity = this.flashA.toFixed(3);
        this.fxRaf = requestAnimationFrame(step);
      };
      step();
    }
    // ------------------------------------------------------------------ dibujo
    repaint() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.held) this.paint(); }); }
    paint() {
      const c = this.canvas, dpr = Math.min(2.5, window.devicePixelRatio || 1), W = this.root.clientWidth, H = this.root.clientHeight;
      if (W <= 0 || H <= 0) return;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'; }
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const th = UI.th, game = this.game;
      const bgr = g.createLinearGradient(0, 0, 0, H); bgr.addColorStop(0, th.dark ? '#151B22' : '#E4E2DA'); bgr.addColorStop(1, th.dark ? '#0C1015' : '#D3D0C6'); g.fillStyle = bgr; g.fillRect(0, 0, W, H);
      if (!game || game.map.tiles.length === 0) { g.fillStyle = th.sub; g.font = '15px "Alegreya Sans", sans-serif'; g.fillText('El mapa aparecerá al empezar la aventura', 24, 40); return; }
      let minX = 99, minY = 99, maxX = -1, maxY = -1;
      for (const p of game.map.tiles) for (const k of p.cells) { const x = Placed.kx(k), y = Placed.ky(k); minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
      // Vista adaptable: el mapa entero entra siempre en el área útil (descontando el botón de la leyenda arriba y la barra de
      // estado abajo, medidas con la escala del dispositivo), con todas las secciones a la misma escala. Al crecer el mapa o
      // cambiar el tamaño del tablero, la escala y el centro se acercan al encuadre con una animación corta en vez de saltar.
      const cur = game.currentTile(), sc = GameEngine.device ? GameEngine.device.scale : 1;
      const top = Board.VIEW_TOP * sc, bottom = cur != null ? this.statusHeight(g, W, cur) + 16 : Board.VIEW_BOTTOM * sc;
      const bw = maxX - minX + 2, bh = maxY - minY + 2;
      const usableW = Math.max(60, W - 2 * Board.VIEW_PAD), usableH = Math.max(60, H - top - bottom);
      const fitCell = Math.max(Board.MIN_CELL, Math.min(Board.MAX_CELL, Math.min(usableW / bw, usableH / bh)));
      const animating = this.stepView(fitCell, (minX + maxX + 1) / 2, (minY + maxY + 1) / 2);
      const cell = this.viewCell * this.zoom, cx = this.viewCx, cy = this.viewCy;
      // El centro del área útil queda corrido por la diferencia entre la barra de estado y el botón superior.
      const ox = W / 2 + this.panX - cx * cell, oy = H / 2 + (top - bottom) / 2 + this.panY - cy * cell;
      this.labels = [];
      g.save(); g.translate(ox, oy);
      for (const p of game.map.tiles) this.drawTile(g, p, cell, p === cur);
      this.doorHits = []; for (const p of game.map.tiles) this.drawDoors(g, p, cell);
      this.lastCell = cell; this.offX = ox; this.offY = oy;
      this.drawLabels(g, cell, cur); this.drawTokens(g, cur, cell); this.drawPreview(g, cell);
      g.restore();
      this.drawChrome(g, W, H, cur);
      if (animating) this.repaint();
    }
    /**
     * Acerca la escala y el centro de la vista a los del encuadre completo: paso exponencial (25 % por cuadro) con corte cuando
     * la diferencia es menor a medio píxel. La primera vez, o con movimiento reducido, se toma el encuadre directo.
     * Devuelve true mientras falten cuadros; el ciclo se corta solo si el tablero no está en el documento.
     */
    stepView(tCell, tCx, tCy) {
      const snap = () => { this.viewCell = tCell; this.viewCx = tCx; this.viewCy = tCy; return false; };
      if (!(this.viewCell > 0) || !this.root.isConnected || Board.reducedMotion()) { if (this.viewClock) this.viewClock.reset(); return snap(); }
      // 25 % por cuadro de 60 cps, según el tiempo real transcurrido (igual en pantallas de 60, 120 o 144 Hz).
      if (!this.viewClock) this.viewClock = GameEngine.anim.clock();
      const k = GameEngine.anim.approach(.25, this.viewClock.tick());
      this.viewCell += (tCell - this.viewCell) * k; this.viewCx += (tCx - this.viewCx) * k; this.viewCy += (tCy - this.viewCy) * k;
      const done = Math.abs(tCell - this.viewCell) < .05 && Math.abs(tCx - this.viewCx) * this.viewCell < .5 && Math.abs(tCy - this.viewCy) * this.viewCell < .5;
      if (done) { this.viewClock.reset(); return snap(); }
      return true;
    }
    /** Rótulos sin superposición: cada rótulo prueba abajo y arriba de su lugar; si no hay hueco devuelve null y queda el tooltip. */
    placeLabel(x, y, w, h) {
      for (const dy of [0, h + 2, -(h + 2), 2 * (h + 2), -2 * (h + 2)]) {
        const r = [x, y + dy, w, h];
        if (!this.labels.some(o => r[0] < o[0] + o[2] && o[0] < r[0] + r[2] && r[1] < o[1] + o[3] && o[1] < r[1] + r[3])) { this.labels.push(r); return r; }
      }
      return null;
    }
    statusText(cur) {
      const back = this.game.map.path(cur.index, 0).length - 1;
      return 'Estás en: ' + (cur.corridor() ? 'Pasillo' : 'Sala') + ' #' + (cur.index + 1) + ' · secciones descubiertas: ' + this.game.map.tiles.length + ' · para volver a la entrada: ' + back + (back === 1 ? ' tramo' : ' tramos') + (this.prevPath.length > 1 ? ' · ruta: ' + this.prevPath.map(ix => '#' + (ix + 1)).join(' → ') : '');
    }
    /** Líneas de la barra de estado. Se memorizan por texto, ancho y escala: medir palabra por palabra en cada cuadro de la
     *  animación del tablero era el mayor costo del pintado. */
    statusLines(g, W, cur) {
      const sc = GameEngine.device ? GameEngine.device.scale : 1, font = Math.round(12 * sc) + 'px "Alegreya Sans", sans-serif', txt = this.statusText(cur), mw = W - 32 * sc;
      g.font = font;
      const m = this.statusMemo; if (m && m.txt === txt && m.mw === mw && m.font === font) return m.lines;
      const lines = wrap(g, txt, mw); this.statusMemo = { txt, mw, font, lines }; return lines;
    }
    statusHeight(g, W, cur) { const sc = GameEngine.device ? GameEngine.device.scale : 1; return this.statusLines(g, W, cur).length * 15 * sc + 8 * sc; }
    drawTile(g, p, c, current) {
      const th = UI.th; let f = p.corridor() ? th.floorCorr : th.floor; if (p.visited && th.dark) f = UI.shade(f, 1.2);
      for (const k of p.cells) { const x = Placed.kx(k) * c, y = Placed.ky(k) * c; g.fillStyle = f; g.fillRect(x, y, c, c); g.strokeStyle = UI.rgba(th.wall, .22); g.lineWidth = 1; g.strokeRect(x, y, c, c); }
      const edges = (col, w) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); for (const k of p.cells) { const x = Placed.kx(k), y = Placed.ky(k); for (const d of Dir.values()) if (!p.cells.has(Placed.key(x + d.dx, y + d.dy)) && !Board.exitAt(p, x, y, d)) { const x0 = x * c, y0 = y * c; if (d === Dir.N) { g.moveTo(x0, y0); g.lineTo(x0 + c, y0); } else if (d === Dir.S) { g.moveTo(x0, y0 + c); g.lineTo(x0 + c, y0 + c); } else if (d === Dir.W) { g.moveTo(x0, y0); g.lineTo(x0, y0 + c); } else { g.moveTo(x0 + c, y0); g.lineTo(x0 + c, y0 + c); } } } g.stroke(); };
      edges(th.wall, Math.max(2, c / 9));
      if (current) { g.fillStyle = UI.rgba(th.accent, .27); for (const k of p.cells) g.fillRect(Placed.kx(k) * c, Placed.ky(k) * c, c, c); edges(th.accent, Math.max(2, c / 10)); }
    }
    drawDoors(g, p, c) {
      const th = UI.th;
      p.doors.forEach((d, i) => {
        const x = d.x * c, y = d.y * c;
        this.doorHits.push({ tile: p.index, idx: i, x: x + c / 2 + d.dir.dx * c / 2, y: y + c / 2 + d.dir.dy * c / 2, r: Math.max(11, c * .36) });
        Board.drawExit(g, th, x, y, c, d.dir, this.look(p, d));
      });
    }
    /**
     * Lado de casilla ocupado por una salida que dibuja su propio tramo de pared (drawExit): puertas y aberturas sin bloquear.
     * Las puertas bloqueadas conservan la pared entera y se marcan encima.
     */
    static exitAt(p, x, y, dir) { for (const d of p.doors) if (d.x === x && d.y === y && d.dir === dir && d.state !== Placed.DoorState.BLOCKED) return true; return false; }
    /** Aspecto de una salida en el tablero y en la leyenda. */
    look(p, d) {
      const L = Board.ExitLook;
      if (d.state === Placed.DoorState.BLOCKED) return L.BLOCKED;
      if (d.open) return d.state === Placed.DoorState.OPENED ? L.OPENING_USED : L.OPENING_NEW;
      if (d.state === Placed.DoorState.OPENED) {
        // La hoja se dibuja sólo del lado de la sala desde la que se abrió la puerta; del otro lado queda el vano.
        const tiles = this.game.map.tiles, opener = d.target >= 0 && d.target < tiles.length && tiles[d.target].parent === p.index;
        return opener ? L.OPEN : L.OPEN_PASSAGE_SIDE;
      }
      if (d.locked) return d.pickFailed ? L.LOCKED_PICK_FAILED : L.LOCKED;
      return L.CLOSED;
    }
    /**
     * Dibuja una salida sobre el lado 'dir' de la casilla con esquina (x0, y0) y lado c (coordenadas del tablero).
     * La puerta ocupa el tramo central del lado (22 % a 78 %) con la pared a ambos lados; la abertura deja el lado libre y marca
     * los extremos de la pared con un remate hacia adentro.
     *   CLOSED gris (p.32) · LOCKED rojo con candado (p.77-78; tachado si el pícaro ya falló) · OPEN verde con la hoja girada
     *   hacia la sala · BLOCKED gris oscuro con cruz (callejón, p.52) · OPENING hueco limpio, punteado mientras no se explora (p.66).
     */
    static drawExit(g, th, x0, y0, c, dir, look) {
      const L = Board.ExitLook;
      g.save();
      // Sistema local: origen en el inicio del lado, 'u' a lo largo del lado y 'n' hacia el interior de la casilla.
      let ox, oy, ux, uy, nx, ny;
      if (dir === Dir.N) { ox = x0; oy = y0; ux = 1; uy = 0; nx = 0; ny = 1; }
      else if (dir === Dir.S) { ox = x0; oy = y0 + c; ux = 1; uy = 0; nx = 0; ny = -1; }
      else if (dir === Dir.W) { ox = x0; oy = y0; ux = 0; uy = 1; nx = 1; ny = 0; }
      else { ox = x0 + c; oy = y0; ux = 0; uy = 1; nx = -1; ny = 0; }
      const P = (a, n) => [ox + ux * a * c + nx * n * c, oy + uy * a * c + ny * n * c];
      const line = (p, q) => { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); };
      const wall = () => { g.strokeStyle = th.wall; g.lineWidth = Math.max(2, c / 9); g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash([]); };
      const a0 = .22, a1 = .78, t = .22;
      if (look === L.OPENING_NEW || look === L.OPENING_USED) {
        // Abertura: sin pared; remates cortos hacia adentro en los dos extremos.
        wall(); line(P(0, 0), P(0, .16)); line(P(1, 0), P(1, .16));
        if (look === L.OPENING_NEW) { g.strokeStyle = UI.rgba(th.door, .59); g.lineWidth = Math.max(1.5, c / 16); g.lineCap = 'butt'; g.setLineDash([c / 8, c / 10]); line(P(.08, 0), P(.92, 0)); }
        g.restore(); return;
      }
      if (look === L.BLOCKED) {
        // Callejón: la pared sigue entera; encima, un bloque oscuro con una cruz.
        const r = Board.doorRect(P, c, a0, a1, t * 1.35);
        rr(g, r[0], r[1], r[2], r[3], c * .04); g.fillStyle = th.dark ? '#5A616B' : '#7A7671'; g.fill();
        g.strokeStyle = th.wall; g.lineWidth = Math.max(1, c / 28); g.stroke();
        g.strokeStyle = '#FFFFFF'; g.lineWidth = Math.max(1.4, c / 16);
        const m = Math.min(r[2], r[3]) * .15;
        line([r[0] + m, r[1] + m], [r[0] + r[2] - m, r[1] + r[3] - m]); line([r[0] + m, r[1] + r[3] - m], [r[0] + r[2] - m, r[1] + m]);
        g.restore(); return;
      }
      // Puertas: tramos de pared a ambos lados del vano.
      wall(); line(P(0, 0), P(a0, 0)); line(P(a1, 0), P(1, 0));
      if (look === L.OPEN || look === L.OPEN_PASSAGE_SIDE) {
        // Jambas verdes; del lado que abrió, la hoja girada 90° hacia la sala y el arco de giro punteado.
        g.strokeStyle = th.good; g.lineWidth = Math.max(2, c / 11);
        line(P(a0, -t / 2), P(a0, t / 2)); line(P(a1, -t / 2), P(a1, t / 2));
        if (look === L.OPEN) {
          const len = a1 - a0;
          line(P(a0, 0), P(a0, len));
          g.lineWidth = Math.max(1, c / 26); g.lineCap = 'butt'; g.setLineDash([c / 14, c / 14]);
          g.beginPath(); for (let i = 0; i <= 10; i++) { const ang = Math.PI / 2 * i / 10, q = P(a0 + len * Math.sin(ang), len * Math.cos(ang)); if (i === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); } g.stroke();
        }
        g.restore(); return;
      }
      // Cerrada (gris) o con cerradura (rojo + candado).
      const locked = look === L.LOCKED || look === L.LOCKED_PICK_FAILED, r = Board.doorRect(P, c, a0, a1, t);
      rr(g, r[0], r[1], r[2], r[3], c * .04); g.fillStyle = locked ? th.bad : (th.dark ? '#A7AEB8' : '#8C8C8C'); g.fill();
      g.strokeStyle = th.wall; g.lineWidth = Math.max(1, c / 28); g.stroke();
      if (locked) Board.padlock(g, th, P(.5, .36), c * .30, look === L.LOCKED_PICK_FAILED);
      g.restore();
    }
    static doorRect(P, c, a0, a1, t) { const p0 = P(a0, -t / 2), p1 = P(a1, t / 2); return [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1])]; }
    /** Candado: cuerpo rojo con arco; tachado si ya no se puede forzar (el pícaro falló, p.78). */
    static padlock(g, th, ctr, s, crossed) {
      const bw = s, bh = s * .72, bx = ctr[0] - bw / 2, by = ctr[1] - bh / 2 + s * .14, ink = th.dark ? '#F2F2F2' : '#2B2B2B';
      g.save(); g.setLineDash([]);
      g.strokeStyle = ink; g.lineWidth = Math.max(1.2, s / 7);
      g.beginPath(); g.ellipse(bx + bw * .5, by - bh * .05, bw * .3, bh * .5, 0, Math.PI, 2 * Math.PI); g.stroke();
      rr(g, bx, by, bw, bh, s * .1); g.fillStyle = th.bad; g.fill(); g.strokeStyle = ink; g.lineWidth = Math.max(1, s / 10); g.stroke();
      g.fillStyle = ink; g.beginPath(); g.arc(ctr[0], by + bh * .3 + s * .08, s * .08, 0, 2 * Math.PI); g.fill();
      if (crossed) { g.lineWidth = Math.max(1.4, s / 6); g.beginPath(); g.moveTo(bx - s * .15, by + bh + s * .1); g.lineTo(bx + bw + s * .15, by - bh * .6); g.stroke(); }
      g.restore();
    }
    drawTokens(g, cur, c) {
      this.hits = []; const game = this.game;
      for (const p of game.map.tiles) {
        const cells = [...p.cells].sort((a, b) => Placed.ky(a) !== Placed.ky(b) ? Placed.ky(a) - Placed.ky(b) : Placed.kx(a) - Placed.kx(b));
        const n = cells.length, used = new Array(n).fill(false), toks = game.tokens(p.index);
        let nEn = 0, nMk = 0; for (const t of toks) { if (t.enemy()) nEn++; else nMk++; }
        const need = nEn + nMk + (p === cur ? game.party.length : 0);
        if (need > n) { this.drawCrowded(g, p, cur, cells, toks, c, need); continue; }
        let k = 0;
        for (const t of toks) if (t.enemy()) { const idx = Math.max(0, n - 1 - k); used[idx] = true; let x = Placed.kx(cells[idx]) * c + c / 2; const y = Placed.ky(cells[idx]) * c + c / 2; if (n === 1 || (k > 0 && idx === 0)) x += c * .15 * k; this.drawEnemy(g, t, x, y, c); k++; }
        if (p === cur) { let hi = 0; game.party.forEach((h, hx) => { const idx = Math.min(hi, n - 1), first = !used[idx]; used[idx] = true; hi++; const r = Math.max(2.5, c * .34); const x = Placed.kx(cells[idx]) * c + c / 2 + (first ? 0 : c * .2), y = Placed.ky(cells[idx]) * c + c / 2 + (first ? 0 : c * .12); this.drawHero(g, h, hx, x, y, r); }); }
        let m = Math.floor(n / 2);
        for (const t of toks) if (!t.enemy()) { let idx = m % n, guard = 0; while (used[idx] && guard++ < n) idx = (idx + 1) % n; used[idx] = true; m = idx + 1; this.drawMarker(g, t, Placed.kx(cells[idx]) * c + c / 2, Placed.ky(cells[idx]) * c + c / 2, c); }
      }
    }
    drawCrowded(g, p, cur, cells, toks, c, need) {
      const n = cells.length, m = Math.ceil(Math.sqrt(Math.ceil(need / n))), ce = c / m, slots = [];
      for (const k of cells) for (let sy = 0; sy < m; sy++) for (let sx = 0; sx < m; sx++) slots.push([Placed.kx(k) * c + (sx + .5) * ce, Placed.ky(k) * c + (sy + .5) * ce]);
      let lo = 0, hi = slots.length - 1;
      for (const t of toks) if (t.enemy() && hi >= lo) { const q = slots[hi--]; this.drawEnemy(g, t, q[0], q[1], ce); }
      if (p === cur) for (let hx = 0; hx < this.game.party.length && lo <= hi; hx++) { const q = slots[lo++]; this.drawHero(g, this.game.party[hx], hx, q[0], q[1], Math.max(2, ce * .36)); }
      const mid = lo + Math.max(0, Math.floor((hi - lo + 1) / 2) - 1);
      for (const t of toks) if (!t.enemy()) { if (lo > hi) break; const idx = Math.min(Math.max(mid, lo), hi); const q = slots.splice(idx, 1)[0]; hi--; this.drawMarker(g, t, q[0], q[1], ce); }
    }
    drawHero(g, h, hx, x, y, r) {
      const col = h.dead ? '#808080' : UI.hex(this.table.ownerColor(hx));
      g.fillStyle = 'rgba(0,0,0,.24)'; circ(g, x + 2, y + 3, r); g.fill();
      g.fillStyle = col; circ(g, x, y, r); g.fill(); g.strokeStyle = h.petrified ? '#C0C0C0' : '#FFFFFF'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#FFF';
      if (h.dead) { g.lineWidth = r / 4; g.beginPath(); g.moveTo(x - r / 2, y - r / 2); g.lineTo(x + r / 2, y + r / 2); g.moveTo(x + r / 2, y - r / 2); g.lineTo(x - r / 2, y + r / 2); g.stroke(); }
      else { g.font = 'bold ' + Math.round(r * 1.05) + 'px "Alegreya Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(h.name.substring(0, 1), x, y + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; }
      this.hits.push({ x, y, r, tip: h.name + ' — ' + h.cls.label + ' ' + h.level + ' · vida ' + h.life + '/' + h.maxLife + ' · ' + (this.table.isCpu(hx) ? 'controla la CPU' : 'jugador ' + this.table.ownerName(hx)) });
    }
    drawEnemy(g, t, x, y, c) {
      const th = UI.th, boss = t.kind === K.BOSS || t.kind === K.FINAL_BOSS, fin = t.kind === K.FINAL_BOSS;
      const r = Math.max(2.5, c * (fin ? .5 : boss ? .44 : .36));
      const base = t.kind === K.VERMIN ? '#B5651D' : t.kind === K.MINION ? th.bad : t.kind === K.WEIRD ? '#8E4EC6' : fin ? '#7A0019' : '#B3261E';
      g.fillStyle = 'rgba(0,0,0,.27)'; g.beginPath(); g.ellipse(x + 2, y + r * .65, r, r * .25, 0, 0, Math.PI * 2); g.fill();
      if (t.kind === K.WEIRD) { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } g.closePath(); }
      else if (boss) circ(g, x, y, r); else rr(g, x - r, y - r, 2 * r, 2 * r, r * .35);
      const gr = g.createLinearGradient(x, y - r, x, y + r); gr.addColorStop(0, UI.shade(base, 1.3)); gr.addColorStop(1, UI.shade(base, .7)); g.fillStyle = gr; g.fill();
      g.strokeStyle = fin ? '#F5C542' : '#FFFFFF'; g.lineWidth = fin ? 3 : 2; g.stroke();
      if (boss) skull(g, x, y + r * .05, r * .62, '#FFFFFF', UI.shade(base, .45));
      else { g.fillStyle = '#FFF'; g.font = 'bold ' + Math.round(r * 1.1) + 'px "Alegreya Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(t.count), x, y + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; }
      if (fin) crown(g, x, y - r - 3, r * .8);
      if (c >= 30) { const fs = Math.max(10, Math.min(13 * GameEngine.device.scale, c * .26)); g.font = 'bold ' + fs + 'px "Alegreya Sans", sans-serif'; const lab = !boss ? t.label + ' · niv ' + t.level : t.label + ' · niv ' + t.level + ' · ' + t.count + ' vidas'; const w = g.measureText(lab).width + 10, lr = this.placeLabel(x - w / 2, y + r + 3, w, fs + 6); if (lr) { g.fillStyle = 'rgba(0,0,0,.67)'; rr(g, lr[0], lr[1], w, lr[3], 5); g.fill(); g.fillStyle = '#FFF'; g.fillText(lab, lr[0] + 5, lr[1] + fs + 1); } }
      this.hits.push({ x, y, r, tip: t.label + ' — nivel ' + t.level + (boss ? ', ' + t.count + ' vidas' : ', ' + t.count + ' criatura(s)') + ({ VERMIN: ' (alimañas)', MINION: ' (esbirros)', WEIRD: ' (monstruo raro)', FINAL_BOSS: ' (JEFE FINAL)' }[t.kind.name] || ' (jefe)') });
    }
    drawMarker(g, t, x, y, c) {
      const th = UI.th, r = Math.max(2.5, c * .27); let tip;
      switch (t.kind) {
        case K.TREASURE: chest(g, x, y, r); tip = t.label; break;
        case K.TRAP: tri(g, x, y, r, th.warn); tip = 'Trampa: ' + t.label; break;
        case K.EVENT: case K.FEATURE: starIcon(g, x, y, r, '#9B6BFF'); tip = (t.kind === K.EVENT ? 'Evento: ' : 'Característica: ') + t.label; break;
        case K.CLUE: diamond(g, x, y, r, th.accent); tip = 'Pista hallada'; break;
        case K.SECRET: diamond(g, x, y, r, th.good); tip = 'Puerta secreta'; break;
        case K.DEFEATED: grave(g, x, y, r); tip = 'Derrotados: ' + t.label; break;
        default: g.strokeStyle = UI.rgba(th.sub, .63); g.lineWidth = 2; circ(g, x, y, r * .6); g.stroke(); g.beginPath(); g.moveTo(x + r * .4, y + r * .4); g.lineTo(x + r, y + r); g.stroke(); tip = 'Zona registrada';
      }
      this.hits.push({ x, y, r, tip });
    }
    center(p) { let sx = 0, sy = 0; for (const k of p.cells) { sx += Placed.kx(k) + .5; sy += Placed.ky(k) + .5; } return [sx / p.cells.size * this.lastCell, sy / p.cells.size * this.lastCell]; }
    drawLabels(g, c, cur) {
      if (c < 18) return; const th = UI.th;
      for (const p of this.game.map.tiles) {
        let first = p.cells.values().next().value; for (const k of p.cells) if (Placed.ky(k) < Placed.ky(first) || Placed.ky(k) === Placed.ky(first) && Placed.kx(k) < Placed.kx(first)) first = k;
        const t = '#' + (p.index + 1) + (p.index === 0 ? ' Entrada' : '') + (p === cur ? ' · Aquí' : ''); const fs = Math.max(9, Math.min(13 * GameEngine.device.scale, c * .24));
        g.font = 'bold ' + fs + 'px "Alegreya Sans", sans-serif'; const w = g.measureText(t).width + 8, lr = this.placeLabel(Placed.kx(first) * c + 3, Placed.ky(first) * c + 3, w, fs + 5); if (!lr) continue;
        g.fillStyle = p === cur ? UI.rgba(th.accent, .92) : 'rgba(0,0,0,.59)'; rr(g, lr[0], lr[1], w, lr[3], 4); g.fill(); g.fillStyle = '#FFF'; g.fillText(t, lr[0] + 4, lr[1] + fs);
      }
    }
    drawPreview(g, c) {
      const th = UI.th, P = this.prevPath; if (!P.length && this.prevDoorTile < 0) return;
      if (P.length > 1) {
        g.beginPath(); P.forEach((ix, i) => { const q = this.center(this.game.map.tiles[ix]); if (i === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); });
        g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.47)'; g.lineWidth = 6; g.setLineDash([]); g.stroke();
        g.strokeStyle = th.warn; g.lineWidth = 3.5; g.setLineDash([9, 7]); g.stroke(); g.setLineDash([]);
      }
      P.forEach((ix, i) => {
        const p = this.game.map.tiles[ix], last = i === P.length - 1 && P.length > 1;
        g.fillStyle = UI.rgba(last ? th.good : th.warn, last ? .33 : .22); for (const k of p.cells) g.fillRect(Placed.kx(k) * c, Placed.ky(k) * c, c, c);
        const q = this.center(p), r = Math.max(10, c * .3); g.fillStyle = last ? th.good : th.warn; circ(g, q[0], q[1], r); g.fill();
        g.fillStyle = '#000'; g.font = 'bold ' + Math.round(r * 1.05) + 'px "Alegreya Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i), q[0], q[1] + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      });
      if (this.prevDoorTile >= 0 && this.prevDoorTile < this.game.map.tiles.length) {
        const t = this.game.map.tiles[this.prevDoorTile];
        if (this.prevDoorIdx >= 0 && this.prevDoorIdx < t.doors.length) { const d = t.doors[this.prevDoorIdx], x = (d.x + .5 + d.dir.dx * .5) * c, y = (d.y + .5 + d.dir.dy * .5) * c, r = Math.max(10, c * .42); g.fillStyle = UI.rgba(th.accent, .27); circ(g, x, y, r); g.fill(); g.strokeStyle = th.accent; g.lineWidth = 3; g.stroke(); }
      }
    }
    drawChrome(g, W, H, cur) {
      // Los rótulos fijos del tablero (botón de leyenda, barra de estado y leyenda) se escalan con la interfaz para que en
      // TV se lean a distancia y en celulares no tapen el mapa.
      const th = UI.th, sc = GameEngine.device ? GameEngine.device.scale : 1, F = (n, b) => (b ? 'bold ' : '') + Math.round(n * sc) + 'px "Alegreya Sans", sans-serif';
      const dev = GameEngine.device ? GameEngine.device.input : 'mouse';
      g.font = F(13, true); const lbl = this.showLegend ? 'Cerrar leyenda' : '? Leyenda', bw = g.measureText(lbl).width + 20 * sc, bh = 28 * sc;
      this.legendBox = [10, 10, bw, bh];
      g.fillStyle = 'rgba(0,0,0,.63)'; rr(g, 10, 10, bw, bh, 7 * sc); g.fill(); g.fillStyle = '#FFF'; g.fillText(lbl, 10 + 10 * sc, 10 + bh / 2 + 4.5 * sc);
      if (cur != null) {
        const ls = this.statusLines(g, W, cur), lh = 15 * sc, hh = ls.length * lh + 8 * sc, y0 = H - hh - 8;
        g.fillStyle = 'rgba(0,0,0,.65)'; rr(g, 8, y0, W - 16, hh, 6 * sc); g.fill(); g.fillStyle = '#FFF'; ls.forEach((l, i) => g.fillText(l, 8 + 8 * sc, y0 + 4 * sc + 11 * sc + i * lh));
      }
      if (!this.showLegend) return;
      const how = dev === 'touch' ? 'Toca una sección con una puerta por abrir: aparece el menú para ir allí. Toca una puerta para ver su ruta y tócala de nuevo para elegirla. Mantén apretada una ficha para ver qué es. Doble toque: centrar. Pellizco: zoom. Arrastrar: mover.'
        : dev === 'remote' ? 'Con el control: las flechas recorren los botones; al pararse en una opción se dibuja su ruta en el mapa. Con el foco en el mapa, OK entra en «modo mapa»: las flechas lo mueven, + y − hacen zoom, OK abre las puertas de la sección actual y Atrás sale.'
        : 'Clic en una sección con una puerta por abrir: aparece el menú para ir allí y aceptar. Clic en una puerta: la elige. Doble clic: centrar. Rueda o pellizco: zoom. Arrastrar: mover.';
      const lines = [
        'Sección: cada sala o pasillo del mapa es una sección numerada (#1, #2…) en el orden en que se descubre. #1 es la entrada.',
        'Sala = casilla ancha; Pasillo = casilla angosta y más oscura. El contorno de color marca la sección donde está el grupo (Aquí).',
        'Fichas: círculo con inicial = héroe (color del jugador) · cuadrado con número = enemigos · hexágono = criatura rara · calavera = jefe · cofre = tesoro · triángulo = trampa · estrella = evento · lápida = derrotados.',
        'Retroceder: al señalar una opción, o al elegir una sección, se dibuja la ruta punteada: 0 = origen, 1, 2… secciones que se cruzan, verde = destino. Al cruzar cada sección se tira por monstruos errantes (1 = errantes).',
        how];
      g.font = F(13); const pw = Math.min(W - 40, 560 * sc), all = []; for (const l of lines) { all.push(...wrap(g, l, pw - 28 * sc)); all.push(''); }
      // Muestras de salidas dibujadas con el mismo código del tablero.
      const L = Board.ExitLook, samples = [[L.CLOSED, 'Puerta cerrada (p.32)'], [L.LOCKED, 'Cerrada con llave: candado; tachado si el pícaro ya falló (p.77-78)'],
        [L.OPEN, 'Puerta abierta: la hoja girada hacia la sala'], [L.OPENING_NEW, 'Abertura sin explorar (pared abierta, p.66)'],
        [L.OPENING_USED, 'Abertura ya usada: hueco con los extremos de la pared marcados'], [L.BLOCKED, 'Puerta bloqueada: da contra otra sala o el borde (callejón, p.52)'],
        [null, 'La retirada sólo es posible por una puerta que se pueda cerrar; por una abertura sólo se huye (p.66).']];
      const sampleH = 50 * sc, ph = 48 * sc + all.length * 17 * sc + 26 * sc + samples.length * sampleH + 24 * sc, px = 14, py = 18 + bh;
      // Si la leyenda no entra en el alto del tablero, se dibuja reducida (como mínimo al 55 %) para que se vea completa.
      const fitK = Math.max(.55, Math.min(1, (H - py - 8) / ph));
      g.save(); if (fitK < 1) { g.translate(px, py); g.scale(fitK, fitK); g.translate(-px, -py); }
      g.fillStyle = th.dark ? 'rgba(16,21,27,.94)' : 'rgba(255,255,255,.94)'; rr(g, px, py, pw, ph, 10 * sc); g.fill(); g.strokeStyle = th.line; g.lineWidth = 1; g.stroke();
      g.font = F(16, true); g.fillStyle = th.text; g.fillText('Cómo leer el mapa', px + 16 * sc, py + 28 * sc);
      g.font = F(13); g.fillStyle = th.sub; all.forEach((l, i) => g.fillText(l, px + 16 * sc, py + 48 * sc + 13 * sc + i * 17 * sc));
      let sy = py + 48 * sc + all.length * 17 * sc;
      g.font = F(14, true); g.fillStyle = th.text; g.fillText('Puertas y aberturas', px + 16 * sc, sy + 16 * sc); sy += 26 * sc;
      g.font = F(12);
      for (const [lk, txt] of samples) {
        const cs = 40 * sc, cx = px + 20 * sc, cy = sy + 4 * sc;
        if (lk) {
          g.fillStyle = th.floor; g.fillRect(cx, cy, cs, cs);
          g.strokeStyle = th.wall; g.lineWidth = Math.max(2, cs / 9); g.lineCap = 'round';
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy + cs); g.moveTo(cx + cs, cy); g.lineTo(cx + cs, cy + cs); g.moveTo(cx, cy + cs); g.lineTo(cx + cs, cy + cs); g.stroke();
          Board.drawExit(g, th, cx, cy, cs, Dir.N, lk);
        }
        g.fillStyle = th.sub; const wl = wrap(g, txt, pw - (lk ? 96 * sc : 40 * sc));
        wl.forEach((l, i) => g.fillText(l, px + (lk ? 76 * sc : 20 * sc), sy + 24 * sc + i * 15 * sc));
        sy += sampleH;
      }
      g.restore();
    }
  }
  // ------------------------------------------------------------------ primitivas
  function rr(g, x, y, w, h, r) { g.beginPath(); r = Math.min(r, w / 2, h / 2); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function circ(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }
  function wrap(g, t, w) { const out = []; let cur = ''; for (const word of t.split(' ')) { const test = cur ? cur + ' ' + word : word; if (g.measureText(test).width > w && cur) { out.push(cur); cur = word; } else cur = test; } if (cur) out.push(cur); return out; }
  function skull(g, x, y, r, fg, bg) { g.fillStyle = fg; g.beginPath(); g.ellipse(x, y - r * .15, r, r * .85, 0, 0, Math.PI * 2); g.fill(); rr(g, x - r * .55, y + r * .45, r * 1.1, r * .8, r * .15); g.fill(); g.fillStyle = bg; circ(g, x - r * .35, y + r * .15, r * .25); g.fill(); circ(g, x + r * .35, y + r * .15, r * .25); g.fill(); g.strokeStyle = bg; g.lineWidth = Math.max(1, r * .1); g.beginPath(); for (let i = -1; i <= 1; i++) { g.moveTo(x + i * r * .27, y + r * .85); g.lineTo(x + i * r * .27, y + r * 1.2); } g.stroke(); }
  function crown(g, x, y, r) { g.beginPath(); g.moveTo(x - r, y); g.lineTo(x - r, y - r * .8); g.lineTo(x - r * .5, y - r * .35); g.lineTo(x, y - r); g.lineTo(x + r * .5, y - r * .35); g.lineTo(x + r, y - r * .8); g.lineTo(x + r, y); g.closePath(); g.fillStyle = '#F5C542'; g.fill(); g.strokeStyle = '#7A5B00'; g.lineWidth = 1.5; g.stroke(); }
  function chest(g, x, y, r) { g.fillStyle = 'rgba(0,0,0,.27)'; g.beginPath(); g.ellipse(x, y + r * .75, r, r * .25, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#7B4A1E'; rr(g, x - r, y - r * .1, 2 * r, r * .9, 4); g.fill(); g.fillStyle = '#9A5E2B'; g.beginPath(); g.ellipse(x, y - r * .1, r, r * .8, 0, Math.PI, 0); g.fill(); g.strokeStyle = '#F5C542'; g.lineWidth = 2; rr(g, x - r, y - r * .1, 2 * r, r * .9, 4); g.stroke(); g.fillStyle = '#F5C542'; g.fillRect(x - r * .15, y - r * .1, r * .3, r * .4); }
  function tri(g, x, y, r, col) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y + r * .8); g.lineTo(x - r, y + r * .8); g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#000'; g.fillRect(x - r * .08, y - r * .35, r * .16, r * .65); circ(g, x, y + r * .52, r * .1); g.fill(); }
  function starIcon(g, x, y, r, col) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + Math.PI / 5 * i, q = i % 2 === 0 ? r : r * .45; g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a)); } g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = '#FFF'; g.lineWidth = 1.5; g.stroke(); }
  function diamond(g, x, y, r, col) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * .8, y); g.lineTo(x, y + r); g.lineTo(x - r * .8, y); g.closePath(); g.fillStyle = col; g.fill(); g.strokeStyle = '#FFF'; g.lineWidth = 1.5; g.stroke(); }
  function grave(g, x, y, r) { g.fillStyle = '#8A8F98'; rr(g, x - r * .6, y - r * .8, r * 1.2, r * 1.7, r * .45); g.fill(); g.strokeStyle = '#4A4F58'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - r * .5); g.lineTo(x, y + r * .3); g.moveTo(x - r * .3, y - r * .2); g.lineTo(x + r * .3, y - r * .2); g.stroke(); }
  // Vista adaptable (mismos valores que BoardView de Java): tamaño de casilla permitido y márgenes del área útil en px CSS.
  Board.MIN_CELL = 6; Board.MAX_CELL = 96; Board.VIEW_PAD = 16; Board.VIEW_TOP = 46; Board.VIEW_BOTTOM = 40;
  Board.reducedMotion = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; } };
  Board.ExitLook = Object.freeze({ CLOSED: 'CLOSED', LOCKED: 'LOCKED', LOCKED_PICK_FAILED: 'LOCKED_PICK_FAILED', OPEN: 'OPEN', OPEN_PASSAGE_SIDE: 'OPEN_PASSAGE_SIDE', BLOCKED: 'BLOCKED', OPENING_NEW: 'OPENING_NEW', OPENING_USED: 'OPENING_USED' });
  UI.Board = Board;
  UI.drawTileThumb = function (canvas, def, label) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, th = UI.th; g.clearRect(0, 0, W, H);
    if (def) {
      const box = Math.min(W, H) - 30, cs = Math.max(4, Math.floor(Math.min(box / Math.max(def.w, 1), box / Math.max(def.h, 1)))), ox = (W - def.w * cs) / 2, oy = 8 + (box - def.h * cs) / 2;
      const corr = def.kind.name === 'CORRIDOR'; g.fillStyle = corr ? UI.mix(th.surface2, th.sub, .55) : UI.mix(th.surface2, th.accent, .5);
      for (const c of def.cells) g.fillRect(ox + c.x * cs, oy + c.y * cs, cs - 1, cs - 1);
      // Puertas: trazo continuo; aberturas (pared abierta, p.66): trazo punteado más claro.
      for (const open of [false, true]) {
        g.strokeStyle = open ? th.sub : th.text; g.lineWidth = 2.4; g.setLineDash(open ? [3, 3] : []); g.beginPath();
      for (const d of def.doors) { if (!!d.open !== open) continue; const cx = ox + d.x * cs, cy = oy + d.y * cs; if (d.dir.name === 'N') { g.moveTo(cx + 1, cy); g.lineTo(cx + cs - 2, cy); } else if (d.dir.name === 'S') { g.moveTo(cx + 1, cy + cs - 1); g.lineTo(cx + cs - 2, cy + cs - 1); } else if (d.dir.name === 'W') { g.moveTo(cx, cy + 1); g.lineTo(cx, cy + cs - 2); } else { g.moveTo(cx + cs - 1, cy + 1); g.lineTo(cx + cs - 1, cy + cs - 2); } }
        g.stroke();
      }
      g.setLineDash([]);
    }
    g.font = 'bold 13px "Alegreya Sans", sans-serif'; g.fillStyle = th.text; g.textAlign = 'center'; g.fillText(label, W / 2, H - 6); g.textAlign = 'left';
  };
})(globalThis.FAD);
