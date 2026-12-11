# Estimation du risque d'un chemin (bifurcations)

Cahier des charges, section 4.3 : le Mac affiche, pour chaque chemin, sa longueur
et un **risque personnel estimé** de recevoir une pénalité **sur le tronçon qui va
de la bifurcation à la réunion des deux chemins**, jamais sur tout le trajet.

Code : `shared/src/board/rules.ts` (`pathRisk`, `describePaths`, `PENALTY_CHANCE`).

## Ce qu'on calcule

La probabilité de **s'arrêter au moins une fois** sur une case qui donne une
pénalité, entre la bifurcation et la réunion. Les cases simplement traversées ne
comptent pas (elles ne déclenchent rien, section 4.2).

1. Au moment du choix, le dé est **déjà tiré** : on connaît le nombre `r` de cases
   qui restent. Le premier arrêt sur le chemin est donc certain : la case `r`
   (ou aucune si `r` dépasse la longueur du tronçon).
2. Les tours suivants utilisent un **dé équitable de 1 à 6**. On calcule par
   récurrence, de la fin du tronçon vers le début :
   `sûr(i) = moyenne sur d = 1..6 de [ sortie si i + d > L, sinon (1 − p(i + d)) × sûr(i + d) ]`
3. Risque = `1 − (1 − p(r)) × sûr(r)`.

## Hypothèses explicites (probabilité qu'une case pénalise le joueur qui s'y arrête)

| Case | p | Pourquoi |
|---|---|---|
| Piège | 1 | effet immédiat (reculer, tomber, revenir) |
| Autoroute | 0,6 | réussir 4 prédictions d'affilée est rare |
| Hasard | 0,5 | une chance sur deux d'un tirage défavorable |
| Attribution | 0,5 | la case peut faire recevoir ou faire distribuer |
| Défi solo | 0,4 | on suppose 60 % de réussite (règle : échec = 2) |
| Mini-jeu, simple, départ, sommet | 0 | collectif ou neutre |

## Niveaux affichés

- **faible** : moins de 25 %
- **moyen** : de 25 % à 55 %
- **fort** : 55 % et plus

## Limites assumées

- Les mystères cachés (bloc 5) et les performances réelles aux défis ne sont pas connus
  à l'avance : le chiffre est présenté comme une **estimation** (« ≈ 28 % »), avec le
  rappel « Les mystères et vos talents peuvent tout changer ».
- Un piège qui fait reculer peut renvoyer avant la bifurcation : le modèle ne suit pas
  ces retours (il resterait sinon une chaîne d'effets à supposer).
- Les valeurs `p` sont des réglages, à ajuster quand les effets de cases existeront.

## Exemple réel (bifurcation « La cour du temple ou le couloir piégé »)

Dé de 5, 4 cases restantes : Chemin 1, 10 cases, **faible ≈ 13 %** ;
Chemin 2, 8 cases, **moyen ≈ 28 %**. Avec 1 case restante, le Chemin 2 tombe pile
sur un piège : **fort, 100 %**.
