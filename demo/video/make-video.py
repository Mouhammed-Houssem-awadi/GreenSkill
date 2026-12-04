#!/usr/bin/env python3
"""Records a real run of `node demo/run-demo.mjs` (no model calls) and renders it as a 1280x720 terminal-style MP4.
Usage: python3 demo/video/make-video.py [out.mp4]   (needs ffmpeg, Pillow, node)."""
import os, re, subprocess, sys, time, textwrap
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1280, 720, 12
CAP_H = 96
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'demo', 'video', 'greenskill-demo.mp4')
FD = '/usr/share/fonts/truetype/dejavu/'
F = ImageFont.truetype(FD + 'DejaVuSansMono.ttf', 15); FB = ImageFont.truetype(FD + 'DejaVuSansMono-Bold.ttf', 15)
FT = ImageFont.truetype(FD + 'DejaVuSansMono-Bold.ttf', 44); FS = ImageFont.truetype(FD + 'DejaVuSansMono.ttf', 22); FC = ImageFont.truetype(FD + 'DejaVuSansMono.ttf', 19)
CW = int(round(F.getlength('M'))); LH = 21; PAD = 20
COLS = (W - 2 * PAD) // CW; ROWS = (H - CAP_H - PAD) // LH
BG, FG = (13, 17, 23), (201, 209, 217)
COL = {32: (63, 185, 80), 33: (210, 153, 34), 31: (248, 81, 73), 36: (57, 197, 207)}
DIM = (110, 118, 129)

# ---------- 1. record a real run with timestamps ----------
env = dict(os.environ, FORCE_COLOR='1', GS_DEMO_REPORT_LINES='24')
p = subprocess.Popen(['node', os.path.join(ROOT, 'demo', 'run-demo.mjs'), '--runs', '9'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=ROOT, env=env)
t0 = time.time(); raw = []; buf = b''
while True:
    chunk = os.read(p.stdout.fileno(), 65536)
    if not chunk: break
    buf += chunk
    while b'\n' in buf:
        line, buf = buf.split(b'\n', 1)
        raw.append((time.time() - t0, line.decode('utf8', 'replace')))
if buf: raw.append((time.time() - t0, buf.decode('utf8', 'replace')))
if p.wait() != 0: sys.exit('demo failed')
print(f'recorded {len(raw)} lines in {raw[-1][0]:.1f}s real time')

# ---------- 2. parse ANSI into styled cells ----------
SGR = re.compile(r'\x1b\[([0-9;]*)m')
def parse(line):
    cells, fg, bold, dim, pos = [], None, False, False, 0
    for m in SGR.finditer(line):
        for ch in line[pos:m.start()]: cells.append((ch, fg, bold, dim))
        for code in (m.group(1) or '0').split(';'):
            c = int(code or 0)
            if c == 0: fg, bold, dim = None, False, False
            elif c == 1: bold = True
            elif c == 2: dim = True
            elif c in COL: fg = COL[c]
        pos = m.end()
    for ch in line[pos:]: cells.append((ch, fg, bold, dim))
    return cells
def wrap(cells):
    return [cells[i:i + COLS] for i in range(0, max(len(cells), 1), COLS)] or [[]]

CAPTIONS = {
 1: "1 · SCAN — un scanner AST (compilateur TypeScript) repère les motifs gaspilleurs. Aucun modèle n'est appelé.",
 2: "2 · TRIAGE — score = fréquence × coût unitaire × confiance, avec la justification écrite. Les deux constats sont FIX.",
 3: "3 · CORRECTIF — garde-fous sur le code non modifié, patch minimal, typecheck + tests, branche green/* : rien n'est poussé.",
 4: "4 · MESURE — avant/après entrelacés. Un gain n'est revendiqué que si les plages ne se chevauchent pas. GS-003 = PROXY ; le tas de GS-001 monte (+8 %).",
 5: "5 · RAPPORT — plages min/médiane/max, régression signalée, tokens « indisponibles » : rien n'est estimé en silence.",
}

# ---------- 3. build a timeline of (time, action) ----------
steps, cur = [], None
for t, line in raw:
    if '━━' in line: cur = {'lines': [], 'real': t}; steps.append(cur)
    if cur is not None: cur['lines'].append((t, line))
actions = []  # (time, kind, payload)
T = 0.0
actions.append((0.0, 'card', 'intro')); T = 5.0
for n, st in enumerate(steps, 1):
    actions.append((T, 'clear', CAPTIONS.get(n, '')))
    lines = st['lines']; k = len(lines)
    dt = min(0.16, 7.0 / max(k, 1))
    prev_real = lines[0][0]
    for i, (rt, ln) in enumerate(lines):
        if rt - prev_real > 3.0:  # long real wait (measurements): show a progress line, then results
            actions.append((T, 'tmp', '… mesures en cours (≈ %d s réelles, accélérées dans la vidéo)' % round(rt - prev_real)))
            T += 2.2; actions.append((T, 'untmp', ''))
        prev_real = rt
        actions.append((T, 'line', ln)); T += dt
    T += 6.5 if n == 5 else (4.5 if n in (3, 4) else 3.5)
actions.append((T, 'card', 'outro')); T += 7.0
TOTAL = T

# ---------- 4. render ----------
def text(d, x, y, cells):
    for ch, fg, bold, dim in cells:
        col = DIM if dim and fg is None else (fg or FG)
        d.text((x, y), ch, font=FB if bold else F, fill=col); x += CW
def caption(d, s):
    d.rectangle([0, H - CAP_H, W, H], fill=(22, 27, 34)); d.line([0, H - CAP_H, W, H - CAP_H], fill=(48, 54, 61))
    for i, ln in enumerate(textwrap.wrap(s, 98)[:3]): d.text((PAD, H - CAP_H + 14 + i * 26), ln, font=FC, fill=(230, 237, 243))
def card(kind):
    im = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(im)
    if kind == 'intro':
        d.text((80, 150), 'greenskill-analyser', font=FT, fill=COL[32])
        for i, s in enumerate(["Trouve le gaspillage de ressources dans du code JS/TS,", "le corrige sans casser, PROUVE le gain par la mesure,", "et dit ce que l'analyse a coûté.", "", "Démo : vrai pipeline, aucun appel de modèle, aucun crédit."]):
            d.text((80, 250 + i * 40), s, font=FS, fill=FG if i != 4 else COL[33])
        d.text((80, 580), 'scan  →  triage  →  correctif  →  mesure  →  rapport', font=FS, fill=COL[36])
    else:
        d.text((80, 110), 'Ce que la démo a montré', font=FT, fill=COL[32])
        for i, s in enumerate(["• 2 constats trouvés par analyse AST, triés par score calculé", "• 2 correctifs minimaux, committés sur des branches locales", "• GS-001 : gain mesuré, plages disjointes (tas +8 % signalé)", "• GS-003 : gain mesuré sur PROXY (client simulé), étiqueté comme tel", "• Tokens « indisponibles » sans modèle : rien n'est estimé", "• Sur du code réel sans gaspillage (QuantiteQualite) : « rien à corriger »", "", "Limites : exemple conçu avec 2 problèmes ; énergie jamais mesurée ;", "évaluation comparative (conditions 1–3) non exécutée."]):
            d.text((80, 215 + i * 40), s, font=FS, fill=FG if i < 6 else COL[33])
    return im
def render(screen, cap, tmp):
    im = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(im)
    rows = screen[-(ROWS - (1 if tmp else 0)):] if True else screen
    y = PAD
    for r in rows: text(d, PAD, y, r); y += LH
    if tmp: text(d, PAD, y, [(c, COL[33], False, False) for c in tmp])
    caption(d, cap); return im

ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'medium', OUT], stdin=subprocess.PIPE)
screen, cap, tmp, card_kind = [], '', None, None
ai, nframes = 0, int(TOTAL * FPS); last = None; changed = True
for f in range(nframes):
    t = f / FPS
    while ai < len(actions) and actions[ai][0] <= t:
        _, kind, pl = actions[ai]; ai += 1; changed = True
        if kind == 'card': card_kind = pl; screen, tmp = [], None
        elif kind == 'clear': card_kind, screen, cap, tmp = None, [], pl, None
        elif kind == 'line': screen += wrap(parse(pl))
        elif kind == 'tmp': tmp = pl
        elif kind == 'untmp': tmp = None
    if changed: last = (card(card_kind) if card_kind else render(screen, cap, tmp)).tobytes(); changed = False
    ff.stdin.write(last)
ff.stdin.close(); ff.wait()
print(f'wrote {OUT} ({TOTAL:.0f} s, {os.path.getsize(OUT) / 1e6:.1f} MB)')
