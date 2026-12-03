/*
 * dice3d.js — Dados de seis caras en 3D con WebGL (GameEngine.Dice3D), con respaldo en Canvas 2D sin WebGL.
 * Quien tira ya decidió cada cara: aquí sólo se anima un lanzamiento que SIEMPRE termina con esa cara hacia arriba:
 * q(t) = giro_residual(t) · orientación_final, con giro_residual → 0 al final (misma idea que DiceScene).
 * Malla: cubo de bordes redondeados generado por proyección sobre una caja interior; las caras usan un atlas
 * dibujado con Canvas 2D (no hay imágenes externas, así WebGL funciona también abriendo el archivo desde el disco).
 */
(function (E) {
  'use strict';
  const U = E.ui;

  // ------------------------------------------------------------------ estilos de dado (color del cuerpo y de los puntos)
  // El motor trae un estilo neutro; el juego registra los suyos con Dice3D.defineStyles({ NOMBRE: { body, pip } }).
  const STYLES = { IVORY: { body: '#F2EAD7', pip: '#7A1420' } };
  const styleOf = (k) => STYLES[k] || STYLES.IVORY;

  // ------------------------------------------------------------------ álgebra mínima
  const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
  const Q = {
    axisAngle(ax, ang) { const a = V.norm(ax), s = Math.sin(ang / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(ang / 2)]; },
    mul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; },
    /** Rotación mínima que lleva el vector u sobre v. */
    between(u, v) { u = V.norm(u); v = V.norm(v); const d = V.dot(u, v); if (d > 0.999999) return [0, 0, 0, 1]; if (d < -0.999999) { const ax = Math.abs(u[0]) < 0.9 ? V.norm(V.cross(u, [1, 0, 0])) : V.norm(V.cross(u, [0, 1, 0])); return Q.axisAngle(ax, Math.PI); } const c = V.cross(u, v); const q = [c[0], c[1], c[2], 1 + d]; const l = Math.hypot(...q); return q.map(x => x / l); },
  };
  const M = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    look(eye, at, up) { const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]; },
    mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    model(q, p, s) { const [x, y, z, w] = q; return [(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s, 0, 2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s, 0, 2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s, 0, p[0], p[1], p[2], 1]; },
  };

  // Valores en los ejes locales (caras opuestas suman 7): +Y=1, −Y=6, +X=2, −X=5, +Z=3, −Z=4.
  const FACE_AXIS = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 0, 1], 4: [0, 0, -1] };

  // ------------------------------------------------------------------ geometría: cubo redondeado con UV por cara
  function buildMesh(N, r) {
    const pos = [], nor = [], uv = [], idx = [];
    // cara: [eje normal, eje u, eje v, valor]
    const faces = [[[0, 1, 0], [1, 0, 0], [0, 0, 1], 1], [[0, -1, 0], [1, 0, 0], [0, 0, -1], 6], [[1, 0, 0], [0, 0, -1], [0, 1, 0], 2], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 5], [[0, 0, 1], [1, 0, 0], [0, 1, 0], 3], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], 4]];
    const inner = 0.5 - r;
    faces.forEach(([n, u, v, val]) => {
      const base = pos.length / 3, cell = val - 1, cx = (cell % 3) / 3, cy = Math.floor(cell / 3) / 2;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const a = i / N - 0.5, b = j / N - 0.5;
        const p = [n[0] * 0.5 + u[0] * a + v[0] * b, n[1] * 0.5 + u[1] * a + v[1] * b, n[2] * 0.5 + u[2] * a + v[2] * b];
        const c = p.map(x => Math.max(-inner, Math.min(inner, x)));
        const d = V.norm(V.sub(p, c));
        pos.push(c[0] + d[0] * r, c[1] + d[1] * r, c[2] + d[2] * r); nor.push(d[0], d[1], d[2]);
        uv.push(cx + (i / N) / 3, cy + (1 - j / N) / 2);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = base + j * (N + 1) + i; idx.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
    });
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint16Array(idx) };
  }
  /** Atlas 3×2 con las seis caras de un estilo. */
  function faceAtlas(style) {
    const S = 256, c = document.createElement('canvas'); c.width = S * 3; c.height = S * 2;
    const g = c.getContext('2d'), P = [[.5, .5], [.26, .26], [.74, .74], [.26, .74], [.74, .26], [.26, .5], [.74, .5]], map = [[], [0], [1, 2], [0, 1, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6]];
    for (let v = 1; v <= 6; v++) {
      const x0 = ((v - 1) % 3) * S, y0 = Math.floor((v - 1) / 3) * S;
      const grd = g.createRadialGradient(x0 + S * .4, y0 + S * .35, S * .1, x0 + S / 2, y0 + S / 2, S * .75);
      grd.addColorStop(0, U.shade(style.body, 1.12)); grd.addColorStop(1, U.shade(style.body, 0.86));
      g.fillStyle = grd; g.fillRect(x0, y0, S, S);
      for (const i of map[v]) {
        const px = x0 + P[i][0] * S, py = y0 + P[i][1] * S, rr = S * (v === 1 ? .13 : .095);
        g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.arc(px + 2, py + 3, rr, 0, Math.PI * 2); g.fill();
        g.fillStyle = style.pip; g.beginPath(); g.arc(px, py, rr, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(px - rr * .3, py - rr * .3, rr * .35, 0, Math.PI * 2); g.fill();
      }
    }
    return c;
  }

  const VS = `attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aUv; uniform mat4 uMvp; uniform mat4 uModel; varying vec3 vN; varying vec2 vUv; varying vec3 vW;
    void main(){ vec4 w = uModel * vec4(aPos,1.0); vW = w.xyz; vN = mat3(uModel) * aNor; vUv = aUv; gl_Position = uMvp * vec4(aPos,1.0); }`;
  const FS = `precision mediump float; varying vec3 vN; varying vec2 vUv; varying vec3 vW; uniform sampler2D uTex; uniform vec3 uEye;
    void main(){ vec3 n = normalize(vN); vec3 L = normalize(vec3(-0.45,1.0,0.55)); vec3 V = normalize(uEye - vW); vec3 H = normalize(L+V);
      vec3 base = texture2D(uTex, vUv).rgb; float d = max(dot(n,L),0.0); float s = pow(max(dot(n,H),0.0), 48.0);
      float rim = pow(1.0 - max(dot(n,V),0.0), 3.0) * 0.18;
      gl_FragColor = vec4(base*(0.38 + 0.72*d) + vec3(0.55)*s + rim, 1.0); }`;
  const VS2 = `attribute vec2 aQ; uniform mat4 uVP; uniform vec4 uS; varying vec2 vQ; void main(){ vQ = aQ; gl_Position = uVP * vec4(uS.x + aQ.x*uS.z, 0.002, uS.y + aQ.y*uS.z, 1.0); }`;
  const FS2 = `precision mediump float; varying vec2 vQ; uniform float uA; void main(){ float r = length(vQ); gl_FragColor = vec4(0.0,0.0,0.0, uA * smoothstep(1.0, 0.0, r)); }`;
  const VS3 = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP,0.999,1.0); }`;
  const FS3 = `precision mediump float; varying vec2 vP; uniform vec3 uA; uniform vec3 uB; void main(){ float r = length(vP*vec2(1.0,1.4)); gl_FragColor = vec4(mix(uA,uB,smoothstep(0.0,1.3,r)),1.0); }`;

  function compile(gl, vs, fs) {
    const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p;
  }

  /** Escena de un lanzamiento: posiciones y orientaciones en el tiempo (misma curva que DiceScene de Java). */
  class DiceScene {
    constructor(faces, styles, durationSec) {
      const n = faces.length, sp = n <= 3 ? 1.55 : n <= 4 ? 1.4 : 1.2, R = Math.random;
      this.dice = faces.map((v, i) => {
        const ex = (i - (n - 1) / 2) * sp, ez = (R() - 0.5) * 0.35, sx = ex + (R() - 0.5) * 5.0, sz = -2.0 - R() * 1.5;
        let axis = [R() - 0.5, R() - 0.5, R() - 0.5]; if (Math.hypot(...axis) < 0.1) axis = [1, 0.4, 0.2];
        const theta0 = (6 + R() * 5) * Math.PI;
        const rest = Q.mul(Q.axisAngle([0, 1, 0], R() * Math.PI * 2), Q.between(FACE_AXIS[v], [0, 1, 0]));
        return { value: v, style: styles[i % styles.length], ex, ez, sx, sz, axis, theta0, rest, bounce: 2.3 + R() * 0.8 };
      });
      this.duration = durationSec; this.spacing = sp;
    }
    static ease(s) { s = Math.max(0, Math.min(1, s)); return 1 - Math.pow(1 - s, 3); }
    orientation(d, s) { const r = 1 - DiceScene.ease(s); return Q.mul(Q.axisAngle(d.axis, d.theta0 * r * r * (0.4 + 0.6 * r)), d.rest); }
    position(d, s) { const k = 1 - DiceScene.ease(s); return [d.ex + (d.sx - d.ex) * k * k, 0.5 + d.bounce * Math.pow(1 - s, 2) * Math.abs(Math.cos(2.5 * Math.PI * s)), d.ez + (d.sz - d.ez) * k * k]; }
  }

  /** Renderizador WebGL de dados sobre un lienzo. Si WebGL no está disponible, dibuja caras planas con Canvas 2D. */
  class DiceRenderer {
    constructor(canvas) {
      this.canvas = canvas; this.gl = null; this.tex = {};
      try { this.gl = canvas.getContext('webgl', { antialias: true, alpha: false, premultipliedAlpha: false }) || canvas.getContext('experimental-webgl'); } catch (e) { this.gl = null; }
      if (this.gl) { try { this.init(); } catch (e) { console.warn('WebGL no disponible para los dados:', e); this.gl = null; } }
      // Pérdida del contexto (GPU reiniciada, pestaña en segundo plano en móviles): se deja de dibujar en este lienzo en vez de
      // emitir llamadas sobre un contexto inválido; la tirada siguiente crea un lienzo y un contexto nuevos.
      this.lost = false; canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); this.lost = true; });
      if (!this.gl) this.g2 = canvas.getContext('2d');
    }
    init() {
      const gl = this.gl;
      this.prog = compile(gl, VS, FS); this.progS = compile(gl, VS2, FS2); this.progB = compile(gl, VS3, FS3);
      const m = buildMesh(10, 0.12); this.count = m.idx.length;
      const buf = (data, target) => { const b = gl.createBuffer(); gl.bindBuffer(target || gl.ARRAY_BUFFER, b); gl.bufferData(target || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
      this.bPos = buf(m.pos); this.bNor = buf(m.nor); this.bUv = buf(m.uv); this.bIdx = buf(m.idx, gl.ELEMENT_ARRAY_BUFFER);
      this.bQuad = buf(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
      gl.enable(gl.DEPTH_TEST);
    }
    texture(styleKey) {
      if (this.tex[styleKey]) return this.tex[styleKey];
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, faceAtlas(styleOf(styleKey)));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return (this.tex[styleKey] = t);
    }
    resize() {
      const c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      return [w, h];
    }
    draw(scene, t, dark) {
      const [W, H] = this.resize(), s = scene.duration <= 0 ? 1 : Math.min(1, t / scene.duration);
      const n = scene.dice.length, half = Math.max(1.7, scene.spacing * (n - 1) / 2 + 1.4);
      if (!this.gl) return this.draw2d(scene, s, W, H, dark);
      if (this.lost || this.gl.isContextLost()) return;
      const gl = this.gl; gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // fondo: paño de mesa
      gl.disable(gl.DEPTH_TEST); gl.useProgram(this.progB);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bQuad); const lb = gl.getAttribLocation(this.progB, 'aP'); gl.enableVertexAttribArray(lb); gl.vertexAttribPointer(lb, 2, gl.FLOAT, false, 0, 0);
      const ca = dark ? [0.16, 0.24, 0.20] : [0.35, 0.50, 0.40], cb = dark ? [0.03, 0.05, 0.05] : [0.16, 0.25, 0.20];
      gl.uniform3fv(gl.getUniformLocation(this.progB, 'uA'), ca); gl.uniform3fv(gl.getUniformLocation(this.progB, 'uB'), cb);
      gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disableVertexAttribArray(lb);
      // cámara que encuadra a todos los dados
      const asp = W / H, dist = Math.max(half / Math.tan(0.42) / Math.min(1, asp) * 1.05, 4.2);
      const eye = [0, dist * 0.86, dist * 0.62], vp = M.mul(M.persp(0.84, asp, 0.1, 60), M.look(eye, [0, 0.2, -0.15], [0, 1, 0]));
      // sombras
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(this.progS);
      const lq = gl.getAttribLocation(this.progS, 'aQ'); gl.bindBuffer(gl.ARRAY_BUFFER, this.bQuad); gl.enableVertexAttribArray(lq); gl.vertexAttribPointer(lq, 2, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.progS, 'uVP'), false, vp);
      for (const d of scene.dice) { const p = scene.position(d, s), hgt = Math.max(0, p[1] - 0.5); gl.uniform4f(gl.getUniformLocation(this.progS, 'uS'), p[0] + hgt * 0.25, p[2] - hgt * 0.15, 0.62 + 0.18 * hgt, 0.0); gl.uniform1f(gl.getUniformLocation(this.progS, 'uA'), 0.55 / (1 + 0.55 * hgt)); gl.drawArrays(gl.TRIANGLES, 0, 6); }
      gl.disableVertexAttribArray(lq); gl.disable(gl.BLEND);
      // dados
      gl.enable(gl.DEPTH_TEST); gl.useProgram(this.prog);
      const at = (nm, b, sz) => { const l = gl.getAttribLocation(this.prog, nm); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 0, 0); };
      at('aPos', this.bPos, 3); at('aNor', this.bNor, 3); at('aUv', this.bUv, 2); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bIdx);
      gl.uniform3fv(gl.getUniformLocation(this.prog, 'uEye'), eye);
      for (const d of scene.dice) {
        const model = M.model(scene.orientation(d, s), scene.position(d, s), 1);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'uModel'), false, model);
        gl.uniformMatrix4fv(gl.getUniformLocation(this.prog, 'uMvp'), false, M.mul(vp, model));
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.texture(d.style)); gl.uniform1i(gl.getUniformLocation(this.prog, 'uTex'), 0);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
      for (const nm of ['aPos', 'aNor', 'aUv']) gl.disableVertexAttribArray(gl.getAttribLocation(this.prog, nm));
    }
    /** Respaldo sin WebGL: caras planas que giran y caen en su lugar. */
    draw2d(scene, s, W, H, dark) {
      const g = this.g2; g.fillStyle = dark ? '#16241e' : '#4b6a58'; g.fillRect(0, 0, W, H);
      const n = scene.dice.length, sz = Math.min(H * 0.42, W / (n * 1.5 + 0.5)), gap = sz * 0.45, tot = n * sz + (n - 1) * gap;
      scene.dice.forEach((d, i) => {
        const e = DiceScene.ease(s), x = (W - tot) / 2 + i * (sz + gap) + sz / 2 + (1 - e) * (d.sx - d.ex) * sz * 0.4, y = H / 2 - (1 - e) * H * 0.3 * Math.abs(Math.cos(2.5 * Math.PI * s));
        const face = s >= 1 ? d.value : 1 + Math.floor((s * 37 + i * 7) % 6);
        g.save(); g.translate(x, y); g.rotate((1 - e) * d.theta0 * 0.2);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-sz / 2 + 4, -sz / 2 + 6, sz, sz);
        const st = styleOf(d.style); g.fillStyle = st.body; g.beginPath(); g.roundRect ? g.roundRect(-sz / 2, -sz / 2, sz, sz, sz * .18) : g.rect(-sz / 2, -sz / 2, sz, sz); g.fill();
        const P = [[.5, .5], [.26, .26], [.74, .74], [.26, .74], [.74, .26], [.26, .5], [.74, .5]], map = [[], [0], [1, 2], [0, 1, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6]];
        g.fillStyle = st.pip; for (const k of map[face]) { g.beginPath(); g.arc((P[k][0] - .5) * sz, (P[k][1] - .5) * sz, sz * .09, 0, Math.PI * 2); g.fill(); }
        g.restore();
      });
    }
    dispose() { if (this.gl && !this.lost) { const ext = this.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } }
  }

  E.Dice3D = { DiceScene, DiceRenderer, STYLES, defineStyles(o) { Object.assign(STYLES, o); } };
})(globalThis.GameEngine);
