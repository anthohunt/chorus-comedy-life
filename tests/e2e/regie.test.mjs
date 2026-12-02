// End-to-end tests of the desk in a real browser (Playwright + Chromium).
// Run: node --test tests/e2e/   (needs the `playwright` package and a Chromium build)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ici = path.dirname(fileURLToPath(import.meta.url));
const racine = path.resolve(ici, '..', '..');
const PORT = 8000 + Math.floor(Math.random() * 900);
const URL_REGIE = `http://127.0.0.1:${PORT}/`;

let serveur, navigateur;

before(async () => {
  serveur = spawn('python3', [path.join(racine, 'server.py'), '--port', String(PORT),
    '--cues', path.join(ici, 'cues-test.json')], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(URL_REGIE)).ok) break; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  navigateur = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});

after(async () => {
  await navigateur?.close();
  serveur?.kill();
});

async function ouvrir(options = {}) {
  const page = await navigateur.newPage(options);
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') erreurs.push(m.text()); });
  await page.goto(URL_REGIE);
  await page.waitForSelector('.song-row');
  page.erreurs = erreurs;
  return page;
}

const ligne = (page, nom) => page.locator('.song-row', { has: page.locator('.song-name', { hasText: nom }) });
const etat = page => page.evaluate(() => ({
  songPlaying, currentSongCue, selectedCue,
  ambPaused: audioAmb.paused, ambVol: audioAmb.volume,
  title: document.getElementById('nowTitle').textContent,
  status: document.getElementById('statusText').textContent,
}));
// Jump close to the end of the playing song so its fade-out starts at once
const versLaFin = (page, secondes) => page.evaluate(s => { audioSong.currentTime = audioSong.duration - s; }, secondes);
const attendre = async (page, fn, arg) => {
  try {
    await page.waitForFunction(fn, arg, { timeout: 10000 });
  } catch (e) {
    throw new Error(`timed out waiting for ${fn} — state: ${JSON.stringify(await etat(page))}`);
  }
};

test('loads without errors and builds one fader per scene with an ambience', async () => {
  const page = await ouvrir();
  assert.equal(await page.locator('.footer-amb-fader').count(), 2);
  assert.deepEqual(await page.locator('.footer-amb-fader').evaluateAll(f => f.map(x => x.value)), ['40', '60']);
  assert.deepEqual(page.erreurs, []);
  await page.close();
});

test('song names are shown as text, not HTML', async () => {
  const page = await ouvrir();
  assert.equal(await page.locator('.song-name b').count(), 0);
  assert.equal(await page.locator('.song-name').first().textContent(), 'Premier <b>morceau</b>');
  await page.close();
});

test('the side panel shows the playing song, not the next one', async () => {
  const page = await ouvrir();
  await ligne(page, 'Premier').click();
  await page.getByRole('button', { name: /Lecture/ }).click();
  await attendre(page, () => songPlaying);
  const e = await etat(page);
  assert.equal(e.title, 'Premier <b>morceau</b>');
  assert.match(await ligne(page, 'Silence après').locator('.badge').textContent(), /SUIVANT/);
  await page.close();
});

test('noAmbAfter keeps the ambience silent through the fade-out and after', async () => {
  const page = await ouvrir();
  await ligne(page, 'Silence après').click();
  await page.keyboard.press('Space');
  await attendre(page, () => songPlaying);
  await versLaFin(page, 2.5);
  await page.waitForTimeout(1500); // inside the fade-out
  assert.equal((await etat(page)).ambPaused, true);
  await attendre(page, () => !songPlaying);
  const e = await etat(page);
  assert.equal(e.ambPaused, true);
  assert.equal(e.status, 'Silence');
  assert.equal(e.title, 'Silence');
  await page.close();
});

test('without Amb the ambience stops under a song and comes back in its fade-out', async () => {
  const page = await ouvrir();
  await page.keyboard.press('Space'); // first cue = ambience of scene 1
  await attendre(page, () => !audioAmb.paused && selectedCue === 1);
  await page.keyboard.press('Space'); // next cue = first song
  await attendre(page, () => songPlaying && audioAmb.paused);
  await versLaFin(page, 2.5);
  await attendre(page, () => !audioAmb.paused);
  await attendre(page, () => !songPlaying);
  await attendre(page, () => Math.abs(audioAmb.volume - 0.4) < 0.02);
  assert.equal((await etat(page)).title, 'Ambiance');
  await page.close();
});

test('with Amb on, the ambience stays under the song at 15 % and comes back', async () => {
  const page = await ouvrir();
  await page.keyboard.press('Space');
  await attendre(page, () => !audioAmb.paused && selectedCue === 1);
  await ligne(page, 'Ambiance dessous').click();
  assert.equal(await ligne(page, 'Ambiance dessous').locator('.amb-under-btn.active').count(), 1);
  await page.keyboard.press('Space');
  await attendre(page, () => songPlaying);
  await attendre(page, () => !audioAmb.paused && Math.abs(audioAmb.volume - 0.4 * 0.15) < 0.01);
  await versLaFin(page, 2.5);
  await attendre(page, () => !songPlaying);
  await attendre(page, () => !audioAmb.paused && Math.abs(audioAmb.volume - 0.4) < 0.02);
  await page.close();
});

test('the Amb button toggles a song', async () => {
  const page = await ouvrir();
  const bouton = ligne(page, 'Premier').locator('.amb-under-btn');
  assert.equal(await bouton.getAttribute('aria-pressed'), 'false');
  await bouton.click();
  assert.equal(await bouton.getAttribute('aria-pressed'), 'true');
  await page.close();
});

test('the ☰ handle swaps two songs of the same scene', async () => {
  const page = await ouvrir();
  await ligne(page, 'Premier').locator('.drag-handle').dragTo(ligne(page, 'Silence après'));
  const noms = await page.locator('.song-name').allTextContents();
  assert.deepEqual(noms.slice(0, 2), ['Silence après', 'Premier <b>morceau</b>']);
  await page.close();
});

test('keyboard: arrows move the selection, Space plays, Escape stops', async () => {
  const page = await ouvrir();
  await page.keyboard.press('ArrowDown');
  assert.equal((await etat(page)).selectedCue, 1);
  await page.keyboard.press('ArrowUp');
  assert.equal((await etat(page)).selectedCue, 0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await attendre(page, () => songPlaying);
  await page.keyboard.press('Escape');
  await attendre(page, () => !songPlaying && audioAmb.paused);
  assert.equal((await etat(page)).status, 'Arrêté');
  await page.close();
});

test('endAt stops the song at the given second', async () => {
  const page = await ouvrir();
  await page.evaluate(() => { CUE_LIST[1].endAt = 3; CUE_LIST[1].fadeOut = 0; });
  await ligne(page, 'Premier').click();
  await page.keyboard.press('Space');
  await attendre(page, () => songPlaying);
  await attendre(page, () => !songPlaying);
  const t = await page.evaluate(() => audioSong.currentTime);
  assert.ok(t >= 2.9 && t < 3.6, `stopped at ${t}`);
  await page.close();
});

test('phone width: no horizontal scroll and the footer does not cover the list', async () => {
  const page = await ouvrir({ viewport: { width: 390, height: 844 } });
  const m = await page.evaluate(() => {
    const footer = document.querySelector('.footer-bar').getBoundingClientRect();
    const list = document.querySelector('.main');
    return { scrollW: document.documentElement.scrollWidth, footerH: footer.height,
      pad: parseFloat(getComputedStyle(list).paddingBottom) };
  });
  assert.ok(m.scrollW <= 390, `scrollWidth ${m.scrollW}`);
  assert.ok(m.pad >= m.footerH, `padding ${m.pad} < footer ${m.footerH}`);
  await page.close();
});

test('a missing cue list shows a clear error', async () => {
  const page = await navigateur.newPage();
  await page.route('**/cues.json', r => r.fulfill({ status: 500, body: '' }));
  await page.goto(URL_REGIE);
  await page.waitForSelector('.status-error');
  assert.match(await page.locator('#statusText').textContent(), /Erreur/);
  assert.match(await page.locator('#loadingBar').getAttribute('class'), /hidden/);
  await page.close();
});

test('static hosting: the desk plays from sons/ without server.py', async () => {
  const port = PORT + 1000;
  const statique = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'],
    { cwd: racine, stdio: 'ignore' });
  try {
    const page = await navigateur.newPage();
    for (let i = 0; ; i++) { // wait for the static server
      try { await page.goto(`http://127.0.0.1:${port}/cue-player.html`); break; } catch (e) {
        if (i > 50) throw e;
        await new Promise(r => setTimeout(r, 100));
      }
    }
    await page.waitForFunction(() => document.getElementById('loadingBar').classList.contains('hidden'));
    assert.equal(await page.evaluate(() => cachedFiles.size), 4);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await attendre(page, () => songPlaying && audioSong.currentTime > 0.5);
    await page.close();
  } finally {
    statique.kill();
  }
});
