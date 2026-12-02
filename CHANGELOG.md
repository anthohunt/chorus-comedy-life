# Changelog

## Unreleased (review of December 2026)

### Fixed
- The side panel showed the next song while the previous one was playing; it now shows what plays, the ambience or the silence.
- `noAmbAfter` was ignored as soon as the song had a fade-out: the ambience came back while the status read "Silence".
- The Amb button had no effect; it now keeps the ambience under the song at 15 %. It is off by default, which keeps the earlier behaviour.
- The ☰ handle did not reorder anything; it now swaps two songs of a scene with all their settings.
- The footer sliders started at 21 % and 50 % whatever `cues.json` said and covered two scenes only; there is now one per scene, from `cues.json`.
- Files were downloaded at start-up but streamed again at playback; they now play from memory.
- Names from `cues.json` or from dropped files were inserted as HTML; they are escaped. So is the `--banner` text.
- `server.py` answered HEAD requests for any file of the repository; HEAD now follows the same routes as GET.
- A missing or malformed `cues.json` left the page on "Chargement..."; it now shows the error.
- On a phone the footer covered the last song and the credit overflowed the screen.
- `masteriser.sh` printed code in its help, failed obscurely on a missing value and passed values to an inline Python call.

### Added
- Keyboard: Space plays, P pauses, Escape stops, arrows move the selection; rows are focusable.
- `--cues` option (`CUE_CUES`) to choose the cue list.
- The page also runs on static hosting (e.g. GitHub Pages): audio falls back to `sons/`.
- Tests: Python unit tests (server, cue list, `masteriser.sh`) and browser tests with Playwright, run in GitHub Actions.

### Changed
- Zoom allowed on phones; secondary text reaches a 4.5:1 contrast.
- French interface wording: "Fondu de sortie", "Entrée", "Sortie" instead of "Fade out", "IN", "OUT".
- The 81 KB single page is split into `cue-player.html`, `cue-player.css` and `cue-player.js`; duplicated code is factored.
- Sample sounds passed through `masteriser.sh`; new screenshot and clip recorded from the repository itself.

## 1.0.0 — 26 October 2026

First public version: the desk used for the rehearsals, with a sample list and synthetic sounds.
