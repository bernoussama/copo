# Organisation du code de COPO

COPO est une application web sans outil de compilation : `index.html` charge, dans l'ordre, des feuilles de style et
des scripts classiques qui partagent les mêmes variables globales. On modifie directement les fichiers ; il n'y a
rien à construire.

## Fichiers

| Fichier | Contenu |
|---|---|
| `index.html` | la page : menus, panneaux, fenêtres (HTML), puis l'appel des fichiers ci-dessous |
| `css/machine.css` | styles de l'onglet Usiner |
| `css/copo.css` | styles de l'application (thème sombre et clair, panneaux, fenêtres) |
| `lib/` | bibliothèques externes : Clipper, opentype.js, d3-delaunay, pdf.js, jsPDF, acorn |
| `js/demarrage.js`, `js/langues.js` | tout premier script (thème clair, compteur de visites) ; liste des langues et chargement du dictionnaire choisi |
| `data/` | données sorties du code : post-processeurs fournis, bibliothèque d'outils par défaut, projets d'exemple, icônes des options de relief, catalogue des machines (déclarations `const` seulement, chargées avant `js/`) |
| `lang/en.js`, `lang/zh.js` | traductions (dictionnaire : texte français de l'interface → traduction), voir `lang/README.md` |
| `js/core.js` | champs numériques, langue (`tr`, `trf`), unités d'affichage |
| `js/geometry.js` | géométrie de base, décalages (Clipper), constructeur de mouvements |
| `js/toolpaths.js` | calcul des parcours : profil, poche, V-carving (axe médian), chanfrein, moulure (profil le long de rails), usinage du relief (à plat, autour de l'axe en rotatif, faces indexées), filetage, perçage, ponts, imbrication |
| `js/gcode.js` | G-code : arcs G2/G3, post-processeurs intégrés, fichiers `.pp` (format Vectric), axe rotatif (enroulement en A, faces indexées avec A bloqué) |
| `js/shapes.js` | courbes de Bézier des formes, arcs exacts, congés et chanfreins |
| `js/app.js` | état du projet (`S`), réglages (`LS`), calques, vue, historique, recalcul des parcours, tâche de fond (Web Worker) |
| `js/drawing.js` | onglets, outils de dessin, accrochage, tests de clic, texte, import SVG et DXF |
| `js/pcb.js` | circuit imprimé (Gerber, Excellon) |
| `js/ia.js` | assistant IA : connexion (OpenRouter, clé API, modèle local), commandes appelables par l'IA, aperçu à appliquer ou refuser ; client du relais MCP |
| `mcp/` | relais MCP pour Claude Desktop (`server/index.js`, sans dépendance) et son extension `copo.mcpb` (refaite par `node tools/mcp-pack.js`) |
| `js/ui.js` | souris et tactile, polices, panneau Dessin, opérations, actions, fichiers, lissage, rotation, bibliothèque de dessins |
| `js/gadgets.js` | boîte à entures, graduations, touche de guitare, incrustations, signaler un bug |
| `js/panels.js` | panneaux Parcours, Outils et G-code, bibliothèque d'outils (et lecture des `.vtdb`) |
| `js/simulation.js` | simulation 3D (carte des hauteurs, WebGL), fiche de gamme |
| `js/relief.js` | images de fond, relief 2,5D, vues 2D / 3D, vectorisation |
| `js/startup.js` | démarrage, bulles d'aide, accueil, import PDF, paramètres, bibliothèque de machines, type de projet |
| `js/machine.js` | onglet Usiner (pilotage GRBL / grblHAL / FluidNC par USB, FluidNC et GRBL ESP32 par Wi-Fi, envoi et lancement sur la carte SD, axe A) et positions de départ / de fin |
| `test.html` | version test (badge TEST, réglages à part) : fabriquée par `tools/make-test.js` |
| `guide.html` | mode d'emploi |
| `historique.js` | historique des versions (Aide › Historique des versions), chargé seulement à l'ouverture de la fenêtre : écrit par `tools/historique.js` à partir de git |
| `sw.js` | mode hors ligne (application installée) : liste des fichiers gardés en cache |

## Règles

- **Ordre de chargement.** Une fonction n'est disponible qu'une fois son fichier chargé. Le code exécuté au
  chargement d'un fichier (pas celui des fonctions appelées plus tard par un clic) ne doit donc utiliser que ce qui
  est déclaré dans ce fichier ou dans les précédents. `node tools/check-order.js` le vérifie.
- **Suites asynchrones au chargement** (minuterie, promesse, `async`) : elles peuvent s'exécuter avant que les
  fichiers suivants soient chargés ; si elles appellent l'interface, elles commencent par `await COPO_READY`.
- **Calcul en tâche de fond.** La tâche de fond relit tous les fichiers `js/` et `lang/` et n'en garde que les
  fonctions utiles au calcul des parcours (`wkBoot`, dans `js/app.js`) : rien à faire de plus quand on ajoute une
  fonction de calcul.
- **Aucun script dans la page.** `index.html` a une règle de sécurité (Content-Security-Policy) : un script écrit dans
  la page (`<script>…</script>`, `onclick="…"`) ou venant d'un autre site ne s'exécute pas. Tout script va dans un fichier de `js/`.
- **Actions des boutons.** Un bouton `data-act="nom"` appelle `ACTS.nom(a, btn, ss, ne, nes)` (table dans `js/ui.js`, avant `act()`).
- **Grosses fonctions découpées.** `buildRelief`, `buildVcarve`, `ilRelMale` et `renderForm` appellent des étapes
  (`buildReliefOffset`, `buildReliefWaterline`, `buildReliefAlong`, `buildReliefEbauche`, `buildVcarveComp`, `buildVcarveChamfer`,
  `ilRelMaleWall`, `renderFormInfo`) qui reçoivent leurs variables dans un objet. Un compteur modifié par une étape est
  rangé dans une boîte (`box_nl.v` au lieu de `nl`) pour que l'étape et la fonction voient la même valeur.
- **Version.** `node tools/version.js 1.xxx` change le numéro partout : `COPO_VERSION`, fenêtre À propos, mode
  d'emploi, et le `?v=` des fichiers appelés par `index.html` (le navigateur recharge alors les fichiers modifiés).
- **Historique.** Après le commit d'une version : `node tools/historique.js && git add historique.js && git commit --amend --no-edit`
  (le message du commit devient la ligne de l'historique ; le lien de la dernière version pointe vers sa release).
- **Nouveau fichier.** L'ajouter dans `index.html` (à sa place dans l'ordre, avec `?v=`) et dans la liste de `sw.js`.
- **Tailles des champs et des boutons.** Variables de `css/copo.css` : `--h-ctl` (28 px : champs, menus, boutons
  texte), `--h-pri` (32 px : boutons principaux), `--h-sm` (24 px : petits boutons des listes) ; sur écran tactile
  36, 40 et 32 px. Un nouveau champ ou bouton prend ces hauteurs, sans marges en haut et en bas. Exceptions voulues :
  onglets, menu du haut, gros boutons de déplacement de l'onglet Usiner, cartes et segments illustrés.

## Vérifications avant de publier

```
node tools/check-order.js            # ordre de chargement, noms en double
node tools/lint.js                   # erreurs certaines dans le code
node tests/verifier-geometrie.js     # géométrie de base
node tests/verifier-gcode.js         # G-code (y compris calculé en tâche de fond)
node tests/verifier-parcours.js      # parcours et simulation
node tests/verifier-affichage.js     # affichage identique au dernier commit (pour un changement qui ne doit rien changer à l'écran)
```

Voir `tests/README.md`.
