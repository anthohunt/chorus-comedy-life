# Revue 02/12/2026 — chorus-comedy-life — FINI

- **Branche :** https://github.com/anthohunt/chorus-comedy-life/tree/revue-0212 (rien n'est fusionné dans `main`).
- **Audit :** [`docs/audit-0212.md`](audit-0212.md), 31 critiques, écrit par un agent neuf en lecture seule.
- **CI :** workflow `tests` (Python 3.8 et 3.12 : 29 tests unitaires et shellcheck ; Chromium : 13 tests de bout en bout). Dernier run sur la branche : https://github.com/anthohunt/chorus-comedy-life/actions/runs/46910113360 (commit `563803e`, succès : `python (3.8)`, `python (3.12)` et `browser` verts). Ce commit du FINI déclenche un nouveau run, à voir dans https://github.com/anthohunt/chorus-comedy-life/actions?query=branch%3Arevue-0212
- **Comparaison des diffs :** https://github.com/anthohunt/chorus-comedy-life/compare/main...revue-0212

## Incident pendant l'audit

En testant, l'agent d'audit a lancé par erreur `mv cues.json /dev/null` dans le conteneur jetable de la session. Il a tout remis en état aussitôt : `cues.json` restauré depuis git, `/dev/null` recréé. Je l'ai vérifié. Le dépôt GitHub n'a rien subi.

## Critiques de l'audit

| # | Critique | Statut |
|---|---|---|
| A1 | Liens Google Drive dans l'historique (fuite d'adresse e-mail d'après le message de commit) | **à valider par Anthony** : passer les deux vidéos Drive en privé ou les supprimer (voir gestes). L'historique de `main` n'a pas été réécrit. |
| A2 | Le panneau « EN COURS » affichait le morceau suivant | **fait** : le panneau montre ce qui joue, ou l'ambiance, ou le silence. Testé dans Chromium. |
| A3 | `noAmbAfter` ignoré pendant le fondu de sortie | **fait**, testé |
| A4 | Ni tests ni CI sur `main` | **fait sur la branche** (tests Python, tests navigateur, CI, badge) ; **à valider par Anthony** : fusionner dans `main` |
| A5 | Pas de démo jouable ; vidéo non reproductible avec le dépôt | **fait** : vidéo et capture refaites avec la liste du dépôt ; chemins relatifs et repli sur `sons/`, donc la page marche aussi en hébergement statique (testé). **À valider par Anthony** : activer GitHub Pages et ajouter le lien de démo au README (voir gestes). |
| A6 | Aide décrivant des fonctions absentes ; Amb et ☰ cassés | **fait** : Amb garde l'ambiance à 15 % (désactivé par défaut, comportement documenté inchangé) ; ☰ échange deux morceaux avec tous leurs réglages ; aide réécrite. Testé. |
| A7 | Aucun contrôle au clavier, aucun ARIA | **fait** : Espace, P, Échap, ↑ ↓, lignes focusables (`role="button"`), `aria-pressed`, `aria-label` sur les curseurs et les champs, contour de focus visible |
| A8 | Zoom bloqué, contrastes faibles | **fait** : zoom autorisé, gris secondaires portés à `#8a8a9a` (au moins 4,5:1 sur les fonds sombres) |
| A9 | Rendu à 390 px | **fait** : marge du bas calée sur la hauteur réelle du pied de page, crédit masqué sous 600 px, plus de défilement horizontal (testé) ; cibles tactiles portées à 28 px de haut, sous les 44 px recommandés |
| A10 | « The same desk » faux par rapport à la production | **fait** : le README dit « le code de la régie sans les enregistrements, la liste ni l'image de fond du spectacle » ; **à valider par Anthony** : vérifier que c'est exact |
| A11 | Sons d'exemple non masterisés | **fait** : passés par `masteriser.sh` (256 kb/s, 44,1 kHz, −14 à −16 LUFS mesurés ; une seule passe de loudnorm sur du bruit filtré reste à 1-2 LU de la cible) |
| A12 | « Cuts made in the file, never live » contredit par le code | **fait** : règle écrite (coupes et volume dans le fichier, fondus cuits ou en direct), fondu de sortie de 8 s par défaut documenté |
| A13 | Format de `cues.json` mal documenté | **fait** : tableau des clés en anglais et en français, `ambUnder` sans effet retiré de l'exemple, `--enchainer` documenté |
| A14 | Code mort | **fait** : `footerPlayAmbiance`, `stopAmbiance`, actions `ap`/`as`, `cacheReady`, `ambIntroFadeTriggered`, CSS orphelin, `_mixed` supprimés |
| A15 | Fichier unique de 81 Ko, doublons, `BUG-n` orphelins, identifiants FR/EN | **fait en partie** : découpé en `cue-player.html`, `cue-player.css` et `cue-player.js` ; doublons factorisés (zones de fondu, remise à zéro des barres, nom court du tableau) ; `BUG-n` retirés ; titres de section en anglais. **Non fait** : renommer les identifiants français (`construireListe`, `envoyer_page`, clés `tableaux` de `cues.json`) et passer en modules ES, parce que ça casserait les `cues.json` existants et coûterait beaucoup pour un dépôt archivé. |
| A16 | Injection HTML (noms, bandeau) | **fait** : `esc()` côté page, `html.escape` côté serveur ; testé des deux côtés |
| A17 | HEAD servait tout le dépôt | **fait** : HEAD suit le même routage que GET, 404 ailleurs ; testé |
| A18 | `.claude/settings.json` publié ; branches périmées | **à valider par Anthony** : le fichier vient du commit de préparation de cette session (`23ca092`). Ne pas le fusionner dans `main` (voir gestes). `.claude/settings.local.json` est ajouté au `.gitignore`. Supprimer les branches `refonte` et `revue-0212` après fusion. |
| A19 | On ne sait pas ce qu'est Chorus Comedy Life ; aucun chiffre | **fait en partie** : le README dit « écrite pour les répétitions de la comédie musicale *Chorus Comedy Life* en 2026 » et que l'interface est en français. **À valider par Anthony** : que *Chorus Comedy Life* est bien le nom du spectacle. **Non fait** : chiffres d'usage (nombre de répétitions, de pistes : la capture du site montre 43 fichiers), car rien ne les prouve dans le dépôt. |
| A20 | Ni release, ni tag, ni changelog | **fait** : `CHANGELOG.md`. **À valider par Anthony** : tag et release (voir gestes). |
| A21 | Messages de commit irréguliers | **fait pour la suite** : tous les nouveaux commits sont en anglais, un par intention. **Non fait** : réécrire l'historique de `main`, que la mission interdit. |
| A22 | Échec de chargement mal géré | **fait** : statut « Erreur » en rouge, barre de chargement masquée, validation de `cues.json` avec message par champ ; testé |
| A23 | `masteriser.sh` fragile | **fait** : options validées comme nombres, erreur claire si une valeur manque, plus de Python dans le script, vérification de ffmpeg, aide propre, noms de variables clairs, shellcheck propre et lancé en CI ; testé |
| A24 | Options du serveur non documentées | **fait** : tableau des options, exemple d'instance de test, `git clone` |
| A25 | Détails HTTP | **fait** : plages multiples → fichier entier (200), HTTP/1.1, en-tête `Server` neutre, `X-Content-Type-Options: nosniff`, phrase sur l'authentification au proxy. **Non fait** : Content-Security-Policy (la page a encore des `onclick` en ligne). |
| A26 | Cache audio inutile et jamais revalidé | **fait** : les fichiers sont chargés en mémoire à chaque ouverture et lus depuis la mémoire ; l'ancien cache persistant est supprimé |
| A27 | Exemple et libellés peu soignés | **fait** : plus de fondus qui se chevauchent, libellé d'ambiance « Ambiance — Tableau 1 — Vent », temps restant `–:––` tant que la durée est inconnue |
| A28 | Franglais dans l'interface | **fait** : « FONDU », « Fondu de sortie », « Entrée » / « Sortie », « fondu enchaîné » |
| A29 | Aperçus illisibles | **fait** : capture PNG nette en 1280 px et nouvelle vidéo en 1000 px, toutes deux prises par Playwright sur la régie du dépôt ; l'ancienne vidéo française (sous-titrée, avec l'ancien bug) est retirée |
| A30 | Hygiène du dépôt, topics, wiki | **fait** : `.gitignore` nettoyé et commenté. **À valider par Anthony** : topics, wiki et projects (voir réglages). **Non fait** : purger `demo.gif` et `console.png` de l'historique (réécriture interdite). |
| A31 | Le site transforme `127.0.0.1:8080` en lien | **fait côté dépôt** : l'adresse n'est plus que dans un bloc de code. **À valider par Anthony** : vérifier le rendu sur ingevision.cloud après fusion. |

## Réglages GitHub proposés (non appliqués)

- **Description :** `Sound desk for a live show in one web page: per-song fades, per-scene ambience, keyboard control. Python server, ffmpeg mastering script.`
- **Site (homepage) :** `https://ingevision.cloud/?p=chorus-comedy-life`, ou la démo GitHub Pages une fois activée.
- **Topics :** `sound-design`, `theatre`, `web-app`, `cue-player`, `soundboard`, `live-sound`, `web-audio`, `ffmpeg`, `python`, `javascript`
- **Désactiver** Wiki et Projects (vides).

## Gestes de production à faire par Anthony

1. **Drive (A1, le plus urgent) :** dans Google Drive, retirer le partage public des deux vidéos `1MWjlYt6Ng0mRCqeQCAyLu0-0qvqBfsSd` et `1rHZzQmkFF5ZrZb7KChHvM-SEn3LiDIhD` (Partager → Accès général → Limité), ou les supprimer.
2. **Fusion :** relire https://github.com/anthohunt/chorus-comedy-life/compare/main...revue-0212 puis fusionner **sans** `.claude/settings.json`. Par exemple, avant la fusion : `git checkout revue-0212 && git rm .claude/settings.json && git commit -m "Remove session settings" && git push`, ou une fusion « squash » d'une PR où ce fichier a été retiré.
3. **Démo jouable :** Settings → Pages → Source « Deploy from a branch », branche `main`, dossier `/ (root)`. Puis ajouter en tête des deux README : `**[Try it in the browser](https://anthohunt.github.io/chorus-comedy-life/cue-player.html)**` (adresse attendue, non vérifiée tant que Pages n'est pas activé).
4. **Release :** après fusion, `git tag -a v1.1.0 -m "Review of December 2026" && git push origin v1.1.0`, puis une release GitHub dont les notes reprennent la section « Unreleased » de `CHANGELOG.md` (renommée en `1.1.0 — date`).
5. **Site ingevision.cloud :** la page projet reprend le README. Après fusion : vérifier qu'elle n'affiche plus `docs/demo.fr.webp` (supprimé) et que l'adresse locale n'est plus un lien ; éventuellement remplacer la capture `fiches/shots/chorus-comedy-life.webp` par `docs/desk.png`.
6. **Branches :** supprimer `refonte` (déjà fusionnée) et `revue-0212` après fusion.

## Non vérifié

- LinkedIn et github.com sont bloqués par le proxy de la session : liens non testés, mais pas morts.
- Le badge CI du README affiche l'état de `main`. Il restera vide tant que le workflow n'est pas fusionné.
