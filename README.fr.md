[English](README.md) · **Français**

# Chorus Comedy Life

[![tests](https://github.com/anthohunt/chorus-comedy-life/actions/workflows/tests.yml/badge.svg)](https://github.com/anthohunt/chorus-comedy-life/actions/workflows/tests.yml)

**La régie son d'un spectacle, dans une page web : chaque morceau avec ses fondus, chaque tableau avec son ambiance.** Écrite pour les répétitions de la comédie musicale *Chorus Comedy Life* en 2026. L'interface est en français.

![La régie avec la liste d'exemple du dépôt : l'ouverture du tableau 1 joue, le morceau suivant porte le badge SUIVANT, fondus d'entrée en bleu et de sortie en jaune sur chaque barre de progression](docs/desk.png)

![La régie avec la liste d'exemple du dépôt : l'ambiance du tableau tourne, Espace lance l'ouverture et l'ambiance s'efface, un saut dans le fondu de sortie du morceau fait revenir l'ambiance](docs/demo.webp)

*Les deux images sont des captures de `python3 server.py` avec le `cues.json` d'exemple et les sons synthétiques de `sons/` ; la vidéo est muette.*

## Ce qu'on fait avec

- **Tableaux.** Une liste numérotée par tableau : cliquer un morceau (ou ↑ ↓), puis Lecture (ou Espace). La sélection passe alors à la ligne suivante.
- **Ambiance.** Une boucle par tableau, avec son volume. Elle s'efface quand un morceau démarre et revient pendant son fondu de sortie. Avec le bouton **Amb** d'un morceau activé, elle reste sous ce morceau à 15 % de son volume. Un morceau marqué `noAmbAfter` est suivi d'un silence.
- **Fondus.** Fondu d'entrée et de sortie en secondes pour chaque morceau, en bleu et en jaune sur sa barre de progression. Un morceau peut aussi s'arrêter à une seconde donnée (`endAt`).
- **Lecture.** Lecture, pause, arrêt (Espace, P, Échap) ; cliquer ou glisser sur une barre de progression déplace dans le morceau en cours.
- **Fichiers.** Tous les fichiers sont chargés en mémoire à l'ouverture de la page : la lecture ne dépend plus du réseau. Des MP3 déposés sur la liste s'ajoutent pour la séance.
- **Préparation des fichiers.** `outils/masteriser.sh` coupe chaque fichier et l'amène au même volume (cible −14 LUFS, 256 kb/s, 44,1 kHz). Coupes et volume se font dans le fichier ; les fondus peuvent y être cuits ou réglés en direct dans la régie.

## Architecture

![Architecture : les morceaux sont coupés et normalisés par masteriser.sh, puis déposés dans sons/ ; server.py sert la page, cues.json et tous les MP3 à la régie dans le navigateur, qui lit la liste et joue un morceau par clic sur la sono de la salle ; une instance de test fait tourner le même code avec un bandeau rouge](docs/architecture.fr.svg)

La régie, c'est `cue-player.html` avec `cue-player.css` et `cue-player.js` (HTML, CSS et JavaScript sans compilation) ; deux programmes la servent et la préparent : `server.py` (bibliothèque standard Python seulement : la page, la liste et les fichiers audio avec requêtes Range) et `outils/masteriser.sh` (ffmpeg).

## Déploiement

- **Usage.** Répétitions de la comédie musicale, à partir de mai 2026 : trois tableaux, chacun avec son ambiance.
- **Hébergement.** Service Python derrière un proxy HTTPS sur un serveur personnel, avec une instance de test à bandeau rouge où les changements étaient vérifiés avant la mise en ligne. Retiré le 5 novembre 2026 et archivé.
- **Ce dépôt.** Le code de la régie sans les enregistrements, la liste ni l'image de fond du spectacle, avec une liste d'exemple (`cues.json`) et quatre sons synthétiques (`sons/`). Relu et corrigé en décembre 2026 : voir [CHANGELOG.md](CHANGELOG.md).
- **Limites.** Le réordonnancement par la poignée ☰ et les fichiers déposés durent jusqu'au rechargement de la page ; `cues.json` n'est jamais réécrit. Le bouton Amb prend effet au prochain lancement du morceau. Tous les fichiers sont gardés en mémoire : adapté à quelques dizaines de morceaux, pas à une discothèque. `server.py` n'a pas d'authentification : le garder sur `127.0.0.1` ou derrière un proxy qui en ajoute une.

## Lancer

Python 3.8 ou plus, aucune dépendance ; ffmpeg seulement pour la préparation des fichiers.

```
git clone https://github.com/anthohunt/chorus-comedy-life.git
cd chorus-comedy-life
python3 server.py                                   # régie sur http://127.0.0.1:8080
python3 server.py --port 8081 --banner "TEST"       # instance de test à bandeau rouge
```

| Option | Variable | Défaut | Effet |
|---|---|---|---|
| `--port` | `CUE_PORT` | `8080` | Port |
| `--bind` | `CUE_BIND` | `127.0.0.1` | Adresse d'écoute |
| `--audio` | `CUE_AUDIO` | `sons/` | Dossier des fichiers audio |
| `--cues` | `CUE_CUES` | `cues.json` | Liste des morceaux |
| `--banner` | `CUE_BANNER` | aucun | Texte d'un bandeau rouge en haut de la page |

Préparer les fichiers :

```
outils/masteriser.sh in.wav sons/out.mp3 [--debut S] [--fin S] [--fondu-entree S] [--fondu-sortie S]
outils/masteriser.sh --enchainer a.wav b.wav sons/a-b.mp3 [--duree-fondu S]   # fondu enchaîné de deux fichiers
```

`--debut`/`--fin` coupent le fichier, `--fondu-entree`/`--fondu-sortie` y cuisent les fondus, en secondes. Les morceaux du commerce sont des œuvres protégées : les garder hors du dépôt (`/sons-prod/` est ignoré par git).

### `cues.json`

`{"tableaux": [...]}`, une entrée par tableau :

| Clé | Type | Défaut | Effet |
|---|---|---|---|
| `name` | texte | obligatoire | Titre du tableau, par ex. `"Tableau 1 — Vent"` |
| `ambiance` | fichier | aucune | Boucle d'ambiance du tableau |
| `ambVolume` | 0–100 | `30` | Volume de l'ambiance |
| `songs` | liste | obligatoire | Morceaux du tableau, dans l'ordre |

Chaque morceau :

| Clé | Type | Défaut | Effet |
|---|---|---|---|
| `name`, `file` | texte | obligatoires | Titre affiché, fichier du dossier audio |
| `fadeIn` | secondes | `0` | Fondu d'entrée en direct |
| `fadeOut` | secondes | `8` | Fondu de sortie en direct avant la fin ; `0` pour un fichier dont le fondu est déjà cuit |
| `endAt` | secondes | aucun | Arrête le morceau à cette seconde |
| `ambUnder` | true/false | `false` | Garde l'ambiance sous le morceau à 15 % (le bouton Amb) |
| `noAmbAfter` | true/false | `false` | Silence après le morceau au lieu de l'ambiance |
| `ambTableau` | numéro de tableau | son tableau | Utilise l'ambiance d'un autre tableau (0 = premier tableau) |
| `ambDuringIntro` | true/false | `false` | Garde l'ambiance pendant le fondu d'entrée, puis l'efface |
| `ambIntroDrop` | 0–1 | `1` | Avec `ambDuringIntro` : baisse aussitôt l'ambiance à cette fraction |

## Tests

```
python3 -m unittest discover -s tests -v            # serveur, liste, masteriser.sh (ffmpeg requis)
npm install && npx playwright install chromium
npm run test:e2e                                    # la régie dans Chromium : lecture, fondus, ambiance, clavier, téléphone
```

Les deux séries tournent à chaque push dans [GitHub Actions](https://github.com/anthohunt/chorus-comedy-life/actions/workflows/tests.yml).

---

**Anthony Hunt** · [ingevision.cloud](https://ingevision.cloud/?p=chorus-comedy-life) · [LinkedIn](https://www.linkedin.com/in/anthony-hunt-3948a9196) · [GitHub](https://github.com/anthohunt)

Code : Apache 2.0. Textes et sons d'exemple : CC BY 4.0.
