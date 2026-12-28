# COPO — FAO 2D pour CNC / 2D CAM for CNC

**FR** — COPO est un logiciel de dessin vectoriel et de parcours d'outils (profil, poche, V-carving, perçage) qui fonctionne entièrement dans le navigateur, en français, en anglais, en allemand ou en chinois simplifié.
**EN** — COPO is a vector drawing and toolpath program (profile, pocket, V-carving, drilling) that runs entirely in the browser, in French, English, German or Simplified Chinese.
**中文** — COPO 是一款矢量绘图与刀路生成软件（轮廓、挖槽、V 形雕刻、钻孔），完全在浏览器中运行，支持法语、英语、德语和简体中文。

- **Utiliser COPO / Use COPO :** `index.html` (page GitHub Pages de ce dépôt / this repository's GitHub Pages site)
- **Mode d'emploi / User guide :** `guide.html` · PDF : `COPO-mode-emploi-FR.pdf`, `COPO-user-guide-EN.pdf`
- **Bibliothèque libre / Free library :** `bibliotheque/` — 195 dessins 2D (SVG : formes, panneaux, lutherie…) et 88 reliefs en niveaux de gris (PNG 16 bits), rangés par catégorie, avec un fichier `bibliotheque-copo.copolib` à importer dans COPO. Sources et licences : `bibliotheque/CREDITS.md` / 195 2D drawings (shapes, panels, lutherie…) and 88 grayscale reliefs, sorted by category, plus a `.copolib` file to import into COPO.
- **Suivre le projet / Follow the project :** historique des versions dans COPO (Aide › Historique des versions) ou [sur GitHub](https://github.com/gbulleryahen-hash/copo/commits/main) · [discussions triées par dernière activité](https://github.com/gbulleryahen-hash/copo/issues?q=is%3Aopen+sort%3Aupdated-desc) (les réponses arrivent souvent dans d'anciennes issues / replies often land in older issues) · étiquette [réponse attendue](https://github.com/gbulleryahen-hash/copo/issues?q=is%3Aopen+label%3A%22r%C3%A9ponse+attendue%22) : j'attends une précision ou un essai de votre part / I'm waiting for details or a test from you

**Version 1.767**

## Fonctions / Features
- Dessin : rectangle, ellipse, polygone/étoile, arc, plume (Bézier), texte (aussi sur une courbe), nœuds, chanfreins, congés, dégagements dogbone et T-bone, ajuster, couper, joindre, booléens, réseau, calques, repères, cotes, images de référence, vectorisation d'image (contours), import/export SVG, import DXF (calques, blocs, splines)
- Cotes pilotantes et contraintes (horizontal, vertical, parallèle, perpendiculaire, égal, concentrique, tangent, coïncidence, fixe), avec le solveur de SolidCraft ; import et export d'esquisses SolidCraft
- Bibliothèque d'outils façon Aspire : matériaux (bois tendre, bois dur, MDF, acrylique, PVC, aluminium, laiton), outils métriques et impériaux par type, réglages par matériau, avance par dent commentée, import des bibliothèques Aspire/VCarve (.vtdb)
- Usinage : profil (extérieur, intérieur, sur la ligne, gauche/droite des lignes ouvertes, aller-retour sur les lignes ouvertes), chanfrein, moulure (profil balayé le long de rails, comme l'extrusion d'Aspire), poche en anneaux ou en balayage, reprise de matière, V-carving par axe médian, perçage (débourrage, temporisation, hélice, cycles G81/G82/G83), filetage à la fraise à fileter (intérieur, extérieur, pas, sens)
- Relief (modélisation 2,5D) : import d'images en niveaux de gris et de modèles STL, formes depuis le dessin (dôme, extrusion le long d'un vecteur, lissage entre deux rails ; profils rond, angulaire, plat, doucine), combinaison, miroir, mise à plat d'une face d'un STL, modèle trop épais tranché en couches à chants droits (évidement, tourillons, imbrication) ou en tranches 3D en deux faces, aperçu ombré et 3D ; usinage du relief : ébauche par niveaux et finition en balayage, en niveaux Z (avec finition des zones plates) ou le long du relief (fraise hémisphérique ou conique à bout sphérique), limite par formes fermées
- Projets enregistrés en fichiers `.copo` ; application installable (Chrome, Edge, Brave… sous Windows, macOS, Linux) : fenêtre dédiée, hors ligne, ouverture des `.copo` par double-clic
- Profondeur de départ (D) et de coupe (C) pour tous les parcours ; pendant l'édition d'un parcours, le reste du dessin est estompé et une ligne d'état indique les vecteurs sélectionnés
- Règles d'accroche (Édition › Accroche…) : grille, repères, brut, rayon, points d'accroche sur les objets
- Entrées en rampe aller-retour, rampe continue, arc, arc en rampe, hélice ; surépaisseur et passe de finition ; ponts d'attache automatiques ou manuels
- Projet rotatif (4ᵉ axe) : dessin enroulé sur le cylindre, modèle 3D usiné tout autour de l'axe (ébauche par couches, finition le long de l'axe, noyau laissé), faces indexées « 3+1 » (A bloqué, fraise décalée) pour les creux hors de l'axe
- Imbrication des pièces sur le panneau, usinage double face, aperçu 3D de l'usinage avec trajectoires en 3D
- Lutherie : générateur de touche de guitare (diapason, largeurs, frettes non traversantes, repères) et incrustation en V (inlay : poche femelle et pièce mâle) ; boîte à entures (tenons droits, dogbones, couvercle plat ou à tenons)
- Neuf familles de polices décoratives fournies (URW Chancery, Alegreya, Cinzel Decorative, Pirata One, Chicle, Comic Neue, Protest Riot, Great Vibes, Smokum)
- Une soixantaine de polices à trait unique fournies (Hershey, EMS, Cutlings, Relief SingleLine, Routed Gothic), import de polices SVG ; catalogue avec aperçu : `fonts/apercu-polices.html`
- G-code : GRBL, grblHAL, FluidNC, Heidenhain TNC (Klartext), GRBL changement manuel (G53 + pause), Carbide Motion, Onefinity, LinuxCNC, Mach3/4, UCCNC, MASSO, post-processeur personnalisé ; arcs G2/G3
- Positions de départ et de fin de chaque outil et du programme (sur place, X0 Y0, coordonnées pièce ou machine G53, G28, G30)
- Onglet 6 Usiner (expérimental, à activer dans Édition › Paramètres) : pilotage d'une CNC GRBL, grblHAL ou FluidNC en USB depuis le navigateur (Chrome, Edge, Firefox 151+), ou FluidNC et GRBL ESP32 en Wi-Fi (Chrome, Edge récents), envoi du programme sur la carte SD de la machine et lancement depuis la carte, axe rotatif A, prise d'origine, palpage manuel ou automatique, changement d'outil guidé, vérifications avant le lancement, manette de jeu, machine simulée pour essayer
- Fiche de gamme imprimable : vues 2D des faces, vues dimétriques de la simulation, origine, outils, parcours, vitesses, points de vigilance, liste de contrôle
- Unités en millimètres ou en pouces (fractions possibles), avances en mm/min, mm/s ou in/min, G-code G21 ou G20
- Assistant IA (bouton « Assistant ») : on décrit ce qu'on veut faire, l'IA choisie par l'utilisateur (OpenRouter, clé API Anthropic/OpenAI/Google/Mistral, ou modèle local Ollama/LM Studio) appelle les commandes de COPO ; ou Claude Desktop pilote COPO par le relais MCP (`mcp/copo.mcpb`, avec un simple abonnement Claude) ; aperçu avant/après, puis Appliquer ou Refuser ; jamais de G-code écrit par l'IA ni d'envoi à la machine
- Gros projets : parcours et simulations longs calculés en tâche de fond (l'interface reste utilisable), affichage fluide des gros dessins et des gros parcours, historique d'annulation léger
- Interface en français, anglais, allemand et chinois simplifié (sélecteur de langue en haut à droite) / Interface in French, English, German and Simplified Chinese (language selector at the top right) / 界面支持法语、英语、德语和简体中文（右上角语言选择器）

## Usage hors ligne / Offline use
Téléchargez le dossier complet (« Code › Download ZIP »), décompressez-le et ouvrez `index.html` : tout est fourni, rien à installer. La Bibliothèque COPO y est aussi, en lecture seule (reliefs en 8 bits au lieu de 16 en ligne). Les réglages restent dans le navigateur : pour les garder ou repartir de zéro, Paramètres › Sauvegarde et réinitialisation. Pour un raccourci sur le bureau, prenez l’icône `copo.ico`.
Download the whole folder (“Code › Download ZIP”), unzip it and open `index.html`: everything is included, nothing to install. The COPO Library is there too, read-only (8-bit reliefs instead of 16 online). Settings stay in the browser: to keep them or start from scratch, Settings › Backup and reset. For a desktop shortcut, use the `copo.ico` icon.

- `lib/` : bibliothèques de calcul (`clipper.js`, `opentype.min.js`, `d3-delaunay.js`) et polices de l'interface (`lib/fonts`) / calculation libraries and interface fonts
- `fonts/` : polices à trait unique et décoratives, catalogue / single-line and decorative fonts, catalogue

Vérifiez toujours le G-code par un passage à vide avant d'usiner. / Always check the G-code with a dry run before cutting.

## Licence / License
Copyright (C) 2026 g.bulleryahen

COPO est un logiciel libre : vous pouvez le redistribuer et/ou le modifier selon les termes de la **GNU General Public License version 3** publiée par la Free Software Foundation. Il est distribué sans aucune garantie. Voir le fichier [`LICENSE`](LICENSE).

COPO is free software: you can redistribute it and/or modify it under the terms of the **GNU General Public License version 3** as published by the Free Software Foundation. It comes with no warranty. See the [`LICENSE`](LICENSE) file.

Bibliothèques tierces / Third-party libraries, fournies dans / bundled in `lib/` (voir / see `lib/LICENCES.txt`) :
- Clipper 6.4.2 — Angus Johnson — Boost Software License 1.0
- opentype.js 1.3.4 — MIT License
- jsPDF 2.5.2 (fiche de gamme en PDF / setup sheet as PDF) — MIT License
- d3-delaunay 6.0.4 et / and delaunator 5.0.1 — ISC License ; robust-predicates 3.0.2 — Unlicense
- Solveur d'esquisse de SolidCraft / SolidCraft sketch solver (`crates/sketch`, compilé en WebAssembly / built to WebAssembly, `lib/esquisse/`) — SolidCraft contributors — MIT License ou / or Apache License 2.0

Polices à trait unique / Single-line fonts, dans / in `fonts/trait-unique` (regroupées par / collected by https://github.com/msurguy/cnc-text-tool) : EMS, Cutlings, Relief SingleLine, Shriinivas, Routed Gothic — SIL Open Font License 1.1 ; Hershey — licence Hershey (attribution au Dr A. V. Hershey, U.S. National Bureau of Standards). Voir / see `fonts/trait-unique/LICENCES.txt`.

Polices décoratives / Decorative fonts, dans / in `fonts/decoratives` (téléchargées depuis / from https://github.com/google/fonts et / and https://github.com/ArtifexSoftware/urw-base35-fonts) : Alegreya (Juan Pablo del Peral), Cinzel Decorative (Natanael Gama), Pirata One (Rodrigo Fuenzalida, Nicolás Massi), Chicle (Angel Koziupa, Alejandro Paul), Comic Neue (Craig Rozynski), Protest Riot (Octavio Pardo), Great Vibes (Robert Leuschke) — SIL Open Font License 1.1 ; Smokum (Vernon Adams) — Apache License 2.0 ; URW Chancery (Z003, URW++) — GNU AGPL 3 avec exception pour les polices / with font exception. Voir / see `fonts/decoratives/LICENCES.txt`.

Bibliothèque de dessins et reliefs / Drawing and relief library, dans / in `bibliotheque/` : créations COPO (GPL v3), reliefs FreeAlphas (CC0 1.0), dessins Openclipart / FreeSVG (domaine public / public domain). Détail fichier par fichier / file-by-file details : `bibliotheque/CREDITS.md`.

Polices de l'interface / Interface fonts, dans / in `lib/fonts` : Source Sans 3 (Adobe), JetBrains Mono (JetBrains), Barlow Condensed (Jeremy Tribby) — SIL Open Font License 1.1, voir / see `lib/fonts/OFL-*.txt`.
