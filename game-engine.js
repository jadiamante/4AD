/*
 * GameEngine 1.0.0 — motor genérico para juegos en el navegador (HTML5, Canvas 2D, WebGL, WebAudio). No contiene reglas ni contenidos de ningún juego.
 * Archivo generado por tools/build.py a partir de js/engine/*.js.
 */
// ==== core.js
/*
 * core.js — Núcleo del motor (GameEngine): espacio de nombres, enumeraciones al estilo Java, utilidades numéricas,
 * JSON con formato de escritura estable, SHA-256 síncrono, generador SplittableRandom reproducible, almacenamiento
 * clave-valor sobre localStorage y lector mínimo de .zip. No contiene reglas ni contenidos de ningún juego.
 * Los módulos se cargan como scripts clásicos (sin import/export) para que funcionen abriendo el HTML desde el disco
 * (file://), donde los módulos ES quedan bloqueados por CORS.
 */
(function (root) {
  'use strict';
  const E = root.GameEngine = root.GameEngine || {};
  E.VERSION = '1.0.0';

  // ------------------------------------------------------------------ enumeraciones
  // Se replica la semántica de los enum de Java: identidad, name, ordinal, values() y valueOf() que falla ante un nombre desconocido.
  const EnumProto = { toString() { return this.name; }, compareTo(o) { return this.ordinal - o.ordinal; }, toJSON() { return this.name; } };
  E.mkEnum = function (defs, methods) {
    const vals = [], byName = new Map(), E = {};
    defs.forEach((d, i) => {
      const [name, props] = Array.isArray(d) ? d : [d, {}];
      const c = Object.assign(Object.create(EnumProto), methods || {}, props, { name, ordinal: i });
      E[name] = c; vals.push(c); byName.set(name, c);
    });
    Object.defineProperty(E, 'values', { value: () => vals.slice(), enumerable: false });
    Object.defineProperty(E, 'valueOf', { value: (n) => { const c = byName.get(String(n)); if (!c) throw new Error('No enum constant ' + n); return c; }, enumerable: false });
    Object.defineProperty(E, 'tryValueOf', { value: (n) => byName.get(String(n)) || null, enumerable: false });
    return E;
  };
  /** Mapa ordenado por ordinal, equivalente a EnumMap (la iteración sigue el orden de declaración del enum). */
  E.EnumMap = class EnumMap {
    constructor() { this.m = new Map(); }
    get(k) { return this.m.get(k); }
    getOrDefault(k, d) { return this.m.has(k) ? this.m.get(k) : d; }
    set(k, v) { this.m.set(k, v); return this; }
    put(k, v) { const o = this.m.get(k); this.m.set(k, v); return o; }
    has(k) { return this.m.has(k); }
    delete(k) { return this.m.delete(k); }
    remove(k) { const o = this.m.get(k); this.m.delete(k); return o; }
    clear() { this.m.clear(); }
    get size() { return this.m.size; }
    keys() { return [...this.m.keys()].sort((a, b) => a.ordinal - b.ordinal); }
    entries() { return this.keys().map(k => [k, this.m.get(k)]); }
    values() { return this.keys().map(k => this.m.get(k)); }
    [Symbol.iterator]() { return this.entries()[Symbol.iterator](); }
  };
  /** Conjunto ordenado por ordinal, equivalente a EnumSet. */
  E.EnumSet = class EnumSet {
    constructor(it) { this.s = new Set(it || []); }
    add(k) { const had = this.s.has(k); this.s.add(k); return !had; }
    has(k) { return this.s.has(k); }
    contains(k) { return this.s.has(k); }
    delete(k) { return this.s.delete(k); }
    clear() { this.s.clear(); }
    get size() { return this.s.size; }
    toArray() { return [...this.s].sort((a, b) => a.ordinal - b.ordinal); }
    [Symbol.iterator]() { return this.toArray()[Symbol.iterator](); }
  };

  // ------------------------------------------------------------------ utilidades
  /** División entera de Java (trunca hacia cero). */
  E.idiv = (a, b) => { if (b === 0) throw new Error('/ by zero'); return Math.trunc(a / b); };
  E.floorMod = (a, b) => ((a % b) + b) % b;
  E.clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  /** Iteración en orden ascendente de un Set/Map de enteros (como un HashMap/HashSet de Integer chicos en Java). */
  E.sortedInts = (it) => [...it].sort((a, b) => a - b);
  E.isBlank = (s) => s == null || String(s).trim().length === 0;
  E.removeAt = (arr, i) => arr.splice(i, 1)[0];
  /** List.remove(Object): quita la primera aparición; devuelve true si estaba. */
  E.removeVal = (arr, v) => { const i = arr.indexOf(v); if (i < 0) return false; arr.splice(i, 1); return true; };
  E.eq = (a, b) => (a === b) || (a != null && b != null && typeof a.equals === 'function' && a.equals(b));
  E.indexOfEq = (arr, x) => { for (let i = 0; i < arr.length; i++) if (E.eq(arr[i], x)) return i; return -1; };
  E.str = (o) => o == null ? 'null' : String(o);

  // ------------------------------------------------------------------ JSON (mismo formato de escritura que la versión Java)
  const MAX_CHARS = 32 * 1024 * 1024, MAX_DEPTH = 64, NEEDS_ESC = /["\\\u0000-\u001f]/;
  function isWs(c) { return c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\v' || c === '\u001c' || c === '\u001d' || c === '\u001e' || c === '\u001f'; }
  const Json = E.Json = {
    MAX_CHARS, MAX_DEPTH,
    /** Lector endurecido: tamaño máximo, profundidad máxima y números finitos. Los objetos se devuelven como Map (conserva el orden). */
    parse(text) {
      if (text == null) throw new Error('JSON vacío');
      if (text.length > MAX_CHARS) throw new Error('JSON demasiado grande (' + text.length + ' caracteres)');
      const s = String(text); let i = 0, depth = 0;
      const at = (k) => { if (k >= s.length) throw new Error('JSON incompleto'); return s[k]; };
      const ws = () => { while (i < s.length && isWs(s[i])) i++; };
      const expect = (c) => { if (i >= s.length || s[i] !== c) throw new Error("se esperaba '" + c + "' en " + i); i++; };
      const str = () => {
        expect('"'); let b = '';
        for (;;) {
          // Tramo sin comillas ni barras: se copia de una vez con substring en lugar de carácter por carácter.
          let j = i; while (j < s.length) { const k = s.charCodeAt(j); if (k === 34 || k === 92) break; j++; }
          if (j > i) { b += s.substring(i, j); i = j; }
          if (i >= s.length) throw new Error("se esperaba '\"' en " + i);
          if (s.charCodeAt(i) === 34) break;
          i++;
          {
            const e = at(i++);
            switch (e) {
              case 'n': b += '\n'; break; case 't': b += '\t'; break; case 'r': b += '\r'; break; case 'b': b += '\b'; break; case 'f': b += '\f'; break;
              case 'u': { const h = s.substring(i, i + 4); if (!/^[0-9a-fA-F]{4}$/.test(h)) throw new Error('escape \\u inválido en ' + i); b += String.fromCharCode(parseInt(h, 16)); i += 4; break; }
              default: b += e;
            }
          }
        }
        i++; return b;
      };
      const value = () => {
        if (i >= s.length) throw new Error('JSON incompleto');
        const c = s[i];
        if (c === '{' || c === '[') { if (++depth > MAX_DEPTH) throw new Error('JSON demasiado anidado en ' + i); const r = c === '{' ? object() : list(); depth--; return r; }
        if (c === '"') return str();
        if (s.startsWith('true', i)) { i += 4; return true; }
        if (s.startsWith('false', i)) { i += 5; return false; }
        if (s.startsWith('null', i)) { i += 4; return null; }
        const st = i; while (i < s.length && '+-0123456789.eE'.indexOf(s[i]) >= 0) i++;
        if (st === i) throw new Error("carácter inesperado '" + c + "' en " + i);
        const raw = s.substring(st, i);
        if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(raw)) throw new Error('número inválido en ' + st);
        const d = Number(raw);
        if (!Number.isFinite(d)) throw new Error('número fuera de rango en ' + st);
        return d;
      };
      const object = () => {
        i++; const m = new Map(); ws(); if (at(i) === '}') { i++; return m; }
        for (;;) { ws(); const k = str(); ws(); expect(':'); ws(); m.set(k, value()); ws(); if (at(i) === ',') { i++; continue; } expect('}'); return m; }
      };
      const list = () => {
        i++; const l = []; ws(); if (at(i) === ']') { i++; return l; }
        for (;;) { ws(); l.push(value()); ws(); if (at(i) === ',') { i++; continue; } expect(']'); return l; }
      };
      ws(); const v = value(); ws();
      if (i !== s.length) throw new Error('texto sobrante en la posición ' + i);
      return v;
    },
    /** Serializa Map/objeto plano, arreglos, textos, números, booleanos y null. Los enteros se escriben sin decimales. */
    write(o) { const out = []; write(out, o, 0); return out.join(''); },
    quote(t) {
      if (t == null) return 'null';
      const str = String(t);
      // Caso común: nada que escapar.
      if (!NEEDS_ESC.test(str)) return '"' + str + '"';
      let b = '"';
      for (const c of str) {
        const code = c.charCodeAt(0);
        if (c === '"') b += '\\"'; else if (c === '\\') b += '\\\\'; else if (c === '\n') b += '\\n'; else if (c === '\r') b += '\\r'; else if (c === '\t') b += '\\t';
        else if (code < 0x20) b += '\\u' + code.toString(16).padStart(4, '0'); else b += c;
      }
      return b + '"';
    },
    /** Acceso uniforme a objetos leídos (Map) o literales (objeto plano). */
    get(m, k) { if (m instanceof Map) return m.get(k); return m == null ? undefined : m[k]; },
    has(m, k) { if (m instanceof Map) return m.has(k); return m != null && Object.prototype.hasOwnProperty.call(m, k); },
    isObj(o) { return o instanceof Map || (o != null && typeof o === 'object' && !Array.isArray(o)); },
    keys(m) { return m instanceof Map ? [...m.keys()] : Object.keys(m); },
  };
  function fmtNum(d) {
    if (!Number.isFinite(d)) throw new Error('número no finito');
    if (d === Math.round(d) && Math.abs(d) < 9.0e15) return String(d === 0 ? 0 : d);
    // Double.toString de Java: siempre lleva punto decimal.
    let s = String(d); if (s.indexOf('.') < 0 && s.indexOf('e') < 0) s += '.0';
    return s;
  }
  function write(out, o, depth) {
    if (depth > MAX_DEPTH) throw new Error('estructura demasiado anidada');
    if (o == null) out.push('null');
    else if (typeof o === 'string') out.push(Json.quote(o));
    else if (typeof o === 'boolean') out.push(String(o));
    else if (typeof o === 'number') out.push(fmtNum(o));
    else if (typeof o === 'bigint') out.push(o.toString());
    else if (Array.isArray(o)) { out.push('['); o.forEach((x, k) => { if (k) out.push(', '); write(out, x, depth + 1); }); out.push(']'); }
    else if (o instanceof Map) { out.push('{'); let f = true; for (const [k, v] of o) { if (!f) out.push(', '); f = false; out.push(Json.quote(String(k)), ': '); write(out, v, depth + 1); } out.push('}'); }
    else if (o instanceof Set) { write(out, [...o], depth); }
    else if (typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype) { out.push('{'); let f = true; for (const k of Object.keys(o)) { if (!f) out.push(', '); f = false; out.push(Json.quote(k), ': '); write(out, o[k], depth + 1); } out.push('}'); }
    else out.push(Json.quote(String(o)));
  }

  // ------------------------------------------------------------------ SHA-256 síncrono (firmas de integridad de datos guardados)
  // Se implementa a mano porque crypto.subtle es asíncrono y no está disponible en todos los contextos (file://).
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  // Codificador UTF-8, palabras del mensaje y tabla hexadecimal se crean una vez: el hash se llama al guardar, al cargar y al
  // verificar firmas, y así no genera basura en cada llamada.
  const ENC = new TextEncoder(), W64 = new Uint32Array(64), HS = new Uint32Array(8), HEX = [];
  const H0 = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  for (let k = 0; k < 256; k++) HEX.push((k < 16 ? '0' : '') + k.toString(16));
  E.utf8 = (s) => ENC.encode(s);
  E.sha256Hex = function (text) {
    const msg = typeof text === 'string' ? ENC.encode(text) : text;
    const l = msg.length, nb = ((l + 9 + 63) >> 6) << 6, b = new Uint8Array(nb); b.set(msg); b[l] = 0x80;
    const bits = l * 8, dv = new DataView(b.buffer); dv.setUint32(nb - 4, bits >>> 0); dv.setUint32(nb - 8, Math.floor(bits / 0x100000000));
    const H = HS; H.set(H0); const w = W64;
    for (let o = 0; o < nb; o += 64) {
      for (let t = 0; t < 16; t++) w[t] = dv.getUint32(o + t * 4);
      for (let t = 16; t < 64; t++) { const x = w[t - 15], y = w[t - 2]; const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3); const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10); w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0; }
      let a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let t = 0; t < 64; t++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7)), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10)), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    let out = '';
    for (const x of H) out += HEX[x >>> 24] + HEX[(x >>> 16) & 255] + HEX[(x >>> 8) & 255] + HEX[x & 255];
    return out;
  };

  // ================================================================== ANIMACIÓN INDEPENDIENTE DE LA CADENCIA
  /**
   * Las animaciones por pasos («valor *= 0,86 por cuadro») están calibradas a 60 cuadros por segundo. Con
   * requestAnimationFrame la cadencia real depende de la pantalla (60, 120, 144 Hz) y de la carga: estos ayudantes convierten
   * el factor por cuadro en un factor por tiempo transcurrido. A 60 cps el resultado es idéntico; con otra cadencia la curva
   * se mantiene.
   */
  E.anim = Object.freeze({
    FRAME_MS: 1000 / 60,
    /** Factor de decaimiento equivalente a perFrame para dtMs (acotado a 4 cuadros por paso, como en la versión Java). */
    decay(perFrame, dtMs) { const f = Math.max(0, Math.min(4, dtMs / (1000 / 60))); return Math.pow(perFrame, f); },
    /** Fracción de acercamiento equivalente a perFrame («x += (meta - x) * k») para dtMs. */
    approach(perFrame, dtMs) { return 1 - E.anim.decay(1 - perFrame, dtMs); },
    /** Reloj de paso: tick() devuelve los ms desde la llamada anterior (un cuadro nominal en la primera). */
    clock() { let last = 0; return { tick() { const now = performance.now(), dt = last === 0 ? 1000 / 60 : now - last; last = now; return dt; }, reset() { last = 0; } }; },
  });

  // ================================================================== AZAR REPRODUCIBLE
  /**
   * Generador de java.util.SplittableRandom portado con BigInt: con la misma semilla produce exactamente la misma
   * secuencia que la implementación de Java, así los datos generados en una plataforma se reconstruyen igual en la otra.
   */
  const M64 = (1n << 64n) - 1n, GOLDEN = 0x9e3779b97f4a7c15n;
  class SplittableRandom {
    constructor(seed) { this.seed = BigInt.asUintN(64, BigInt(seed)); }
    nextSeed() { this.seed = (this.seed + GOLDEN) & M64; return this.seed; }
    static mix32(z) {
      z = ((z ^ (z >> 33n)) * 0x62a9d9ed799705f5n) & M64;
      z = ((z ^ (z >> 28n)) * 0xcb24d0a5c88c35b3n) & M64;
      return Number(BigInt.asIntN(32, z >> 32n));
    }
    nextInt32() { return SplittableRandom.mix32(this.nextSeed()); }
    /** RandomSupport.boundedNextInt de Java 17+. */
    nextInt(bound) {
      let r = this.nextInt32(); const m = bound - 1;
      if ((bound & m) === 0) return r & m;
      for (let u = r >>> 1; ((u + m - (r = u % bound)) | 0) < 0; u = this.nextInt32() >>> 1) { /* rechazo */ }
      return r;
    }
  }
  E.SplittableRandom = SplittableRandom;

  // ================================================================== ALMACENAMIENTO
  /** Envoltorio de localStorage con respaldo en memoria si el navegador lo bloquea (modo privado, file:// restringido). */
  class KV {
    constructor(prefix) {
      this.mem = new Map(); this.ls = null;
      try { const t = '__ge_test__'; globalThis.localStorage.setItem(t, '1'); globalThis.localStorage.removeItem(t); this.ls = globalThis.localStorage; } catch (e) { this.ls = null; }
      this.prefix = prefix || '';
    }
    persistent() { return this.ls != null; }
    get(k) { k = this.prefix + k; if (this.ls) { try { return this.ls.getItem(k); } catch (e) { return null; } } return this.mem.has(k) ? this.mem.get(k) : null; }
    set(k, v) { k = this.prefix + k; if (this.ls) { try { this.ls.setItem(k, v); return; } catch (e) { throw new Error('no hay espacio en el almacenamiento del navegador: exporte o borre partidas viejas'); } } this.mem.set(k, v); }
    remove(k) { k = this.prefix + k; if (this.ls) { try { this.ls.removeItem(k); } catch (e) { /* almacenamiento bloqueado */ } } else this.mem.delete(k); }
    keys() { const out = []; if (this.ls) { let n = 0; try { n = this.ls.length; } catch (e) { return out; } for (let i = 0; i < n; i++) { const k = this.ls.key(i); if (k.startsWith(this.prefix)) out.push(k.substring(this.prefix.length)); } } else for (const k of this.mem.keys()) if (k.startsWith(this.prefix)) out.push(k.substring(this.prefix.length)); return out; }
  }
  E.KV = KV;

  // ================================================================== REGISTRO DE ERRORES
  /**
   * Registro de errores no previstos. Sin él, una excepción en un manejador de eventos sólo aparece en la consola del
   * navegador (que el usuario no ve) y la acción queda a medias sin aviso. Cada error se agrega al almacenamiento bajo una
   * clave con fecha, versión, navegador y traza; al superar MAX_CHARS el registro pasa a <clave>.1 (rotación de un nivel).
   * Nunca lanza: si no puede escribir, sigue. onFirst se llama una sola vez por sesión, para mostrar un aviso.
   */
  const errorLog = {
    MAX_CHARS: 512 * 1024, kv: null, key: 'errores.log', version: '', onFirst: null, shown: false, installed: false,
    install(opts) {
      Object.assign(errorLog, { kv: opts.kv, key: opts.key || errorLog.key, version: opts.version || '', onFirst: opts.onFirst || null });
      if (errorLog.installed || typeof window === 'undefined') return; errorLog.installed = true;
      window.addEventListener('error', (ev) => errorLog.report(ev.error || new Error(String(ev.message || 'error') + (ev.filename ? ' (' + ev.filename + ':' + ev.lineno + ')' : '')), 'error'));
      window.addEventListener('unhandledrejection', (ev) => errorLog.report(ev.reason instanceof Error ? ev.reason : new Error('promesa rechazada: ' + String(ev.reason)), 'promesa'));
    },
    /** Agrega el error al registro y, la primera vez en la sesión, avisa. */
    report(err, where) {
      const ok = errorLog.record(err, where);
      if (!errorLog.shown && errorLog.onFirst) { errorLog.shown = true; try { errorLog.onFirst(err, ok); } catch (e) { /* el aviso nunca interrumpe */ } }
    },
    /** Escribe la entrada; devuelve false si no hay almacenamiento o no se pudo escribir. */
    record(err, where) {
      try {
        const kv = errorLog.kv; if (!kv) return false;
        const e = err instanceof Error ? err : new Error(String(err));
        const nav = typeof navigator !== 'undefined' ? navigator.userAgent : '?';
        const entry = '---- ' + new Date().toISOString().replace(/\.\d+Z$/, 'Z') + ' · v' + errorLog.version + ' · ' + (where || '?') + ' · ' + nav + '\n'
          + String(e.stack || (e.name + ': ' + e.message)).slice(0, 8192) + '\n\n';
        let cur = kv.get(errorLog.key) || '';
        if (cur.length + entry.length > errorLog.MAX_CHARS) { kv.set(errorLog.key + '.1', cur); cur = ''; }
        kv.set(errorLog.key, cur + entry);
        return true;
      } catch (e) { return false; }
    },
    /** Texto completo del registro (el rotado primero), para descargarlo. */
    text() { const kv = errorLog.kv; if (!kv) return ''; return (kv.get(errorLog.key + '.1') || '') + (kv.get(errorLog.key) || ''); },
    clear() { const kv = errorLog.kv; if (kv) { kv.remove(errorLog.key); kv.remove(errorLog.key + '.1'); } },
  };
  E.errorLog = errorLog;

  // ================================================================== ARCHIVOS .zip
  /** CRC-32 (polinomio 0xEDB88320, el de zip): verifica que la entrada descomprimida no esté dañada ni alterada en tránsito. */
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  E.crc32 = (u8) => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  E.ZIP_MAX_ENTRIES = 4096;
  /**
   * Lector mínimo y defensivo de .zip: busca una entrada por nombre y la descomprime (deflate) con DecompressionStream.
   * Controles: todos los desplazamientos dentro del archivo, cantidad de entradas acotada, entradas cifradas o con nombres
   * de ruta peligrosos rechazadas, tamaño descomprimido limitado mientras se lee (evita bombas de descompresión) y CRC-32.
   */
  E.readZipEntry = async function (bytes, name, max) {
    max = max > 0 ? max : 4 * 1024 * 1024;
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), N = u8.length;
    const inside = (off, len) => off >= 0 && len >= 0 && off + len <= N;
    if (N < 22) throw new Error('el archivo no es un .zip válido');
    let eocd = -1; for (let i = N - 22; i >= Math.max(0, N - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('el archivo no es un .zip válido');
    const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    if (count > E.ZIP_MAX_ENTRIES) throw new Error('el .zip tiene demasiadas entradas');
    const dec = new TextDecoder('utf-8', { fatal: false });
    for (let k = 0; k < count; k++) {
      if (!inside(p, 46) || dv.getUint32(p, true) !== 0x02014b50) throw new Error('el .zip está dañado (directorio central)');
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      if (!inside(p + 46, nlen + xlen + clen)) throw new Error('el .zip está dañado (nombre de entrada)');
      const fname = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      if (fname === name) {
        if (flags & 1) throw new Error('el .zip está cifrado');
        if (/(^|[\\/])\.\.([\\/]|$)|^[\\/]|\0/.test(fname)) throw new Error('nombre de entrada no permitido');
        if (usize > max || (method === 0 && csize > max)) throw new Error('la entrada del .zip es demasiado grande');
        if (!inside(lho, 30) || dv.getUint32(lho, true) !== 0x04034b50) throw new Error('el .zip está dañado (cabecera local)');
        const lnl = dv.getUint16(lho + 26, true), lxl = dv.getUint16(lho + 28, true), start = lho + 30 + lnl + lxl;
        if (!inside(start, csize)) throw new Error('el .zip está dañado (datos fuera del archivo)');
        const data = u8.subarray(start, start + csize);
        let out;
        if (method === 0) out = data;
        else if (method === 8) {
          if (typeof DecompressionStream !== 'function') throw new Error('este navegador no puede descomprimir .zip');
          const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let total = 0;
          for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.length; if (total > max) { try { await reader.cancel(); } catch (x) { /* ya cerrado */ } throw new Error('la entrada del .zip es demasiado grande'); } parts.push(value); }
          out = new Uint8Array(total); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; }
        } else throw new Error('compresión del .zip no soportada');
        if (out.length > max) throw new Error('la entrada del .zip es demasiado grande');
        if (E.crc32(out) !== crc) throw new Error('la entrada del .zip está dañada (CRC distinto)');
        return dec.decode(out);
      }
      p += 46 + nlen + xlen + clen;
    }
    throw new Error('el .zip no contiene ' + name);
  };

  /** Copia defensiva de un objeto plano leído de un origen no confiable: sólo las claves permitidas y del mismo tipo que el valor por defecto. */
  E.pickTyped = function (src, defaults) {
    const out = {};
    if (src == null || typeof src !== 'object' || Array.isArray(src)) return out;
    for (const k of Object.keys(defaults)) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
      const v = src[k], d = defaults[k];
      if (typeof v !== typeof d || (typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'object' && v !== null)) continue;
      out[k] = typeof v === 'string' ? v.slice(0, 4096) : v;
    }
    return out;
  };
  /** Nombre de archivo seguro para descargar: sin rutas, caracteres de control ni reservados de los sistemas de archivos. */
  E.safeFileName = (s, fallback) => {
    const n = String(s || '').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120);
    return n || fallback || 'archivo';
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);

// ==== workers.js
/*
 * workers.js — Reparto de carga del motor (GameEngine.workers y GameEngine.idle).
 *
 * GameEngine.workers: pool de Web Workers para cálculo puro (síntesis de audio, decodificación y recorte de imágenes) en
 * otros núcleos del procesador. Cada tarea se registra con define(nombre, función, dependencias): la función debe ser
 * autocontenida (sólo usa su argumento y las dependencias declaradas), porque se serializa con toString() para armar el
 * script del worker. El mismo código corre en el hilo principal como respaldo, así el resultado es idéntico en ambos casos.
 *
 *  - Los workers se crean desde un blob: (funciona con la página abierta desde file://; la CSP declara worker-src blob:).
 *  - Tamaño del pool: núcleos lógicos − 1 (uno queda para el hilo principal), entre 1 y 4. Se crean al primer uso.
 *  - Respaldo: si el navegador no permite workers, si uno falla al crearse o si una tarea no responde en TIMEOUT_MS, la
 *    tarea se ejecuta en el hilo principal. Una falla deshabilita el pool para el resto de la sesión.
 *  - Los resultados ArrayBuffer / vistas tipadas / ImageBitmap se transfieren (sin copia) de vuelta al hilo principal.
 *
 * GameEngine.idle(fn): ejecuta fn cuando el hilo principal está libre (scheduler.postTask con prioridad «background»,
 * requestIdleCallback o setTimeout, según lo que ofrezca el navegador). Para trabajo anticipado que no debe competir con
 * la interacción.
 */
(function (E) {
  'use strict';
  const TASKS = new Map();           // nombre -> { fn, deps }
  const TIMEOUT_MS = 8000;

  const depSource = (deps) => Object.keys(deps || {}).map((k) => {
    const v = deps[k];
    return 'const ' + k + ' = ' + (typeof v === 'function' ? v.toString() : JSON.stringify(v)) + ';';
  }).join('\n');

  /** Objetos transferibles de un resultado (evita copiar búferes grandes entre hilos). */
  function transferables(v) {
    if (v == null) return [];
    if (typeof ArrayBuffer !== 'undefined' && v instanceof ArrayBuffer) return [v];
    if (ArrayBuffer.isView && ArrayBuffer.isView(v)) return [v.buffer];
    if (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap) return [v];
    return [];
  }

  const W = E.workers = {
    pool: [], disabled: false, seq: 0, pending: new Map(), built: false,
    /** Cantidad de workers: núcleos lógicos − 1, entre 1 y 4. */
    get size() { const n = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2; return Math.max(1, Math.min(4, n - 1)); },
    /** true si hay workers en uso (o se pueden crear). */
    get available() { return !W.disabled && typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && !!URL.createObjectURL; },
    /** Registra una tarea. Debe hacerse antes del primer run(); registrar después reconstruye el pool. */
    define(name, fn, deps) {
      TASKS.set(name, { fn, deps: deps || {} });
      if (W.built) W.shutdown();
    },
    /** Ejecuta una tarea; devuelve una promesa con el resultado. */
    run(name, payload) {
      const t = TASKS.get(name);
      if (!t) return Promise.reject(new Error('tarea desconocida: ' + name));
      if (!W.available || !W.ensure()) return W.runHere(t, payload);
      return new Promise((resolve, reject) => {
        const id = ++W.seq, w = W.pick();
        const timer = setTimeout(() => { if (W.pending.delete(id)) { w.busy--; W.runHere(t, payload).then(resolve, reject); } }, TIMEOUT_MS);
        W.pending.set(id, { resolve, reject, timer, w, t, payload });
        w.busy++;
        try { w.worker.postMessage({ id, name, payload }); }
        catch (e) { clearTimeout(timer); W.pending.delete(id); w.busy--; W.runHere(t, payload).then(resolve, reject); }
      });
    },
    /**
     * Respaldo en el hilo principal: la misma función registrada, que en este hilo ya ve sus dependencias por cierre léxico
     * (sin eval ni Function, que la CSP prohíbe).
     */
    runHere(t, payload) {
      // Cada tarea va en su propia tarea de fondo (no en una microtarea): si se piden varias seguidas, el navegador puede
      // atender clics y dibujar entre una y otra en lugar de quedar bloqueado hasta terminarlas todas.
      return new Promise((resolve, reject) => {
        const go = () => { Promise.resolve().then(() => t.fn(payload)).then(resolve, reject); };
        if (typeof scheduler !== 'undefined' && scheduler.postTask) scheduler.postTask(go, { priority: 'background' }).catch(go);
        else setTimeout(go, 0);
      });
    },
    pick() { let best = W.pool[0]; for (const w of W.pool) if (w.busy < best.busy) best = w; return best; },
    ensure() {
      if (W.built) return W.pool.length > 0;
      W.built = true;
      let url = null;
      try {
        const names = [...TASKS.keys()], deps = {};
        for (const n of names) Object.assign(deps, TASKS.get(n).deps);
        const src = "'use strict';\n" + depSource(deps) + '\nconst TASKS = {' + names.map((n) => JSON.stringify(n) + ': ' + TASKS.get(n).fn.toString()).join(',\n') + '};\n'
          + 'const transferables = ' + transferables.toString() + ';\n'
          + 'self.onmessage = async (e) => { const { id, name, payload } = e.data;'
          + ' try { const value = await TASKS[name](payload); self.postMessage({ id, ok: true, value }, transferables(value)); }'
          + ' catch (err) { self.postMessage({ id, ok: false, error: String(err && err.message || err) }); } };';
        url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        for (let i = 0; i < W.size; i++) {
          const worker = new Worker(url), slot = { worker, busy: 0 };
          worker.onmessage = (e) => W.settle(e.data);
          worker.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); W.fail(slot); };
          W.pool.push(slot);
        }
      } catch (e) { W.disabled = true; W.shutdown(); }
      if (url) setTimeout(() => URL.revokeObjectURL(url), 30000);
      return W.pool.length > 0;
    },
    settle(m) {
      const p = W.pending.get(m.id); if (!p) return;
      W.pending.delete(m.id); clearTimeout(p.timer); p.w.busy--;
      if (m.ok) p.resolve(m.value);
      else W.runHere(p.t, p.payload).then(p.resolve, p.reject);   // la tarea falló en el worker: se intenta en el hilo principal
    },
    /** Un worker que no carga o se cae deshabilita el pool; lo pendiente se resuelve en el hilo principal. */
    fail() {
      W.disabled = true;
      for (const [id, p] of W.pending) { clearTimeout(p.timer); W.pending.delete(id); W.runHere(p.t, p.payload).then(p.resolve, p.reject); }
      W.shutdown();
    },
    shutdown() { for (const w of W.pool) { try { w.worker.terminate(); } catch (e) { /* ya cerrado */ } } W.pool = []; W.built = false; },
  };

  // ------------------------------------------------------------------ tarea genérica: decodificar y recortar una imagen
  /**
   * payload: { src (data: o blob: URL), crop: { x0, x1, y0, y1 } en fracciones del ancho y del alto, type ('image/png') }.
   * Decodifica con createImageBitmap, recorta en un OffscreenCanvas (coordenadas truncadas a píxel entero) y codifica.
   * Devuelve un Blob. Requiere OffscreenCanvas; si no existe, la tarea falla y quien la pide usa su propio camino.
   */
  async function cropImage(p) {
    const res = await fetch(p.src), blob = await res.blob(), bm = await createImageBitmap(blob);
    try {
      const w = bm.width, h = bm.height, c = p.crop;
      const x0 = Math.trunc(w * c.x0), x1 = Math.trunc(w * c.x1), y0 = Math.trunc(h * c.y0), y1 = Math.trunc(h * c.y1);
      const oc = new OffscreenCanvas(x1 - x0, y1 - y0);
      oc.getContext('2d').drawImage(bm, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
      return await oc.convertToBlob({ type: p.type || 'image/png' });
    } finally { if (bm.close) bm.close(); }
  }
  W.define('image.crop', cropImage);

  // ------------------------------------------------------------------ planificación en momentos ociosos
  /** Ejecuta fn cuando el hilo principal está libre (prioridad de fondo). Devuelve una promesa con su resultado. */
  E.idle = function (fn) {
    const run = (r) => { try { r(fn()); } catch (e) { console.error(e); r(undefined); } };
    return new Promise((r) => {
      if (typeof scheduler !== 'undefined' && scheduler.postTask) scheduler.postTask(() => run(r), { priority: 'background' }).catch(() => run(r));
      else if (typeof requestIdleCallback === 'function') requestIdleCallback(() => run(r), { timeout: 2000 });
      else setTimeout(() => run(r), 50);
    });
  };
})(GameEngine);

// ==== ui.js
/*
 * ui.js — Kit de interfaz del motor (GameEngine.ui): aplicación de paletas (variables CSS y colores derivados de los
 * botones), creación de elementos, botones con atajo numérico, tarjetas, ventanas modales apiladas, menús emergentes,
 * etiquetas flotantes, avisos, exportar e importar archivos, caché de imágenes, retratos y caras de dado en SVG.
 * No conoce ningún juego: los colores, textos y contenidos los aporta quien lo usa.
 */
(function (E) {
  'use strict';
  const U = E.ui = E.ui || {};

  // ------------------------------------------------------------------ colores
  const hex = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
  const num = (c) => parseInt(String(c).slice(1, 7), 16);
  U.hex = (c) => typeof c === 'number' ? hex(c) : c;
  U.rgba = (c, a) => { const n = num(c); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; };
  /** Mezcla dos colores (t=0 → a, t=1 → b), igual que una interpolación lineal por canal. */
  U.mix = (a, b, t) => { const x = num(a), y = num(b); const ch = (s) => Math.round((x >> s & 255) + ((y >> s & 255) - (x >> s & 255)) * t); return hex((ch(16) << 16) | (ch(8) << 8) | ch(0)); };
  U.shade = (c, f) => { const n = num(c), k = (s) => Math.max(0, Math.min(255, Math.round((n >> s & 255) * f))); return hex((k(16) << 16) | (k(8) << 8) | k(0)); };

  /**
   * Colores de un botón: degradado vertical (arriba/abajo), su versión resaltada al pasar el puntero, el filo y el texto.
   * Botón relleno (principal o teñido): base aclarada arriba y oscurecida abajo. Botón neutro: superficie secundaria.
   */
  U.buttonColors = function (p, base, filled, fg) {
    if (filled) return { top: U.mix(base, '#FFFFFF', .12), bot: U.mix(base, '#000000', .10), topH: U.mix(base, '#FFFFFF', .22), botH: U.mix(base, '#000000', .06), edge: U.rgba(U.mix(base, '#000000', .35), .63), fg: fg || '#FFFFFF', shine: 'rgba(255,255,255,.22)' };
    if (p.dark) return { top: U.mix(p.surface2, '#FFFFFF', .05), bot: U.mix(p.surface2, '#000000', .10), topH: U.mix(p.surface2, '#FFFFFF', .10), botH: U.mix(p.surface2, '#000000', .05), edge: p.line, fg: p.text, shine: 'rgba(255,255,255,.086)' };
    return { top: U.mix(p.surface2, '#FFFFFF', .55), bot: U.mix(p.surface2, p.line, .12), topH: U.mix(p.surface2, '#FFFFFF', .75), botH: U.mix(p.surface2, p.line, .06), edge: p.line, fg: p.text, shine: 'rgba(255,255,255,.43)' };
  };
  const setBtnVars = (style, c) => { style.setProperty('--b-top', c.top); style.setProperty('--b-bot', c.bot); style.setProperty('--b-top-h', c.topH); style.setProperty('--b-bot-h', c.botH); style.setProperty('--b-edge', c.edge); style.setProperty('--b-fg', c.fg); style.setProperty('--b-shine', c.shine); };

  /**
   * Aplica una paleta: cada clave se publica como variable CSS (--bg, --surface2, --accent-text…), se calculan los colores
   * derivados de botones y tarjetas, y queda disponible en GameEngine.ui.th para el dibujo en lienzos.
   */
  U.th = { dark: true, bg: '#101010', bg2: '#181818', surface: '#202020', surface2: '#2A2A2A', text: '#EEEEEE', sub: '#999999', line: '#333333', accent: '#4A90E2', accentText: '#FFFFFF', good: '#2E9E5B', warn: '#E0A030', bad: '#D04040' };
  U.applyPalette = function (p) {
    U.th = p;
    if (typeof document === 'undefined') return;
    const r = document.documentElement, st = r.style;
    r.dataset.theme = p.dark ? 'dark' : 'light';
    for (const k of Object.keys(p)) if (typeof p[k] === 'string' && p[k][0] === '#') st.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), p[k]);
    const n = U.buttonColors(p, null, false), a = U.buttonColors(p, p.accent, true, p.accentText);
    for (const [pre, c] of [['btn', n], ['pri', a]]) for (const k of Object.keys(c)) st.setProperty('--' + pre + '-' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), c[k]);
    st.setProperty('--card-top', U.mix(p.surface, '#FFFFFF', p.dark ? .035 : 0));
    st.setProperty('--card-shine', p.dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.47)');
    st.setProperty('--shadow', p.dark ? 'rgba(0,0,0,.45)' : 'rgba(60,40,10,.16)');
    st.setProperty('--glow', U.rgba(p.accent, p.dark ? .10 : .086));
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = p.bg;
  };
  /** Tipografías que usan los lienzos (carteles, tablero). Quien usa el motor las reemplaza por las suyas. */
  U.fonts = { title: 'serif', body: 'sans-serif' };

  // ------------------------------------------------------------------ elementos
  /** el('div.clase#id', {atributos}, hijos...) */
  U.el = function (spec, attrs, ...kids) {
    const m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(spec) || [];
    const e = document.createElement(m[1] || 'div');
    (m[2] || '').replace(/([.#])([\w-]+)/g, (_, t, v) => { if (t === '.') e.classList.add(v); else e.id = v; });
    if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') { for (const sk of Object.keys(v)) { if (sk.startsWith('--')) e.style.setProperty(sk, v[sk]); else e.style[sk] = v[sk]; } }
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.substring(2), v);
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  };
  const el = U.el;
  U.txt = (s, cls) => el('div' + (cls ? '.' + cls.split(' ').join('.') : ''), { text: s });
  U.esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  U.clear = (n) => { if (n.replaceChildren) n.replaceChildren(); else while (n.firstChild) n.removeChild(n.firstChild); return n; };
  /**
   * Trabajo diferido al final de la tarea en curso, agrupado por clave: varias llamadas durante una reconstrucción se resuelven
   * en una sola. Sirve para lecturas de medidas (scrollHeight, offsetParent) que, hechas en medio de la reconstrucción,
   * forzarían un cálculo de diseño síncrono por cada una. Se usa una microtarea y no requestAnimationFrame: corre antes de que
   * el navegador dibuje, así nunca se ve un cuadro intermedio (botones sin su número que después cambian de ancho).
   */
  const frameJobs = new Map(); let frameRaf = 0;
  const runFrame = () => { frameRaf = 0; const jobs = [...frameJobs.values()]; frameJobs.clear(); for (const f of jobs) { try { f(); } catch (e) { console.error(e); E.errorLog.report(e, 'cuadro'); } } };
  U.nextFrame = (key, fn) => { frameJobs.set(key, fn); if (!frameRaf) { frameRaf = 1; Promise.resolve().then(runFrame); } };
  /** Ejecuta ya un trabajo pendiente (p. ej. antes de atender una tecla que depende de él). */
  U.flushFrame = (key) => { const f = frameJobs.get(key); if (f) { frameJobs.delete(key); f(); } };
  /** Lleva una lista desplazable al final en el próximo cuadro (una sola lectura de diseño aunque se agreguen muchas filas). */
  U.stickBottom = (node) => U.nextFrame(node, () => { node.scrollTop = node.scrollHeight; });
  U.card = (...kids) => el('div.card', ...kids);
  U.h = (lvl, s, cls) => el('h' + lvl + (cls ? '.' + cls : ''), { text: s });
  U.para = (msg) => { const d = el('div.para'); String(msg).split('\n').forEach((l, i) => { if (i) d.append(el('br')); d.append(l); }); return d; };

  /** Sonido de clic de los botones: lo activa quien usa el motor (GameEngine.audio). */
  U.clickSound = false;
  /**
   * Botón. opts: { primary, tint, disabled, small, title, cls, hover(on) }.
   * El botón principal usa el color de acento; con tint se pinta del color indicado y el texto va en blanco.
   */
  U.btn = function (label, onClick, opts) {
    opts = opts || {};
    const b = el('button.btn' + (opts.primary ? '.primary' : '') + (opts.small ? '.small' : '') + (opts.tint ? '.tinted' : '') + (opts.cls ? '.' + opts.cls.split(' ').join('.') : ''), { type: 'button', title: opts.title || null });
    b.append(el('span.lbl', { text: label }));
    if (opts.tint) setBtnVars(b.style, U.buttonColors(U.th, opts.tint, true, '#FFFFFF'));
    if (opts.disabled) b.disabled = true;
    b.addEventListener('click', (ev) => { if (b.disabled) return; ev.stopPropagation(); if (U.clickSound && E.audio) E.audio.play('CLICK'); if (onClick) onClick(ev); });
    if (opts.hover) { b.addEventListener('mouseenter', () => opts.hover(true)); b.addEventListener('mouseleave', () => opts.hover(false)); b.addEventListener('focus', () => opts.hover(true)); b.addEventListener('blur', () => opts.hover(false)); }
    return b;
  };
  /**
   * Numera hasta 9 botones habilitados y visibles para las teclas 1-9 (la tecla se dibuja a la izquierda). Se borran las
   * marcas de todo el contenedor y se numeran los botones de scope (por omisión, el contenedor entero).
   */
  U.keyedButtons = [];
  U.numberKeys = function (container, scope) { U.nextFrame('numberKeys', () => numberKeysNow(container, scope || container)); };
  /**
   * Numeración por zonas: cuando un contenedor tiene varias zonas que en conjunto superan los 9 botones (p. ej., una tarjeta
   * por personaje), las teclas 1-9 se asignan a la zona que tiene el foco y pasan a otra en cuanto el foco entra en ella
   * (flechas, Tab, clic o toque). La zona activa se recuerda por posición, así sobrevive a la reconstrucción del contenido.
   */
  U.keyScopes = function (container, selector) {
    let st = container.__keyScopes;
    if (!st) {
      st = container.__keyScopes = { selector, idx: 0 };
      container.addEventListener('focusin', (ev) => {
        const s = ev.target && ev.target.closest ? ev.target.closest(st.selector) : null; if (!s || !container.contains(s)) return;
        const i = [...container.querySelectorAll(st.selector)].indexOf(s);
        if (i >= 0 && i !== st.idx) { st.idx = i; U.numberKeys(container, s); }
      });
    }
    st.selector = selector;
    const all = [...container.querySelectorAll(selector)];
    if (!all.length) { U.numberKeys(container); return; }
    if (st.idx >= all.length) st.idx = 0;
    U.numberKeys(container, all[st.idx]);
  };
  /** Numeración pendiente aplicada en el acto: la llama el manejador de teclas antes de leer U.keyedButtons. */
  U.flushKeys = () => U.flushFrame('numberKeys');
  function numberKeysNow(container, scope) {
    if (!container.isConnected || !scope.isConnected) return;
    const list = [...scope.querySelectorAll('button.btn')].filter(b => !b.disabled && b.offsetParent !== null && !b.closest('.nokeys'));
    U.keyedButtons = list.slice(0, 9);
    container.querySelectorAll('.khint').forEach(k => { if (k.parentNode) k.parentNode.classList.remove('keyed'); k.remove(); });
    U.keyedButtons.forEach((b, i) => { b.classList.add('keyed'); b.prepend(el('span.khint', { text: String(i + 1) })); });
  }
  U.clearKeys = () => { frameJobs.delete('numberKeys'); U.keyedButtons = []; };

  // ------------------------------------------------------------------ ventanas modales (pila)
  U.modals = [];
  U.afterModal = null;
  /**
   * Abre una ventana modal. opts: { title, content (Node), buttons: [{label, primary, tint, onClick, close}], wide, full, cls,
   * onClose, noEsc, sticky, noClose, keys(ev) }. Devuelve { root, box, body, foot, close(), isClosed() }.
   * En celulares la ventana ocupa la pantalla completa (lo resuelve la hoja de estilos según el dispositivo).
   */
  U.modal = function (opts) {
    const back = el('div.modal-back' + (opts.cls ? '.' + opts.cls : ''));
    const box = el('div.modal' + (opts.wide ? '.wide' : '') + (opts.full ? '.full' : ''), { role: 'dialog', 'aria-modal': 'true' });
    const body = el('div.modal-body');
    if (opts.title) box.append(el('div.modal-head', el('h2', { text: opts.title }), opts.noClose ? null : el('button.x', { type: 'button', title: 'Cerrar (Esc)', 'aria-label': 'Cerrar', onclick: () => h.close(), text: '×' })));
    box.append(body);
    if (opts.content) body.append(opts.content);
    const foot = el('div.modal-foot');
    if (opts.buttons && opts.buttons.length) {
      for (const bd of opts.buttons) foot.append(U.btn(bd.label, () => { const keep = bd.onClick && bd.onClick(h) === false; if (bd.close !== false && !keep) h.close(); }, { primary: bd.primary, tint: bd.tint, disabled: bd.disabled }));
      box.append(foot);
    }
    back.append(box);
    let closed = false;
    const prevFocus = document.activeElement;
    const h = {
      root: back, box, body, foot, opts,
      close(result) {
        if (closed) return; closed = true; back.remove(); const i = U.modals.indexOf(h); if (i >= 0) U.modals.splice(i, 1);
        if (opts.onClose) opts.onClose(result); if (U.afterModal) U.afterModal();
        if (!U.modals.length && prevFocus && prevFocus.isConnected && E.device && E.device.remote) try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* sin foco */ }
      },
      isClosed: () => closed,
    };
    back.addEventListener('mousedown', (e) => { if (e.target === back && !opts.noEsc && !opts.sticky) h.close(); });
    document.body.append(back); U.modals.push(h);
    setTimeout(() => { const f = box.querySelector('[autofocus], input, select, textarea, .modal-foot .btn.primary, .btn'); if (f) f.focus({ preventScroll: true }); }, 30);
    return h;
  };
  U.topModal = () => U.modals[U.modals.length - 1] || null;
  U.alert = (title, msg, then) => U.modal({ title, content: msg instanceof Node ? msg : U.para(msg), buttons: [{ label: 'Aceptar', primary: true }], onClose: then });
  /** Pregunta con opciones; cb(índice elegido o -1 si se cerró). */
  U.choice = (title, msg, labels, cb, primary = 0) => {
    let r = -1;
    U.modal({ title, content: msg instanceof Node ? msg : U.para(msg), buttons: labels.map((l, i) => ({ label: l, primary: i === primary, onClick: () => { r = i; } })), onClose: () => cb(r) });
  };
  U.confirm = (title, msg, yes, no) => U.choice(title, msg, [yes || 'Sí', no || 'No'], (i) => i);
  U.ask = (title, msg, yes, no) => new Promise(res => U.choice(title, msg, [yes || 'Sí', no || 'Cancelar'], (i) => res(i === 0)));
  U.toast = (msg, kind, ms) => {
    let host = document.getElementById('ge-toasts'); if (!host) { host = el('div#ge-toasts'); document.body.append(host); }
    const t = el('div.toast' + (kind ? '.' + kind : ''), { text: msg, role: 'status' }); host.append(t);
    const life = ms || 3200; setTimeout(() => t.classList.add('out'), life); setTimeout(() => t.remove(), life + 600);
  };

  // ------------------------------------------------------------------ menú emergente
  /**
   * Menú emergente junto a un elemento o a la posición de un evento de puntero.
   * items: [{label, onClick, disabled, hover(on)} | {sep:1} | {header:'texto'}]
   */
  U.closePopup = () => {};
  U.popup = function (at, items, onClose) {
    U.closePopup();
    const m = el('div.popup', { role: 'menu' }); let alive = true;
    for (const it of items) {
      if (it.sep) { m.append(el('hr')); continue; }
      if (it.header) { m.append(el('div.pop-head', { text: it.header })); continue; }
      const b = el('button.pop-item', { type: 'button', role: 'menuitem', text: it.label, disabled: it.disabled || null });
      b.addEventListener('click', (e) => { e.stopPropagation(); U.closePopup(); if (it.onClick) it.onClick(); });
      if (it.hover) { b.addEventListener('mouseenter', () => it.hover(true)); b.addEventListener('focus', () => it.hover(true)); }
      m.append(b);
    }
    document.body.append(m);
    const r = at && at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at ? at.clientX : 0, bottom: at ? at.clientY : 0, top: at ? at.clientY : 0 };
    const x = Math.min(r.left, window.innerWidth - m.offsetWidth - 8), below = r.bottom + 2 + m.offsetHeight <= window.innerHeight;
    m.style.left = Math.max(8, x) + 'px'; m.style.top = (below ? r.bottom + 2 : Math.max(8, r.top - m.offsetHeight - 2)) + 'px';
    const close = (e) => { if (!alive || (e && m.contains(e.target))) return; U.closePopup(); };
    const keys = (e) => { if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); e.stopPropagation(); U.closePopup(); } };
    U.closePopup = () => { if (!alive) return; alive = false; m.remove(); document.removeEventListener('pointerdown', close, true); document.removeEventListener('keydown', keys, true); U.closePopup = () => {}; if (onClose) onClose(); };
    // Se registran en la vuelta siguiente para no capturar el mismo clic que abrió el menú; si el menú ya se cerró, no se registran.
    setTimeout(() => { if (!alive) return; document.addEventListener('pointerdown', close, true); document.addEventListener('keydown', keys, true); }, 0);
    const f = m.querySelector('button:not([disabled])'); if (f) f.focus();
  };
  U.popupOpen = () => !!document.querySelector('.popup');

  // ------------------------------------------------------------------ etiqueta flotante
  /** Etiqueta de información dentro de un contenedor posicionado; se reacomoda para no salirse de sus bordes. */
  U.Tooltip = class Tooltip {
    constructor(host) { this.host = host; this.node = el('div.ge-tip', { role: 'tooltip' }); host.append(this.node); this.timer = 0; }
    show(text, x, y, ms) {
      const t = this.node; t.textContent = text; t.style.display = 'block'; clearTimeout(this.timer);
      const w = t.offsetWidth, h = t.offsetHeight, W = this.host.clientWidth, H = this.host.clientHeight;
      t.style.left = Math.max(4, Math.min(x + 14, W - w - 4)) + 'px'; t.style.top = (y + 16 + h > H - 4 ? Math.max(4, y - h - 10) : y + 16) + 'px';
      if (ms) this.timer = setTimeout(() => this.hide(), ms);
    }
    hide() { clearTimeout(this.timer); this.node.style.display = 'none'; }
    visible() { return this.node.style.display === 'block'; }
  };

  // ------------------------------------------------------------------ archivos (exportar / importar)
  U.download = (name, text, mime) => {
    const blob = text instanceof Blob ? text : new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: E.safeFileName(name, 'archivo.json'), rel: 'noopener' }); document.body.append(a); a.click();
    // Margen amplio antes de liberar el blob: algunos navegadores móviles inician la descarga con demora.
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
  };
  U.pickFile = (accept, binary) => new Promise((res, rej) => {
    const inp = el('input', { type: 'file', accept: accept || '' }); inp.style.display = 'none'; document.body.append(inp);
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) { res(null); return; }
      if (f.size > 64 * 1024 * 1024) { rej(new Error('archivo demasiado grande')); return; }
      const r = new FileReader(); r.onerror = () => rej(new Error('no se pudo leer el archivo'));
      r.onload = () => res({ name: f.name, data: r.result }); if (binary) r.readAsArrayBuffer(f); else r.readAsText(f, 'utf-8');
    });
    inp.click();
  });

  // ------------------------------------------------------------------ imágenes
  U.imgCache = new Map();
  U.image = (src) => { if (!src) return null; let im = U.imgCache.get(src); if (!im) { im = new Image(); im.src = src; U.imgCache.set(src, im); } return im; };
  /**
   * Retrato enmarcado: la imagen entra completa (contain) sobre fondo claro, con bordes redondeados y sombra.
   * Sin imagen, medallón con la inicial. size: lado en px, o {w, h}.
   */
  U.portrait = (src, initial, size) => {
    const w = size && typeof size === 'object' ? size.w : size, h = size && typeof size === 'object' ? size.h : size;
    const p = el('div.portrait', size ? { style: { width: w + 'px', height: h + 'px' } } : null);
    if (src) p.append(el('img', { src, alt: '', draggable: 'false' })); else p.append(el('span', { text: initial }));
    return p;
  };

  // ------------------------------------------------------------------ dados
  /** Cara de dado de seis caras en SVG (planillas). Fuera de 1-6 muestra el número. */
  U.dieSvg = (face, size, pip) => {
    // Se arma con createElementNS (sin innerHTML): ningún dato llega al DOM como marcado.
    const s = Math.max(8, Math.min(128, Math.round(+size || 24))), f = Math.trunc(+face) || 0, col = /^#[0-9a-f]{3,8}$/i.test(pip || '') ? pip : '#B3261E';
    const P = [[.5, .5], [.25, .25], [.75, .75], [.25, .75], [.75, .25], [.25, .5], [.75, .5]], map = [[], [0], [1, 2], [0, 1, 2], [1, 2, 3, 4], [0, 1, 2, 3, 4], [1, 2, 3, 4, 5, 6]];
    const NS = 'http://www.w3.org/2000/svg', mk = (t, a) => { const n = document.createElementNS(NS, t); for (const k of Object.keys(a)) n.setAttribute(k, String(a[k])); return n; };
    const svg = mk('svg', { width: s, height: s, viewBox: '0 0 ' + s + ' ' + s });
    svg.append(mk('rect', { x: .5, y: .5, width: s - 1, height: s - 1, rx: s * .22, fill: '#fff', stroke: 'rgba(0,0,0,.3)' }));
    if (f >= 1 && f <= 6) for (const i of map[f]) svg.append(mk('circle', { cx: P[i][0] * s, cy: P[i][1] * s, r: s * .09, fill: col }));
    else { const t = mk('text', { x: '50%', y: '62%', 'text-anchor': 'middle', 'font-size': s * .5, fill: col, 'font-weight': 'bold' }); t.textContent = String(f); svg.append(t); }
    const span = el('span.die'); span.append(svg); return span;
  };

  // ------------------------------------------------------------------ texto y fechas
  /** Semilla de 64 bits a partir de un texto: número entero tal cual, String.hashCode() de Java si es texto, o aleatoria si está vacío. */
  U.seedFrom = (s) => {
    s = (s || '').trim();
    if (s === '') { const a = new Uint32Array(2); crypto.getRandomValues(a); return BigInt.asIntN(64, (BigInt(a[0]) << 32n) | BigInt(a[1])).toString(); }
    if (/^[+-]?\d+$/.test(s)) { const b = BigInt(s); if (b >= -(1n << 63n) && b < (1n << 63n)) return b.toString(); }
    let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0; return String(h);
  };
  U.when = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : (iso || ''); };
  U.stamp = () => { const d = new Date(), p = (x) => String(x).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

  // ------------------------------------------------------------------ hojas de estilo
  /** Inserta (o reemplaza) una hoja de estilos identificada; el motor y el juego registran cada uno la suya. */
  U.addStyles = (id, css) => {
    if (typeof document === 'undefined') return;
    let st = document.getElementById(id); if (!st) { st = document.createElement('style'); st.id = id; document.head.appendChild(st); }
    st.textContent = css;
  };
})(globalThis.GameEngine);

// ==== device.js
/*
 * device.js — Adaptación al dispositivo (GameEngine.device): clasifica la pantalla en celular, tablet, escritorio o TV,
 * detecta el tipo de entrada (toque, mouse o control remoto), fija la escala de la interfaz (tamaño base de la fuente
 * raíz, del que dependen todas las medidas en rem) y publica el resultado como atributos de <html>
 * (data-device, data-input, data-orient) para que las hojas de estilo se adapten.
 * Incluye navegación espacial con las flechas (para TV y teclado) y la tecla «Atrás» de los controles remotos.
 */
(function (E) {
  'use strict';
  const TV_UA = /SmartTV|SMART-TV|Tizen|Web0S|webOS.*TV|NetCast|HbbTV|BRAVIA|AFT[A-Z]|Android ?TV|GoogleTV|CrKey|Roku|AppleTV|PhilipsTV|VIDAA|Xbox|PlayStation|Nintendo/i;
  const KINDS = ['phone', 'tablet', 'desktop', 'tv'];
  const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;

  const D = E.device = {
    kind: 'desktop', input: 'mouse', orient: 'landscape', scale: 1, remote: false, touch: false, listeners: [],
    /** Fuerza un tipo de dispositivo ('auto' vuelve a la detección); se recuerda en el navegador. */
    override(kind) {
      try { if (kind && kind !== 'auto' && KINDS.includes(kind)) localStorage.setItem('ge.device', kind); else localStorage.removeItem('ge.device'); } catch (e) { /* sin almacenamiento */ }
      D.update(true);
    },
    forced() {
      try { const q = new URLSearchParams(location.search).get('device'); if (q && KINDS.includes(q)) return q; } catch (e) { /* sin URL */ }
      try { const s = localStorage.getItem('ge.device'); if (s && KINDS.includes(s)) return s; } catch (e) { /* sin almacenamiento */ }
      return null;
    },
    detect() {
      const w = window.innerWidth, h = window.innerHeight, short = Math.min(w, h), ua = navigator.userAgent || '';
      const touch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window, coarse = mq('(pointer: coarse)'), fine = mq('(any-pointer: fine)');
      let kind = D.forced();
      if (!kind) {
        if (TV_UA.test(ua)) kind = 'tv';
        else if (touch && coarse && !fine) kind = short < 600 ? 'phone' : 'tablet';
        else if (touch && coarse && short < 600) kind = 'phone';
        else kind = 'desktop';
      }
      const input = kind === 'tv' ? 'remote' : (kind === 'phone' || kind === 'tablet') ? 'touch' : 'mouse';
      // Escala de la interfaz: en TV se agranda con la altura de la pantalla para leerse a distancia; en monitores muy
      // grandes con mouse crece un poco; en celulares angostos se reduce levemente para que entren los paneles.
      let scale = 1;
      if (kind === 'tv') scale = Math.max(1, Math.min(2.4, h / 720));
      else if (kind === 'tablet') scale = 1.04;
      else if (kind === 'phone') scale = w < 360 ? .92 : 1;
      else if (w >= 2200 && h >= 1200) scale = Math.min(1.35, w / 1900);
      return { kind, input, scale, touch, orient: w >= h ? 'landscape' : 'portrait' };
    },
    update(force) {
      const d = D.detect(), changed = d.kind !== D.kind || d.input !== D.input || d.orient !== D.orient || Math.abs(d.scale - D.scale) > .01;
      Object.assign(D, d); D.remote = d.input === 'remote';
      const r = document.documentElement; r.dataset.device = d.kind; r.dataset.input = d.input; r.dataset.orient = d.orient;
      r.style.fontSize = (16 * d.scale).toFixed(2) + 'px';
      r.classList.toggle('ge-reduced-motion', mq('(prefers-reduced-motion: reduce)'));
      if (changed || force) for (const f of D.listeners) try { f(D); } catch (e) { /* un oyente no frena a los demás */ }
    },
    /** Avisa cuando cambia el tipo de dispositivo, la orientación o la escala. */
    onChange(f) { D.listeners.push(f); },
    /** Ancho de un elemento expresado en px de diseño (sin la escala de la interfaz), para elegir distribuciones. */
    designWidth(px) { return px / D.scale; },
    designHeight(px) { return px / D.scale; },
    rem(n) { return n * 16 * D.scale; },
  };

  // ------------------------------------------------------------------ navegación espacial (flechas)
  const FOCUSABLE = 'button:not([disabled]), [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]';
  const visible = (n) => { if (!n.isConnected || n.offsetParent === null) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  /** Ámbito activo: el menú emergente, la ventana modal de arriba o la página. */
  D.scope = () => document.querySelector('.popup') || ((E.ui && E.ui.topModal && E.ui.topModal()) ? E.ui.topModal().box : null) || document.getElementById('app') || document.body;
  D.focusables = (scope) => [...(scope || D.scope()).querySelectorAll(FOCUSABLE)].filter(visible);
  /** Mueve el foco al elemento más cercano en la dirección indicada ('up', 'down', 'left', 'right'). */
  D.navigate = function (dir) {
    const list = D.focusables(); if (!list.length) return false;
    const cur = document.activeElement;
    if (!cur || !list.includes(cur)) { const p = list.find(n => n.classList.contains('primary')) || list[0]; p.focus(); p.scrollIntoView({ block: 'nearest' }); return true; }
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bs = Infinity;
    for (const n of list) {
      if (n === cur) continue;
      const b = n.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, dx = bx - ax, dy = by - ay;
      let main, off;
      if (dir === 'down') { if (b.top < a.bottom - 4 && dy <= 4) continue; main = Math.max(0, b.top - a.bottom); off = Math.abs(dx); }
      else if (dir === 'up') { if (b.bottom > a.top + 4 && dy >= -4) continue; main = Math.max(0, a.top - b.bottom); off = Math.abs(dx); }
      else if (dir === 'right') { if (b.left < a.right - 4 && dx <= 4) continue; main = Math.max(0, b.left - a.right); off = Math.abs(dy); }
      else { if (b.right > a.left + 4 && dx >= -4) continue; main = Math.max(0, a.left - b.right); off = Math.abs(dy); }
      const s = main + off * 2.2; if (s < bs) { bs = s; best = n; }
    }
    if (!best) return false;
    best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  };
  /** Función que se ejecuta con la tecla «Atrás» cuando no hay ventana ni menú abiertos (la define el juego). */
  D.onBack = null;
  const BACK = new Set(['GoBack', 'BrowserBack', 'XF86Back']);
  const isBack = (e) => BACK.has(e.key) || e.keyCode === 10009 || e.keyCode === 461 || (e.key === 'Backspace' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || ''));
  function keys(e) {
    if (e.defaultPrevented) return;
    const tag = (e.target && e.target.tagName) || '';
    if (isBack(e)) {
      e.preventDefault();
      if (E.ui && E.ui.popupOpen && E.ui.popupOpen()) { E.ui.closePopup(); return; }
      const m = E.ui && E.ui.topModal && E.ui.topModal(); if (m) { if (!m.opts.noEsc) m.close(); return; }
      if (D.onBack) D.onBack();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' })[e.key]; if (!dir) return;
    // En un campo de texto las flechas laterales mueven el cursor; arriba y abajo salen del campo (control remoto).
    if (/^(TEXTAREA|SELECT)$/.test(tag)) return;
    if (tag === 'INPUT' && !/^(radio|checkbox|button)$/.test(e.target.type) && (dir === 'left' || dir === 'right' || e.target.type === 'number')) return;
    if (e.target && e.target.dataset && e.target.dataset.arrows === 'own') return;   // el elemento usa las flechas (p. ej., un tablero)
    if (D.navigate(dir)) e.preventDefault();
  }

  if (typeof window !== 'undefined') {
    let t = 0; const later = () => { clearTimeout(t); t = setTimeout(() => D.update(false), 120); };
    window.addEventListener('resize', later); window.addEventListener('orientationchange', later);
    window.addEventListener('keydown', keys);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => D.update(true)); else D.update(true);
  }
})(globalThis.GameEngine);

// ==== input.js
/*
 * input.js — Gestos sobre una superficie (GameEngine.input): arrastre, pellizco y rueda para cámara 2D, toque o clic,
 * doble toque, pulsación larga y pase del puntero. Unifica mouse, lápiz y pantalla táctil con Pointer Events.
 */
(function (E) {
  'use strict';
  const I = E.input = E.input || {};

  /**
   * Conecta los gestos de un elemento. h: {
   *   pan(dx, dy), zoom(factor, x, y), tap(x, y, ev, pointerType), doubleTap(x, y), longPress(x, y, ev),
   *   hover(x, y), leave()
   * } — todos opcionales; las coordenadas son relativas al elemento, en px CSS.
   * Devuelve una función que desconecta los oyentes.
   */
  I.gestures = function (el, h) {
    const pts = new Map(); let press0 = null, last = null, pinch0 = 0, moved = false, lpTimer = 0, lpFired = false, lastTap = 0;
    const local = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const reset = () => { pts.clear(); press0 = null; last = null; pinch0 = 0; clearTimeout(lpTimer); };
    const SLOP = () => (E.device && E.device.touch ? 9 : 5) * (E.device ? E.device.scale : 1);
    const on = (t, f, o) => { el.addEventListener(t, f, o); return () => el.removeEventListener(t, f, o); };
    const off = [
      on('wheel', (e) => { e.preventDefault(); const p = local(e); if (h.zoom) h.zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, p[0], p[1]); }, { passive: false }),
      on('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        try { el.setPointerCapture(e.pointerId); } catch (x) { /* sin captura */ }
        const p = local(e); pts.set(e.pointerId, p);
        if (pts.size === 1) {
          press0 = p; last = p; moved = false; lpFired = false; clearTimeout(lpTimer);
          if (h.longPress) lpTimer = setTimeout(() => { if (!moved && pts.size === 1) { lpFired = true; h.longPress(p[0], p[1], e); } }, 520);
        }
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); clearTimeout(lpTimer); moved = true; }
      }),
      on('pointermove', (e) => {
        // Con mouse y sin botones apretados nunca se arrastra: se descarta un estado de arrastre perdido (por ejemplo,
        // un pointerup que cayó sobre un menú) para que el pase del puntero siga funcionando.
        if (e.pointerType === 'mouse' && e.buttons === 0 && pts.size) reset();
        const p = local(e);
        if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
        if (pts.size === 2) {
          const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          if (pinch0 > 0 && h.zoom) { h.zoom(d / pinch0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch0 = d; }
          return;
        }
        if (pts.size === 1 && press0) {
          if (!moved && Math.hypot(p[0] - press0[0], p[1] - press0[1]) > SLOP()) { moved = true; clearTimeout(lpTimer); }
          if (moved && h.pan) { h.pan(p[0] - last[0], p[1] - last[1]); last = p; }
          return;
        }
        if (h.hover && e.pointerType !== 'touch') h.hover(p[0], p[1]);
      }),
      on('pointerup', (e) => {
        const single = pts.size === 1, p = local(e); pts.delete(e.pointerId); clearTimeout(lpTimer);
        if (single && !moved && press0 && !lpFired) {
          const now = performance.now();
          if (h.doubleTap && now - lastTap < 320) { lastTap = 0; h.doubleTap(p[0], p[1]); }
          else { lastTap = now; if (h.tap) h.tap(p[0], p[1], e, e.pointerType); }
        }
        if (!pts.size) reset();
      }),
      on('pointercancel', (e) => { pts.delete(e.pointerId); if (!pts.size) reset(); }),
      on('lostpointercapture', (e) => { if (pts.has(e.pointerId) && e.pointerType === 'mouse') reset(); }),
      on('pointerleave', (e) => { if (e.pointerType !== 'touch' && !pts.size && h.leave) h.leave(); }),
      on('contextmenu', (e) => { if (h.longPress) e.preventDefault(); }),
    ];
    return () => off.forEach(f => f());
  };
})(globalThis.GameEngine);

// ==== gfx.js
/*
 * gfx.js — Gráficos 2D del motor (GameEngine.gfx): utilidades de lienzo, cartel animado a pantalla completa
 * (franja con rótulo, título, subtítulo e imágenes enfrentadas) y efectos de partículas para los carteles
 * (fuego, rayos, sueño, curación, bendición, poción, escudo, huida, furia, tajo, disparo, muerte, victoria,
 * tesoro, trampa, experiencia). El contenido de cada cartel lo arma el juego.
 */
(function (E) {
  'use strict';
  const U = E.ui, G = E.gfx = E.gfx || {}, el = U.el;

  /** Rectángulo de bordes redondeados como trazo del lienzo. */
  G.roundRect = function (g, x, y, w, h, r) { g.beginPath(); r = Math.max(0, Math.min(r, w / 2, h / 2)); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const rr = G.roundRect;
  /** Corta un texto en líneas que entran en el ancho dado con la fuente actual del lienzo. */
  G.wrapText = function (g, t, w) { const out = []; let cur = ''; for (const word of String(t).split(' ')) { const test = cur ? cur + ' ' + word : word; if (g.measureText(test).width > w && cur) { out.push(cur); cur = word; } else cur = test; } if (cur) out.push(cur); return out; };
  /** Prepara un lienzo para dibujar con nitidez según la densidad de píxeles; devuelve el contexto con la escala aplicada. */
  G.fit = function (canvas, W, H, maxDpr) {
    const dpr = Math.min(maxDpr || 2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; }
    const g = canvas.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return g;
  };

  // ------------------------------------------------------------------ efectos animados de los carteles (presets genéricos)
  const DUR = { fireball: 1.7, lightning: 1.5, sleep: 2.2, heal: 2.0, blessing: 2.0, potion: 2.0, protect: 1.7, escape: 1.4, rage: 1.5, slash: 1.0, ranged: 1.0, death: 1.9, victory: 2.2, treasure: 1.7, trap: 1.3, xp: 1.8 };
  const hr = (i, salt) => { const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x); };
  const fio = (t, d) => Math.min(1, t / .25) * Math.min(1, Math.max(0, (d - t) / .45));
  const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function star(g, x, y, s, col, a) { g.save(); g.globalAlpha = a; g.fillStyle = col; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 === 0 ? s : s * .32, an = -Math.PI / 2 + i * Math.PI / 4; g.lineTo(x + r * Math.cos(an), y + r * Math.sin(an)); } g.closePath(); g.fill(); g.restore(); }
  function glow(g, x, y, r, col, a) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, U.rgba(col, a)); gr.addColorStop(1, U.rgba(col, 0)); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const BannerFx = {
    duration: (fx) => DUR[fx] || 0,
    has: (fx) => !!DUR[fx],
    /** Dibuja el efecto sobre la franja del cartel (y = arriba de la franja, bh = alto) en el instante t (s). */
    paint(g, fx, W, y, bh, t) {
      const d = DUR[fx]; if (!d || t > d + 0.3) return;
      const A = fio(t, d), cy = y + bh / 2;
      g.save();
      switch (fx) {
        case 'heal': case 'blessing': {
          const cols = fx === 'heal' ? ['#FFF3A8', '#FFFFFF', '#B6FFD0', '#8DF0C0'] : ['#FFE38A', '#FFFFFF', '#FFD45E'];
          if (fx === 'blessing') for (let i = 0; i < 7; i++) { const x = W * (.1 + .13 * i) + Math.sin(t * 2 + i) * 20; g.globalAlpha = A * .25; const gr = g.createLinearGradient(x, y - 40, x, y + bh); gr.addColorStop(0, '#FFF6C9'); gr.addColorStop(1, 'rgba(255,246,201,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x - 10, y - 40); g.lineTo(x + 10, y - 40); g.lineTo(x + 45, y + bh); g.lineTo(x - 45, y + bh); g.fill(); }
          for (let i = 0; i < 120; i++) { const x = hr(i, 1) * W, sp = .5 + hr(i, 2), yy = y - 20 + ((t * sp * 160 + hr(i, 3) * bh * 1.3) % (bh + 40)); star(g, x, yy, 2 + hr(i, 4) * 5, cols[i % cols.length], A * (.5 + .5 * Math.sin(t * 9 + i))); }
          glow(g, W / 2, cy, bh * .9, fx === 'heal' ? '#4BE39A' : '#FFD45E', .25 * A);
          break;
        }
        case 'potion': for (let i = 0; i < 70; i++) { const x = hr(i, 5) * W, r = 3 + hr(i, 6) * 9, yy = y + bh + 10 - ((t * (60 + hr(i, 7) * 120) + hr(i, 8) * bh) % (bh + 30)); g.globalAlpha = A * .7; g.strokeStyle = '#BFF5FF'; g.lineWidth = 2; g.beginPath(); g.arc(x + Math.sin(t * 4 + i) * 6, yy, r, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(160,240,255,.25)'; g.fill(); } break;
        case 'fireball': {
          const p = sm(t / .95), x = -60 + p * (W * .78), yy = cy + Math.sin(p * Math.PI) * -bh * .18;
          for (let i = 0; i < 26; i++) { const q = p - i * .018; if (q < 0) break; const tx = -60 + q * (W * .78), ty = cy + Math.sin(q * Math.PI) * -bh * .18; glow(g, tx, ty, 34 - i, i < 6 ? '#FFE29A' : '#FF7A1A', .5 * (1 - i / 26) * A); }
          if (t < .95) { glow(g, x, yy, 60, '#FF9C33', .9 * A); glow(g, x, yy, 26, '#FFF4C2', A); }
          else { const k = (t - .95) / .6; glow(g, W * .78 - 60, cy, 40 + k * 220, '#FF6A00', Math.max(0, 1 - k) * A); for (let i = 0; i < 40; i++) { const an = hr(i, 9) * Math.PI * 2, rr = k * (80 + hr(i, 10) * 200); star(g, W * .78 - 60 + Math.cos(an) * rr, cy + Math.sin(an) * rr * .6, 3, '#FFD27A', Math.max(0, 1 - k) * A); } }
          break;
        }
        case 'lightning': for (let k = 0; k < 3; k++) { const st = .1 + k * .4, lt = t - st; if (lt < 0 || lt > .3) continue; const a = (1 - lt / .3) * A; g.globalAlpha = a * .35; g.fillStyle = '#E8F0FF'; g.fillRect(0, y, W, bh); g.globalAlpha = a; g.strokeStyle = '#FFFFFF'; g.shadowColor = '#7FB2FF'; g.shadowBlur = 18; g.lineWidth = 4; let x = W * (.25 + .25 * k + (hr(k, 11) - .5) * .1), yy = y - 30; g.beginPath(); g.moveTo(x, yy); while (yy < y + bh + 20) { yy += 14 + hr(yy + k, 12) * 20; x += (hr(yy, 13 + k) - .5) * 60; g.lineTo(x, yy); } g.stroke(); g.shadowBlur = 0; } break;
        case 'sleep': { const p = Math.min(1, t / 1.2); const gr = g.createLinearGradient(p * W - 200, 0, p * W + 80, 0); gr.addColorStop(0, 'rgba(190,140,255,0)'); gr.addColorStop(.7, U.rgba('#C79BFF', .45 * A)); gr.addColorStop(1, 'rgba(190,140,255,0)'); g.fillStyle = gr; g.fillRect(0, y, W, bh); g.fillStyle = '#F1E4FF'; g.font = 'bold 28px Cinzel, serif'; for (let i = 0; i < 9; i++) { const zt = t - i * .18; if (zt < 0) continue; g.globalAlpha = A * Math.max(0, 1 - zt / 1.6); g.fillText(i % 2 ? 'z' : 'Z', W * (.15 + .09 * i), y + bh - zt * 90); } break; }
        case 'protect': for (let r = 0; r < 4; r++) { const k = (t * 1.4 - r * .22); if (k < 0 || k > 1.2) continue; g.globalAlpha = A * Math.max(0, 1 - k / 1.2); g.strokeStyle = '#8FE6FF'; g.lineWidth = 3; const R = 30 + k * bh * .9; g.beginPath(); for (let i = 0; i <= 6; i++) { const an = Math.PI / 3 * i + Math.PI / 6; g.lineTo(W * .5 + R * Math.cos(an), cy + R * Math.sin(an) * .8); } g.stroke(); } glow(g, W / 2, cy, bh * .6, '#8FE6FF', .25 * A); break;
        case 'escape': for (let i = 0; i < 30; i++) { const yy = y + hr(i, 14) * bh, len = 80 + hr(i, 15) * 200, x = ((t * (500 + hr(i, 16) * 400)) + hr(i, 17) * W) % (W + len) - len; g.globalAlpha = A * .5; g.strokeStyle = '#E6EEF5'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + len, yy); g.stroke(); } for (let i = 0; i < 12; i++) glow(g, W * hr(i, 18), cy + (hr(i, 19) - .5) * bh, 40 + t * 40, '#9AA4AE', .2 * A); break;
        case 'rage': { const pulse = .5 + .5 * Math.sin(t * 18); g.globalAlpha = A * .25 * pulse; g.fillStyle = '#FF1A1A'; g.fillRect(0, y, W, bh); g.globalAlpha = A; g.strokeStyle = '#FFDADA'; g.lineWidth = 5; for (let i = 0; i < 4; i++) { const k = Math.min(1, Math.max(0, (t - i * .2) / .2)); if (k <= 0) continue; const x0 = W * (.2 + .18 * i); g.beginPath(); g.moveTo(x0, y + 10); g.lineTo(x0 + (W * .12) * k, y + 10 + (bh - 20) * k); g.stroke(); } break; }
        case 'slash': case 'ranged': {
          if (fx === 'ranged') { const p = sm(t / .55), x = -40 + p * W * .8; g.globalAlpha = A; g.strokeStyle = '#F3E2C2'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 70, cy); g.lineTo(x, cy); g.stroke(); g.fillStyle = '#F3E2C2'; g.beginPath(); g.moveTo(x + 14, cy); g.lineTo(x - 4, cy - 8); g.lineTo(x - 4, cy + 8); g.fill(); if (t > .55) { const k = (t - .55) / .45; for (let i = 0; i < 16; i++) { const an = hr(i, 20) * Math.PI * 2; star(g, W * .8 - 40 + Math.cos(an) * k * 70, cy + Math.sin(an) * k * 50, 3, '#FFE0A0', (1 - k) * A); } } }
          else for (let i = 0; i < 2; i++) { const k = Math.min(1, Math.max(0, (t - i * .22) / .25)); if (k <= 0) continue; g.globalAlpha = A * (1 - Math.max(0, (t - i * .22 - .25) / .5)); g.strokeStyle = '#FFFFFF'; g.shadowColor = '#FFD27A'; g.shadowBlur = 14; g.lineWidth = 6; const x0 = W * (i ? .62 : .38), d0 = i ? -1 : 1; g.beginPath(); g.moveTo(x0 - d0 * bh * .45, y + 10); g.lineTo(x0 - d0 * bh * .45 + d0 * bh * .9 * k, y + 10 + (bh - 20) * k); g.stroke(); g.shadowBlur = 0; for (let j = 0; j < 8; j++) star(g, x0 + (hr(j + i * 9, 21) - .5) * 80, cy + (hr(j + i * 9, 22) - .5) * 60, 3, '#FFE7A0', A * k); }
          break;
        }
        case 'death': for (let i = 0; i < 90; i++) { const x = hr(i, 23) * W + Math.sin(t * 2 + i) * 10, yy = y + bh - ((t * (30 + hr(i, 24) * 50) + hr(i, 25) * bh) % (bh + 20)); g.globalAlpha = A * .6; g.fillStyle = i % 3 ? '#9A9A9A' : '#5A5A5A'; g.fillRect(x, yy, 3, 3); } g.globalAlpha = A * .25; g.fillStyle = '#000'; g.fillRect(0, y, W, bh); break;
        case 'victory': { const cols = ['#F5C542', '#30B26B', '#3E8BFF', '#E5484D', '#FFFFFF', '#9B6BFF']; for (let i = 0; i < 140; i++) { const x = hr(i, 26) * W + Math.sin(t * 3 + i) * 20, yy = y - 30 + t * (120 + hr(i, 27) * 160) + hr(i, 28) * 40 - 40; g.save(); g.translate(x, yy); g.rotate(t * 6 + i); g.globalAlpha = A; g.fillStyle = cols[i % cols.length]; g.fillRect(-4, -2, 8, 4); g.restore(); } break; }
        case 'treasure': { for (let i = 0; i < 30; i++) { const x = W * (.1 + .8 * hr(i, 29)), yy = y + bh * hr(i, 30), k = (t * 2 + hr(i, 31)) % 1; star(g, x, yy, 4 + 8 * Math.sin(k * Math.PI), '#FFF1B0', A * Math.sin(k * Math.PI)); } for (let i = 0; i < 18; i++) { const x = W * hr(i, 32), yy = y - 20 + ((t * 200 + hr(i, 33) * bh) % (bh + 40)); g.globalAlpha = A; g.fillStyle = '#F5C542'; g.beginPath(); g.ellipse(x, yy, 7, 7 * Math.abs(Math.cos(t * 8 + i)), 0, 0, Math.PI * 2); g.fill(); } break; }
        case 'trap': { g.globalAlpha = A * (.35 + .25 * Math.sin(t * 20)); const st = 40; for (let x = -bh; x < W + bh; x += st * 2) { g.fillStyle = '#F5A623'; g.beginPath(); const o = (t * 120) % (st * 2); g.moveTo(x + o, y); g.lineTo(x + o + st, y); g.lineTo(x + o + st - bh, y + bh); g.lineTo(x + o - bh, y + bh); g.fill(); } break; }
        case 'xp': for (let i = 0; i < 40; i++) { const x = W * hr(i, 34), yy = y + bh - ((t * (120 + 80 * hr(i, 35)) + hr(i, 36) * bh) % (bh + 30)); star(g, x, yy, 4 + 6 * hr(i, 37), i % 2 ? '#FFE38A' : '#FFFFFF', A); } glow(g, W / 2, y + bh, bh, '#FFD45E', .3 * A); break;
      }
      g.restore();
    },
  };
  G.BannerFx = BannerFx;

  // ------------------------------------------------------------------ cartel grande a pantalla completa
  class Overlay {
    constructor() {
      this.root = el('div.overlay'); this.canvas = el('canvas'); this.root.append(this.canvas); this.root.style.display = 'none';
      this.b = null; this.done = null; this.phase = 0; this.onSkipAll = null;
      this.root.addEventListener('pointerdown', () => this.skip());
      document.body.append(this.root);
    }
    showing() { return this.b != null; }
    show(banner, then) {
      this.b = banner; this.done = then; this.t0 = this.tShow = performance.now(); this.phase = 1; this.root.style.display = 'block';
      this.imgs = [banner.hero ? U.image(banner.hero) : null, banner.enemy ? U.image(banner.enemy) : null];
      const loop = () => { if (!this.b) return; this.tick(); if (this.b) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
    }
    skip() { if (!this.b) return; if (this.phase < 3) { this.phase = 3; this.t0 = performance.now(); } }
    skipAll() { if (!this.b) return; if (this.onSkipAll) this.onSkipAll(); this.skip(); }
    key(e) { if (!this.b) return false; if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 10009 || e.keyCode === 461) this.skipAll(); else this.skip(); return true; }
    static hint() { const d = E.device; return d && d.input === 'touch' ? 'toca para continuar' : d && d.remote ? 'OK para continuar · Atrás salta todo' : 'clic o tecla para continuar · Esc salta todo'; }
    tick() {
      const IN = 260, OUT = 220, m = performance.now() - this.t0;
      if (this.phase === 1 && m >= IN) { this.phase = 2; this.t0 = performance.now(); }
      else if (this.phase === 2 && m >= this.b.holdMs) { this.phase = 3; this.t0 = performance.now(); }
      else if (this.phase === 3 && m >= OUT) { this.root.style.display = 'none'; const d = this.done; this.b = null; this.done = null; this.phase = 0; if (d) d(); return; }
      const mm = performance.now() - this.t0;
      let inn = this.phase === 1 ? Math.min(1, mm / IN) : this.phase === 3 ? 1 - Math.min(1, mm / OUT) : 1; inn = 1 - Math.pow(1 - inn, 3);
      this.paint(inn, (performance.now() - this.tShow) / 1000);
    }
    paint(inn, fxT) {
      const sc = E.device ? E.device.scale : 1, c = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1), W = window.innerWidth, H = window.innerHeight, bn = this.b;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px'; }
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,' + (0.59 * inn) + ')'; g.fillRect(0, 0, W, H);
      const bh = Math.min(H - 20, Math.max(150, Math.floor(H * .30))), y = Math.floor((H - bh) / 2), slide = (1 - inn) * -W * .25;
      g.save(); g.translate(slide, 0);
      const gr = g.createLinearGradient(0, y, 0, y + bh); gr.addColorStop(0, U.shade(bn.color, 1.3)); gr.addColorStop(1, U.shade(bn.color, .7)); g.fillStyle = gr; g.fillRect(-W, y, W * 3, bh);
      g.fillStyle = 'rgba(255,255,255,.24)'; g.fillRect(-W, y, W * 3, 4); g.fillStyle = 'rgba(0,0,0,.31)'; g.fillRect(-W, y + bh - 4, W * 3, 4);
      const pad = Math.max(16, W / 28), ih = bh - 28; let nImg = this.imgs.filter(Boolean).length; const iw = Math.floor(ih * .78), gapI = 12;
      let strip = nImg === 0 ? 0 : nImg * iw + (nImg - 1) * (gapI + 26) + pad; if (strip > W * .45) { nImg = 0; strip = 0; }
      const textW = W - 2 * pad - strip;
      if (nImg > 0) {
        let x = W - pad - (nImg * iw + (nImg - 1) * (gapI + 26)); const ims = this.imgs;
        for (let q = 0; q < 2; q++) {
          const im = ims[q]; if (!im) continue;
          g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, x + 3, y + 17, iw, ih, 8); g.fill();
          g.save(); rr(g, x, y + 14, iw, ih, 8); g.clip(); g.fillStyle = '#F5F0E4'; g.fillRect(x, y + 14, iw, ih);
          if (im.complete && im.naturalWidth) { const sc = Math.min((iw - 8) / im.naturalWidth, (ih - 8) / im.naturalHeight), dw = im.naturalWidth * sc, dh = im.naturalHeight * sc; g.drawImage(im, x + (iw - dw) / 2, y + 14 + (ih - dh) / 2, dw, dh); }
          g.restore(); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; rr(g, x, y + 14, iw, ih, 8); g.stroke();
          x += iw;
          if (q === 0 && nImg === 2) { g.font = 'bold ' + Math.round(18 * sc) + 'px ' + U.fonts.body; g.fillStyle = '#FFF'; g.textAlign = 'center'; g.fillText('vs', x + 13, y + 14 + ih / 2 + 6); g.textAlign = 'left'; x += gapI + 26; }
        }
      }
      const kf = Math.max(13 * sc, Math.min(20 * sc, W / 60)); g.font = 'bold ' + kf + 'px ' + U.fonts.body;
      const kw = g.measureText(bn.kicker).width + 26; g.fillStyle = bn.kickerColor; rr(g, pad, y + 16, kw, kf + 12, 12); g.fill(); g.fillStyle = '#FFF'; g.fillText(bn.kicker, pad + 13, y + 16 + 4 + kf);
      let size = Math.min(58 * sc, Math.max(24 * sc, W / 14)); const tf = (s) => 'bold ' + s + 'px ' + U.fonts.title;
      g.font = tf(size); while (g.measureText(bn.title).width > textW && size > 22) { size -= 2; g.font = tf(size); }
      let title = bn.title; if (g.measureText(title).width > textW) { while (g.measureText(title + '…').width > textW && title.length > 4) title = title.slice(0, -1); title += '…'; }
      const ty = y + 16 + kf + 12 + 14 + size * .85;
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(title, pad + 2, ty + 2); g.fillStyle = '#FFF'; g.fillText(title, pad, ty);
      const sf = Math.max(14 * sc, Math.min(24 * sc, W / 46)); g.font = sf + 'px ' + U.fonts.body; g.fillStyle = 'rgba(255,255,255,.9)';
      let sub = bn.sub || ''; while (g.measureText(sub).width > textW && sub.length > 6) sub = sub.slice(0, -2) + '…';
      const subY = ty + sf + 12; g.fillText(sub, pad, subY);
      if (subY < y + bh - 30) { g.font = Math.round(12 * sc) + 'px ' + U.fonts.body; g.fillStyle = 'rgba(255,255,255,.67)'; g.fillText(Overlay.hint(), pad, y + bh - 12); }
      g.restore();
      if (fxT >= 0 && bn.fx) G.BannerFx.paint(g, bn.fx, W, y, bh, fxT);
    }
  }
  G.Overlay = Overlay;
})(globalThis.GameEngine);

// ==== dice3d.js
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
      // Pérdida del contexto (GPU reiniciada, pestaña en segundo plano): mientras dure no se emiten llamadas sobre un contexto
      // inválido. preventDefault pide la restauración; al restaurarse se recrean programas, mallas y texturas. Como hay un solo
      // contexto para toda la sesión (DiceRenderer.shared), la restauración no compite con otros contextos.
      this.lost = false;
      canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { try { this.tex = {}; this.init(); this.lost = false; } catch (e) { console.warn('No se pudo restaurar WebGL para los dados:', e); } });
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
    /**
     * Libera el contexto WebGL. No se usa con el renderizador compartido: Firefox y Chrome bloquean WebGL a la página (hasta
     * reiniciar el navegador) cuando pierde muchos contextos, y crear y destruir uno por tirada llevaba a ese bloqueo.
     */
    dispose() { if (this === DiceRenderer._shared) return; if (this.gl && !this.lost) { const ext = this.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } }
    /**
     * Renderizador único de la sesión: un lienzo y un contexto WebGL creados una vez y reutilizados en cada ventana de dados
     * (el lienzo se mueve de una ventana a la siguiente). Evita la creación y pérdida repetida de contextos.
     */
    /**
     * Crea de antemano las texturas de todos los estilos registrados (la compilación de shaders ya ocurre al construir).
     * Se usa en un momento ocioso para que la primera tirada no pague ese costo.
     */
    prewarm() { if (!this.gl || this.lost) return; for (const k of Object.keys(STYLES)) { try { this.texture(k); } catch (e) { /* se crea al usarla */ } } }
    static shared() {
      if (!DiceRenderer._shared) DiceRenderer._shared = new DiceRenderer(document.createElement('canvas'));
      return DiceRenderer._shared;
    }
  }

  E.Dice3D = { DiceScene, DiceRenderer, STYLES, defineStyles(o) { Object.assign(STYLES, o); } };
})(globalThis.GameEngine);

// ==== audio.js
/*
 * audio.js — Audio del motor (GameEngine.audio):
 *  - efectos de sonido procedurales sintetizados en memoria (tirada de dados, golpe, fallo, hechizo, puerta, trampa,
 *    tesoro, muerte, victoria, nivel, turno, fuego, rayo, sueño, bendición, escudo, huida, poción, furia, tajo, flecha,
 *    alarma, monedas, curación, clic);
 *  - ambientes musicales de 8 s en bucle según un ánimo (CALM, TENSION, DANGER, COMBAT, MAGIC, TREASURE, VICTORY, DEATH);
 *  - una pista de música desde archivo (trackUrl) en bucle con fundido de salida.
 * Si el navegador no permite audio, todo calla sin fallar.
 */
(function (E) {
  'use strict';
  const RATE = 22050;

  // ------------------------------------------------------------------ síntesis de efectos (recetas procedurales a 22 050 Hz)
  function rng(seed) { let a = (seed * 2654435761) >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const buf = (sec) => new Float32Array(Math.floor(RATE * sec));
  const env = (i, n, attack, dp) => { const t = i / n; return Math.min(1, t / attack) * Math.pow(1 - t, dp); };
  function tone(b, f0, f1, vol, decay) { let ph = 0; for (let i = 0; i < b.length; i++) { const t = i / b.length, f = f0 + (f1 - f0) * t; ph += 2 * Math.PI * f / RATE; b[i] += Math.sin(ph) * vol * env(i, b.length, .02, decay); } }
  function noise(b, vol, decay, lp, seed) { const r = rng(seed); let y = 0; for (let i = 0; i < b.length; i++) { y += lp * ((r() * 2 - 1) - y); b[i] += y * vol * env(i, b.length, .01, decay); } }
  function at(dst, src, sec, gain) { const o = Math.floor(sec * RATE); for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * gain; }
  function synth(s) {
    let out;
    switch (s) {
      case 'DICE': out = buf(.5); for (let k = 0; k < 6; k++) { const c = buf(.05); noise(c, 1, 4, .5, 11 + k); tone(c, 900 + 90 * k, 500, .5, 5); at(out, c, k * .07 + (k * k) * .004, .9 - k * .1); } break;
      case 'HIT': out = buf(.25); noise(out, 1, 5, .35, 3); tone(out, 160, 60, .9, 4); break;
      case 'MISS': out = buf(.3); noise(out, .8, 2.5, .12, 5); break;
      case 'SPELL': out = buf(.8); tone(out, 400, 1400, .5, 1.5); tone(out, 603, 2100, .3, 1.5); noise(out, .15, 2, .6, 7); break;
      case 'DOOR': out = buf(.6); noise(out, .9, 1.2, .04, 9); tone(out, 90, 70, .5, 1.5); break;
      case 'TRAP': out = buf(.45); tone(out, 700, 200, .6, 2); noise(out, .8, 4, .5, 13); break;
      case 'TREASURE': { out = buf(.9); const n = [880, 1175, 1319, 1760]; n.forEach((f, i) => { const c = buf(.4); tone(c, f, f, .45, 2.5); at(out, c, i * .09, 1); }); break; }
      case 'DEATH': out = buf(1.2); tone(out, 220, 55, .7, 1.2); tone(out, 165, 41, .5, 1.2); noise(out, .12, 1.5, .05, 17); break;
      case 'VICTORY': { out = buf(1.6); [523, 659, 784, 1047].forEach((f, i) => { const c = buf(.9); tone(c, f, f, .4, 1.6); tone(c, f * 2, f * 2, .15, 2); at(out, c, i * .22, 1); }); break; }
      case 'LEVEL': { out = buf(1.0); [440, 554, 659, 880].forEach((f, i) => { const c = buf(.5); tone(c, f, f, .4, 2); at(out, c, i * .12, 1); }); break; }
      case 'TURN': { out = buf(.5); tone(out, 392, 392, .4, 3); const c = buf(.4); tone(c, 587, 587, .4, 3); at(out, c, .12, 1); break; }
      case 'FIREBALL': {
        out = buf(1.7); const w = buf(.95); noise(w, .9, .6, .08, 31); tone(w, 180, 520, .35, .5); at(out, w, 0, .8);
        for (let i = 0; i < 26; i++) { const c = buf(.06); noise(c, 1, 3, .5, 40 + i); at(out, c, i * .035, .35); }
        const b = buf(.7); tone(b, 120, 40, 1.0, 2.2); noise(b, .9, 3, .15, 77); at(out, b, .93, 1.0);
        const sz = buf(.6); noise(sz, .6, 2, .5, 91); at(out, sz, 1.05, .6); break;
      }
      case 'LIGHTNING': { out = buf(1.5); for (let k = 0; k < 3; k++) { const st = .1 + k * .4; const c = buf(.09); noise(c, 1, 5, .9, 120 + k); at(out, c, st, 1); const z = buf(.35); noise(z, .7, 3, .25, 130 + k); tone(z, 90, 45, .5, 3); at(out, z, st + .03, .9); const h = buf(.25); tone(h, 3000, 900, .3, 4); at(out, h, st, .5); } break; }
      case 'SLEEP': { out = buf(2.2); const sw = buf(1.2); tone(sw, 300, 620, .22, .8); tone(sw, 450, 930, .12, .8); at(out, sw, 0, 1); [659, 587, 523, 440, 392].forEach((f, i) => { const c = buf(.8); tone(c, f, f, .30, 1.8); tone(c, f / 2, f / 2, .12, 1.8); at(out, c, .5 + i * .3, 1); }); break; }
      case 'BLESSING': { out = buf(2.0); [392, 494, 587, 784].forEach((f, i) => { const c = buf(1.6); tone(c, f, f, .28, 1.2); tone(c, f * 2, f * 2, .10, 1.5); at(out, c, i * .12, 1); }); break; }
      case 'PROTECT': { out = buf(1.2); for (let i = 0; i < 4; i++) { const c = buf(.5); tone(c, 1200 + i * 150, 1180 + i * 150, .3, 3); tone(c, 2400 + i * 300, 2360, .12, 4); at(out, c, i * .2, 1); } const lo = buf(.9); tone(lo, 200, 260, .3, 1.5); at(out, lo, 0, 1); break; }
      case 'ESCAPE': out = buf(1.0); noise(out, .8, 1.0, .06, 55); tone(out, 900, 200, .15, 1.2); break;
      case 'POTION': { out = buf(1.0); for (let i = 0; i < 6; i++) { const c = buf(.12); tone(c, 300 + i * 90, 500 + i * 140, .45, 3); at(out, c, i * .09, 1); } const f = buf(.5); tone(f, 700, 1100, .3, 1.5); at(out, f, .55, 1); break; }
      case 'RAGE': out = buf(1.2); tone(out, 110, 70, .8, 1.0); tone(out, 165, 100, .5, 1.0); noise(out, .5, 1.2, .1, 61); break;
      case 'SLASH': { out = buf(.4); noise(out, .9, 4, .7, 71); tone(out, 1600, 400, .3, 5); const h = buf(.2); noise(h, 1, 5, .4, 72); tone(h, 140, 60, .8, 4); at(out, h, .2, 1); break; }
      case 'ARROW': { out = buf(.7); tone(out, 120, 90, .5, 5); const w = buf(.3); noise(w, .6, 2, .8, 81); tone(w, 1800, 700, .2, 3); at(out, w, .05, 1); const i2 = buf(.2); noise(i2, 1, 5, .4, 82); tone(i2, 200, 80, .6, 4); at(out, i2, .35, 1); break; }
      case 'TRAP_ALARM': { out = buf(1.0); for (let i = 0; i < 4; i++) { const c = buf(.2), f = i % 2 === 0 ? 880 : 660; tone(c, f, f, .5, 1.5); at(out, c, i * .2, 1); } break; }
      case 'COINS': { out = buf(1.2); for (let i = 0; i < 9; i++) { const c = buf(.2), f = 1600 + (i * 211) % 1100; tone(c, f, f, .35, 3.5); tone(c, f * 1.5, f * 1.5, .15, 4); at(out, c, i * .09, 1); } break; }
      case 'HEAL': { out = buf(1.6); const n = [1568, 1319, 1175, 1047, 880, 784]; for (let i = 0; i < 14; i++) { const f = n[i % n.length] * (i > 5 ? 2 : 1), c = buf(.45); tone(c, f, f, .22, 3.2); tone(c, f * 2, f * 2, .08, 4); at(out, c, i * .09 + (i % 3) * .015, 1); } const pad = buf(1.4); tone(pad, 392, 392, .15, 1.2); tone(pad, 494, 494, .12, 1.2); at(out, pad, 0, 1); break; }
      case 'CLICK': out = buf(.05); tone(out, 1200, 900, .15, 6); break;
      default: out = buf(.1);
    }
    for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i] * 20000 / 32767));
    return out;
  }
  function musicLoop(m) {
    const F = { COMBAT: [82.4, 110, 123.5, 164.8], DANGER: [87.3, 103.8, 130.8], TENSION: [98, 116.5, 146.8], VICTORY: [130.8, 164.8, 196, 261.6], TREASURE: [130.8, 164.8, 196, 261.6], DEATH: [65.4, 77.8], MAGIC: [110, 164.8, 220, 277.2] };
    const f = F[m] || [110, 138.6, 164.8], sec = 8, b = buf(sec), pulse = m === 'COMBAT' ? 4 : m === 'DANGER' ? 2 : 0.5;
    for (let i = 0; i < b.length; i++) { const t = i / RATE; let v = 0; for (let k = 0; k < f.length; k++) v += Math.sin(2 * Math.PI * f[k] * t + Math.sin(2 * Math.PI * .25 * t) * .6) * (.5 / f.length); const lfo = .65 + .35 * Math.sin(2 * Math.PI * pulse * t / 2); b[i] = v * lfo * .55 * 20000 / 32767; }
    const fade = Math.floor(RATE * .25); for (let i = 0; i < fade; i++) { const g = i / fade; b[i] *= g; b[b.length - 1 - i] *= g; }
    return b;
  }

  // La síntesis es cálculo puro: corre en el pool de workers (otros núcleos) con exactamente el mismo código; las funciones se
  // declaran como dependencias del script del worker. Sin workers, la misma tarea corre en el hilo principal.
  const SYNTH_DEPS = { RATE, rng, buf, env, tone, noise, at, synth, musicLoop };
  E.workers.define('audio.synth', (s) => synth(s), SYNTH_DEPS);
  E.workers.define('audio.mood', (m) => musicLoop(m), SYNTH_DEPS);

  /** Reproductor de audio. Si el navegador no permite audio, calla sin fallar. */
  class Audio {
    constructor() { this.ctx = null; this.cache = new Map(); this.sound = true; this.musicOn = true; this.trackOn = true; this.pad = null; this.padMood = null; this.track = null; this.trackWanted = false; this.unavailable = false; }
    ensure() {
      if (this.unavailable) return null;
      if (!this.ctx) { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) { this.unavailable = true; return null; } this.ctx = new C(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); } catch (e) { this.unavailable = true; return null; } }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    bufferOf(data) { const c = this.ctx, b = c.createBuffer(1, data.length, RATE); b.copyToChannel ? b.copyToChannel(data, 0) : b.getChannelData(0).set(data); return b; }
    /**
     * Prepara en segundo plano los efectos indicados (síntesis en el pool de workers). Se llama en momentos ociosos para que
     * el primer uso de cada efecto suene sin demora y sin cálculo en el hilo principal.
     */
    prewarm(list) {
      if (!this.samples) this.samples = new Map();
      for (const s of list) if (!this.samples.has(s)) this.samples.set(s, E.workers.run('audio.synth', s).then((d) => { this.samples.set(s, d); return d; }, () => { this.samples.delete(s); return null; }));
    }
    /** Muestras del efecto: ya calculadas (Float32Array), en cálculo (promesa) o null si no se pidieron. */
    sampleOf(s) { const v = this.samples && this.samples.get(s); return v || null; }
    play(s) {
      if (!this.sound) return; const c = this.ensure(); if (!c) return;
      let b = this.cache.get(s);
      if (!b) {
        const ready = this.sampleOf(s);
        // Efecto todavía en cálculo en un worker: suena apenas llega. Sin preparar: se sintetiza aquí (mismo resultado).
        if (ready && typeof ready.then === 'function') { ready.then((d) => { if (d && !this.cache.has(s) && this.ctx) { this.cache.set(s, this.bufferOf(d)); this.play(s); } }); return; }
        b = this.bufferOf(ready || synth(s)); this.cache.set(s, b);
      }
      try { const src = c.createBufferSource(); src.buffer = b; const g = c.createGain(); g.gain.value = s === 'CLICK' ? 0.5 : 0.9; src.connect(g); g.connect(this.master); src.start(); } catch (e) { /* sin audio */ }
    }
    setMood(m) {
      if (this.trackWanted) return;
      if (!this.musicOn) { this.stopMusic(); return; }
      if (m === this.padMood && this.pad) return;
      const c = this.ensure(); if (!c) return;
      // Bucle del ánimo: se sintetiza una vez en un worker y se guarda (8 s a 22 050 Hz ≈ 700 KB por ánimo). El ambiente
      // anterior sigue sonando hasta que el nuevo está listo; si llega cuando el ánimo ya cambió, queda guardado.
      if (!this.moods) this.moods = new Map();
      const have = this.moods.get(m);
      if (!have) { this.padWanted = m; this.moods.set(m, E.workers.run('audio.mood', m).then((d) => { this.moods.set(m, d); if (this.padWanted === m && !this.trackWanted && this.musicOn) { this.padMood = null; this.setMood(m); } return d; }, () => { this.moods.delete(m); return null; })); return; }
      if (typeof have.then === 'function') { this.padWanted = m; return; }
      this.padWanted = m; this.stopMusic();
      try { const src = c.createBufferSource(); src.buffer = this.bufferOf(have); src.loop = true; const g = c.createGain(); g.gain.value = 0.2; src.connect(g); g.connect(this.master); src.start(); this.pad = { src, g }; this.padMood = m; } catch (e) { /* sin audio */ }
    }
    /** Prepara en segundo plano los bucles de los ánimos indicados (pool de workers). */
    prewarmMoods(list) {
      if (!this.moods) this.moods = new Map();
      for (const m of list) if (!this.moods.has(m)) this.moods.set(m, E.workers.run('audio.mood', m).then((d) => { this.moods.set(m, d); return d; }, () => { this.moods.delete(m); return null; }));
    }
    stopMusic() { if (this.pad) { try { this.pad.src.stop(); } catch (e) { /* ya detenida */ } this.pad = null; this.padMood = null; } }
    /** Pista de música (archivo de audio en this.trackUrl) en bucle; reemplaza a los ambientes mientras suena. */
    startTrack() {
      if (!this.trackOn || this.trackWanted) return;
      this.trackWanted = true; this.stopMusic();
      try {
        if (!this.track) { this.track = new window.Audio(this.trackUrl); this.track.loop = true; this.track.preload = 'auto'; }
        clearInterval(this.fadeT); this.track.volume = 0.6; this.track.currentTime = 0;
        const p = this.track.play(); if (p && p.catch) p.catch(() => { /* bloqueado o sin archivo: el juego sigue */ });
      } catch (e) { /* sin audio */ }
    }
    fadeTrack() {
      if (!this.trackWanted || !this.track) { this.trackWanted = false; return; }
      clearInterval(this.fadeT);
      this.fadeT = setInterval(() => { const v = this.track.volume - 0.035; if (v <= 0) { clearInterval(this.fadeT); this.track.pause(); this.trackWanted = false; } else this.track.volume = v; }, 40);
    }
    stopTrack() { clearInterval(this.fadeT); this.trackWanted = false; if (this.track) { try { this.track.pause(); } catch (e) { /* nada */ } } }
    trackPlaying() { return this.trackWanted; }
  }
  E.audio = new Audio();
  /** Catálogo de efectos y ánimos que el motor sabe sintetizar (para prepararlos de antemano con prewarm/prewarmMoods). */
  E.audio.SOUNDS = Object.freeze(['DICE', 'HIT', 'MISS', 'SPELL', 'DOOR', 'TRAP', 'TREASURE', 'DEATH', 'VICTORY', 'LEVEL', 'TURN', 'FIREBALL', 'LIGHTNING', 'SLEEP', 'BLESSING', 'PROTECT', 'ESCAPE', 'POTION', 'RAGE', 'SLASH', 'ARROW', 'TRAP_ALARM', 'COINS', 'HEAL', 'CLICK']);
  E.audio.MOODS = Object.freeze(['CALM', 'TENSION', 'DANGER', 'COMBAT', 'MAGIC', 'TREASURE', 'VICTORY', 'DEATH']);
})(globalThis.GameEngine);

// ==== styles.js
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
GameEngine.BUILD = '2.1.2-e1c155a0';
