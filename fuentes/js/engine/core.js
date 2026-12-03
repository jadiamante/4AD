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
