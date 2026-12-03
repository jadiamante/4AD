#!/usr/bin/env python3
"""Arma la distribución:
  index.html      cáscara de la página (sin código ni estilos del juego);
  game-engine.js  motor genérico (js/engine): utilidades, azar, almacenamiento, interfaz, dispositivo, gestos, gráficos,
                  dados 3D, audio y estilos base;
  game.js         el juego (js/game): reglas, mesa, Narrador, guardado, pantallas y estilos, con las ilustraciones y
                  las fuentes incrustadas;
  combate.mp3     música de combate.
Uso: python3 tools/build.py [carpeta_de_salida]"""
import base64, hashlib, os, re, shutil, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'dist')
ENGINE = ['core', 'ui', 'device', 'input', 'gfx', 'dice3d', 'audio', 'styles']
GAME = ['prelude', '@assets', 'rules', 'model', 'game1', 'game2', 'game3', 'table', 'save', 'theme', 'cards', 'fx', 'board', 'present', 'app', 'setup', 'gameview', 'styles']
rd = lambda p: open(os.path.join(ROOT, p), encoding='utf-8').read()
b64 = lambda p: base64.b64encode(open(os.path.join(ROOT, p), 'rb').read()).decode()
os.makedirs(OUT, exist_ok=True)
ver = re.search(r"VERSION: '([^']+)'", rd('js/game/save.js')).group(1)
ever = re.search(r"E\.VERSION = '([^']+)'", rd('js/engine/core.js')).group(1)

art = ',\n'.join("    %s: 'data:image/jpeg;base64,%s'" % (os.path.splitext(n)[0], b64('assets/art/' + n)) for n in sorted(os.listdir(os.path.join(ROOT, 'assets/art'))) if n.endswith('.jpg'))
fonts = [('Cinzel', 700, 'Cinzel.ttf'), ('Cinzel', 400, 'Cinzel.ttf'), ('Alegreya Sans', 400, 'AlegreyaSans-Regular.ttf'), ('Alegreya Sans', 700, 'AlegreyaSans-Bold.ttf')]
cache = {}
for _, _, f in fonts: cache.setdefault(f, b64('assets/fonts/' + f))
ff = ''.join("@font-face{font-family:'%s';font-weight:%d;font-display:swap;src:url(data:font/ttf;base64,%s) format('truetype')}" % (n, w, cache[f]) for n, w, f in fonts)
assets = ("// ==== recursos del juego: retratos de héroes (8), cartas de enemigos (24) y fuentes OFL (Cinzel, Alegreya Sans)\n(function (FAD) {\n  'use strict';\n"
  "  FAD.ART = {\n" + art + "\n  };\n  FAD.MUSIC_URL = FAD.MUSIC_URL || 'combate.mp3';\n"
  "  GameEngine.ui.addStyles('fad-fonts', \"" + ff + "\");\n})(globalThis.FAD);\n")
boot = ("// ==== arranque\n(function (FAD) {\n  'use strict';\n"
  "  // El arranque espera las tipografías y los retratos recortados de las cartas (con tope de tiempo en cards.js).\n"
  "  const go = () => { const a = new FAD.UI.App(); FAD.app = a; const f = document.fonts && document.fonts.ready; Promise.all([f ? f.catch(() => {}) : Promise.resolve(), FAD.UI.prepareMonsterArt()]).then(() => a.start()); };\n"
  "  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();\n})(globalThis.FAD);\n")

def head(what, src):
    return '/*\n * %s\n * Archivo generado por tools/build.py a partir de %s.\n */\n' % (what, src)
eng_body = '\n'.join('// ==== ' + f + '.js\n' + rd('js/engine/' + f + '.js') for f in ENGINE)
game_body = '\n'.join(assets if f == '@assets' else '// ==== ' + f + '.js\n' + rd('js/game/' + f + '.js') for f in GAME) + boot
# Huella común del armado: se escribe en los dos scripts y en las direcciones de index.html, así el navegador descarga
# siempre los archivos nuevos y el juego detecta si se mezclaron archivos de entregas distintas.
stamp = ver + '-' + hashlib.sha256((eng_body + game_body).encode('utf-8')).hexdigest()[:8]
eng = head('GameEngine %s — motor genérico para juegos en el navegador (HTML5, Canvas 2D, WebGL, WebAudio). No contiene reglas ni contenidos de ningún juego.' % ever, 'js/engine/*.js') + eng_body + "GameEngine.BUILD = '%s';\n" % stamp
game = head('Four Against Darkness · Mesa digital %s — el juego: reglas, mesa, Narrador, guardado y pantallas (usa game-engine.js).\n * Autor: ThanaJAD. Basado en el libro base (Core) de Four Against Darkness, de Andrea Sfiligoi (Ganesha Games). Proyecto de aficionado, no oficial.' % ver, 'js/game/*.js') + "FAD_BUILD_PENDING = '%s';\n" % stamp + game_body
game = game.replace("FAD_BUILD_PENDING = '%s';\n" % stamp, '') .replace("// ==== prelude.js\n", "// ==== prelude.js\n", 1)
game = game.replace("})(typeof globalThis !== 'undefined' ? globalThis : window);\n", "})(typeof globalThis !== 'undefined' ? globalThis : window);\nFAD.BUILD = '%s';\n" % stamp, 1)
open(os.path.join(OUT, 'game-engine.js'), 'w', encoding='utf-8').write(eng)
open(os.path.join(OUT, 'game.js'), 'w', encoding='utf-8').write(game)
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(rd('index.src.html').replace('{STAMP}', stamp))
shutil.copy(os.path.join(ROOT, 'assets/music/combate.mp3'), os.path.join(OUT, 'combate.mp3'))
for n in ('index.html', 'game-engine.js', 'game.js', 'combate.mp3'): print('%-15s %8.1f KB' % (n, os.path.getsize(os.path.join(OUT, n)) / 1024))
print('armado', stamp)
