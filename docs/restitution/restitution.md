# greenskill-analyser — restitution

*Brouillon à relire par l'équipe. Tous les chiffres viennent de `eval/runs/` et `eval/results/` (regénérables avec `npm run results`). Les énergies sont des hypothèses, jamais des mesures.*

## 1. Ce que fait le skill

`greenskill-analyser` est un skill Claude (Claude Code / Cowork) pour les projets **JavaScript / TypeScript** (Node, React, Express, Supabase). Il enchaîne cinq étapes :

1. **Détection** : un scanner AST (API du compilateur TypeScript) repère les motifs gaspilleurs ; Claude ne lit que les extraits signalés (« script d'abord, LLM ensuite »).
2. **Triage** : un score calculé `fréquence × coût unitaire × confiance` donne un verdict `FIX` (≥ 40), `MEASURE-FIRST` (20–39), `SKIP` (< 20) ou `REPORT` (règle non admise).
3. **Correctif** : un patch minimal, dans un worktree git, avec des garde-fous (typecheck, lint, tests ; seules les **nouvelles** erreurs comptent ; flaky relancés 3 fois). Un patch qui échoue est annulé, jamais « ajusté jusqu'au vert ».
4. **Mesure** : même scénario avant/après, 1 échauffement + ≥ 7 mesures entrelacées. Un gain n'est revendiqué que si les intervalles min–max **ne se chevauchent pas**. Le scénario doit exécuter la ligne modifiée (sonde), sinon la mesure est nulle.
5. **Rapport + coût en tokens** : usage réel (`claude -p --output-format json` ou transcript de session), gain par 10 000 tokens, seuil de rentabilité sous hypothèses explicites.

Règles admises (micro-benchmark sur Node 22.22.1, `eval/rule-admission/`) : GS-001 `includes` → `Set` (utile dès n ≥ 1000), GS-002 spread dans `reduce` (n ≥ 100), GS-003 `await` séquentiels → pool plafonné (proxy de latence), GS-005 `new RegExp(constante)` en boucle, GS-010 appels réseau répétés, GS-011 N+1 Supabase → `.in()`, GS-012 inserts un par un → lot. **Abandonnées après mesure** : `+=` sur chaîne (V8 le rend gratuit), littéral regex en boucle, `structuredClone` à la place de `JSON.parse(JSON.stringify())` (plus lent ici et pas équivalent).

## 2. Résultats mesurés

### 2.1 Correctifs avec gain mesuré

| Cible | Règle | Avant → après (médiane, mur) | Plages (min–max) | Nature |
|---|---|---|---|---|
| Démo (`eval/driver/demo-target`) | GS-001 | 441,8 ms → 9,4 ms (**−97,9 %**) ; CPU 450 → 16 ms (−96,4 %) | 242–697 vs 7–18 | mesure directe ; **tas +8,1 %** (le `Set`), signalé comme régression mémoire |
| Démo | GS-003 | 70,5 ms → 16,6 ms (−76,5 %) | 67–79 vs 13–17 | **PROXY** (client simulé, 2 ms/appel) ; CPU : pas de différence mesurable |
| CollabNote (OSS, MIT) | GS-003 | 48,7 ms → 13,1 ms (−73,1 %) | 46–55 vs 9–19 | **PROXY** ; 20 `UPDATE` avant et après ; CPU : pas de différence mesurable |

Lecture honnête : les gains GS-003 sont des gains de **latence** simulée ; la vraie valeur dépend de la latence réelle du service et de ses limites de débit. Le CPU ne baisse pas (le code attend le réseau). Sur CollabNote, le dépôt n'a pas de suite de tests exploitable : le contrôle de comportement est `unverified` (typecheck + scénario avec faux client Supabase qui vérifie que l'ensemble des écritures est identique).

### 2.2 Code réel sans correctif justifié (résultat nul assumé)

| Cible | Fichiers | Constats | Correctifs |
|---|---|---|---|
| QuantiteQualite (sujet national) @ 66a5da67 puis 6bb8f115 | 54 puis 52 | 2–3 (GS-001 sur la liste fixe de 4 époques ; GS-022 en rapport seul) | **0** : listes de 4 éléments, requêtes avec colonnes nommées, aucune boucle d'E/S |
| atomic-crm `src/` @ 3db4d5be | 387 | 26 | **0** : 19 `MEASURE-FIRST` relus et écartés (listes de configuration < 10 éléments, lots déjà gérés, séquence volontaire) ; 7 en rapport seul |
| alfa-leetcode-api `src/` | 45 | 0 | 0 |

Ces résultats nuls font partie de l'évaluation : le skill ne fabrique pas de gain. Un run d'analyse sans gain **coûte des tokens et n'économise rien** ; le rapport le dit.

### 2.3 Qualité du scanner

| Jeu | Cas plantés | TP | FN | Rappel | Précision | Leurres signalés |
|---|---|---|---|---|---|---|
| dev (réglage) | 31 | 31 | 0 | 100 % | 100 % | 0 |
| **test scellé** (lancé une seule fois, empreintes vérifiées) | 30 | 29 | 1 | **96,7 %** | **100 %** | 0 |

Cibles du cahier des charges : rappel ≥ 85 %, précision ≥ 80 %, zéro correctif sur les leurres : **atteintes**. Limite : les deux jeux ont été écrits par le même auteur que les détecteurs ; les dépôts réels sont le contrôle non biaisé. Ces dépôts ont justement révélé trois défauts de précision, corrigés : la pagination (`range`) prise pour un N+1, une boucle signalée six fois, les boucles sur une petite liste constante.

Comparaison avec l'analyse statique seule (condition 4, Creedengo ESLint) : **0/2** problèmes plantés de la démo, **0/1** de CollabNote, rien sur QuantiteQualite, 1 import de bibliothèque entière sur atomic-crm. Ce plugin cible surtout CSS/mobile ; il ne recoupe quasiment pas nos règles JS.

## 3. Coût en tokens

Chiffres `claude -p` (tout le run, cache compris ; « non cachés » = entrée + création de cache + sortie ; prix catalogue, pas forcément facturé) :

| Run | Tokens totaux | Non cachés | Prix catalogue |
|---|---|---|---|
| Démo (2 correctifs mesurés) | 986 k | 46 k | 0,65 $ |
| QuantiteQualite (aucun correctif) | 732 k | 46 k | 0,58 $ |
| atomic-crm `src/` (aucun correctif) | 1,28 M | 83 k | 1,02 $ |
| CollabNote (1 correctif mesuré) | 1,66 M | 85 k | 1,23 $ |

Un appel vide coûte déjà ~28 k tokens de surcharge fixe du harnais (étalonnage). Source : usage réel pour les runs pilotés ; transcript de session (approximatif) pour l'usage interactif.

## 4. Seuil de rentabilité

Formule : coût de l'analyse ÷ gain par exécution. Entrées : `executions_per_day` fourni par l'utilisateur (pas de valeur par défaut) et hypothèses token→énergie et CPU→watts **explicites** (bas/moyen/haut). Exemple, correctif GS-001 de la démo : il faut de ~4 900 à ~959 000 exécutions du chemin corrigé pour amortir l'analyse selon les hypothèses ; cas médian ≈ 64 000 exécutions (≈ 0,64 jour à 100 000 exéc./jour). Les gains GS-003 (proxy de latence) ne sont **pas** convertis en énergie. Ce sont des estimations, jamais des mesures d'énergie.

## 5. Limites

- Analyse statique **intra-fichier** + graphe d'imports (alias `@/`, `~/`) ; pas de vérificateur de types hors correctif ; pas de raisonnement sur les conteneurs d'injection (Nest) ni le dispatch dynamique : accessibilité inconnue → `MEASURE-FIRST`.
- Pas de repli par regex (fichier à erreurs de syntaxe → confiance plafonnée 0,4).
- Les gains E/S et Supabase sont des **proxies** (client simulé) tant qu'ils ne sont pas mesurés contre le service réel ; l'énergie n'est jamais mesurée (RAPL/Scaphandre optionnels, non installés).
- Seuils de triage calibrés sur 12 cas de développement + dépôts réels ; non validés à plus grande échelle.
- Règles GS-013 à 022 (Supabase/React) : rapport seul, sans benchmark d'admission. Pas de packs `game-loop` ni `web-perf`, ni de matcher pour l'import de bibliothèque entière.
- **Évaluation incomplète** : les conditions 1 à 3 (prompt naïf, `/code-review`, skill de perf existant), les répétitions (≥ 3 par cellule) et l'étiquetage en aveugle n'ont **pas** été exécutés (pas de budget d'usage Claude) ; les 4 runs de la condition 5 sont des runs uniques. Les taux de déclenchement du skill ne sont pas mesurés (jeu de requêtes écrit dans `eval/triggers/`). L'optimisation de la description n'a pas été faite.
- Seul un dépôt open source (CollabNote) a donné un correctif réel ; sans suite de tests, donc comportement non vérifié par les tests du projet. QuantiteQualite n'a, à ce jour, aucun correctif justifié.

## 6. Script de démonstration (≈ 5 min)

Préparer : `npm ci` à la racine. Détails, vidéo sous-titrée et sortie d'exemple : `demo/README.md`, `demo/video/`.

1. `npm run demo:live` : la démo exécute le vrai pipeline et marque une pause entre les étapes. Commenter : **scan** (2 constats, AST) → **triage** (score et justification, 2 × `FIX`) → **correctif** (baseline sur le code non modifié, patch minimal, garde-fous, branches `green/*`, rien de poussé) → **mesure** (plages avant/après qui ne se chevauchent pas, **PROXY** sur GS-003, tas +8 % sur GS-001) → **rapport** → **coût en tokens et seuil de rentabilité** (tokens réels de la session enregistrée).
2. Montrer un résultat nul : scan + triage sur `eval/targets/quantite-qualite` → « rien à corriger ».
3. Montrer `docs/restitution/restitution.md` et `eval/results/summary.md` pour les runs réels déjà enregistrés (CollabNote, atomic-crm, QuantiteQualite, tokens et coûts).
4. Conclure sur les limites (section 5) : ce qui est mesuré, ce qui est un proxy, ce qui reste à évaluer.
