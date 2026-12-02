**English** · [Français](README.fr.md)

# Chorus Comedy Life

[![tests](https://github.com/anthohunt/chorus-comedy-life/actions/workflows/tests.yml/badge.svg)](https://github.com/anthohunt/chorus-comedy-life/actions/workflows/tests.yml)

**The sound desk of a live show, in one web page: each song with its own fades, each scene with its own ambience.** Built for the rehearsals of the musical *Chorus Comedy Life* in 2026. The interface is in French.

![The desk with the repository's sample list: the opening song of scene 1 is playing, the next song is marked SUIVANT, fade-in zones in blue and fade-out zones in yellow on each progress bar](docs/desk.png)

![The desk with the repository's sample list: the scene's ambience loops, Space starts the opening song and the ambience fades out, a jump into the song's fade-out brings the ambience back](docs/demo.webp)

*Both images are captures of `python3 server.py` with the sample `cues.json` and the synthetic sounds of `sons/`; the clip is silent.*

## Using it

- **Scenes.** One numbered list per scene: click a song (or use ↑ ↓), then Play (or Space). The selection then moves to the next line.
- **Ambience.** One loop per scene, with its volume. It fades out when a song starts and comes back during the song's fade-out. With a song's **Amb** button on, the ambience stays under that song at 15 % of its volume instead. A song marked `noAmbAfter` is followed by silence.
- **Fades.** Fade-in and fade-out in seconds for each song, shown in blue and yellow on its progress bar. A song can also stop at a set second (`endAt`).
- **Playback.** Play, pause, stop (Space, P, Escape); clicking or dragging a progress bar moves within the playing song.
- **Files.** Every file is downloaded into memory when the page opens, so playback no longer depends on the network. MP3 files dropped on the list are added for the session.
- **File preparation.** `outils/masteriser.sh` cuts each file and brings it to the same loudness (−14 LUFS target, 256 kb/s, 44.1 kHz). Cuts and loudness belong in the file; fades can be baked in the file or set live in the desk.

## Architecture

![Architecture: songs are cut and normalised by masteriser.sh, then dropped into sons/; server.py serves the page, cues.json and every MP3 to the desk in the browser, which reads the list and plays one song per click through the room's speakers; a test instance runs the same code with a red banner](docs/architecture.svg)

<details><summary>French version</summary>

![Architecture : les morceaux sont coupés et normalisés par masteriser.sh, puis déposés dans sons/ ; server.py sert la page, cues.json et tous les MP3 à la régie dans le navigateur, qui lit la liste et joue un morceau par clic sur la sono de la salle ; une instance de test fait tourner le même code avec un bandeau rouge](docs/architecture.fr.svg)

</details>

The desk is `cue-player.html` with `cue-player.css` and `cue-player.js` (plain HTML, CSS and JavaScript, no build step); two programs serve and prepare it: `server.py` (Python standard library only: the page, the list and the audio files with Range requests) and `outils/masteriser.sh` (ffmpeg).

## Deployment

- **Use.** Rehearsals of the musical, from May 2026: three scenes, each with its own ambience.
- **Hosting.** Python service behind an HTTPS reverse proxy on a personal server, plus a test instance with a red banner where changes were checked before going live. Taken offline on 5 November 2026 and archived.
- **This repository.** The desk's code without the show's recordings, cue list and background image, with a sample list (`cues.json`) and four synthetic sounds (`sons/`). It was reviewed and fixed in December 2026: see [CHANGELOG.md](CHANGELOG.md).
- **Limits.** Reordering with the ☰ handle and dropped files last until the page is reloaded; `cues.json` is never written. The Amb button takes effect the next time the song starts. All files are held in memory, which suits a show of a few dozen songs, not a music library. `server.py` has no authentication: keep it on `127.0.0.1` or behind a reverse proxy that adds one.

## Run it

Python 3.8 or later, no dependency; ffmpeg only for file preparation.

```
git clone https://github.com/anthohunt/chorus-comedy-life.git
cd chorus-comedy-life
python3 server.py                                   # desk on http://127.0.0.1:8080
python3 server.py --port 8081 --banner "TEST"       # test instance with a red banner
```

| Option | Variable | Default | Effect |
|---|---|---|---|
| `--port` | `CUE_PORT` | `8080` | Port |
| `--bind` | `CUE_BIND` | `127.0.0.1` | Address to listen on |
| `--audio` | `CUE_AUDIO` | `sons/` | Folder of audio files |
| `--cues` | `CUE_CUES` | `cues.json` | Cue list |
| `--banner` | `CUE_BANNER` | none | Text of a red banner at the top of the page |

Preparing files:

```
outils/masteriser.sh in.wav sons/out.mp3 [--debut S] [--fin S] [--fondu-entree S] [--fondu-sortie S]
outils/masteriser.sh --enchainer a.wav b.wav sons/a-b.mp3 [--duree-fondu S]   # crossfade two files
```

`--debut`/`--fin` cut the file, `--fondu-entree`/`--fondu-sortie` bake fades in, all in seconds. Commercial recordings are copyrighted works: keep them out of the repository (`/sons-prod/` is ignored by git).

### `cues.json`

`{"tableaux": [...]}`, one entry per scene:

| Key | Type | Default | Effect |
|---|---|---|---|
| `name` | text | required | Scene title, e.g. `"Tableau 1 — Vent"` |
| `ambiance` | file | none | Ambience loop of the scene |
| `ambVolume` | 0–100 | `30` | Ambience volume |
| `songs` | list | required | Songs of the scene, in order |

Each song:

| Key | Type | Default | Effect |
|---|---|---|---|
| `name`, `file` | text | required | Title shown, file in the audio folder |
| `fadeIn` | seconds | `0` | Live fade-in |
| `fadeOut` | seconds | `8` | Live fade-out before the end; `0` for a file whose fade is already baked in |
| `endAt` | seconds | none | Stop the song at this second |
| `ambUnder` | true/false | `false` | Keep the ambience under the song at 15 % (the Amb button) |
| `noAmbAfter` | true/false | `false` | Silence after the song instead of the ambience |
| `ambTableau` | scene index | own scene | Use another scene's ambience (0 = first scene) |
| `ambDuringIntro` | true/false | `false` | Keep the ambience during the fade-in, then fade it out |
| `ambIntroDrop` | 0–1 | `1` | With `ambDuringIntro`: drop the ambience to this fraction at once |

## Tests

```
python3 -m unittest discover -s tests -v            # server, cue list, masteriser.sh (needs ffmpeg)
npm install && npx playwright install chromium
npm run test:e2e                                    # the desk in Chromium: playback, fades, ambience, keyboard, phone width
```

Both suites run on every push in [GitHub Actions](https://github.com/anthohunt/chorus-comedy-life/actions/workflows/tests.yml).

---

**Anthony Hunt** · [ingevision.cloud](https://ingevision.cloud/?p=chorus-comedy-life) · [LinkedIn](https://www.linkedin.com/in/anthony-hunt-3948a9196) · [GitHub](https://github.com/anthohunt)

Code: Apache 2.0. Text and sample sounds: CC BY 4.0.
