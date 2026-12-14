# Wii Cuite — Plan de réalisation par blocs

Version du 11 décembre 2026. Statut : **proposition, en attente de validation de Maxime**. Aucun code n'a encore été créé.

Méthode (CLAUDE.md, prime sur le cahier) : j'annonce chaque bloc, je réalise **un seul bloc**, je présente les changements, les vérifications et un rendu réel (Mac + téléphone) ou une démonstration, puis je m'arrête jusqu'à ta validation explicite. Ce qui est validé n'est plus retouché hors du bloc concerné.

---

## 1. Pile technique retenue (versions stables vérifiées le 11/12/2026 sur npm)

| Rôle | Choix | Version |
|---|---|---|
| Exécution | Node.js LTS | 24 LTS ou plus récent (le moteur de build exige ≥ 22.12) |
| Langage | TypeScript | 7.0 (repli sur 6.0 si un outil coince) |
| Interface | React + React DOM | 19.3 |
| 3D | three | 0.187 |
| Rendu React 3D | @react-three/fiber | 9.8 (compatible React 19.0–19.3, three ≥ 0.156) |
| Aides 3D | @react-three/drei | 10.7 (pour fiber 9) |
| Build client | Vite + @vitejs/plugin-react | 8.4 / 6.3 |
| Serveur HTTP | Express | 5.3 |
| Temps réel | socket.io / socket.io-client | 4.8 |
| Schémas partagés | zod | 4.6 |
| Tests de règles | vitest | 5.1 |
| Tests navigateurs multi-clients | @playwright/test | 1.66 |
| QR code | qrcode | 1.5 |
| Lancement serveur en dev | tsx | 4.23 |
| Accès Internet HTTPS | Cloudflare Tunnel (`cloudflared`, tunnel rapide gratuit, sans compte) | — |

Aucune préversion. Les compatibilités croisées (fiber ↔ React ↔ three, drei ↔ fiber, plugin-react ↔ Vite, vitest ↔ Vite) ont été contrôlées dans les dépendances déclarées des paquets.

**Persistance** : instantanés JSON de salle sur disque (un fichier par salle, version + journal court d'événements). Suffisant pour une soirée, sans base de données à installer.

## 2. Structure du projet proposée

Un seul dépôt `wii-cuite`, en espaces de travail npm :

```
wii-cuite/
├── PLAN.md                 ← ce plan, tenu à jour bloc après bloc
├── README.md               ← lancement sur Mac, commandes exactes
├── .env.example            ← configuration sans secret (port, origine publique)
├── package.json            ← espaces de travail + scripts (dev, build, test, tunnel)
├── packages/
│   ├── shared/             ← domaine partagé : types, schémas zod, contrats d'événements,
│   │                         règles pures (dés, plateau, mini-jeux), aléatoire injectable
│   └── content/            ← données : carte du plateau, cartes de texte, questions,
│                             paires de mots, avatars (définitions), guide d'édition
├── server/                 ← Express + Socket.IO : salles, machine à états autoritaire,
│                             projections publiques/privées, reconnexion, persistance
├── client/                 ← une application Vite/React, deux entrées :
│   ├── src/tv/             ←   écran Mac : salon, réglages, scène 3D, Pause/Passer
│   ├── src/phone/          ←   télécommande : connexion, avatar, contrôles, main, fiches
│   └── src/common/         ←   connexion temps réel, thèmes, composants partagés
├── assets/                 ← modèles, textures, sons + LICENCES.md (inventaire)
└── tests/
    ├── rules/              ← tests unitaires des règles (vitest)
    └── e2e/                ← parcours Playwright, contextes navigateur indépendants
```

Le téléphone ne charge jamais les scènes 3D : ses pages sont un paquet séparé, léger.

## 3. Découpage en blocs

Chaque bloc produit quelque chose qui tourne réellement et améliore le projet final.

### Bloc 1 — Socle et premier trajet réel
Ce que le cahier appelle « première action » : **Mac + deux téléphones → une salle → une action synchronisée → une scène 3D**.
- Création du dépôt et de la structure ci-dessus, scripts `dev`, `build`, `test`, `tunnel`.
- Serveur : création de salle (code court), jeton d'administration Mac séparé du lien joueur, identifiant joueur stable + jeton de reconnexion, refus du 7e joueur, pas de doublon au rafraîchissement.
- Mac : écran d'accueil Wii Cuite, « Créer une partie », QR code + code de salle, liste des joueurs et de leur état « prêt », bouton Lancer (2 à 6).
- Téléphone : saisie du code si besoin, pseudo, avatar provisoire (formes simples, remplacé au bloc 6), Prêt.
- Action synchronisée : le joueur actif lance un dé sur son téléphone, le serveur fixe le résultat, le Mac l'anime dans une petite scène 3D (îlot provisoire + pions).
- Mode Internet : URL publique HTTPS via tunnel, QR pointant vers cette URL, guide port/proxy/WebSocket.
- Vérification : test Playwright avec 1 Mac + 2 téléphones en contextes séparés ; captures Mac et iPhone ; procédure de test sur ton Mac et ton téléphone en 4G.

### Bloc 2 — L'île 3D et les déplacements
- Île en vraie 3D style premier Wii Party : plage → jungle → ruines → volcan → sommet, relief, escaliers, ponts, cascades, eau, textures rétro.
- Carte dessinée (~60 déplacements), graphe de cases avec bifurcations à deux choix qui se rejoignent.
- Dé 1–6, avancée case par case, arrêt à la bifurcation, dézoom automatique, repères Chemin 1/2 avec longueur et risque estimé (modèle documenté), téléphone à deux boutons.
- Cas « intersection atteinte avec 0 restant », arrivée exacte, rebond sur le chemin réellement emprunté, caméra 100 % automatique.
- Tests : critères 5, 6, 7, 8, 43.

### Bloc 3 — Moteur de partie autoritaire
- Machine à états explicite, séparée du rendu (salon, ordre, dé, déplacement, résolution, mini-jeu, fiches, victoire).
- Actions avec identifiant unique, phase, version attendue ; mutations sérialisées par salle ; idempotence et accusés de réception.
- Projections publiques (Mac) et privées (chaque téléphone).
- Instantanés + reprise après redémarrage, reconnexion complète (téléphone réveillé, Mac rechargé).
- Tests : critères 2, 4, 39, 41, 42.

### Bloc 4 — Fiches, pauses et commande Passer
- Compteurs séparés (score, points, attributions, état validé/passé), plafond 10 par résolution, mode points seuls.
- Fiche personnelle (quantité, origine, motif, temps écoulé, Valider/Passer, pulsation rouge douce désactivable), file successive.
- Pause générale tant que des fiches sont en attente, pause manuelle distincte, gel des chronos.
- Bouton Passer contextuel (animation, question, absent, bifurcation, vote, fiche, Autoroute).
- Tests : critères 35 à 40.

### Bloc 5 — Cases du plateau et événements mystère
- Pièges (reculer, chute d'étage, retour à l'intersection) sans boucle, défis solo (réflexe, calcul, mémoire, question), hasard, attributions.
- Autoroute complète (5 cartes, Plus/Moins, égalité réussie, pénalité = position, plafond par visite).
- 5 mystères cachés sur cases ordinaires, qui se déplacent secrètement, fréquence ~1 tous les 2–3 tours : Buzzer, Dés collectifs, Question éclair, Calcul éclair, Trois Coffres.
- Tests : critères 9, 11, 26 à 29, 34.

### Bloc 6 — Les 30 avatars
- Système modulaire (corps, têtes, visages, vêtements, accessoires, points d'attache) et animations communes : attente, marche, joie, surprise, chute, défaite.
- Les 30 préréglages du catalogue (10 humains, 10 humains à tête d'animal, 10 animaux humanoïdes), style Wii d'origine.
- Miniatures légères pour le téléphone, aperçu, avatar animé « qui joue » en attente.
- Critère 45.

### Bloc 7 — Infrastructure des mini-jeux + Quiz + J'ai déjà / Je n'ai jamais
- Interface de module (initialisation, action, transition, projections, fin), roulette de sélection avec poids de récence, équipes Quiz/Pyramide.
- Quiz (4 boutons colorés + lettres, score vitesse, moyenne d'équipe) et J'ai déjà / Je n'ai jamais.
- Premiers lots de contenu pour les tester.
- Tests : critères 10, 12, 23, 24, 25.

### Bloc 8 — Jeux de cartes : le 99, la Pyramide, le Carré
- Mains privées toujours visibles, bot du 99, Pyramide individuelle et en équipes, Carré avec mémorisation et bluff.
- Tests : critères 13 à 18, 21, 22.

### Bloc 9 — Tribunal du mauvais goût et L'Imposteur
- Bots de réponses, juges humains en rotation, anonymat ; Imposteur à mots proches, votes, égalités.
- Tests : critères 19, 20.

### Bloc 10 — PMU et Roulette de casino
- Course à 7 étapes, obstacles, paris sur deux cartes ; roulette européenne, tapis, mises 1–3, retours mise comprise.
- Tests : critères 30 à 33.

### Bloc 11 — Univers, accessoires, sons et transitions
- Un décor 3D distinct par mini-jeu (Égypte, bar-PMU, centrale, saloon, tribunal, villa, université, casino, train, route), accessoires automatiques des avatars, habillages téléphone, bruitages et ambiances, préchargement, gags textuels animés.

### Bloc 12 — Banques de contenu complètes
- Volumes visés : 100 phrases + 500 réponses, 250 affirmations, 250 questions sourcées, 150 paires de mots, générateurs de calcul et de défis. Relecture, schémas, guide d'ajout. Volume réel annoncé honnêtement.

### Bloc 13 — Réglages, accessibilité et performances
- Réglages principaux et avancés sur le Mac, validation des combinaisons impossibles, son, réduction des animations, zones sûres iPhone, niveau de détail 3D, mesure des images/s.

### Bloc 14 — Recette d'une partie complète
- Parcours Playwright complet 2 et 6 joueurs, recette sur vrais appareils et réseaux distincts, README final, inventaire des licences, captures réelles, liste honnête des limites.

## 4. Points à savoir dès maintenant

- **Rendu réel Mac + téléphone** : je travaille dans un conteneur distant. Je peux lancer le jeu, piloter des navigateurs automatisés (format Mac et format iPhone) et te montrer leurs captures. Le test sur ton vrai Mac et ton vrai téléphone en 4G, c'est toi qui le fais avec la procédure que je fournis à chaque bloc, ou je le fais via une session sur ton Mac si tu la connectes.
- **Emplacement du code** : par défaut dans le dossier du projet (`wii-cuite/`). Un dépôt GitHub privé est recommandé pour l'historique, mais pas obligatoire.
- **Contenu adulte** : écrit en original, dans le cadre de la section 6 du cahier (pas de pornographie, rien sur les mineurs, pas de chute visant un groupe protégé).

---

## Avancement

| Bloc | État | Date |
|---|---|---|
| 1. Connexion Mac + téléphones, action commune | **Validé par Maxime** | 11/12/2026 |
| 2. L’île 3D et les déplacements | **Validé par Maxime** | 11/12/2026 |
| 3. Moteur commun : pause, Passer, fiches, reconnexion, sauvegarde | **Validé par Maxime** | 11/12/2026 |
| 4. Cases du plateau : pièges, défis solo, hasard, attributions | **Fusionné** (Maxime a demandé d'enchaîner les blocs sans validation intermédiaire) | 12/12/2026 |
| 5. Autoroute et cinq événements mystère | **Fusionné** | 12/12/2026 |
| 6. Les 30 avatars 3D et leurs animations | **Fusionné** | 12/12/2026 |
| 7. Les neuf mini-jeux et leurs contenus | **Fusionné** | 12/12/2026 |
| 8. Réglages avant partie, accessibilité, performances, documentation | **Fusionné** | 12/12/2026 |

### Bloc 1 — ce qui est en place
- Salle avec code de 4 lettres (sans I ni O), QR code, saisie manuelle du code, 2 à 6 joueurs, 7ᵉ refusé, nouveaux venus refusés après le lancement.
- Identité séparée : identifiant public du joueur, jeton secret de reconnexion (stocké sur le téléphone), identifiant réseau temporaire. Le jeton d'administration du Mac est distinct du QR code.
- Reconnexion sans doublon (rafraîchissement, mise en veille, coupure réseau), Mac rechargé qui retrouve sa salle sans rejouer les dés.
- Pseudo validé (2 à 16 caractères, jamais interprété comme HTML), avatar unique par salle parmi les 30 du catalogue (vignettes provisoires).
- Action commune : tirage de l'ordre de passage au dé depuis les téléphones, égalités départagées par relance des seuls ex æquo, valeur fixée une seule fois par le serveur (double appui sans effet), mise en scène 3D sur le Mac.
- Mode local (Wi-Fi) et mode Internet (`npm run internet`, tunnel HTTPS Cloudflare).

### Écarts assumés par rapport au plan ci-dessus
- Arborescence : `shared/` à la racine au lieu de `packages/shared/` ; `packages/content/` sera créé quand les données arriveront (bloc 2).
- TypeScript 5.9 (stable, compatible avec tout l'outillage) au lieu de 7.0.
- Persistance sur disque : prévue au bloc 3 (moteur commun). Au bloc 1, les salles vivent en mémoire du serveur.

### Limites connues du bloc 1
- Les avatars sont des vignettes et des figurines provisoires (bloc 4 pour les 30 personnages définitifs).
- Pas encore de Pause / Passer ni de réglages avant partie (blocs 2 et 3).
- Le test « Mac et téléphone sur deux réseaux différents » doit être fait sur du vrai matériel (procédure dans le README).

### Bloc 2 — ce qui est en place
- Ordre des blocs 2 et 3 inversé à la demande de Maxime : l'île passe avant le moteur commun (persistance, Pause/Passer restent au bloc 3/4).
- Carte dessinée `shared/src/board/map.ts` : 104 cases, 65 déplacements au plus court, plage → jungle → ruines → volcan → sommet en terrasses, 4 escaliers, un ponton sur le lagon, un pont de corde au-dessus d'un ravin avec cascade, 4 bifurcations à deux choix qui se rejoignent (Chemin 1 prudent et plus long, Chemin 2 risqué et plus court, plus de cases personnelles).
- Règles pures `shared/src/board/rules.ts` : avance case par case, arrêt devant une bifurcation avec des déplacements restants, bifurcation atteinte pile = choix au tour suivant après le dé, arrivée exacte, rebond sur l'historique réel du pion.
- Risque estimé documenté (`docs/risque.md`) : probabilité de s'arrêter sur une case pénalisante jusqu'à la réunion, avec le dé déjà connu, niveaux faible / moyen / fort.
- Machine à états du plateau `shared/src/board/game.ts` (intro, dé, déplacement, bifurcation, case, victoire) : le serveur fixe les échéances d'animation, le Mac se recale sur l'heure serveur après un rechargement.
- Mac : scène 3D complète (terrasses texturées, mer animée, cascades, palmiers, ruines, cratère fumant, drapeau au sommet), dé géant, pions qui sautent de case en case, caméra 100 % automatique (survol, suivi, dézoom sur les deux chemins, tour d'honneur), panneaux tour / classement / bifurcation / case / victoire.
- Téléphone : dé, exactement deux boutons Chemin 1 / Chemin 2 puis choix validé, attente avec l'avatar de qui joue, position personnelle.

### Limites connues du bloc 2
- Les cases n'ont pas encore d'effet (annonce seulement) : pièges, défis, hasard, attributions, Autoroute au bloc 5, mini-jeux au bloc 7.
- Si le téléphone du joueur actif est hors ligne, la partie l'attend : la commande Passer arrive au bloc 4.
- Partie en mémoire du serveur : un redémarrage du serveur la perd (persistance au bloc 3).
- Pions = figurines provisoires du bloc 1 (avatars définitifs au bloc 6).

### Bloc 3 — ce qui est en place
- Regroupe le moteur commun prévu aux blocs 2 et 4 du découpage initial : pause, Passer, fiches, reconnexion complète, sauvegarde.
- Points et fiches séparés (`shared/src/engine/ledger.ts`) : points de jeu jamais plafonnés, une fiche par attribution, plafond par personne et par résolution (10 au maximum, réductible), mode points seuls. Point d'entrée unique `room.award(résolution, attributions)` pour les cases, mini-jeux et événements à venir.
- Pause générale tant qu'une fiche attend, pause manuelle distincte ; le temps de jeu est figé puis décalé à la reprise (chaque animation garde son temps restant).
- Passer côté serveur : il vise l'étape affichée sur le Mac (identifiant d'étape), refuse une étape déjà passée, et se réarme après 0,7 s côté Mac.
- Fiche personnelle sur le téléphone (panneau prioritaire, fond pulsé désactivable, temps écoulé), bandeau de pause, projection privée envoyée au seul destinataire.
- Sauvegarde : un instantané JSON par salle (`.data/rooms/`), écrit à chaque changement, avec la mémoire des actions déjà jouées et un journal technique de 150 lignes ; rechargé au démarrage, le temps d'arrêt compte comme une pause.
- Réglage avant partie sur le Mac : gorgées facultatives (plafond 1 à 10) ou points seuls.

### Limites connues du bloc 3
- Aucune case ni aucun mini-jeu ne crée encore de fiche : bouton « Démo fiches » avec `WII_DEMO=1` pour essayer.
- Les points apparaissent dans le classement du Mac mais ne servent encore à rien (ils serviront aux mini-jeux et aux bilans).
- En mode Internet, un redémarrage relance un tunnel avec une nouvelle adresse : le Mac retrouve sa partie, les téléphones doivent rouvrir le nouveau lien (leur identité est conservée sur le téléphone).

### Bloc 4 — ce qui est en place
- Effets des cases dans `shared/src/board/effects.ts` (règles pures, aléatoire injecté par le serveur), nouvelle étape `effect` de la machine à états du plateau.
- **Pièges** (8 cases, une définition par case) : reculer de 2 ou 3, chute jusqu'à l'étage inférieur, retour à la bifurcation. Le recul se fait sur l'historique réel du pion (l'arrivée exacte reste déterministe). La case d'arrivée d'un piège n'est jamais résolue : un seul effet de case par tour, aucune boucle (critère 9).
- **Défis solo** joués sur le téléphone, suivis par tout le salon sur le Mac : réflexe (feu rouge puis vert à une heure fixée par le serveur, temps mesuré sur le téléphone, faux départ = raté), calcul mental (4 réponses proches), mémoire (5 couleurs à refaire), question (premier lot de 24 questions). Réussite = rien ; échec ou temps écoulé = 2 ; l'échec ne fait pas reculer. Les réponses attendues ne sont jamais publiées.
- **Hasard** : dé du destin (1–2 prendre 2, 3–4 rien, 5–6 distribuer 2), deux enveloppes, petite roulette à 6 cases.
- **Attribution** : 10 cartes humoristiques (prendre ou distribuer).
- Distribuer = choix du destinataire par son avatar sur le téléphone (direct à 2 joueurs). Les fiches passent par `room.award` (plafond, mode points seuls, pause générale).
- Passer : défi passé sans attribution, tirage fait pour l'absent, distribution annulée, animations écourtées.
- `WII_DEMO=1` : menu « Démo case » sur le Mac pour essayer chaque effet sans attendre le dé.

### Limites connues du bloc 4
- Le réflexe est jugé sur le temps mesuré par le téléphone (juste pour la latence réseau, mais on fait confiance au téléphone).
- Défis « question » : 24 questions dédiées (le quiz a sa propre banque de 253 questions).

### Bloc 5 — ce qui est en place
- **Autoroute** (case personnelle) : 5 cartes face cachée, « plus » ou « moins » à chaque étape, l'As le plus haut, valeur égale = réussite ; échec = on reçoit l'étape atteinte, réussite complète = on distribue.
- **Mystères** cachés dans des cases ordinaires sans marqueur, déplacés après chaque déclenchement (`shared/src/board/mysteries.ts`) : Buzzer, Dés collectifs, Question éclair, Calcul éclair, Trois Coffres. Tous les humains jouent sur leur téléphone ; les derniers événements joués sortent moins souvent.

### Bloc 6 — ce qui est en place
- 30 personnages 3D construits en code (`client/src/common/avatar3d/`) : silhouettes, têtes, coiffures, accessoires et tics d'attente propres à chacun ; animations attente, marche, joie, surprise, chute, défaite.
- Pions 3D sur l'île (marche pendant les déplacements, joie à l'arrivée, chute sur un piège), ordre de passage en 3D, vignettes PNG générées par `scripts/thumbs.mjs` pour les téléphones (aucune 3D sur téléphone).
- Galerie `/studio` pour vérifier chaque personnage et chaque animation.

### Bloc 7 — ce qui est en place
- Moteur des mini-jeux (`shared/src/games/framework.ts`, `session.ts`) : roulette de sélection pondérée par la récence, introduction (courte si le jeu a déjà été vu), tirage 50/50 du mode équipes pour Quiz et Pyramide, distributions par avatar, bots jamais destinataires de fiches, Passer et pause génériques (toutes les échéances d'un jeu sont décalées à la reprise).
- Les neuf jeux, chacun en module pur avec ses tests : Le 99, La Pyramide, Le Carré, Tribunal du mauvais goût, J'ai déjà / Je n'ai jamais, Quiz, PMU, Roulette, L'Imposteur. Écrans Mac dans neuf décors 3D (course de chevaux 3D pour le PMU) et télécommandes téléphone dédiées.
- Contenus originaux : 253 questions de quiz sourcées, 251 affirmations, 185 paires de mots, 105 phrases et 514 réponses pour le Tribunal ([guide et licences](docs/CONTENU.md)).
- Test de bout en bout `e2e/block7.spec.ts` : chaque jeu lancé par « Démo case », joué depuis 3 téléphones, captures dans `docs/captures/bloc7/`, fin par Passer, aucune erreur JavaScript.

### Bloc 8 — ce qui est en place
- Réglages avant partie sur le Mac (bouton ⚙️ du salon) : jeux activés, rangées de la Pyramide et taille du Carré avec aperçu et nombre de cartes, fréquence des mystères, mode équipes, gorgées ou points seuls ; réglages avancés (99, manches, affirmations, mémorisation). Bornés par le serveur ; la partie refuse de démarrer si aucun jeu activé n'est jouable.
- Préférences du Mac : volume des bruitages (synthétisés, aucun fichier), animations réduites (suit aussi la préférence du système), contraste renforcé.
- Documentation : README mis à jour, `docs/CONTENU.md` (cadre éditorial, ajout de contenus, inventaire des ressources et licences).

### Limites connues (blocs 5 à 8)
- Les mini-jeux et la 3D ont été vérifiés dans un Chrome émulé sans carte graphique (rendu logiciel, quelques images par seconde) : la fluidité réelle et le son doivent être vérifiés sur le Mac.
- Longueur du parcours, niveaux et catégories de contenus ne sont pas réglables (carte unique de 104 cases ; le quiz tire dans toutes les catégories).
- Les durées d'action sont fixes par jeu (seule la mémorisation du Carré est réglable).
- Tribunal : les bots choisissent leurs réponses au hasard (pas d'étiquettes de ton).
- Le 99 : un humain absent joue automatiquement le coup le plus prudent quand son temps est écoulé.
- Les textes adultes ont été relus une fois ; une relecture humaine avant une soirée est conseillée.

### Retouche — bots du salon
- Sur le Mac, une place libre propose « 🤖 Ajouter un bot » (2 au plus, retrait par ✕). Les bots sont toujours prêts et ne comptent pas parmi les 2 humains minimum.
- Ils jouent toute la partie : dé d'ordre, dé, bifurcations, défis, hasard, Autoroute, mystères et mini-jeux (Quiz, J'ai déjà, PMU, Roulette, Pyramide, Carré ; Tribunal et 99 les font jouer comme leurs propres bots). L'Imposteur reste réservé aux humains (3 minimum).
- On ne distribue jamais à un bot ; un bot qui distribue choisit un humain au hasard. Ses fiches sont validées d'office (ses points comptent au classement).
- Sans bots ajoutés, rien ne change : le Tribunal et le 99 ajoutent toujours leurs bots quand il manque des joueurs.
- Décisions dans `shared/src/bots.ts`, exécution par le serveur (`Room`, même chemin qu'un téléphone) ; tests `server/test/bots.test.ts` et `e2e/bots.spec.ts` (captures `docs/captures/bots/`).
