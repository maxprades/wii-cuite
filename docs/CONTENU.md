# Guide des contenus et inventaire des ressources

Ce document décrit les banques de textes de Wii Cuite, le cadre éditorial à respecter pour en ajouter, et l'inventaire des ressources et licences (section 13 du cahier des charges).

## 1. Cadre éditorial

- Humour adulte, décalé, parfois gênant : oui. Contenu pornographique, mineurs, haine, harcèlement d'une personne réelle identifiable, incitation à la violence ou à la consommation d'alcool : non.
- Les « gorgées » restent facultatives partout : le mode **points seuls** existe, toute fiche peut être passée sans conséquence et une boisson sans alcool convient toujours. Aucun texte ne doit obliger à boire ni faire honte de ne pas boire.
- Pas de marque, de personnage ou de ressource de Nintendo ou d'un autre jeu : tout est original (nom « Wii Cuite » conservé à la demande de Maxime).
- Quiz : pas de politique ni d'actualité qui se périme ; faits stables, formulation française claire, une seule bonne réponse indiscutable, trois leurres plausibles.
- Écrire au présent, en français courant, avec les espaces insécables avant `: ; ! ?` et les guillemets « ».

## 2. Les banques

Toutes les banques sont des fichiers TypeScript dans `shared/src/content/banks/`. Chaque entrée a un identifiant stable : il sert à éviter les répétitions pendant une soirée (le serveur retient ce qui a déjà été vu, banque par banque).

| Banque | Fichier | Volume | Minimum demandé | Identifiants |
|---|---|---:|---:|---|
| Quiz de culture générale | `quizA.ts` (histoire, géographie), `quizB.ts` (sciences, arts), `quizC.ts` (sport, culture pop, vie courante) | 253 | 250 | lisibles, ex. `h-bastille` |
| Questions maison, toujours tirées pendant le premier Quiz | `quizFun.ts` (`QUIZ_HOUSE`) | 2 | — | `maison-…` |
| J'ai déjà / Je n'ai jamais | `jamais.ts` | 251 | 250 | `j001`… (ordre du fichier) |
| J’ai déjà, phrase maison, toujours tirée dans la première manche | `jamais.ts` (`JAMAIS_HOUSE`) | 1 | — | dernière de `HARD` |
| Imposteur (paires de mots proches) | `imposteur.ts` | 185 | 150 | `w001`… |
| Tribunal du mauvais goût : phrases à compléter | `tribunalPrompts.ts` | 105 | 100 | `tq001`… |
| Tribunal : réponses | `tribunalAnswers.ts` | 514 | 500 | `ta001`… |
| Défis solo (question), cartes d'attribution | `../questions.ts`, `../cards.ts` | — | — | — |

Répartition du quiz : histoire 42, géographie 45, sciences 42, arts 35, sport 26, culture pop 36, vie courante 27 ; niveaux ★ 105, ★★ 122, ★★★ 26.

Les tests `shared/test/games.test.ts` et `shared/test/quiz.test.ts` vérifient à chaque lancement : volumes minimums, absence de doublons, un blanc `____` dans chaque phrase du Tribunal, quatre réponses distinctes, une explication et une source en `https://` pour chaque question.

## 3. Ajouter ou modifier des contenus

**Quiz** — ajouter une ligne `e(id, catégorie, niveau, question, bonne réponse, [3 leurres], explication, source)`. La source est soit un titre d'article de Wikipédia en français (ex. `'Prise_de_la_Bastille'`), soit une URL complète. Vérifier le fait sur la source avant d'ajouter.

**J'ai déjà / Imposteur / Tribunal** — ajouter le texte à la fin du tableau `RAW` (ou `PROMPTS_RAW`, `ANSWERS_RAW`). Ne pas réordonner ni supprimer au milieu : les identifiants sont tirés de la position ; pour retirer un texte, le remplacer par un autre.

- Tribunal, phrases : exactement un blanc `____` ; éviter « de ____ » ou « à ____ » (contractions du/au impossibles à accorder) ; la réponse doit pouvoir être un groupe nominal (« une fontaine de chocolat contaminée »).
- Tribunal, réponses : groupe nominal court, sans majuscule initiale ni point final.
- Imposteur : deux mots proches mais distincts, qu'on peut décrire par un indice court (« Roi / Empereur »).

Puis lancer `npm test`.

## 4. Inventaire des ressources et licences

### Créations originales du projet

| Ressource | Où | Origine |
|---|---|---|
| Code du jeu (serveur, règles, interfaces) | tout le dépôt | écrit pour Wii Cuite |
| Île 3D, décors des 9 univers, chevaux du PMU | `client/src/tv/board/`, `client/src/tv/games/` | formes géométriques simples construites en code (three.js), aucune maquette importée |
| 30 avatars 3D et leurs vignettes | `client/src/common/avatar3d/`, `client/public/avatars/*.png` | construits en code ; les PNG sont des captures générées par `scripts/thumbs.mjs` |
| Textures (sable, eau, bois, velours…) | `client/src/tv/textures.ts`, `boardTextures.ts` | dessinées au canvas à l'exécution |
| Bruitages | `client/src/common/sound.ts` | synthétisés à la volée (Web Audio), aucun fichier son |
| Textes : quiz, affirmations, paires, phrases et réponses du Tribunal, cartes et défis | `shared/src/content/` | rédigés pour Wii Cuite ; les faits du quiz sont vérifiables via la source citée (les faits ne sont pas protégés ; les formulations sont originales) |

### Bibliothèques (dépendances npm, non modifiées)

| Bibliothèque | Usage | Licence |
|---|---|---|
| React, React DOM | interfaces | MIT |
| three.js | rendu 3D | MIT |
| @react-three/fiber, @react-three/drei | 3D dans React | MIT |
| Vite, @vitejs/plugin-react | compilation | MIT |
| Express | serveur web | MIT |
| Socket.IO (serveur et client) | temps réel | MIT |
| zod | validation des messages | MIT |
| qrcode | QR code du salon | MIT |
| Nunito (via @fontsource-variable/nunito) | police | SIL Open Font License 1.1 |
| Vitest, Playwright, tsx, TypeScript | tests et outillage (développement uniquement) | MIT / Apache 2.0 |

### Outil externe facultatif

| Outil | Usage | Licence |
|---|---|---|
| Relais EMQX et HiveMQ | relais MQTT publics qui relient les téléphones au Mac | services gratuits sans garantie |

Aucune ressource n'est chargée depuis Internet pendant une partie (pas de CDN, pas de police distante, pas d'API de langage).
