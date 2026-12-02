"""Serveur de la régie son : sert cue-player.html (avec son CSS et son JS), cues.json et les fichiers audio (avec requêtes Range,
nécessaires pour se déplacer dans un morceau).

  python3 server.py [--port 8080] [--audio sons] [--cues cues.json] [--bind 127.0.0.1] [--banner TEXTE]

Réglages possibles par variables d'environnement : CUE_PORT, CUE_AUDIO, CUE_CUES, CUE_BIND, CUE_BANNER (texte
d'un bandeau rouge, pour distinguer un environnement de test de la production).
"""
import argparse
import html
import http.server
import mimetypes
import os
import sys
import urllib.parse

ICI = os.path.dirname(os.path.abspath(__file__))
FICHIERS_PAGE = {"/cue-player.css": "text/css; charset=utf-8", "/cue-player.js": "text/javascript; charset=utf-8"}


def creer_handler(dossier_audio, banniere, fichier_cues=None):
    fichier_cues = fichier_cues or os.path.join(ICI, "cues.json")

    class CueHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "cue-player"
        sys_version = ""

        def version_string(self):
            return self.server_version

        def do_GET(self):
            self.router(avec_corps=True)

        def do_HEAD(self):
            self.router(avec_corps=False)

        def router(self, avec_corps):
            chemin = urllib.parse.unquote(urllib.parse.urlparse(self.path).path)
            if chemin in ("", "/"):
                return self.envoyer_page(avec_corps)
            if chemin in FICHIERS_PAGE:
                with open(os.path.join(ICI, chemin[1:]), "rb") as f:
                    return self.envoyer_octets(f.read(), FICHIERS_PAGE[chemin], avec_corps)
            if chemin == "/cues.json":
                with open(fichier_cues, "rb") as f:
                    return self.envoyer_octets(f.read(), "application/json", avec_corps)
            if chemin.startswith("/audio/"):
                return self.envoyer_audio(chemin[len("/audio/"):], avec_corps)
            self.send_error(404)

        def envoyer_octets(self, corps, type_, avec_corps):
            self.send_response(200)
            self.send_header("Content-Type", type_)
            self.send_header("Content-Length", str(len(corps)))
            self.end_headers()
            if avec_corps:
                self.wfile.write(corps)

        def envoyer_page(self, avec_corps):
            with open(os.path.join(ICI, "cue-player.html"), "rb") as f:
                corps = f.read()
            if banniere:
                bandeau = ('<div style="position:fixed;top:0;left:0;right:0;z-index:999;background:#b00020;color:#fff;'
                           'text-align:center;font:600 12px sans-serif;padding:2px">%s</div>' % html.escape(banniere))
                corps = corps.replace(b"<body>", b"<body>" + bandeau.encode(), 1)
            self.envoyer_octets(corps, "text/html; charset=utf-8", avec_corps)

        def envoyer_audio(self, nom, avec_corps):
            racine = os.path.abspath(dossier_audio)
            fichier = os.path.abspath(os.path.join(racine, nom))
            if not fichier.startswith(racine + os.sep):
                return self.send_error(403, "Interdit")
            if not os.path.isfile(fichier):
                return self.send_error(404, "Fichier introuvable")
            taille = os.path.getsize(fichier)
            type_ = mimetypes.guess_type(fichier)[0] or "application/octet-stream"
            plage = self.headers.get("Range")
            debut, fin = 0, taille - 1
            if plage and plage.startswith("bytes=") and "," not in plage:  # plages multiples : fichier entier
                d, _, f = plage[6:].partition("-")
                try:
                    if d == "":  # "bytes=-N" : les N derniers octets
                        debut = max(0, taille - int(f))
                    else:
                        debut = int(d)
                        fin = min(int(f), taille - 1) if f else taille - 1
                except ValueError:
                    return self.send_error(400, "Range invalide")
                if debut > fin or debut >= taille:
                    self.send_response(416)
                    self.send_header("Content-Range", "bytes */%d" % taille)
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                self.send_response(206)
                self.send_header("Content-Range", "bytes %d-%d/%d" % (debut, fin, taille))
            else:
                self.send_response(200)
            self.send_header("Content-Type", type_)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(fin - debut + 1))
            self.end_headers()
            if not avec_corps:
                return
            with open(fichier, "rb") as f:
                f.seek(debut)
                restant = fin - debut + 1
                while restant > 0:
                    bloc = f.read(min(1 << 20, restant))
                    if not bloc:
                        break
                    self.wfile.write(bloc)
                    restant -= len(bloc)

        def end_headers(self):
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.send_header("X-Content-Type-Options", "nosniff")
            super().end_headers()

        def log_message(self, format, *args):
            print("[serveur]", format % args)

    return CueHandler


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=int(os.environ.get("CUE_PORT", 8080)))
    ap.add_argument("--audio", default=os.environ.get("CUE_AUDIO", os.path.join(ICI, "sons")))
    ap.add_argument("--cues", default=os.environ.get("CUE_CUES", os.path.join(ICI, "cues.json")))
    ap.add_argument("--bind", default=os.environ.get("CUE_BIND", "127.0.0.1"))
    ap.add_argument("--banner", default=os.environ.get("CUE_BANNER", ""))
    a = ap.parse_args()
    with http.server.ThreadingHTTPServer((a.bind, a.port), creer_handler(a.audio, a.banner, a.cues)) as httpd:
        print("Régie son sur http://%s:%d  (audio : %s)" % (a.bind, a.port, a.audio))
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            sys.exit(0)


if __name__ == "__main__":
    main()
