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
env = dict(os.environ, FORCE_COLOR='1', GS_DEMO_REPORT_LINES='10')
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

SUBS = {
 'intro': [("Trouve le gaspillage de ressources dans du code JS/TS, le corrige et prouve le gain.", "Finds resource waste in JS/TS code, fixes it and proves the gain."),
           ("Voici le vrai pipeline, rejoué sur une analyse réelle enregistrée.", "Here is the real pipeline, replayed on a recorded real analysis.")],
 1: [("Étape 1 — Scan : un scanner AST, basé sur le compilateur TypeScript, repère les motifs gaspilleurs.", "Step 1 — Scan: an AST scanner built on the TypeScript compiler spots wasteful patterns."),
     ("Deux constats : GS-001 et GS-003.", "Two findings: GS-001 and GS-003.")],
 2: [("Étape 2 — Triage : un score calculé (fréquence × coût × confiance) décide du verdict.", "Step 2 — Triage: a computed score (frequency x cost x confidence) decides the verdict."),
     ("Les deux constats sont atteignables depuis une route : verdict FIX, avec la justification écrite.", "Both findings are reachable from a request route: verdict FIX, with the rationale written out.")],
 3: [("Étape 3 — Correctif : une branche git par règle ; typecheck et tests d'abord sur le code non modifié.", "Step 3 — Fix: one git branch per rule; typecheck and tests run first on the unmodified code."),
     ("Patch minimal : un Set hissé hors de la boucle, puis un pool de 5 appels au lieu d'un à un.", "Minimal patches: a Set hoisted out of the loop, then a pool of 5 calls instead of one at a time."),
     ("Les tests couvrent les lignes modifiées. Rien n'est poussé.", "Tests cover the changed lines. Nothing is pushed.")],
 4: [("Étape 4 — Mesure : même scénario avant et après, mesures entrelacées.", "Step 4 — Measure: same scenario before and after, interleaved runs."),
     ("Un gain n'est revendiqué que si les plages min–max ne se chevauchent pas.", "A gain is claimed only if the min–max ranges do not overlap."),
     ("GS-003 est un PROXY (client simulé). Pour GS-001, le tas augmente d'environ 8 % : c'est affiché.", "GS-003 is a PROXY (simulated client). For GS-001 heap use rises about 8%: it is shown, not hidden.")],
 5: [("Étape 5 — Rapport : min, médiane et max pour chaque métrique, verdict de la règle du bruit.", "Step 5 — Report: min, median and max for every metric, with the noise-rule verdict."),
     ("Les gains mesurés sur client simulé sont marqués PROXY.", "Gains measured on a simulated client are marked PROXY.")],
 6: [("Étape 6 — Coût : tokens réels relevés par phase, 771 345 au total dont 25 321 hors cache.", "Step 6 — Cost: real tokens recorded per phase, 771,345 in total of which 25,321 were not cached."),
     ("Seuil de rentabilité : de quelques dizaines de milliers à quelques millions d'exécutions selon des hypothèses affichées (estimation).", "Break-even: from tens of thousands to a few million executions, depending on stated assumptions (an estimate).")],
 'outro': [("Bilan : deux constats, deux correctifs, deux gains mesurés, dont un proxy.", "Summary: two findings, two fixes, two measured gains, one of them a proxy."),
           ("Sur du code réel sans gaspillage, le skill répond « rien à corriger ».", "On real code without waste, the skill answers 'nothing to fix'.")],
}

# ---------- 3. build a timeline of (time, action) ----------
steps, cur = [], None
for t, line in raw:
    if '━━' in line: cur = {'lines': [], 'real': t}; steps.append(cur)
    if cur is not None: cur['lines'].append((t, line))
actions = []  # (time, kind, payload)
segments = []  # (key, start, end)
T = 0.0
need = lambda k: sum(len(fr) for fr, _ in SUBS[k]) / 16 + 0.8
actions.append((0.0, 'card', 'intro')); T = max(6.5, need('intro')); segments.append(('intro', 0.0, T))
for n, st in enumerate(steps, 1):
    seg_start = T
    actions.append((T, 'clear', ''))
    lines = st['lines']; k = len(lines)
    dt = min(0.16, 7.0 / max(k, 1))
    prev_real = lines[0][0]
    for i, (rt, ln) in enumerate(lines):
        if rt - prev_real > 3.0:  # long real wait (measurements): show a progress line, then results
            actions.append((T, 'tmp', '… mesures en cours (≈ %d s réelles, accélérées dans la vidéo)' % round(rt - prev_real)))
            T += 2.2; actions.append((T, 'untmp', ''))
        prev_real = rt
        actions.append((T, 'line', ln)); T += dt
    T += 6.5 if n == 6 else (4.5 if n in (3, 4, 5) else 3.5)
    T = max(T, seg_start + need(n))
    segments.append((n, seg_start, T))
actions.append((T, 'card', 'outro')); segments.append(('outro', T, T + max(8.0, need('outro')))); T += max(8.0, need('outro'))
TOTAL = T

cues = []  # (start, end, fr, en)
for key, a0, a1 in segments:
    items = SUBS[key]; w = [len(fr) for fr, _ in items]; tot = sum(w); span = a1 - a0 - 0.4; x = a0 + 0.2
    for (fr, en), wi in zip(items, w):
        d = span * wi / tot; cues.append((x, x + d - 0.05, fr, en)); x += d
def cue_at(t):
    for a0, a1, fr, en in cues:
        if a0 <= t < a1: return fr
    return ''
def stamp(t):
    ms = int(round(t * 1000)); return '%02d:%02d:%02d,%03d' % (ms // 3600000, ms // 60000 % 60, ms // 1000 % 60, ms % 1000)
base = os.path.splitext(OUT)[0]
for lang, idx in (('fr', 2), ('en', 3)):
    with open(f'{base}.{lang}.srt', 'w', encoding='utf8') as fh:
        for i, c in enumerate(cues, 1): fh.write(f'{i}\n{stamp(c[0])} --> {stamp(c[1])}\n{c[idx]}\n\n')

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
        for i, s in enumerate(["Trouve le gaspillage de ressources dans du code JS/TS,", "le corrige sans casser, PROUVE le gain par la mesure,", "et dit ce que l'analyse a coûté.", "", "Démo : le vrai pipeline, rejoué sur une analyse réelle."]):
            d.text((80, 250 + i * 40), s, font=FS, fill=FG if i != 4 else COL[33])
        d.text((80, 580), 'scan → triage → correctif → mesure → rapport → coût', font=FS, fill=COL[36])
    else:
        d.text((80, 110), 'Ce que la démo a montré', font=FT, fill=COL[32])
        for i, s in enumerate(["• 2 constats trouvés par analyse AST, triés par score calculé", "• 2 correctifs minimaux, committés sur des branches locales", "• GS-001 : gain mesuré, plages disjointes (tas +8 % signalé)", "• GS-003 : gain mesuré sur PROXY (client simulé), étiqueté comme tel", "• Coût de l'analyse en tokens réels, avec seuil de rentabilité", "• Sur du code réel sans gaspillage (QuantiteQualite) : « rien à corriger »", "", "Limites : exemple conçu avec 2 problèmes ; énergie jamais mesurée ;", "évaluation comparative (conditions 1–3) non exécutée."]):
            d.text((80, 215 + i * 40), s, font=FS, fill=FG if i < 6 else COL[33])
    return im
def render(screen, cap, tmp):  # cap unused: subtitles come from cues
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
    sub = cue_at(t)
    if sub != cap: cap = sub; changed = True
    if changed:
        im = card(card_kind) if card_kind else render(screen, cap, tmp)
        if card_kind: caption(ImageDraw.Draw(im), cap)
        last = im.tobytes(); changed = False
    ff.stdin.write(last)
ff.stdin.close(); ff.wait()
# soft-subtitle version (selectable FR/EN tracks)
soft = base + '.softsubs.mp4'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', OUT, '-i', f'{base}.fr.srt', '-i', f'{base}.en.srt', '-map', '0:v', '-map', '1', '-map', '2', '-c:v', 'copy', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=fra', '-metadata:s:s:1', 'language=eng', '-disposition:s:0', 'default', soft], check=True)
print(f'wrote {soft}')
print(f'wrote {OUT} ({TOTAL:.0f} s, {os.path.getsize(OUT) / 1e6:.1f} MB)')
