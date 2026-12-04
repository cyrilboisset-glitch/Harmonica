# Harmonica Blues 🎵

Appli web mobile (PWA, hors-ligne, installable) en français pour apprendre l'**harmonica diatonique 10 trous en Do (accordage Richter)**, de la toute première note jusqu'aux grands classiques du blues.

- **Lecteur de tabs jouable** : son d'harmonica synthétisé (Web Audio, aucun fichier audio), rythme planifié sur l'horloge audio, shuffle 2:1, décompte, métronome, tempo, vitesse 50–100 %, boucle de mesures, curseur défilant, trous qui s'allument sur le schéma.
- **Schéma interactif réaliste** : touche un trou pour l'entendre (haut = souffler, bas = aspirer), bends affichés.
- **Correction par le micro** : l'appli écoute ce que tu joues (détection de hauteur MPM) et te corrige en français : mauvais trou (avec la direction), soufflé/aspiré inversé, note qui descend (bend involontaire), plusieurs trous qui sonnent, bend pas assez/trop profond, retard/avance sur le clic.
  - **Pas à pas** : l'appli attend que tu tiennes la bonne note, puis passe à la suivante.
  - **À toi** : tu joues en rythme sur le clic ; chaque note est notée ✓/✗, bilan et conseil à la fin, bouton pour boucler la mesure la plus difficile.
  - **Quelle note je joue ?** (page Harmonica) et **calibrage** (bruit ambiant + accord réel de ton harmonica) dans les Réglages.
  - Notes isolées uniquement : les accords ne sont pas vérifiés.
- **Parcours complet** : 25 leçons en 6 modules, débloquées dans l'ordre (option « Tout débloquer ») :
  A prise en main · B premières notes et chugging · C 1re position et mélodies du domaine public · D 2e position, grille de 12 mesures, shuffle · E bends, gamme blues, effets de main · F questions/réponses, riffs, jam.
- **17 morceaux** de blues jouables sur harmonica en Do (3 niveaux, débloqués après les modules D, E et F) : fiche (tonalité, position, harmonica, techniques, mot du prof), **arrangement simplifié original** de quelques mesures, liens de **recherche** YouTube/Deezer, lien vers une version complète gratuite, sources, case « appris ».
- **Jam** : accompagnement synthétisé (basse boogie, batterie, accords) sur une grille de 12 mesures en Sol, shuffle ou droit, quick change, tempo 60–140, mixage ; l'accord en cours et les notes conseillées s'affichent sur le schéma.
- **Séance du jour** (10–15 min) : échauffement, notes propres, leçon du jour, révision, morceau ou jam ; minuteurs, calendrier des jours pratiqués et série.
- **Appli Android (APK)** : coque WebView qui embarque l'appli, micro et écran allumé compris (`android/`).
- **Rien d'inventé** : tout ce qui n'est pas confirmé par une source porte un badge « À vérifier » / « Rythme à vérifier », et la liste complète est dans *Réglages → À vérifier*.

## Lancer en local

```bash
npm start            # serveur statique sur http://localhost:8080
npm test             # tests unitaires + validation de toutes les tabs
node tests/e2e.mjs   # test navigateur (Playwright), serveur lancé
node tests/audio.e2e.mjs  # contrôle de la hauteur des notes synthétisées
node tests/mic.e2e.mjs    # micro simulé (fichiers WAV) : pas à pas, correction, bilan
```

Aucune dépendance à installer : HTML/CSS/JS natifs (modules ES). Playwright n'est utilisé que pour les tests et `scripts/make-icons.mjs`.

## Format des tabs rythmées

```
tempo=80 mesure=4/4 feel=straight
| -2:1 -3:1 4:2 | [1 2 3]:2 r:1 -2:1 |
```

| Écriture | Sens |
|---|---|
| `4` / `-4` | souffler / aspirer le trou 4 |
| `-3'` `-3''` `-3'''` | bend de 1, 2, 3 demi-tons |
| `:1` `:0.5` `:1/3` | durée en temps (noire, croche, croche de triolet) |
| `[1 2 3]:2` | accord (même sens de souffle) |
| `r:1` | silence |
| `feel=shuffle` | chaque paire de croches jouée longue-brève (2:1) ; la durée totale ne change pas |

`npm run validate` refuse toute note impossible sur un harmonica en Do (trou inexistant, bend trop profond, bend dans le mauvais sens, accord souffle+aspire) et toute mesure incomplète.

## Contenu

- `data/morceaux.json` : les morceaux (`verifie` = tonalité/harmonica/position confirmés ; `aVerifier` = ce qui reste à confirmer ; `exclus` = morceaux écartés car joués sur un autre harmonica). Les tabs sont des arrangements originaux, sans paroles.
- `data/lecons.json` : le parcours. Chaque leçon a `verifie` (true/false) et `sources` (URLs). Une leçon non vérifiée affiche un badge « À vérifier ».
- `js/theory.js` : accordage, fréquences (tempérament égal, La4 = 440 Hz, approximation) et table de profondeur de bends **sourcée**, contrôlée par les tests contre la règle physique (« la note la plus haute du trou descend jusqu'à un demi-ton au-dessus de la plus basse »).

| Trou | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Soufflé | C4 | E4 | G4 | C5 | E5 | G5 | C6 | E6 | G6 | C7 |
| Aspiré | D4 | G4 | B4 | D5 | F5 | A5 | B5 | D6 | F6 | A6 |
| Bend aspiré max | 1 | 2 | 3 | 1 | – | 1 | – | – | – | – |
| Bend soufflé max | – | – | – | – | – | – | – | 1 | 1 | 2 |

## Architecture

```
index.html, manifest.webmanifest, sw.js   coquille PWA + cache hors-ligne
css/style.css                             design « club de blues »
js/theory.js, js/tab.js                   logique pure (testée sous Node)
js/audio/engine.js                        synthèse d'harmonica, clic
js/audio/player.js                        planificateur (anticipation sur AudioContext.currentTime)
js/audio/backing.js                       accompagnement de la jam (12 mesures en Sol)
js/audio/pitch.js, js/audio/mic.js        détection de hauteur (MPM), capture micro, calibrage
js/correction.js                          le « prof » : évaluation des notes et conseils
js/ui/harmonica.js, js/ui/tabplayer.js    schéma SVG, lecteur
js/app.js, js/store.js                    vues, routeur, progression
data/lecons.json, data/morceaux.json      contenu
android/                                  coque Android (WebView) et script de construction de l'APK
scripts/validate-tabs.mjs                 validation du contenu
tests/                                    tests unitaires, E2E, audio
```

## Avancement

- [x] Phase 1 : structure, schéma interactif, lecteur de tabs, tests, modules A et B
- [x] Phase 2a : correction par le micro (pas à pas, à toi, accordeur, calibrage)
- [x] Phase 2b : modules C à F, jam 12 mesures, séance du jour
- [x] Phase 3 : 17 morceaux (niveaux 1 à 3)
- [x] APK Android

## Déploiement GitHub Pages

Le site est 100 % statique : il suffit de publier la racine du dépôt.

- **Le plus simple** : *Settings → Pages → Build and deployment → Source : Deploy from a branch*, choisir la branche et le dossier `/ (root)`, puis *Save*. L'adresse sera `https://<utilisateur>.github.io/<dépôt>/`.
- **Avec les tests** : le workflow `.github/workflows/pages.yml` lance les tests puis publie à chaque push sur `main` (choisir alors *Source : GitHub Actions*).

Le micro exige une page en **https** : c'est le cas sur GitHub Pages.

## APK Android

```bash
# outils (Ubuntu) : apt-get install aapt dalvik-exchange zipalign apksigner android-sdk-platform-23 default-jdk python3-pil
bash android/build-apk.sh      # → android/build/harmonica-blues.apk
```

L’APK embarque l’appli web, servie depuis une adresse https locale (`https://appassets.androidplatform.net/`), ce qui autorise le micro ; tout fonctionne hors-ligne. Il demande l'autorisation du micro au premier usage et garde l'écran allumé pendant la lecture. La clé de signature est générée dans `android/keystore/` (non versionnée) : **garde-la** pour pouvoir installer les mises à jour par-dessus. Installation : copier l'APK sur le téléphone et autoriser « sources inconnues ».
