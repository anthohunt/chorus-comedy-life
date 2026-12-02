"""Checks that the sample cues.json is well formed and that every file it names is in sons/."""
import json
import os
import unittest

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLES_MORCEAU = {"name", "file", "fadeIn", "fadeOut", "endAt", "noAmbAfter", "ambUnder"}


class TestCues(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(RACINE, "cues.json"), encoding="utf-8") as f:
            cls.cues = json.load(f)

    def test_structure(self):
        self.assertIsInstance(self.cues.get("tableaux"), list)
        self.assertGreater(len(self.cues["tableaux"]), 0)
        for t in self.cues["tableaux"]:
            self.assertIsInstance(t["name"], str)
            self.assertIsInstance(t["songs"], list)
            if "ambVolume" in t:
                self.assertTrue(0 <= t["ambVolume"] <= 100)
            for s in t["songs"]:
                self.assertIsInstance(s["name"], str)
                self.assertIsInstance(s["file"], str)
                self.assertLessEqual(set(s), CLES_MORCEAU, s["name"])
                for cle in ("fadeIn", "fadeOut", "endAt"):
                    if cle in s:
                        self.assertGreaterEqual(s[cle], 0)

    def test_fichiers_presents(self):
        sons = os.path.join(RACINE, "sons")
        for t in self.cues["tableaux"]:
            noms = [s["file"] for s in t["songs"]]
            if t.get("ambiance"):
                noms.append(t["ambiance"])
            for nom in noms:
                self.assertTrue(os.path.isfile(os.path.join(sons, nom)), nom)


if __name__ == "__main__":
    unittest.main()
