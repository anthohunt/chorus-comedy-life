"""Runs outils/masteriser.sh on a generated tone and checks the output format, length and loudness.
Skipped when ffmpeg is not installed."""
import json
import os
import re
import shutil
import subprocess
import tempfile
import unittest

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(RACINE, "outils", "masteriser.sh")


def sonde(fichier):
    sortie = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration,bit_rate:stream=sample_rate,codec_name",
         "-of", "json", fichier], capture_output=True, text=True, check=True).stdout
    return json.loads(sortie)


def lufs(fichier):
    err = subprocess.run(["ffmpeg", "-nostats", "-i", fichier, "-af", "ebur128", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", err)[-1])


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "ffmpeg not installed")
class TestMasteriser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.entree = os.path.join(cls.tmp.name, "in.wav")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                        "sine=frequency=440:duration=20", "-af", "volume=-20dB", cls.entree], check=True)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def lancer(self, *args):
        return subprocess.run(["bash", SCRIPT, *args], capture_output=True, text=True)

    def test_format_et_volume(self):
        sortie = os.path.join(self.tmp.name, "out.mp3")
        r = self.lancer(self.entree, sortie)
        self.assertEqual(r.returncode, 0, r.stderr)
        info = sonde(sortie)
        self.assertEqual(info["streams"][0]["codec_name"], "mp3")
        self.assertEqual(info["streams"][0]["sample_rate"], "44100")
        self.assertAlmostEqual(int(info["format"]["bit_rate"]) / 1000, 256, delta=8)
        self.assertAlmostEqual(lufs(sortie), -14, delta=1.0)

    def test_coupe_et_fondus(self):
        sortie = os.path.join(self.tmp.name, "coupe.mp3")
        r = self.lancer(self.entree, sortie, "--debut", "2", "--fin", "12",
                        "--fondu-entree", "1", "--fondu-sortie", "3")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertAlmostEqual(float(sonde(sortie)["format"]["duration"]), 10, delta=0.2)

    def test_enchainer(self):
        sortie = os.path.join(self.tmp.name, "enchaine.mp3")
        r = self.lancer("--enchainer", self.entree, self.entree, sortie, "--duree-fondu", "4")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertAlmostEqual(float(sonde(sortie)["format"]["duration"]), 36, delta=0.3)

    def test_option_inconnue(self):
        r = self.lancer(self.entree, os.path.join(self.tmp.name, "x.mp3"), "--inconnue", "1")
        self.assertNotEqual(r.returncode, 0)

    def test_aide_sans_argument(self):
        r = self.lancer()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("masteriser.sh ENTREE", r.stdout)
        self.assertNotIn("set -euo", r.stdout)

    def test_valeur_manquante(self):
        r = self.lancer(self.entree, os.path.join(self.tmp.name, "x.mp3"), "--debut")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("valeur manquante", r.stderr)

    def test_valeur_non_numerique(self):
        r = self.lancer(self.entree, os.path.join(self.tmp.name, "x.mp3"), "--fondu-sortie", "1); print(1")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("valeur numérique attendue", r.stderr)


if __name__ == "__main__":
    unittest.main()
