# 🍹 Wii Cuite

Jeu de plateau d'apéro pour 2 à 6 joueurs. Le **Mac** sert d'écran commun (télé), chaque **téléphone** sert de télécommande, sans application à installer ni compte à créer.

> État : **bloc 1** (connexion Mac + téléphones et tirage de l'ordre au dé). Voir [PLAN.md](PLAN.md) pour le découpage et l'avancement.

## Prérequis (Mac)

- Node.js 22.12 ou plus récent : `brew install node`
- Pour jouer en 4G/5G : `brew install cloudflared`

```bash
git clone https://github.com/maxprades/wii-cuite.git
cd wii-cuite
npm install
```

## Lancer une partie

### Tout le monde sur le même Wi-Fi

```bash
npm start
```

Ouvre **http://localhost:3000** sur le Mac, clique **Créer une partie**. Le QR code contient l'adresse Wi-Fi du Mac (ex. `http://192.168.1.20:3000`).

### Par Internet (téléphones en 4G/5G ou sur un autre réseau)

```bash
npm run internet
```

Le script ouvre un tunnel HTTPS public gratuit (Cloudflare, sans compte), démarre le serveur avec cette adresse dans `PUBLIC_URL` et ouvre le navigateur du Mac. Le QR code contient alors l'adresse `https://….trycloudflare.com` : n'importe quel téléphone avec Internet peut rejoindre. L'adresse change à chaque lancement.

Autres solutions possibles : tout service qui expose `http://localhost:3000` en HTTPS **avec WebSocket** (ngrok, Tailscale Funnel, hébergement). Indique son adresse dans `PUBLIC_URL` (voir `.env.example`).

### Détails réseau

| Élément | Valeur |
|---|---|
| Port HTTP | `PORT`, 3000 par défaut |
| Temps réel | Socket.IO sur `/socket.io/` (WebSocket, repli en long-polling), même origine que la page |
| API | `GET /api/config` (adresse publique), `GET /api/health` |
| Proxy | doit relayer les en-têtes `Upgrade`/`Connection` pour le WebSocket |

## Comment on joue (bloc 1)

1. Le Mac crée la salle et affiche le QR code et un code de 4 lettres.
2. Chaque téléphone scanne le QR code (ou va sur `/rejoindre` et tape le code), choisit un pseudo et un avatar, puis touche **Je suis prêt**.
3. Le Mac lance la partie dès que 2 à 6 joueurs sont prêts.
4. Chacun lance son dé sur son téléphone ; le Mac montre les dés en 3D. Les ex æquo relancent entre eux jusqu'à établir l'ordre de passage.

Un téléphone rafraîchi ou mis en veille retrouve sa place automatiquement. Un Mac rechargé retrouve sa salle.

## Sur l'île (bloc 2)

5. Après l'ordre de passage, le Mac survole l'île (plage → jungle → ruines → volcan → sommet).
6. Le joueur dont c'est le tour lance le dé sur son téléphone ; le pion avance case par case sur le Mac, caméra automatique.
7. À une bifurcation, le pion s'arrête, la caméra montre les deux chemins jusqu'à leur réunion, le Mac affiche longueur et risque estimé ([modèle](docs/risque.md)), le téléphone n'affiche que **Chemin 1 / Chemin 2**.
8. Arriver pile sur une bifurcation : on choisit au tour suivant, après avoir lancé le dé.
9. Le premier qui atteint le sommet **pile** gagne ; un dé trop fort fait reculer du surplus sur le chemin réellement emprunté.

Les effets des cases (pièges, défis, mini-jeux…) arrivent aux blocs suivants : pour l'instant le Mac annonce seulement la case d'arrivée.

## Développement

```bash
npm run dev        # serveur (rechargement auto) + client Vite sur http://localhost:5173
npm test           # tests de règles et test Socket.IO Mac + 6 téléphones
npm run typecheck  # vérification TypeScript
npm run e2e        # 7 navigateurs indépendants (1 Mac + 6 téléphones) + scénario à 2 + partie complète sur l'île
```

Variables réservées aux tests : `WII_SEED=7` (dés reproductibles) et `WII_SPEED=2.5` (animations du plateau accélérées). Ne pas les utiliser pour jouer.

`npm run e2e` utilise Chromium de Playwright (`npx playwright install chromium`) ou un Chrome existant via `CHROME_PATH=/chemin/vers/chrome`. Les captures sont écrites dans `docs/captures/`.

### Organisation

```
shared/   règles pures, catalogue des 30 avatars, schémas zod et contrats d'échange
          board/ : carte de l'île (graphe de cases), déplacements, risque, machine à états du plateau
server/   Express + Socket.IO : salles, autorité des règles, aléatoire, reconnexion
client/   Vite + React : écran Mac (src/tv, scène 3D React Three Fiber) et téléphone (src/phone, sans 3D)
e2e/      parcours Playwright multi-navigateurs
```

## Recette sur du vrai matériel (à faire par un humain)

1. Mac en Wi-Fi : `npm run internet`, puis **Créer une partie**.
2. Téléphone 1 en **4G/5G (Wi-Fi coupé)** : scanner le QR code, choisir pseudo et avatar, **Je suis prêt**.
3. Téléphone 2 en Wi-Fi : ouvrir l'adresse affichée + `/rejoindre`, taper le code, rejoindre, **Je suis prêt**.
4. Verrouiller le téléphone 1 pendant 30 s, le réveiller : il doit retrouver son écran sans créer de doublon sur le Mac.
5. Lancer la partie sur le Mac, lancer les dés sur les deux téléphones, vérifier l'ordre affiché.
6. Sur l'île : jouer quelques tours, vérifier que le pion avance du bon nombre de cases et que la caméra suit seule.
7. À une bifurcation : le téléphone n'affiche que deux boutons, le Mac les longueurs et risques ; verrouiller puis réveiller le téléphone à ce moment : les deux boutons reviennent.
8. Recharger le Mac (Cmd+R) pendant un déplacement : la partie reprend au même endroit, sans relancer le dé.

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

Captures : [docs/captures](docs/captures) (bloc 1) et [docs/captures/bloc2](docs/captures/bloc2).
