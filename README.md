# 🍹 Wii Cuite

Jeu de plateau d'apéro pour 2 à 15 joueurs. Un **ordinateur** (PC ou Mac) sert d'écran commun, comme une télé, chaque **téléphone** sert de télécommande, sans application à installer ni compte à créer.

> État : **jeu complet** — île 3D, cases et mystères, 30 avatars 3D, neuf mini-jeux avec leurs contenus, réglages avant partie. Voir [PLAN.md](PLAN.md) pour le découpage, l'avancement et les limites connues.

## ▶️ Jouer

### **[Ouvrir le jeu : maxprades.github.io/wii-cuite](https://maxprades.github.io/wii-cuite/)**

1. Ouvre ce lien sur n'importe quel ordinateur, PC ou Mac (Chrome, Edge, Safari ou Firefox à jour) et clique **Créer une partie**.
2. Chacun scanne le QR code avec son téléphone. 4G, 5G, Wi-Fi : peu importe, chacun sur son réseau.

Rien à installer, aucune commande. Garde l'onglet de l'ordinateur ouvert et visible pendant la partie : c'est lui qui la fait tourner. S'il est rechargé ou fermé par erreur, rouvre le lien dans le même navigateur : la partie reprend où elle en était, et les téléphones reviennent seuls.

### Comment ça marche

- La page est un simple site GitHub Pages, republié à chaque changement de `main` (`.github/workflows/pages.yml`).
- Les règles, les dés et la sauvegarde tournent **dans la page du Mac** (`client/src/net/host.ts`, sauvegarde dans le navigateur).
- Les téléphones parlent au Mac par deux relais Internet publics et gratuits, utilisés en même temps (`client/.env.web`) : si l'un tombe, l'autre suffit. Les messages sont compressés et chiffrés avec une clé tirée du code de la salle.
- Ces relais sont offerts sans garantie. S'ils venaient à fermer, il suffit d'en mettre d'autres dans `client/.env.web`.
- `https://maxprades.github.io/wii-cuite/?demo` ajoute les boutons « Démo fiches » et « Démo case… » pour essayer une case ou un mini-jeu précis.

## Comment on joue (bloc 1)

1. Le Mac crée la salle et affiche le QR code et un code de 4 lettres.
2. Chaque téléphone scanne le QR code (ou va sur `…/wii-cuite/rejoindre` et tape le code), choisit un pseudo et un avatar, puis touche **Je suis prêt**.
3. Le Mac lance la partie dès que 2 à 15 joueurs sont prêts.
4. Chacun lance son dé sur son téléphone ; le Mac montre les dés en 3D. Les ex æquo relancent entre eux jusqu'à établir l'ordre de passage.

Un téléphone rafraîchi ou mis en veille retrouve sa place automatiquement. Un Mac rechargé retrouve sa salle.

## Sur l'île (bloc 2)

5. Après l'ordre de passage, le Mac survole l'île (plage → jungle → ruines → volcan → sommet).
6. Le joueur dont c'est le tour lance le dé sur son téléphone ; le pion avance case par case sur le Mac, caméra automatique.
7. À une bifurcation, le pion s'arrête, la caméra montre les deux chemins jusqu'à leur réunion, le Mac affiche longueur et risque estimé ([modèle](docs/risque.md)), le téléphone n'affiche que **Chemin 1 / Chemin 2**.
8. Arriver pile sur une bifurcation : on choisit au tour suivant, après avoir lancé le dé.
9. Le premier qui atteint le sommet **pile** gagne ; un dé trop fort fait reculer du surplus sur le chemin réellement emprunté.


## Pause, Passer et fiches (bloc 3)

- **Pause / Reprendre** (en bas à gauche du Mac) fige tout : pions, dé, annonces. Les téléphones affichent un bandeau « Pause ». Reprendre relance chaque animation avec son temps restant.
- **Passer** traite uniquement l'étape qui bloque, écrite sous le bouton : fiche la plus ancienne, dé d'un joueur absent (tiré pour lui), choix de chemin bloqué (Chemin 1, le plus prudent), animation ou annonce écourtée, affichage de l'ordre ou survol de l'île. Un double clic ne passe jamais deux étapes.
- **Fiches personnelles** : chaque attribution arrive sur le téléphone concerné (quantité, origine, motif, temps écoulé, **Valider** / **Passer**, fond rouge qui pulse doucement, désactivable). Une fiche à la fois ; la partie fait une pause générale jusqu'à ce que toutes les fiches du lot soient traitées. Valider et Passer ont exactement le même effet sur la partie.
- **Réglage avant partie** (salon du Mac) : *Gorgées facultatives* avec un plafond de 1 à 10 par personne et par résolution, ou *Points seuls* (aucune fiche). Les points de jeu restent toujours comptés en entier (un gain de 108 reste 108 points, la fiche est plafonnée à 10).
- **Sauvegarde** : la partie est enregistrée dans le navigateur du Mac à chaque changement. Si la page est fermée ou rechargée, elle reprend où elle en était (le temps d'arrêt compte comme une pause). Une salle inactive expire (2 h au salon, 12 h en partie).

Pour essayer une case ou un mini-jeu précis sans attendre le dé, ajoute `?demo` à la fin de l'adresse : le Mac affiche **Démo fiches** et un menu **Démo case…** (piège, défis, hasard, Autoroute, chaque mystère, chaque mini-jeu, en solo ou en équipes).

## Les cases, les mystères et les mini-jeux

- **Cases** : pièges (reculer, chuter d'un étage, retour à la bifurcation), défis solo sur le téléphone (réflexe, calcul, mémoire, question), hasard (dé du destin, deux enveloppes, petite roulette), cartes d'attribution, **Autoroute** (plus ou moins sur 5 cartes).
- **Mystères** cachés dans des cases ordinaires, qui changent de place après chaque déclenchement : Buzzer, Dés collectifs, Question éclair, Calcul éclair, Trois Coffres. Tout le monde joue.
- **Case Mini-jeu** : une roulette tire l'un des neuf jeux (ceux joués récemment sortent moins souvent), présentation des règles sur le Mac et les téléphones, puis le jeu dans son propre décor 3D :

| Jeu | En bref | Joueurs |
|---|---|---|
| Le 99 | poser des cartes sans dépasser 99 ; dizaine pile = distribuer ; un bot complète à 2 | 2–6 |
| La Pyramide | choisir une carte cachée, annoncer rouge/noir, cumul transmis ; solo ou équipes | 2–6 |
| Le Carré | mémoriser 4 cartes, annoncer (ou bluffer) une valeur, « Je te crois » / « Menteur ! » | 2–6 |
| Tribunal du mauvais goût | phrases à trous, réponses absurdes, un juge humain ; bots jusqu'à 4 participants | 2–6 |
| J'ai déjà / Je n'ai jamais | choix secret, révélation, roulette Déjà/Jamais | 2–6 |
| Quiz | 10 questions, 4 couleurs, points de rapidité ; solo ou équipes | 2–6 |
| PMU | un cheval + deux cartes d'obstacle, course 3D sur le Mac | 2–6 |
| Roulette | roue européenne, 1 à 3 jetons par lancer, tapis complet | 2–6 |
| L'Imposteur | mots proches, indices à voix haute, vote secret | 3–6 |

Les règles détaillées sont dans le cahier des charges et en tête de chaque fichier `shared/src/games/*.ts`. Le guide pour ajouter des textes est dans [docs/CONTENU.md](docs/CONTENU.md).

## Réglages avant partie

Bouton **⚙️ Réglages** dans le salon du Mac :
- jeux activés (la partie refuse de démarrer si aucun n'est jouable avec ce nombre de joueurs), rangées de la Pyramide (3 à 9, aperçu et nombre de cartes), taille du Carré (3 × 3 à 5 × 5, nombre de cartes vérifié), fréquence des mystères (rares, normaux ≈ tous les 2–3 tours de joueur, fréquents), mode équipes au Quiz et à la Pyramide, gorgées facultatives ou points seuls ;
- propres à ce Mac : volume des bruitages, animations réduites, contraste renforcé ;
- avancés : cartes du 99 (2 ou 3) et jokers, nombre de questions, d'affirmations, de manches de l'Imposteur, de courses du PMU et de lancers de Roulette, durée de mémorisation du Carré.

Pendant la partie, le Mac ne montre que Pause/Reprendre et Passer ; les réglages reviennent pour une nouvelle partie.

## À plus de 6 joueurs (jusqu'à 15)

Quelques règles s'adaptent toutes seules pour garder du rythme (à 6 joueurs ou moins, rien ne change) :
- **Carré** : deux paquets de cartes si besoin ; seules les 3 premières annonces comptent à chaque carte ;
- **99** : deux paquets de cartes ;
- **Pyramide** : agrandie si elle a moins de cartes que de joueurs ;
- **Tribunal** : 6 audiences, juges tirés au sort ;
- **Imposteur** : 15 s par indice, 2 manches au plus de 7 à 10 joueurs, 1 seule à partir de 11.

## Développement

Le serveur Node (Socket.IO) ne sert plus qu'au développement et aux tests ; il partage les mêmes règles que la page en ligne (`server/src/hub.ts`, `server/src/room.ts`).

```bash
npm install
npm run dev        # serveur (rechargement auto) + client Vite sur http://localhost:5173
npm test           # tests de règles et test Socket.IO Mac + 15 téléphones
npm run typecheck  # vérification TypeScript
npm run build:web && npm run e2e:web   # la vraie page en ligne, avec un relais local
npm run e2e        # navigateurs indépendants : connexion à 6, partie complète sur l'île, moteur commun, cases, mystères, neuf mini-jeux
```

Variables réservées aux tests : `WII_SEED=7` (dés reproductibles) et `WII_SPEED=2.5` (animations du plateau accélérées). Ne pas les utiliser pour jouer. `WII_DEMO=1` affiche les boutons « Démo fiches » et « Démo case ». `WII_DATA_DIR` change le dossier des sauvegardes (par défaut `.data/rooms`).

`npm run e2e` utilise Chromium de Playwright (`npx playwright install chromium`) ou un Chrome existant via `CHROME_PATH=/chemin/vers/chrome`. Les captures sont écrites dans `docs/captures/`.

### Organisation

```
shared/   règles pures, catalogue des 30 avatars, schémas zod et contrats d'échange
          board/ : carte de l'île (graphe de cases), déplacements, risque, machine à états du plateau
          engine/ : points, fiches d'attribution et plafond
          games/ : moteur des mini-jeux (session, sélection, distributions) et les neuf jeux
          content/ : banques de textes (quiz, affirmations, paires, Tribunal, cartes)
server/   salles, autorité des règles, aléatoire, reconnexion, pause / Passer (hub.ts, room.ts :
          utilisés aussi dans la page du Mac) ; Express + Socket.IO pour le développement
client/   src/net : le Mac hôte, les téléphones et les relais Internet
          Vite + React : écran Mac (src/tv, scène 3D React Three Fiber) et téléphone (src/phone, sans 3D)
          src/common/avatar3d : les 30 personnages 3D ; src/tv/games : décors et écrans Mac des mini-jeux
          /studio : galerie des avatars et de leurs animations (outil de développement)
e2e/      parcours Playwright multi-navigateurs
```

## Recette sur du vrai matériel (à faire par un humain)

1. Sur le Mac, ouvrir le lien du jeu, puis **Créer une partie**.
2. Téléphone 1 en **4G/5G (Wi-Fi coupé)** : scanner le QR code, choisir pseudo et avatar, **Je suis prêt**.
3. Téléphone 2 en Wi-Fi : ouvrir l'adresse affichée + `/rejoindre`, taper le code, rejoindre, **Je suis prêt**.
4. Verrouiller le téléphone 1 pendant 30 s, le réveiller : il doit retrouver son écran sans créer de doublon sur le Mac.
5. Lancer la partie sur le Mac, lancer les dés sur les deux téléphones, vérifier l'ordre affiché.
6. Sur l'île : jouer quelques tours, vérifier que le pion avance du bon nombre de cases et que la caméra suit seule.
7. À une bifurcation : le téléphone n'affiche que deux boutons, le Mac les longueurs et risques ; verrouiller puis réveiller le téléphone à ce moment : les deux boutons reviennent.
8. Recharger le Mac (Cmd+R) pendant un déplacement : la partie reprend au même endroit, sans relancer le dé.
9. Bloc 3, avec `?demo` à la fin de l'adresse : sur l'île, **Pause** sur le Mac, essayer de lancer le dé (refusé), **Reprendre**.
10. **Démo fiches** : chaque téléphone affiche sa fiche ; verrouiller un téléphone puis le réveiller : sa fiche est toujours là. Valider sur l'un, Passer sur l'autre, et utiliser **Passer** du Mac pour le troisième.
11. Pendant une partie, fermer l'onglet du Mac puis rouvrir le lien : le Mac et les téléphones reviennent seuls dans la partie.

## Vérifications faites (bloc 1)

| Vérification | Comment | Résultat |
|---|---|---|
| Règles de l'ordre au dé, salle, 7ᵉ refusé, idempotence | `npm test` (vitest) | 14/14 |
| Mac + 6 téléphones par Socket.IO, reconnexion, usurpation refusée | `npm test` | OK |
| Mac + 6 téléphones dans 7 navigateurs indépendants, saisie manuelle et QR, rafraîchissement, Mac rechargé, ordre complet, retardataire refusé | `npm run e2e` | OK |
| Partie à 2 joueurs | `npm run e2e` | OK |
| Mac et téléphone sur deux réseaux réels | procédure ci-dessus | à faire sur matériel |

## Vérifications faites (bloc 2)

| Vérification | Comment | Résultat |
|---|---|---|
| Carte : départ, sommet, 4 bifurcations à 2 choix qui se rejoignent, cases espacées sans chevauchement | `npm test` | OK |
| Critère 5 : dé de 5, bifurcation après 2, 3 cases après le choix | `npm test` | OK |
| Critère 6 : bifurcation atteinte avec 0 restant, choix après le dé suivant | `npm test` | OK |
| Critère 8 : arrivée exacte, rebond sur le chemin emprunté | `npm test` | OK |
| Risque estimé : borné, niveau cohérent, plus fort sur le chemin risqué, dé connu pris en compte | `npm test` | OK |
| Dé fixé une seule fois (double appui, autre identifiant), choix tardif ou répété sans effet | `npm test` | OK |
| Partie complète Mac + 2 téléphones jusqu'à la victoire, 2 boutons exactement aux bifurcations (critère 7), Mac et téléphone rechargés en pleine partie, aucune erreur JavaScript | `npm run e2e` | OK |
| Caméra 100 % automatique (critère 43) | aucune commande de caméra dans le code, vérifié sur les captures | OK |
| Sur vrai Mac + vrai téléphone en 4G | procédure ci-dessus | à faire sur matériel |

## Vérifications faites (bloc 3)

| Vérification | Comment | Résultat |
|---|---|---|
| Fiches : une par attribution, plafond 10 par personne et par résolution (même sur plusieurs essais), plafond réductible, points jamais plafonnés (critères 29, 33) | `npm test` | OK |
| Mode points seuls : aucune fiche, aucune pause | `npm test` | OK |
| Plusieurs personnes et plusieurs fiches : la partie attend tout le monde, une fiche à la fois (critères 35, 36) | `npm test` + `npm run e2e` | OK |
| Valider et Passer ont le même effet, double appui sans double règlement (critères 37, 39) | `npm test` + `npm run e2e` | OK |
| Pause manuelle distincte : elle reste après les fiches, Reprendre ne valide aucune fiche (critère 38) | `npm test` + `npm run e2e` | OK |
| Gel des animations pendant une pause, reprise avec le temps restant | `npm test` | OK |
| Passer : fiche courante, dé d'un absent, chemin prudent, animation, étape déjà passée refusée (critère 40) | `npm test` + `npm run e2e` | OK |
| Téléphone rechargé : il retrouve sa fiche restante (critère 41) | `npm test` + `npm run e2e` | OK |
| Arrêt puis relance du serveur en pleine partie : Mac et téléphones reviennent seuls, rien n'est rejoué (critère 42) | `npm test` + `npm run e2e` | OK |
| Parcours blocs 1 et 2 toujours verts | `npm run e2e` | OK |
| Sur vrai Mac + vrais téléphones | procédure ci-dessus (étapes 9 à 11) | à faire sur matériel |

Captures : [docs/captures](docs/captures) (bloc 1), [docs/captures/bloc2](docs/captures/bloc2) et [docs/captures/bloc3](docs/captures/bloc3).
