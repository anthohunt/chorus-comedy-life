"""Tests for server.py: page, banner, cue list and audio streaming with Range requests."""
import http.client
import http.server
import os
import sys
import tempfile
import threading
import unittest

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RACINE)

import server  # noqa: E402


class ServeurDeTest:
    def __init__(self, dossier_audio, banniere=""):
        handler = server.creer_handler(dossier_audio, banniere)
        handler.log_message = lambda *a: None
        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.port = self.httpd.server_address[1]
        self.fil = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.fil.start()

    def get(self, chemin, entetes=None, methode="GET"):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request(methode, chemin, headers=entetes or {})
        r = c.getresponse()
        corps = r.read()
        c.close()
        return r, corps

    def arreter(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class TestServeur(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dossier = tempfile.TemporaryDirectory()
        cls.donnees = bytes(range(256)) * 4  # 1024 bytes
        with open(os.path.join(cls.dossier.name, "test.mp3"), "wb") as f:
            f.write(cls.donnees)
        with open(os.path.join(cls.dossier.name, "avec espace.mp3"), "wb") as f:
            f.write(b"abc")
        cls.srv = ServeurDeTest(cls.dossier.name)

    @classmethod
    def tearDownClass(cls):
        cls.srv.arreter()
        cls.dossier.cleanup()

    def test_page(self):
        r, corps = self.srv.get("/")
        self.assertEqual(r.status, 200)
        self.assertIn("text/html", r.getheader("Content-Type"))
        self.assertIn(b"<body>", corps)
        self.assertNotIn(b"#b00020", corps)  # no banner by default

    def test_css_et_js(self):
        for chemin, type_ in (("/cue-player.css", "text/css"), ("/cue-player.js", "text/javascript")):
            r, corps = self.srv.get(chemin)
            self.assertEqual(r.status, 200, chemin)
            self.assertIn(type_, r.getheader("Content-Type"))
            self.assertGreater(len(corps), 1000)

    def test_cues_json(self):
        r, corps = self.srv.get("/cues.json")
        self.assertEqual(r.status, 200)
        self.assertIn(b"tableaux", corps)

    def test_audio_complet(self):
        r, corps = self.srv.get("/audio/test.mp3")
        self.assertEqual(r.status, 200)
        self.assertEqual(corps, self.donnees)
        self.assertEqual(r.getheader("Content-Type"), "audio/mpeg")
        self.assertEqual(r.getheader("Accept-Ranges"), "bytes")

    def test_nom_encode(self):
        r, corps = self.srv.get("/audio/avec%20espace.mp3")
        self.assertEqual(r.status, 200)
        self.assertEqual(corps, b"abc")

    def test_range_debut_fin(self):
        r, corps = self.srv.get("/audio/test.mp3", {"Range": "bytes=10-19"})
        self.assertEqual(r.status, 206)
        self.assertEqual(corps, self.donnees[10:20])
        self.assertEqual(r.getheader("Content-Range"), "bytes 10-19/1024")

    def test_range_ouvert(self):
        r, corps = self.srv.get("/audio/test.mp3", {"Range": "bytes=1000-"})
        self.assertEqual(r.status, 206)
        self.assertEqual(corps, self.donnees[1000:])

    def test_range_suffixe(self):
        r, corps = self.srv.get("/audio/test.mp3", {"Range": "bytes=-24"})
        self.assertEqual(r.status, 206)
        self.assertEqual(corps, self.donnees[-24:])

    def test_range_hors_fichier(self):
        r, _ = self.srv.get("/audio/test.mp3", {"Range": "bytes=5000-6000"})
        self.assertEqual(r.status, 416)
        self.assertEqual(r.getheader("Content-Range"), "bytes */1024")

    def test_range_invalide(self):
        r, _ = self.srv.get("/audio/test.mp3", {"Range": "bytes=abc-def"})
        self.assertEqual(r.status, 400)

    def test_traversee_refusee(self):
        for chemin in ("/audio/../server.py", "/audio/%2e%2e/server.py", "/audio/..%2fserver.py"):
            r, _ = self.srv.get(chemin)
            self.assertIn(r.status, (403, 404), chemin)

    def test_fichier_absent(self):
        r, _ = self.srv.get("/audio/absent.mp3")
        self.assertEqual(r.status, 404)

    def test_autres_fichiers_non_servis(self):
        for chemin in ("/server.py", "/README.md", "/.git/config"):
            r, _ = self.srv.get(chemin)
            self.assertEqual(r.status, 404, chemin)

    def test_plages_multiples_ignorees(self):
        r, corps = self.srv.get("/audio/test.mp3", {"Range": "bytes=0-1,5-6"})
        self.assertEqual(r.status, 200)
        self.assertEqual(corps, self.donnees)

    def test_head_meme_routage(self):
        r, corps = self.srv.get("/audio/test.mp3", methode="HEAD")
        self.assertEqual(r.status, 200)
        self.assertEqual(r.getheader("Content-Length"), "1024")
        self.assertEqual(corps, b"")
        for chemin in ("/.git/config", "/server.py", "/.claude/settings.json"):
            r, _ = self.srv.get(chemin, methode="HEAD")
            self.assertEqual(r.status, 404, chemin)

    def test_entetes(self):
        r, _ = self.srv.get("/")
        self.assertEqual(r.getheader("Server"), "cue-player")
        self.assertEqual(r.getheader("X-Content-Type-Options"), "nosniff")
        self.assertEqual(r.version, 11)

    def test_pas_de_cache(self):
        r, _ = self.srv.get("/cues.json")
        self.assertIn("no-store", r.getheader("Cache-Control"))


class TestFichierCues(unittest.TestCase):
    def test_option_cues(self):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            f.write('{"tableaux": []}')
        srv = ServeurDeTest(tempfile.gettempdir())
        srv.httpd.RequestHandlerClass = server.creer_handler(tempfile.gettempdir(), "", f.name)
        srv.httpd.RequestHandlerClass.log_message = lambda *a: None
        try:
            r, corps = srv.get("/cues.json")
            self.assertEqual(corps, b'{"tableaux": []}')
            self.assertEqual(r.getheader("Content-Type"), "application/json")
        finally:
            srv.arreter()
            os.unlink(f.name)


class TestBandeau(unittest.TestCase):
    def test_bandeau_insere(self):
        srv = ServeurDeTest(tempfile.gettempdir(), banniere="TEST")
        try:
            r, corps = srv.get("/")
            self.assertEqual(r.status, 200)
            self.assertIn(b"#b00020", corps)
            self.assertIn(b">TEST</div>", corps)
        finally:
            srv.arreter()

    def test_bandeau_echappe(self):
        srv = ServeurDeTest(tempfile.gettempdir(), banniere="<script>alert(1)</script>")
        try:
            _, corps = srv.get("/")
            self.assertNotIn(b"<script>alert(1)", corps)
            self.assertIn(b"&lt;script&gt;alert(1)", corps)
        finally:
            srv.arreter()


if __name__ == "__main__":
    unittest.main()
