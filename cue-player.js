// Sound desk — behaviour of cue-player.html: cue list, playback, fades, ambience, keyboard
// ═══════════════════════════════════════════════════
// DATA (French field names come from cues.json: tableau = scene)
// ═══════════════════════════════════════════════════

let TABLEAUX = []; // chargé depuis cues.json au démarrage (voir INIT)

// Build flat list: one ambiance per tableau, then all its songs
const CUE_LIST = []; // { type:'song'|'amb', ... }

function construireListe() {
TABLEAUX.forEach((tab, ti) => {
  // One ambiance row per tableau that has one
  if (tab.ambiance) CUE_LIST.push({
    type: 'amb',
    tableau: ti,
    name: 'Ambiance — ' + tab.name,
    file: tab.ambiance,
    volume: tab.ambVolume !== undefined ? tab.ambVolume : 30,
  });
  // Songs
  tab.songs.forEach((song, si) => {
    CUE_LIST.push({
      type: 'song',
      tableau: ti,
      songIndex: si,
      name: song.name,
      file: song.file,
      volume: 100,
      fadeIn: song.fadeIn || 0,   // seconds, 0 = instant
      fadeOut: song.fadeOut !== undefined ? song.fadeOut : 8,  // seconds, default 8s fade-out; explicit 0 = hard cut
      ambUnder: song.ambUnder || false, // keep the ambiance under this song at AMB_DUCK of its volume
      ambTableau: song.ambTableau !== undefined ? song.ambTableau : ti, // which tableau's ambiance to use
      endAt: song.endAt || 0, // stop song at this time (seconds), 0 = play full
      ambDuringIntro: song.ambDuringIntro || false, // keep ambient at full volume during fadeIn, then fade out
      noAmbAfter: song.noAmbAfter || false, // do NOT resume ambiance after this song ends (silence to next cue)
      ambIntroDrop: song.ambIntroDrop || 1, // with ambDuringIntro: drop the ambiance to this fraction at once
    });
  });
});
}


// ═══════════════════════════════════════════════════
// PRELOAD — every audio file is downloaded once and played from memory
// ═══════════════════════════════════════════════════

const cachedFiles = new Set();
const audioBlobs = {}; // file -> blob: URL, so playback no longer depends on the server
let cacheTotal = 0;
let cacheDone = 0;

function audioUrl(f, ci) {
  // A file dropped from the computer has its own blob URL
  if (ci !== undefined && CUE_LIST[ci] && CUE_LIST[ci].blobUrl) return CUE_LIST[ci].blobUrl;
  return audioBlobs[f] || 'audio/' + encodeURIComponent(f);
}

async function preloadAudio() {
  // Earlier versions kept a persistent copy that was never revalidated: drop it
  if ('caches' in window) caches.delete('chorus-audio-v2').catch(() => {});
  const fileList = [...new Set(CUE_LIST.map(c => c.file))];
  cacheTotal = fileList.length;

  const loadEl = document.getElementById('loadingFill');
  const loadPct = document.getElementById('loadingPct');
  const loadText = document.getElementById('loadingText');

  for (const f of fileList) {
    loadText.textContent = `Chargement : ${f.substring(0, 40)}…`;
    try {
      let resp = await fetch(audioUrl(f));
      // Static hosting (no server.py, e.g. GitHub Pages): the files sit in sons/ next to the page
      if (resp.status === 404) resp = await fetch('sons/' + encodeURIComponent(f));
      if (resp.ok) {
        audioBlobs[f] = URL.createObjectURL(await resp.blob());
        cachedFiles.add(f);
      } else {
        console.warn('Audio file not loaded:', f, resp.status);
      }
    } catch (e) {
      console.warn('Audio file not loaded:', f, e);
    }
    cacheDone++;
    const pct = Math.round(cacheDone / cacheTotal * 100);
    loadEl.style.width = pct + '%';
    loadPct.textContent = pct + '%';
    render();
  }

  document.getElementById('loadingBar').classList.add('hidden');
  // Only stomp the status if nothing has happened yet (user hasn't clicked Lecture).
  const sb = document.getElementById('statusBar');
  if (sb && sb.classList.contains('status-stopped') && !songPlaying && !ambPlaying && !songPaused && !ambPaused && currentSongCue < 0 && currentAmbCue < 0) {
    setStatus('stopped', 'Prêt', `${cachedFiles.size}/${cacheTotal} fichiers en mémoire`);
  }

  // Now load durations for all songs
  await loadAllDurations();
}

// ═══════════════════════════════════════════════════
// DURATIONS — load metadata for all songs
// ═══════════════════════════════════════════════════

const songDurations = {}; // file -> duration in seconds

function loadDuration(file) {
  return new Promise(resolve => {
    if (songDurations[file]) { resolve(songDurations[file]); return; }
    const tmp = new Audio();
    tmp.preload = 'metadata';
    let done = false; // prevent double-call
    const onDone = (dur) => {
      if (done) return; // guard against second call
      done = true;
      tmp.removeEventListener('loadedmetadata', onMeta);
      tmp.removeEventListener('error', onErr);
      tmp.src = '';
      resolve(dur);
    };
    const onMeta = () => { songDurations[file] = tmp.duration; onDone(tmp.duration); };
    const onErr = () => onDone(0);
    tmp.addEventListener('loadedmetadata', onMeta);
    tmp.addEventListener('error', onErr);
    tmp.src = audioUrl(file);
    setTimeout(() => onDone(0), 5000);
  });
}

async function loadAllDurations() {
  // Load sequentially — browsers throttle concurrent Audio loads
  const files = [];
  const seen = new Set();
  CUE_LIST.forEach(c => {
    if (c.type === 'song' && !seen.has(c.file)) {
      seen.add(c.file);
      files.push(c.file);
    }
  });

  for (const f of files) {
    await loadDuration(f);
    // Update bars for this file immediately
    CUE_LIST.forEach((cue, ci) => {
      if (cue.type === 'song' && cue.file === f) updateSongBar(ci);
    });
  }
}

// "Tableau 1 — Vent" -> "Vent"
function sceneShortName(t) {
  const name = TABLEAUX[t].name;
  return name.split(' — ')[1] || name;
}

// Effective length of a song: the file, cut at endAt if set
function effectiveDuration(cue, fileDuration) {
  return (cue.endAt > 0) ? Math.min(cue.endAt, fileDuration) : fileDuration;
}

// Blue (fade-in) and yellow (fade-out) zones of a song's bar, and of the side panel if it is playing
function drawFadeZones(ci, d) {
  const cue = CUE_LIST[ci];
  const fadeInPct = (cue.fadeIn || 0) / d * 100;
  const fadeOutPct = (cue.fadeOut || 0) / d * 100;
  const zones = [['spz-in-' + ci, fadeInPct], ['spz-out-' + ci, fadeOutPct]];
  if (ci === currentSongCue) zones.push(['progZoneIn', fadeInPct], ['progZoneOut', fadeOutPct]);
  zones.forEach(([id, pct]) => {
    const z = document.getElementById(id);
    if (z) { z.style.display = pct > 0 ? '' : 'none'; z.style.width = pct + '%'; }
  });
}

function updateSongBar(ci) {
  const cue = CUE_LIST[ci];
  if (!cue || cue.type !== 'song') return;
  const rawD = songDurations[cue.file];
  if (!rawD || rawD <= 0) return;
  const d = effectiveDuration(cue, rawD);
  const remT = document.getElementById('spt-rem-' + ci);
  if (remT) remT.textContent = formatTime(d);
  drawFadeZones(ci, d);
}

// Back to the idle look: empty bar, full length shown
function resetSongBar(ci) {
  const fill = document.getElementById('spf-' + ci);
  const elT = document.getElementById('spt-el-' + ci);
  if (fill) fill.style.width = '0%';
  if (elT) elT.textContent = '0:00';
  updateSongBar(ci);
}


// ═══════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════

const audioAmb = document.getElementById('audioAmbiance');
const audioSong = document.getElementById('audioSong');
let currentSongCue = -1;
let currentAmbCue = -1;
let selectedCue = -1;  // selected (highlighted) cue (song or amb), ready to play
let songPlaying = false;
let songPaused = false;
let ambPlaying = false;
let ambPaused = false;
let switchingTrack = false; // guard: playSong is transitioning between tracks
let activeFades = new Map();
let autoFadeStarted = false;
const AMB_DUCK = 0.15; // ambiance level under a song whose Amb button is on

// ═══════════════════════════════════════════════════
// STATUS BAR
// ═══════════════════════════════════════════════════

function setStatus(type, text, detail) {
  const bar = document.getElementById('statusBar');
  bar.className = 'status-bar status-' + type;
  document.getElementById('statusText').textContent = text;
  document.getElementById('statusDetail').textContent = detail || '';

  // Side panel state badge
  const stateEl = document.getElementById('nowState');
  stateEl.className = 'now-state state-' + type;
  stateEl.textContent = text;
}

// ═══════════════════════════════════════════════════
// AUDIO
// ═══════════════════════════════════════════════════

const fadeResolvers = new Map(); // track resolve callbacks for cancellation

function cancelFade(key) {
  if (activeFades.has(key)) {
    clearInterval(activeFades.get(key));
    activeFades.delete(key);
  }
  if (fadeResolvers.has(key)) {
    fadeResolvers.get(key)();
    fadeResolvers.delete(key);
  }
}

function fadeAudio(el, from, to, durationMs) {
  const key = el.id;
  cancelFade(key); // resolve old promise before starting new fade
  return new Promise(resolve => {
    if (durationMs <= 0) {
      el.volume = Math.max(0, Math.min(1, to));
      resolve();
      return;
    }
    const step = 25;
    const steps = Math.ceil(durationMs / step);
    const delta = (to - from) / steps;
    let i = 0;
    fadeResolvers.set(key, resolve); // store resolve ref
    const iv = setInterval(() => {
      i++;
      el.volume = Math.max(0, Math.min(1, from + delta * i));
      if (i >= steps) {
        clearInterval(iv);
        activeFades.delete(key);
        fadeResolvers.delete(key);
        el.volume = Math.max(0, Math.min(1, to));
        resolve();
      }
    }, step);
    activeFades.set(key, iv);
  });
}

// ─── Selection ───

function selectSong(cueIdx) {
  const cue = CUE_LIST[cueIdx];
  if (!cue) return;
  selectedCue = cueIdx;

  // The side panel shows what is playing; it only shows the selection when nothing plays
  if (!songPlaying && !songPaused && !ambPlaying) {
    document.getElementById('nowTitle').textContent = cue.name;
    document.getElementById('nowSub').textContent = cue.type === 'song'
      ? `${TABLEAUX[cue.tableau].name} — Morceau ${cue.songIndex + 1}`
      : `${TABLEAUX[cue.tableau].name} — Ambiance`;
    setStatus('stopped', 'Sélectionné', cue.name);
  }
  render();
}

function findNextSong(fromCueIdx) {
  for (let i = fromCueIdx + 1; i < CUE_LIST.length; i++) {
    if (CUE_LIST[i].type === 'song') return i;
  }
  return -1;
}

// Find next cue of any type (used for auto-advance after Play click)
function findNextCue(fromCueIdx) {
  if (fromCueIdx + 1 < CUE_LIST.length) return fromCueIdx + 1;
  return -1;
}

// ─── Ambiance ───

async function playAmbiance(cueIdx, fadeInMs) {
  fadeInMs = fadeInMs || 0;
  const cue = CUE_LIST[cueIdx];
  if (!cue || cue.type !== 'amb') return;
  ambPaused = false; // starting fresh — clear any paused state
  const targetVol = cue.volume / 100;

  // Already playing same file? Fade to target volume
  if (ambPlaying && currentAmbCue >= 0 && CUE_LIST[currentAmbCue].file === cue.file && !audioAmb.paused) {
    if (fadeInMs > 0) {
      fadeAudio(audioAmb, audioAmb.volume, targetVol, fadeInMs);
    } else {
      audioAmb.volume = targetVol;
    }
    currentAmbCue = cueIdx;
    if (!songPlaying && !songPaused) {
      const tabName = sceneShortName(cue.tableau);
      setStatus('ambiance', 'Ambiance', tabName + ' (boucle)');
      document.getElementById('nowTitle').textContent = 'Ambiance';
      document.getElementById('nowSub').textContent = tabName;
    }
    render();
    return;
  }

  // Fade out old
  if (!audioAmb.paused) {
    await fadeAudio(audioAmb, audioAmb.volume, 0, 800);
    audioAmb.pause();
  }

  audioAmb.src = audioUrl(cue.file, cueIdx);
  if (fadeInMs > 0) {
    audioAmb.volume = 0;
  } else {
    audioAmb.volume = targetVol;
  }
  currentAmbCue = cueIdx;
  try {
    await audioAmb.play();
    ambPlaying = true; // set after successful play()
  } catch (e) {
    ambPlaying = false; // reset on failure
    currentAmbCue = -1;
    return;
  }
  if (fadeInMs > 0) {
    fadeAudio(audioAmb, 0, targetVol, fadeInMs);
  }

  if (!songPlaying && !songPaused) {
    const tabName = sceneShortName(cue.tableau);
    setStatus('ambiance', 'Ambiance', tabName + ' (boucle)');
    document.getElementById('nowTitle').textContent = 'Ambiance';
    document.getElementById('nowSub').textContent = tabName;
    document.getElementById('progressWrap').style.visibility = 'hidden';
  }
  render();
}

// ─── Tableau ambiance volume (footer faders) ───

function buildFooterFaders() {
  const box = document.getElementById('footerAmb');
  TABLEAUX.forEach((tab, t) => {
    const ci = CUE_LIST.findIndex(c => c.type === 'amb' && c.tableau === t);
    if (ci < 0) return;
    const vol = CUE_LIST[ci].volume;
    const label = document.createElement('span');
    label.className = 'footer-amb-label ' + (t % 2 ? 't2' : 't1');
    label.id = 'footerAmbLabel-' + t;
    label.textContent = 'T' + (t + 1);
    const fader = document.createElement('input');
    Object.assign(fader, { type: 'range', className: 'footer-amb-fader', id: 'footerAmb-' + t, min: 0, max: 100, value: vol,
      title: `Volume de l'ambiance du tableau ${t + 1}, en temps réel si elle joue.` });
    fader.setAttribute('aria-label', `Volume de l'ambiance du tableau ${t + 1}`);
    fader.oninput = () => setTableauAmbVolume(t, fader.value);
    const val = document.createElement('span');
    val.className = 'footer-amb-val';
    val.id = 'footerAmbVal-' + t;
    val.textContent = vol + '%';
    box.append(label, fader, val);
  });
}

function setTableauAmbVolume(tableau, value) {
  const vol = parseInt(value);
  // Update all amb cues for this tableau
  CUE_LIST.forEach((cue, ci) => {
    if (cue.type === 'amb' && cue.tableau === tableau) {
      cue.volume = vol;
      // Update the inline fader if it exists
      const fader = document.querySelector(`#row-${ci} .amb-fader`);
      if (fader) { fader.value = vol; fader.setAttribute('value', vol); }
      const av = document.getElementById('av-' + ci);
      if (av) av.textContent = vol + '%';
    }
  });
  // Update the footer fader
  const valEl = document.getElementById('footerAmbVal-' + tableau);
  if (valEl) valEl.textContent = vol + '%';
  const footerFader = document.getElementById('footerAmb-' + tableau);
  if (footerFader) footerFader.value = vol;
  // Live-update if this tableau's ambiance is currently playing
  if (ambPlaying && currentAmbCue >= 0 && CUE_LIST[currentAmbCue].tableau === tableau) {
    const targetVol = vol / 100;
    // If ducked under a song, scale the duck proportionally
    if (songPlaying && CUE_LIST[currentSongCue] && CUE_LIST[currentSongCue].ambUnder) {
      audioAmb.volume = targetVol * AMB_DUCK;
    } else {
      audioAmb.volume = targetVol;
    }
  }
}

// ─── Morceaux ───

// Internal halt — just stops audio, no side effects (no ambiance resume, no next-song select)
async function _haltSong(immediate) {
  if (!songPlaying && !songPaused) return;
  cancelFade('audioSong'); // cancel any in-progress fade
  const cueIdx = currentSongCue;
  const cue = CUE_LIST[cueIdx];

  if (!immediate) {
    const fadeOutMs = cue ? (cue.fadeOut || 0) * 1000 : 0;
    if (fadeOutMs > 0 && !audioSong.paused) {
      await fadeAudio(audioSong, audioSong.volume, 0, fadeOutMs);
    }
  }
  audioSong.pause();
  audioSong.currentTime = 0;
  songPlaying = false;
  songPaused = false;
  autoFadeStarted = false;

  resetSongBar(cueIdx);

  document.getElementById('progressWrap').style.visibility = 'hidden';
  document.getElementById('progressFill').style.width = '0%';
  document.getElementById('progressFill').classList.remove('fading');
  currentSongCue = -1;
}

async function playSong(cueIdx) {
  const cue = CUE_LIST[cueIdx];
  if (!cue || cue.type !== 'song') return;

  switchingTrack = true; // prevent ended handler from interfering during transition

  // Also halt if song is paused
  if (songPlaying || songPaused) await _haltSong(true); // immediate halt, no side effects

  // Handle ambiance: stop during song, crossfade back at end
  cancelFade('audioAmb');

  // If switching tableaux, stop old ambient immediately
  const songTabAmb = findTableauAmb(cueIdx);
  if (currentAmbCue >= 0 && songTabAmb >= 0 && currentAmbCue !== songTabAmb && !audioAmb.paused) {
    audioAmb.pause();
    ambPlaying = false;
  }

  if (cue.ambDuringIntro) {
    // Ambient plays during intro (fadeIn period), then fades to 0
    // ambIntroDrop: if set (e.g. 0.5), immediately drop ambient to that fraction
    const dropFactor = cue.ambIntroDrop || 1; // 1 = no sudden drop (normal)
    if (!audioAmb.paused && ambPlaying) {
      const ambCue = currentAmbCue >= 0 ? CUE_LIST[currentAmbCue] : null;
      const startVol = (ambCue ? ambCue.volume / 100 : 0.3) * dropFactor;
      if (dropFactor < 1) audioAmb.volume = startVol; // immediate drop
      const introFadeMs = (cue.fadeIn || 12) * 1000;
      fadeAudio(audioAmb, startVol, 0, introFadeMs);
      setTimeout(() => {
        if (audioAmb.volume < 0.01 && currentSongCue === cueIdx) {
          audioAmb.pause();
          ambPlaying = false;
          render();
        }
      }, introFadeMs + 100);
    } else {
      // No ambient playing — start it then fade out
      if (songTabAmb >= 0) {
        await playAmbiance(songTabAmb, 0);
        const ambCue = CUE_LIST[songTabAmb];
        const startVol = (ambCue ? ambCue.volume / 100 : 0.3) * dropFactor;
        audioAmb.volume = startVol;
        const introFadeMs = (cue.fadeIn || 12) * 1000;
        fadeAudio(audioAmb, startVol, 0, introFadeMs);
        setTimeout(() => {
          if (audioAmb.volume < 0.01 && currentSongCue === cueIdx) {
            audioAmb.pause();
            ambPlaying = false;
            render();
          }
        }, introFadeMs + 100);
      }
    }
  } else if (!audioAmb.paused && cue.ambUnder) {
    // Amb on: keep the ambiance under the song at AMB_DUCK of its volume
    const ambCue = currentAmbCue >= 0 ? CUE_LIST[currentAmbCue] : null;
    const ambFadeMs = (cue.fadeIn || 0) > 0 ? (cue.fadeIn * 1000) : 400;
    fadeAudio(audioAmb, audioAmb.volume, (ambCue ? ambCue.volume / 100 : 0.3) * AMB_DUCK, ambFadeMs);
  } else if (!audioAmb.paused) {
    // Crossfade: fade out ambient over the song's fade-in duration (or 400ms if no fade-in)
    const ambFadeMs = (cue.fadeIn || 0) > 0 ? (cue.fadeIn * 1000) : 400;
    fadeAudio(audioAmb, audioAmb.volume, 0, ambFadeMs);
    // Pause ambient after fade completes
    setTimeout(() => {
      if (audioAmb.volume < 0.01 && currentSongCue === cueIdx) {
        audioAmb.pause();
        ambPlaying = false;
        render();
      }
    }, ambFadeMs + 100);
  }

  currentSongCue = cueIdx;
  // Note: don't overwrite selectedCue here — caller (globalPlay) advances it to the next cue
  songPaused = false;
  ambPaused = false; // starting a song clears any paused ambiance state
  autoFadeStarted = false;
  const targetVol = cue.volume / 100;
  const fadeInMs = (cue.fadeIn || 0) * 1000;

  audioSong.src = audioUrl(cue.file, cueIdx);

  setStatus('playing', 'Lecture', cue.name);

  try {
    if (fadeInMs > 0) {
      audioSong.volume = 0;
      await audioSong.play();
      songPlaying = true;
      fadeAudio(audioSong, 0, targetVol, fadeInMs);
    } else {
      audioSong.volume = targetVol;
      await audioSong.play();
      songPlaying = true;
    }
  } catch (e) {
    // play() rejected — reset state
    songPlaying = false;
    currentSongCue = -1;
    switchingTrack = false;
    setStatus('stopped', 'Erreur lecture', cue.name);
    render();
    return;
  }

  switchingTrack = false; // transition complete — ended handler can fire normally again

  document.getElementById('nowTitle').textContent = cue.name;
  document.getElementById('nowSub').textContent =
    `${TABLEAUX[cue.tableau].name} — Morceau ${cue.songIndex + 1}`;
  document.getElementById('progressWrap').style.visibility = 'visible';
  document.getElementById('progressFill').classList.remove('fading');
  render();
}

// stopSong accepts {resumeAmbiance} option — defaults to true for user-initiated stops
async function stopSong(cueIdx, opts) {
  if (!songPlaying && !songPaused) return;
  opts = opts || {};
  const resumeAmb = opts.resumeAmbiance !== false;

  await _haltSong(opts.immediate || false);

  // Resume ambiance for this tableau (only if not called from globalStop AND not noAmbAfter)
  const stoppedCue = CUE_LIST[cueIdx];
  if (resumeAmb && !(stoppedCue && stoppedCue.noAmbAfter)) {
    const nextAmb = findTableauAmb(cueIdx);
    if (nextAmb >= 0) {
      if (!audioAmb.paused && ambPlaying) {
        // Already playing (ducked) — smoothly restore volume
        const ambCue = CUE_LIST[nextAmb];
        await fadeAudio(audioAmb, audioAmb.volume, ambCue ? ambCue.volume / 100 : 0.3, 1500);
      } else {
        await playAmbiance(nextAmb, 1500);
      }
    }
  }

  // Select next song
  const nextSong = findNextSong(cueIdx);
  if (nextSong >= 0) {
    selectSong(nextSong);
  }

  render();
}

// Back to the "during the song" ambiance: ducked if Amb is on, otherwise stopped
function duckOrStopAmbiance(cue) {
  if (audioAmb.paused) return;
  if (cue && cue.ambUnder && currentAmbCue >= 0) {
    audioAmb.volume = CUE_LIST[currentAmbCue].volume / 100 * AMB_DUCK;
  } else {
    audioAmb.pause();
    ambPlaying = false;
  }
}

// Find the ambiance cue for the same tableau as the given song cue
function findTableauAmb(songCueIdx) {
  const cue = CUE_LIST[songCueIdx];
  if (!cue) return -1;
  // Use ambTableau if set (allows a song to use a different tableau's ambiance)
  const tab = cue.ambTableau !== undefined ? cue.ambTableau : cue.tableau;
  for (let i = 0; i < CUE_LIST.length; i++) {
    if (CUE_LIST[i].type === 'amb' && CUE_LIST[i].tableau === tab) return i;
  }
  return -1;
}

// Song ended naturally
audioSong.addEventListener('ended', () => {
  if (currentSongCue < 0) return; // guard against stale ended events
  if (switchingTrack) return; // guard: playSong is transitioning — ignore stale ended from old track
  const cueIdx = currentSongCue;

  resetSongBar(cueIdx);
  const cueRef = CUE_LIST[cueIdx];

  songPlaying = false;
  songPaused = false;
  autoFadeStarted = false;
  currentSongCue = -1;
  document.getElementById('progressWrap').style.visibility = 'hidden';
  document.getElementById('progressFill').style.width = '0%';
  document.getElementById('progressFill').classList.remove('fading');

  // Resume ambiance — smooth fade if it was ducked (ambUnder)
  // Skip entirely if the song was flagged noAmbAfter (silence after).
  const noAmbAfter = cueRef && cueRef.noAmbAfter;
  const nextAmb = noAmbAfter ? -1 : findTableauAmb(cueIdx);
  if (nextAmb >= 0) {
    if (!audioAmb.paused && ambPlaying) {
      // Already playing (ducked under song) — smoothly restore volume
      const ambCue = CUE_LIST[nextAmb];
      fadeAudio(audioAmb, audioAmb.volume, ambCue ? ambCue.volume / 100 : 0.3, 1500);
    } else {
      playAmbiance(nextAmb, 1500);
    }
  }

  // Selection: should already be advanced by globalPlay (caller). Only fix if not advanced.
  if (selectedCue <= cueIdx) {
    const nextCue = findNextCue(cueIdx);
    if (nextCue >= 0) {
      selectSong(nextCue);
    } else {
      selectedCue = -1;
      setStatus('ambiance', 'Ambiance', 'Fin de la liste');
    }
  }

  // Update status to ambiance if no next song is playing
  if (nextAmb >= 0) {
    const ambCue = CUE_LIST[nextAmb];
    if (ambCue) {
      const tabName = sceneShortName(ambCue.tableau);
      setStatus('ambiance', 'Ambiance', tabName + ' (boucle)');
      document.getElementById('nowTitle').textContent = 'Ambiance';
      document.getElementById('nowSub').textContent = tabName;
    }
  } else if (noAmbAfter) {
    // An ambiance kept under the song (Amb on) must not survive into the silence
    if (!audioAmb.paused) fadeAudio(audioAmb, audioAmb.volume, 0, 300).then(() => { audioAmb.pause(); ambPlaying = false; render(); });
    setStatus('stopped', 'Silence', 'Fin du morceau — aucune ambiance');
    document.getElementById('nowTitle').textContent = 'Silence';
    document.getElementById('nowSub').textContent = selectedCue >= 0 ? 'Suivant : ' + CUE_LIST[selectedCue].name : '';
  }

  render();
});

// ─── Global controls ───

async function globalPlay() {
  // Don't restart if already playing the selected song
  if (songPlaying && currentSongCue === selectedCue) return;

  // Resume from pause
  if (songPaused) {
    // If paused during auto fade-out, reset fade state
    if (autoFadeStarted) {
      autoFadeStarted = false;
      const cue = CUE_LIST[currentSongCue];
      if (cue) audioSong.volume = cue.volume / 100;
      // Stop ambiance that was crossfading in
      duckOrStopAmbiance(cue);
      document.getElementById('progressFill').classList.remove('fading');
    }
    // An ambiance kept under the song was paused with it
    const pausedCue = CUE_LIST[currentSongCue];
    if (pausedCue && pausedCue.ambUnder && ambPlaying && audioAmb.paused) audioAmb.play().catch(() => {});
    try {
      await audioSong.play();
      songPaused = false;
      songPlaying = true;
      const cue = CUE_LIST[currentSongCue];
      if (cue) setStatus('playing', 'Lecture', cue.name);
      render();
    } catch (e) { /* play rejected — stay paused */ }
    return;
  }
  // Resume ambiance from pause (no song was paused)
  if (ambPaused) {
    try {
      await audioAmb.play();
      ambPaused = false;
      ambPlaying = true;
      const ambCue = currentAmbCue >= 0 ? CUE_LIST[currentAmbCue] : null;
      if (ambCue) {
        const tabName = sceneShortName(ambCue.tableau);
        setStatus('ambiance', 'Ambiance', tabName + ' (boucle)');
      }
      render();
    } catch (e) { /* play rejected — stay paused */ }
    return;
  }
  // Play the selected cue (song or amb)
  if (selectedCue >= 0 && CUE_LIST[selectedCue]) {
    const cue = CUE_LIST[selectedCue];
    const playedIdx = selectedCue;
    if (cue.type === 'song') {
      await playSong(playedIdx);
    } else if (cue.type === 'amb') {
      await playAmbiance(playedIdx, 1500);
    }
    // Auto-advance selection to next cue (any type)
    const next = findNextCue(playedIdx);
    if (next >= 0) selectSong(next);
    return;
  }
  // Nothing selected — select first cue
  if (CUE_LIST.length > 0) selectSong(0);
}

function globalPause() {
  // Case 1: a song is playing — pause song (and ambiance if crossfading)
  if (songPlaying && !audioSong.paused) {
    cancelFade('audioSong'); // cancel in-progress fades
    cancelFade('audioAmb');  // cancel ambiance crossfade too
    audioSong.pause();
    if (!audioAmb.paused) { audioAmb.pause(); } // Pause ambiance crossfade if started during auto-fade
    songPaused = true;
    songPlaying = false;
    const cue = CUE_LIST[currentSongCue];
    setStatus('paused', 'En pause', cue ? cue.name : '');
    render();
    return;
  }
  // Case 2: only ambiance is playing — pause ambiance
  if (ambPlaying && !audioAmb.paused) {
    cancelFade('audioAmb');
    audioAmb.pause();
    ambPaused = true;
    ambPlaying = false;
    const ambCue = currentAmbCue >= 0 ? CUE_LIST[currentAmbCue] : null;
    setStatus('paused', 'En pause', ambCue ? ambCue.name : 'Ambiance');
    render();
  }
}

async function globalStop() {
  if (songPlaying || songPaused) await stopSong(currentSongCue, { resumeAmbiance: false, immediate: true });
  // Stop ambiance — fadeout if playing, immediate clear if paused
  cancelFade('audioAmb');
  if (ambPlaying && !audioAmb.paused) {
    await fadeAudio(audioAmb, audioAmb.volume, 0, 800);
    audioAmb.pause();
  }
  ambPlaying = false;
  ambPaused = false;
  currentSongCue = -1;
  currentAmbCue = -1;
  selectedCue = -1;
  setStatus('stopped', 'Arrêté', '');
  document.getElementById('nowTitle').textContent = '—';
  document.getElementById('nowSub').textContent = '';
  document.getElementById('progressWrap').style.visibility = 'hidden';
  render();
}

// ═══════════════════════════════════════════════════
// USER INTERFACE
// ═══════════════════════════════════════════════════

const AMB_ON_TITLE = "Amb activé : l'ambiance reste sous ce morceau à 15 % de son volume. Cliquer pour désactiver (prend effet au prochain lancement).";
const AMB_OFF_TITLE = "Amb désactivé : l'ambiance s'arrête pendant ce morceau. Cliquer pour activer (prend effet au prochain lancement).";

// Build DOM once, then update state with lightweight updateUI()
let domBuilt = false;
const rowEls = {}; // ci -> DOM element

function buildDOM() {
  const el = document.getElementById('cueList');
  el.innerHTML = '';
  let lastTableau = -1;

  CUE_LIST.forEach((cue, ci) => {
    if (cue.tableau !== lastTableau) {
      lastTableau = cue.tableau;
      const hdr = document.createElement('div');
      hdr.className = 'tableau-header ' + (cue.tableau === 0 ? 't1' : 't2');
      hdr.textContent = TABLEAUX[cue.tableau].name;
      el.appendChild(hdr);
    }

    if (cue.type === 'amb') {
      const row = document.createElement('div');
      row.className = 'amb-row';
      row.id = 'row-' + ci;
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-label', cue.name);
      row.innerHTML = `
        <span class="amb-icon" id="amb-icon-${ci}" title="Ambiance sonore de ce tableau — joue en boucle sous les morceaux si le bouton Amb est activé">&#9835;</span>
        <span class="amb-name" title="Fichier audio : ${esc(cue.file)}">Ambiance</span>
        <span class="amb-status" id="amb-status-${ci}" style="display:none" title="L'ambiance joue en boucle continue sous les morceaux">BOUCLE</span>
        <span style="flex:1"></span>
        <input type="range" class="amb-fader" min="0" max="100" value="${cue.volume}" data-ci="${ci}" aria-label="Volume de l'ambiance" title="Volume de l'ambiance pour ce tableau (0–100%). Se synchronise avec le fader T1/T2 du pied de page.">
        <span class="amb-fader-val" id="av-${ci}" title="Valeur actuelle du volume de l'ambiance">${cue.volume}%</span>
      `;
      el.appendChild(row);
      rowEls[ci] = row;
    } else {
      const row = document.createElement('div');
      row.className = 'song-row';
      row.id = 'row-' + ci;
      row.tabIndex = 0;
      row.setAttribute('role', 'button');
      row.setAttribute('aria-label', `Morceau ${cue.songIndex + 1} : ${cue.name}`);
      row.innerHTML = `
        <span class="drag-handle" draggable="true" title="Glisser sur un autre morceau du même tableau pour échanger leurs places">&#9776;</span>
        <span class="song-num" title="Position du morceau dans le tableau">${cue.songIndex + 1}</span>
        <span class="cache-dot" id="cd-${ci}" title="Gris = pas encore chargé, vert = en mémoire, prêt à jouer"></span>
        <span class="song-name" title="Cliquer pour sélectionner ce morceau (surligné en jaune), puis Lecture ou Espace pour le lancer">${esc(cue.name)}</span>
        ${cue.isLocal ? '<span class="local-badge" title="Fichier ajouté depuis votre ordinateur par glisser-déposer — disparaîtra au rechargement de la page">LOCAL</span>' : ''}
        <span class="badge" id="badge-${ci}" style="display:none"></span>
        <button class="amb-under-btn${cue.ambUnder ? ' active' : ''}" data-ci="${ci}" data-act="amb-under" aria-pressed="${cue.ambUnder}" title="${cue.ambUnder ? AMB_ON_TITLE : AMB_OFF_TITLE}">&#9835; Amb</button>
        <span class="fade-group" title="Fondu d'entrée : le volume monte progressivement pendant cette durée au début du morceau">
          <span class="fade-label">Entrée</span>
          <input type="number" class="fade-input" min="0" max="30" step="0.5" value="${cue.fadeIn}" data-ci="${ci}" data-field="fadeIn" aria-label="Fondu d'entrée en secondes" title="Durée du fondu d'entrée en secondes. 0 = le morceau démarre au volume max immédiatement.">
          <span class="fade-unit">s</span>
        </span>
        <span class="fade-group" title="Fondu de sortie : le volume baisse progressivement avant la fin du morceau, et l'ambiance revient en fondu enchaîné">
          <span class="fade-label">Sortie</span>
          <input type="number" class="fade-input" min="0" max="30" step="0.5" value="${cue.fadeOut}" data-ci="${ci}" data-field="fadeOut" aria-label="Fondu de sortie en secondes" title="Durée du fondu de sortie en secondes. L'ambiance reprend progressivement pendant ce fondu. 0 = arrêt net.">
          <span class="fade-unit">s</span>
        </span>
        <input type="range" class="song-fader" min="0" max="100" value="${cue.volume}" data-ci="${ci}" aria-label="Volume du morceau" title="Volume du morceau (0–100%). Le changement s'applique immédiatement si le morceau est en lecture.">
        <span class="song-fader-val" id="sv-${ci}" title="Valeur actuelle du volume du morceau">${cue.volume}%</span>
        <div class="song-progress" title="Progression du morceau — la barre verte avance pendant la lecture, jaune pendant le fondu de sortie">
          <span class="sp-time" id="spt-el-${ci}" title="Temps écoulé depuis le début du morceau">0:00</span>
          <div class="sp-bar" data-ci="${ci}" title="Cliquer ou glisser pour se déplacer dans le morceau en cours de lecture"><div class="sp-fill" id="spf-${ci}"></div><div class="fade-zone fade-zone-in" id="spz-in-${ci}" style="display:none" title="Zone bleue = fondu d'entrée (le volume monte progressivement)"></div><div class="fade-zone fade-zone-out" id="spz-out-${ci}" style="display:none" title="Zone jaune = fondu de sortie (le volume baisse et l'ambiance revient en fondu enchaîné)"></div></div>
          <span class="sp-time" id="spt-rem-${ci}" title="Temps restant avant la fin du morceau">–:––</span>
        </div>
      `;
      el.appendChild(row);
      rowEls[ci] = row;
    }
  });

  // Event delegation (set once)
  el.onclick = (e) => {
    // Ambiance buttons
    const btn = e.target.closest('[data-act]');
    if (btn) {
      const ci = parseInt(btn.dataset.ci);
      const act = btn.dataset.act;
      if (act === 'amb-under') {
        CUE_LIST[ci].ambUnder = !CUE_LIST[ci].ambUnder;
        btn.classList.toggle('active', CUE_LIST[ci].ambUnder);
        btn.setAttribute('aria-pressed', CUE_LIST[ci].ambUnder);
        btn.title = CUE_LIST[ci].ambUnder ? AMB_ON_TITLE : AMB_OFF_TITLE;
      }
      return;
    }
    // Skip clicks on inputs/faders/seek bars
    if (e.target.closest('input') || e.target.closest('.sp-bar')) return;
    // Click on cue row (song or amb) = select it (not play)
    const cueRow = e.target.closest('.song-row, .amb-row');
    if (cueRow) {
      const ci = parseInt(cueRow.id.replace('row-', ''));
      if (!isNaN(ci) && CUE_LIST[ci]) {
        selectSong(ci);
      }
    }
  };

  el.oninput = (e) => {
    const t = e.target;
    const ci = parseInt(t.dataset.ci);
    if (isNaN(ci)) return;

    if (t.classList.contains('song-fader')) {
      CUE_LIST[ci].volume = parseInt(t.value);
      const lbl = document.getElementById('sv-' + ci);
      if (lbl) lbl.textContent = t.value + '%';
      if (ci === currentSongCue && songPlaying) audioSong.volume = t.value / 100;
    }
    if (t.classList.contains('amb-fader')) {
      setTableauAmbVolume(CUE_LIST[ci].tableau, t.value);
    }
    if (t.classList.contains('fade-input')) {
      const field = t.dataset.field;
      CUE_LIST[ci][field] = parseFloat(t.value) || 0;
      // Live-update fade zone markers if this song is playing
      updateFadeZones(ci);
    }
  };

  domBuilt = true;
}

// Lightweight state update — no DOM rebuild
function render() {
  if (!domBuilt) { buildDOM(); return; }

  CUE_LIST.forEach((cue, ci) => {
    const row = rowEls[ci];
    if (!row) return;

    if (cue.type === 'amb') {
      const isActive = ci === currentAmbCue && ambPlaying;
      const isSelected = ci === selectedCue && !isActive;
      row.classList.toggle('active', isActive);
      row.classList.toggle('selected', isSelected);
      const icon = document.getElementById('amb-icon-' + ci);
      const status = document.getElementById('amb-status-' + ci);
      if (icon) icon.classList.toggle('playing', isActive);
      if (status) status.style.display = isActive ? '' : 'none';
    } else {
      const isPlaying = ci === currentSongCue && (songPlaying || songPaused);
      const isFading = isPlaying && autoFadeStarted;
      const isSelected = ci === selectedCue && !isPlaying;
      row.classList.toggle('active', isPlaying && !isFading);
      row.classList.toggle('fading', isFading);
      row.classList.toggle('selected', isSelected);

      // Badge — always clear inline styles first
      const badge = document.getElementById('badge-' + ci);
      if (badge) {
        badge.style.background = '';
        badge.style.color = '';
        if (isFading) {
          badge.style.display = '';
          badge.className = 'badge badge-fading';
          badge.textContent = 'FONDU';
        } else if (isPlaying && songPaused) {
          badge.style.display = '';
          badge.className = 'badge badge-paused';
          badge.textContent = 'PAUSE';
        } else if (isPlaying && songPlaying) {
          badge.style.display = '';
          badge.className = 'badge badge-playing';
          badge.textContent = 'LECTURE';
        } else if (isSelected) {
          badge.style.display = '';
          badge.className = 'badge';
          badge.style.background = '#2a2a0f';
          badge.style.color = '#cc6';
          badge.textContent = 'SUIVANT';
        } else {
          badge.style.display = 'none';
        }
      }

      // Cache dot
      const cd = document.getElementById('cd-' + ci);
      if (cd) {
        cd.classList.toggle('cached', cachedFiles.has(cue.file));
        cd.title = cachedFiles.has(cue.file) ? 'En mémoire' : 'Non chargé';
      }
    }
  });

  // Footer ambiance labels — highlight active tableau
  const activeTab = (ambPlaying && currentAmbCue >= 0 && !audioAmb.paused) ? CUE_LIST[currentAmbCue].tableau : -1;
  TABLEAUX.forEach((tab, t) => {
    const label = document.getElementById('footerAmbLabel-' + t);
    if (label) label.classList.toggle('active', activeTab === t);
  });
}

// Update fade zone markers for a specific cue (called on fade input change)
function updateFadeZones(ci) {
  const cue = CUE_LIST[ci];
  if (!cue || cue.type !== 'song') return;
  // Use preloaded duration, or live duration if playing
  const rawD = (ci === currentSongCue && audioSong.duration > 0) ? audioSong.duration : songDurations[cue.file];
  if (!rawD || rawD <= 0) return;
  drawFadeZones(ci, effectiveDuration(cue, rawD));
}

function formatTime(s) {
  if (!isFinite(s) || isNaN(s)) return '0:00';
  return `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
}

// Text from cues.json or from a dropped file name goes into HTML: escape it
function esc(v) {
  return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Progress — update both side panel and inline song progress
setInterval(() => {
  if (songPlaying || songPaused) {
    const ci = currentSongCue;
    const cueRef = CUE_LIST[ci];
    // Use audioSong.duration if available; otherwise fall back to the preloaded duration cache.
    // Fixes: after reload, audioSong.duration is NaN until loadedmetadata fires — without fallback,
    // endAt and auto fade-out were skipped and songs played to the end.
    const fileDur = cueRef ? (songDurations[cueRef.file] || 0) : 0;
    const d = audioSong.duration || fileDur;
    if (!d) return;
    const e = audioSong.currentTime;
    // Use endAt as effective duration if set, otherwise full file duration
    const effD = cueRef ? effectiveDuration(cueRef, d) : d;
    const pct = (e / effD * 100);
    // Side panel
    document.getElementById('progressFill').style.width = Math.min(pct, 100) + '%';
    document.getElementById('timeElapsed').textContent = formatTime(e);
    document.getElementById('timeRemaining').textContent = '-' + formatTime(Math.max(effD - e, 0));
    // Inline song progress
    const fill = document.getElementById('spf-' + ci);
    const elT = document.getElementById('spt-el-' + ci);
    const remT = document.getElementById('spt-rem-' + ci);
    if (fill) fill.style.width = Math.min(pct, 100) + '%';
    if (elT) elT.textContent = formatTime(e);
    if (remT) remT.textContent = '-' + formatTime(Math.max(effD - e, 0));

    // endAt: stop song when reaching the end point
    if (cueRef && cueRef.endAt > 0 && e >= cueRef.endAt && songPlaying) {
      audioSong.pause();
      audioSong.dispatchEvent(new Event('ended'));
      return;
    }

    if (cueRef && effD > 0) drawFadeZones(ci, effD);

    // Auto fade-out: start fading when remaining time to effective end <= fadeOut duration
    if (songPlaying && !autoFadeStarted) {
      const cue = CUE_LIST[ci];
      const fadeOutSec = cue ? (cue.fadeOut || 0) : 0;
      if (fadeOutSec > 0 && (effD - e) <= fadeOutSec) {
        autoFadeStarted = true;
        const remainMs = (effD - e) * 1000;
        fadeAudio(audioSong, audioSong.volume, 0, remainMs);
        // Start ambient sound — fade in over same duration as song fade out (crossfade)
        const nextAmb = cue.noAmbAfter ? -1 : findTableauAmb(ci);
        if (nextAmb >= 0) playAmbiance(nextAmb, remainMs);
        else if (cue.noAmbAfter && !audioAmb.paused) fadeAudio(audioAmb, audioAmb.volume, 0, remainMs);
        // Update UI to show fading state
        setStatus('fading', 'Fondu de sortie', cue.name + ' — ' + Math.ceil(effD - e) + ' s');
        document.getElementById('progressFill').classList.add('fading');
        render();
      }
    }

    // Update fade countdown in status bar
    if (autoFadeStarted && songPlaying) {
      const cue = CUE_LIST[ci];
      const remaining = effD - e;
      if (remaining > 0) {
        setStatus('fading', 'Fondu de sortie', cue.name + ' — ' + remaining.toFixed(1).replace('.', ',') + ' s');
      }
    }
  }
}, 200);

// Seek — drag support for progress bars
function seekFromEvent(bar, clientX) {
  if ((!songPlaying && !songPaused) || !audioSong.duration) return;
  const r = bar.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  const cueSeek = CUE_LIST[currentSongCue];
  const effDSeek = cueSeek ? effectiveDuration(cueSeek, audioSong.duration) : audioSong.duration;
  const newPos = pct * effDSeek;

  // If seeking backward past fade-out zone, reset auto-fade
  if (autoFadeStarted) {
    const cue = cueSeek;
    const fadeOutSec = cue ? (cue.fadeOut || 0) : 0;
    const fadeOutStart = effDSeek - fadeOutSec;
    if (newPos < fadeOutStart) {
      autoFadeStarted = false;
      cancelFade('audioSong');
      cancelFade('audioAmb');
      if (cue) audioSong.volume = cue.volume / 100;
      // Stop ambiance crossfade
      duckOrStopAmbiance(cue);
      document.getElementById('progressFill').classList.remove('fading');
      setStatus('playing', 'Lecture', cue ? cue.name : '');
      render();
    }
  }

  audioSong.currentTime = newPos;
}

function makeDraggable(bar) {
  let dragging = false;

  const onMove = (clientX) => { if (dragging) seekFromEvent(bar, clientX); };
  const onUp = () => { dragging = false; document.removeEventListener('mousemove', mmove); document.removeEventListener('mouseup', onUp); document.removeEventListener('touchmove', tmove); document.removeEventListener('touchend', onUp); };
  const mmove = (e) => onMove(e.clientX);
  const tmove = (e) => { e.preventDefault(); onMove(e.touches[0].clientX); };

  bar.addEventListener('mousedown', (e) => {
    if ((!songPlaying && !songPaused) || !audioSong.duration) return;
    e.preventDefault();
    dragging = true;
    seekFromEvent(bar, e.clientX);
    document.addEventListener('mousemove', mmove);
    document.addEventListener('mouseup', onUp);
  });
  bar.addEventListener('touchstart', (e) => {
    if ((!songPlaying && !songPaused) || !audioSong.duration) return;
    dragging = true;
    seekFromEvent(bar, e.touches[0].clientX);
    document.addEventListener('touchmove', tmove, { passive: false });
    document.addEventListener('touchend', onUp);
  }, { passive: true });
}

// Side panel bar
makeDraggable(document.getElementById('progressBar'));

// Inline song bars — delegated drag
(function() {
  const cueList = document.getElementById('cueList');
  let dragging = false;
  let activeBar = null;

  function onMove(clientX) { if (dragging && activeBar) seekFromEvent(activeBar, clientX); }
  function onUp() { dragging = false; activeBar = null; document.removeEventListener('mousemove', mmove); document.removeEventListener('mouseup', onUp); document.removeEventListener('touchmove', tmove); document.removeEventListener('touchend', onUp); }
  function mmove(e) { onMove(e.clientX); }
  function tmove(e) { e.preventDefault(); onMove(e.touches[0].clientX); }

  cueList.addEventListener('mousedown', (e) => {
    const bar = e.target.closest('.sp-bar');
    if (!bar) return;
    const ci = parseInt(bar.dataset.ci);
    if (ci !== currentSongCue) return;
    if ((!songPlaying && !songPaused) || !audioSong.duration) return;
    e.preventDefault();
    dragging = true;
    activeBar = bar;
    seekFromEvent(bar, e.clientX);
    document.addEventListener('mousemove', mmove);
    document.addEventListener('mouseup', onUp);
  });
  cueList.addEventListener('touchstart', (e) => {
    const bar = e.target.closest('.sp-bar');
    if (!bar) return;
    const ci = parseInt(bar.dataset.ci);
    if (ci !== currentSongCue) return;
    if ((!songPlaying && !songPaused) || !audioSong.duration) return;
    dragging = true;
    activeBar = bar;
    seekFromEvent(bar, e.touches[0].clientX);
    document.addEventListener('touchmove', tmove, { passive: false });
    document.addEventListener('touchend', onUp);
  }, { passive: true });
})();


// ═══════════════════════════════════════════════════
// DRAG & DROP — REORDER SONGS
// ═══════════════════════════════════════════════════

let dragSrcCi = null;

document.getElementById('cueList').addEventListener('dragstart', (e) => {
  // Only the ☰ handle is draggable
  const handle = e.target.closest && e.target.closest('.drag-handle');
  const row = handle && handle.closest('.song-row');
  if (!row) { e.preventDefault(); return; }
  const ci = parseInt(row.id.replace('row-', ''));
  if (isNaN(ci) || !CUE_LIST[ci] || CUE_LIST[ci].type !== 'song') { e.preventDefault(); return; }
  dragSrcCi = ci;
  row.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', ci.toString());
});

document.getElementById('cueList').addEventListener('dragend', (e) => {
  document.querySelectorAll('.song-row.dragging').forEach(r => r.classList.remove('dragging'));
  document.querySelectorAll('.song-row.drag-over').forEach(r => r.classList.remove('drag-over'));
  dragSrcCi = null;
});

document.getElementById('cueList').addEventListener('dragover', (e) => {
  // Check if this is an internal reorder (not file drop)
  if (dragSrcCi === null) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const row = e.target.closest('.song-row');
  document.querySelectorAll('.song-row.drag-over').forEach(r => r.classList.remove('drag-over'));
  if (row) {
    const ci = parseInt(row.id.replace('row-', ''));
    if (!isNaN(ci) && CUE_LIST[ci] && CUE_LIST[ci].type === 'song' && CUE_LIST[ci].tableau === CUE_LIST[dragSrcCi].tableau) {
      row.classList.add('drag-over');
    }
  }
});

document.getElementById('cueList').addEventListener('drop', (e) => {
  if (dragSrcCi === null) return; // Not internal reorder
  e.preventDefault();
  document.querySelectorAll('.song-row.drag-over').forEach(r => r.classList.remove('drag-over'));
  const row = e.target.closest('.song-row');
  if (!row) return;
  const targetCi = parseInt(row.id.replace('row-', ''));
  if (isNaN(targetCi) || targetCi === dragSrcCi) return;
  const src = CUE_LIST[dragSrcCi];
  const tgt = CUE_LIST[targetCi];
  if (!src || !tgt || src.type !== 'song' || tgt.type !== 'song') return;
  if (src.tableau !== tgt.tableau) return; // Only reorder within same tableau

  // Swap in CUE_LIST
  const srcData = { ...src };
  const tgtData = { ...tgt };
  // Swap all properties except type and tableau
  ['name', 'file', 'volume', 'fadeIn', 'fadeOut', 'ambUnder', 'isLocal', 'blobUrl', 'endAt', 'ambDuringIntro',
   'ambIntroDrop', 'ambTableau', 'noAmbAfter'].forEach(k => {
    CUE_LIST[dragSrcCi][k] = tgtData[k];
    CUE_LIST[targetCi][k] = srcData[k];
  });

  // Rebuild DOM to reflect new order
  domBuilt = false;
  buildDOM();
  render();
  dragSrcCi = null;
});

// ═══════════════════════════════════════════════════
// DRAG & DROP — ADD SONGS FROM LOCAL PC
// ═══════════════════════════════════════════════════

const cueListEl = document.getElementById('cueList');
const dropOverlay = document.getElementById('dropOverlay');
let dragCounter = 0;

cueListEl.addEventListener('dragenter', (e) => {
  // Only handle file drops (not internal reorder)
  if (dragSrcCi !== null) return;
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  dragCounter++;
  dropOverlay.classList.add('visible');
});

cueListEl.addEventListener('dragleave', (e) => {
  if (dragSrcCi !== null) return;
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    dropOverlay.classList.remove('visible');
  }
});

cueListEl.addEventListener('dragover', (e) => {
  if (dragSrcCi !== null) return; // Internal reorder handled above
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});

cueListEl.addEventListener('drop', (e) => {
  if (dragSrcCi !== null) return; // Internal reorder handled above
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.classList.remove('visible');

  const files = [...e.dataTransfer.files].filter(f =>
    f.type === 'audio/mpeg' || f.name.toLowerCase().endsWith('.mp3')
  );
  if (files.length === 0) return;

  // Determine which tableau to add to (based on selection or default to last)
  let targetTableau = 0;
  if (selectedCue >= 0 && CUE_LIST[selectedCue]) targetTableau = CUE_LIST[selectedCue].tableau;
  else if (currentSongCue >= 0 && CUE_LIST[currentSongCue]) targetTableau = CUE_LIST[currentSongCue].tableau;

  // Find insertion point: after last song in the target tableau
  let insertAt = -1;
  for (let i = CUE_LIST.length - 1; i >= 0; i--) {
    if (CUE_LIST[i].tableau === targetTableau && CUE_LIST[i].type === 'song') {
      insertAt = i + 1;
      break;
    }
  }
  if (insertAt < 0) {
    // After the ambiance row of the target tableau
    for (let i = 0; i < CUE_LIST.length; i++) {
      if (CUE_LIST[i].tableau === targetTableau && CUE_LIST[i].type === 'amb') {
        insertAt = i + 1;
        break;
      }
    }
  }
  if (insertAt < 0) insertAt = CUE_LIST.length;

  // Count existing songs in tableau for songIndex
  let maxIdx = -1;
  CUE_LIST.forEach(c => {
    if (c.type === 'song' && c.tableau === targetTableau && c.songIndex > maxIdx) maxIdx = c.songIndex;
  });

  files.forEach((file, fi) => {
    const blobUrl = URL.createObjectURL(file);
    const name = file.name.replace(/\.mp3$/i, '').replace(/_/g, ' ');
    CUE_LIST.splice(insertAt + fi, 0, {
      type: 'song',
      tableau: targetTableau,
      songIndex: maxIdx + 1 + fi,
      name: name,
      file: file.name,
      volume: 100,
      fadeIn: 0,
      fadeOut: 8,
      ambUnder: false,
      endAt: 0,
      ambDuringIntro: false,
      isLocal: true,
      blobUrl: blobUrl,
    });
  });

  // Rebuild DOM
  domBuilt = false;
  buildDOM();
  render();
  setStatus('stopped', `${files.length} morceau(x) ajouté(s)`, 'Fichiers locaux — session uniquement');
});

// ═══════════════════════════════════════════════════
// KEYBOARD — Space: play · P: pause · Escape: stop · ↑ ↓: selection
// ═══════════════════════════════════════════════════

function moveSelection(step) {
  if (CUE_LIST.length === 0) return;
  const from = selectedCue >= 0 ? selectedCue : (step > 0 ? -1 : CUE_LIST.length);
  const to = Math.max(0, Math.min(CUE_LIST.length - 1, from + step));
  selectSong(to);
  const row = rowEls[to];
  if (row) row.scrollIntoView({ block: 'nearest' });
}

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const help = document.getElementById('helpModal');
  if (help.style.display === 'flex') {
    if (e.key === 'Escape') help.style.display = 'none';
    return;
  }
  if (e.target.closest('input, textarea, select')) {
    if (e.key === 'Escape' || e.key === 'Enter') e.target.blur();
    return;
  }
  if (e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return; // the button handles it
  const row = e.target.closest('.song-row, .amb-row');
  if (e.key === 'Enter' && row) { e.preventDefault(); selectSong(parseInt(row.id.replace('row-', ''))); }
  else if (e.key === ' ') { e.preventDefault(); globalPlay(); }
  else if (e.key === 'Escape') { e.preventDefault(); globalStop(); }
  else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); globalPause(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1); }
});

// ═══════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════
// Keep the list clear of the fixed footer, whose height changes when it wraps on small screens
const footerBar = document.querySelector('.footer-bar');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--footer-h', Math.ceil(footerBar.getBoundingClientRect().height) + 'px');
}).observe(footerBar);

function checkCues(data) {
  const tableaux = data && data.tableaux;
  if (!Array.isArray(tableaux)) throw new Error('format invalide : liste « tableaux » attendue');
  tableaux.forEach((t, ti) => {
    if (typeof t.name !== 'string') throw new Error(`tableau ${ti + 1} : « name » manquant`);
    if (!Array.isArray(t.songs)) throw new Error(`tableau ${ti + 1} : liste « songs » attendue`);
    t.songs.forEach((s, si) => {
      if (typeof s.name !== 'string' || typeof s.file !== 'string') {
        throw new Error(`tableau ${ti + 1}, morceau ${si + 1} : « name » et « file » attendus`);
      }
    });
  });
  return tableaux;
}

fetch('cues.json', { cache: 'no-store' })
  .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  .then(data => {
    TABLEAUX = checkCues(data);
    construireListe();
    buildFooterFaders();
    buildDOM();
    // Select first cue by default (ambiance row at top of the first scene)
    if (CUE_LIST.length > 0) selectSong(0);
    preloadAudio();
  })
  .catch(e => {
    document.getElementById('loadingBar').classList.add('hidden');
    setStatus('error', 'Erreur', 'Impossible de charger cues.json : ' + e.message);
  });
