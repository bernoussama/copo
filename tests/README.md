# Tests de non-régression

Ces tests vérifient qu'une modification de COPO ne change pas, sans qu'on le veuille, le G-code,
les parcours ou la pièce usinée (simulation) pour des projets de référence. Ils ne touchent pas à `index.html` : ils ouvrent COPO dans
Chrome sans fenêtre et appellent ses propres fonctions, comme le ferait l'utilisateur.

## Lancer les tests

Il faut [Node.js](https://nodejs.org) (version 18 ou plus) et Chrome ou Edge installés.

```
npm --prefix tests install                  # une seule fois : installe puppeteer-core (pilote de Chrome)
npm --prefix tests test                     # les deux vérifications ci-dessous
node tests/verifier-gcode.js                # compare le G-code produit au G-code attendu
node tests/verifier-parcours.js             # compare les parcours et la simulation aux résultats attendus
node tests/verifier-gcode.js poches         # seulement les projets dont le nom contient « poches »
node tests/verifier-gcode.js poches --voir  # ouvre le projet dans COPO, dans une fenêtre Chrome
```

Deux contrôles rapides, sans navigateur :

```
node tests/verifier-geometrie.js            # fonctions de géométrie de base (décalages, îlots, passes, arcs)
node tools/lint.js                          # erreurs certaines dans le code (clés en double, code jamais exécuté…)
```

Sur GitHub, l'action « Tests » (`.github/workflows/tests.yml`) lance l'ordre de chargement, le contrôle du code, la géométrie
et les parcours à chaque envoi, et le G-code chaque nuit ou à la demande.

`--voir` ouvre COPO dans une fenêtre Chrome **vierge**, comme pendant le test (machine par défaut,
interface en français), avec le projet chargé et l'onglet G-code affiché : le G-code visible est
celui que le test compare au fichier attendu. Votre navigateur habituel garde vos propres réglages
(machine, unités, langue) : le même projet ouvert chez vous peut donner un G-code différent sans
qu'il y ait de régression.

Si Chrome n'est pas trouvé, indiquez son chemin dans la variable `COPO_CHROME`. Sans puppeteer-core, les tests
utilisent Playwright s'il est installé (`navigateur.js`).

Chaque cas affiche `ok`, ou `ÉCHEC` avec les premiers blocs de lignes différentes (`-` attendu, `+` obtenu :
une ligne ajoutée ou retirée n'apparaît qu'une fois, `diff.js`).
Le code de sortie vaut 0 si tout est conforme, 1 sinon.

## Ce qui est vérifié

### G-code (`verifier-gcode.js`)

Pour chaque projet de `projets/` et chaque post-processeur de la liste `CAS` de `verifier-gcode.js` :

1. le projet est ouvert comme un `.copo`, les parcours sont calculés comme dans l'application ;
2. aucun parcours ne doit être en erreur, et la page ne doit pas lever d'erreur JavaScript ;
3. les parcours sont recalculés de force **en tâche de fond** : le G-code doit être identique
   (le calcul en tâche de fond reprend le code de la page, les résultats doivent être les mêmes) ;
4. le G-code est comparé ligne par ligne au fichier `attendus/<projet>__<post>.nc`.

Les parcours enregistrés dans un `.copo` (`tpData`) sont ignorés : tout est recalculé par la version testée.
L'heure est figée pendant la production du G-code (certains post-processeurs Vectric écrivent la date).

| Projet | Contenu | Post-processeurs |
|---|---|---|
| `exemple` | le projet d'exemple de COPO (profil, perçage, V-carving, poches, double face) | les 9 intégrés + 3 Vectric (Mach ATC, ShopBot, Haas) |
| `exemple-rotatif` | l'exemple rotatif (4ᵉ axe) | GRBL, Mach3 |
| `poches` | anneaux, balayage 30°, zigzag, anneaux vers l'intérieur avec îlot, rampe, hélice, surépaisseur et finition, opposition | GRBL |
| `profils` | extérieur avec ponts, intérieur avec entrée en arc, sur la ligne en rampe continue, surépaisseur, ligne ouverte | GRBL, LinuxCNC |
| `percages` | foret d'un trait, débourrage et temporisation, trous en hélice à la fraise | GRBL, grblHAL, LinuxCNC, Mach3 (cycles G81/G82/G83) |
| `double-face` | un calque sur la face retournée | GRBL |
| `arcs` | rectangle à coins arrondis avec rampe et ponts, cercle en balayage, arc ouvert, ellipse, coins creusés (G2/G3 exacts) | GRBL, LinuxCNC |
| `vrais-arcs` | arcs du dessin (bombé, 1.485) : rectangle arrondi, demi-cercle ouvert, arc de 270°, cercle en 4 arcs, oblong | GRBL |
| `boite-filetee`, `filetage` | filetage intérieur, boîte filetée (issue 32) | GRBL |
| `dome-vcarve-projete` | relief (dôme) et V-carving projeté en plusieurs passes | GRBL |
| `plateau3-femelle` | plateau d'un utilisateur (avec son accord) : poches, profils, V-carving, rectangle arrondi en G2 | — (parcours et simulation) |
| `zones-origines` | l'exemple avec deux origines (O2 en G55, O3 avec pause) et un défilement en Y en 3 zones avec goupilles : G-code de la zone 2 (1.674) | GRBL, LinuxCNC |
| `diffuseur-ebauche` | diffuseur d'un utilisateur (avec son accord), double face : ébauche de relief dont les liaisons sortaient de la limite en plein brut (1.682), contour extérieur à chaque niveau (1.683), finitions | GRBL |
| `oeuf-ebauche` | œuf d'un utilisateur (avec son accord) : ébauche de relief zone par zone, en niveaux Z et en balayage 3D (1.673) | GRBL |
| `inlay-e`, `inlay-javelot-10deg`, `inlay-javelot-bezier`, `soleil2-inlay` | incrustations en V : fraise en V, javelot 10°, javelot 30° sur courbes de Bézier, soleil (virgules) avec dégagement | GRBL |

### Parcours et simulation (`verifier-parcours.js`)

Pour chaque projet de `projets/` (et de `prive/`, voir plus bas) :

1. tous les parcours sont recalculés ; pour chacun sont gardés l'erreur éventuelle, le résumé affiché, le nombre de
   mouvements, la longueur coupée, l'encombrement et une empreinte des mouvements au micron près ;
2. la simulation de tous les parcours visibles donne la carte des hauteurs de la pièce usinée, au centième de mm.

Les résultats attendus sont dans `attendus/<projet>.parcours.json` (lisible) et `attendus/<projet>.sim.gz`.
En cas d'écart, le test dit quel parcours a changé (mouvements, longueur), et si la pièce usinée change : nombre de
cellules plus creuses ou plus hautes, écart maximal et où. Un bord décalé de moins d'une cellule (≈ 0,1 à 0,4 mm)
ou de moins de 0,02 mm en hauteur n'est pas compté. Un parcours peut changer sans que la pièce change (ordre,
liaisons, remontées) : le test le signale quand même, avec « pièce usinée identique » le cas échéant.

### Affichage (`verifier-affichage.js`)

Pour les changements qui ne doivent rien changer à l'écran (nettoyage du CSS, découpage du fichier) : compare les
styles calculés par le navigateur de tous les éléments (pseudo-éléments compris) entre une version de référence
(un commit, par défaut `HEAD`) et la version en cours, dans une quarantaine d'états : les 6 onglets, l'onglet Usiner
connecté à la machine simulée (menu, panneau réduit), le thème clair, un écran de téléphone et 16 fenêtres.

```
node tests/verifier-affichage.js              # référence : le dernier commit
node tests/verifier-affichage.js origin/main  # référence : une autre version
node tests/verifier-affichage.js HEAD usiner  # seulement les états dont le nom contient « usiner »
```

La référence est recalculée à chaque fois (dans un `git worktree` temporaire) : rien n'est enregistré. Les messages
passagers (`#toast`) et la jauge de mémoire sont ignorés, leur état dépend du moment. Compter une dizaine de minutes.

### Projets d'utilisateurs (`prive/`)

Les projets confiés par des utilisateurs restent sur l'ordinateur qui lance les tests : `prive/` n'est pas publié
(`.gitignore`). `verifier-parcours.js` les teste aussi, avec leurs résultats attendus rangés dans `prive/`.

`exemple.copo` et `exemple-rotatif.copo` sont des copies figées des projets d'exemple de COPO :
modifier l'exemple de l'application ne change pas ces tests. Les autres projets sont fabriqués par
`fabrique-projets.js` (`node tests/fabrique-projets.js` après l'avoir modifié).

## Quand le G-code change volontairement

Après une modification qui doit changer le G-code (nouvelle option, correction d'un calcul) :

1. lancez les tests et lisez les différences : ce sont exactement les lignes que la modification change ;
2. si elles sont voulues, réécrivez les résultats attendus : `node tests/verifier-gcode.js --maj` et
   `node tests/verifier-parcours.js --maj` (ou seulement les projets concernés : `… arcs --maj`) ;
3. commitez les fichiers de `attendus/` avec la modification : le diff montre l'effet sur le G-code et les parcours.

## Ajouter un cas

- un post-processeur : ajoutez-le à la liste `CAS` de `verifier-gcode.js`, puis `--maj` ;
- un projet : enregistrez un `.copo` dans `projets/` (ou ajoutez-le à `fabrique-projets.js`),
  ajoutez-le à `CAS` pour le G-code, puis `node tests/verifier-gcode.js <nom> --maj` et
  `node tests/verifier-parcours.js <nom> --maj` (tous les projets de `projets/` sont vérifiés par ce dernier).
