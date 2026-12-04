# Démo de greenskill-analyser

`npm run demo` exécute **le vrai pipeline du skill** :
scan → triage → correctifs → mesures → rapport, sur un petit projet d'exemple (API Express fictive avec tests).
La démo rejoue une analyse réelle enregistrée : le patch de GS-003 (`demo/gs-003-edits.json`) et le relevé de tokens (`demo/recorded/tokens.json`) viennent de la session Claude Code qui a analysé ce même projet. Tout le reste (scanner, triage, garde-fous, mesures, rapport) est le code livré dans `greenskill-analyser/scripts/`, exécuté en direct.

## Lancer

```bash
npm ci                    # une fois, à la racine du dépôt
npm run demo              # enchaîne tout (≈ 1 min)
npm run demo:live         # idem, avec une pause [Entrée] entre les étapes (pour présenter)
node demo/run-demo.mjs --runs 7 --keep   # moins de mesures; --runs N règle le nombre de mesures
```

Une sortie complète d'exemple est dans `demo/sample-output.txt` (les durées varient d'une exécution à l'autre).

## Vidéo

Dans `demo/video/` (≈ 1 min 40, 1280×720, sans voix) : enregistrement d'une **vraie exécution** de la démo, rendu en vidéo de terminal; l'attente des mesures est accélérée.

| Fichier | Contenu |
|---|---|
| `greenskill-demo.mp4` | sous-titres français **incrustés** (lisibles partout) |
| `greenskill-demo.softsubs.mp4` | même vidéo, sous-titres **sélectionnables** FR / EN (lecteur VLC, QuickTime, etc.) |
| `greenskill-demo.fr.srt`, `greenskill-demo.en.srt` | fichiers de sous-titres seuls (YouTube, montage) |

Les sous-titres sont des phrases courtes synchronisées sur chaque étape (≤ 16 caractères/s). Pour tout régénérer (ffmpeg + Pillow requis) :

```bash
python3 demo/video/make-video.py            # relance la démo, enregistre, rend les MP4 et les .srt
```

## Ce que la démo montre, étape par étape

| # | Étape | Ce qu'on voit |
|---|---|---|
| 1 | **Scan** | 4 fichiers, 2 constats : `GS-001` (`hidden.includes(...)` dans une boucle) et `GS-003` (`await` séquentiel dans une boucle). Analyse AST, aucun LLM. |
| 2 | **Triage** | Score = fréquence × coût unitaire × confiance, avec la justification en clair. Les deux sont `FIX` : atteignables depuis une route. |
| 3 | **Correctif** | Un worktree git par règle, typecheck + tests d'abord sur le code **non modifié**, puis le patch (`Set` hissé hors de la boucle ; pool de 5 appels au lieu d'un à un), mêmes garde-fous, couverture des lignes modifiées. Commit sur `green/GS-001` et `green/GS-003`; rien n'est poussé. |
| 4 | **Mesure** | Avant/après entrelacés, 1 échauffement écarté, plages min–max. Gain revendiqué seulement si les plages ne se chevauchent pas. GS-003 est étiqueté **PROXY** (client simulé à 2 ms). Le tas de GS-001 **monte** d'environ 8 % (le `Set`): la démo l'affiche comme régression, sans la cacher. |
| 5 | **Rapport** | `report.md` en français : synthèse, verdicts, diffs, tableaux min/médiane/max, règle du bruit, mention PROXY. |
| 6 | **Coût et rentabilité** | Tokens réels par phase (771 k au total, dont ≈ 25 k hors cache), gain pour 10 000 tokens, tableau de seuil de rentabilité (hypothèses énergétiques affichées : estimation, jamais un fait). |

Ordres de grandeur observés (voir `sample-output.txt`): GS-001 ≈ −97 % de temps mur; GS-003 ≈ −78 % (proxy de latence).

## Montrer aussi un résultat nul (gratuit)

Le skill ne fabrique pas de gain. Sur le code de QuantiteQualite (cloné dans `eval/targets/quantite-qualite`):

```bash
node greenskill-analyser/scripts/scan/index.mjs eval/targets/quantite-qualite --out /tmp/qq.json
node greenskill-analyser/scripts/scan/triage.mjs /tmp/qq.json
```

Résultat: 3 constats, aucun `FIX` (deux `MEASURE-FIRST` sur une liste fixe de 4 époques, un `REPORT`). « Rien à corriger » est un résultat valide.

## Utiliser le vrai skill dans Claude Code

```bash
mkdir -p .claude/skills && ln -s /chemin/vers/greenskill/greenskill-analyser .claude/skills/greenskill-analyser
claude          # puis :  /greenskill-analyser Analyse src/
```

Déclencheurs: `/greenskill-analyser`, « réduis la consommation de ce code », « éco-conception », « find N+1 », « memory leak ». Dans ce mode, Claude lit uniquement les extraits signalés, écrit les patchs guidés, et le coût en tokens est calculé depuis le transcript de session (approximatif) ou depuis `claude -p --output-format json` (exact).

## Limites de la démo

Projet d'exemple conçu pour contenir deux problèmes : il prouve que la chaîne fonctionne, pas qu'un code réel en contient. La démo ne relance pas Claude : patch GS-003 et tokens sont ceux de la session enregistrée (`demo/recorded/`). Les gains GS-003 sont des proxies de latence. Aucun chiffre d'énergie n'est produit sans hypothèses explicites.
