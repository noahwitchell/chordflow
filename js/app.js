import { state, set, on } from './store.js';
import * as T from './theory.js';
import * as A from './audio.js';
import * as C from './color.js';
import clock from './views/clock.js';
import grid from './views/grid.js';
import ear from './views/ear.js';
import keys from './views/keys.js';

const VIEWS = [
  { v: ear, label: 'Ear' },
  { v: clock, label: 'Clock' },
  { v: grid, label: 'Grid' },
  { v: keys, label: 'Keys' },
];
const $ = s => document.querySelector(s);
if (!VIEWS.some(x => x.v.id === state.view)) state.view = 'ear';

C.setColorMap(state.colorMap);
A.setBalance?.(state.balance);

// ---- colour wash -----------------------------------------------------------
A.onNote((midi, source) => {
  if (state.colorMode === 'off') return;
  if (source === 'mystery') return; // quiz notes stay dark: colour only comes with the right answer
  C.wash(C.noteWash(midi), state.colorMode === 'hold');
});
on('chordSound', c => {
  if (state.colorMode === 'off') return;
  C.wash(C.chordWash(T.chordPcs(c)), state.colorMode === 'hold');
});

// ---- views -----------------------------------------------------------------
const main = $('main');
VIEWS.forEach(({ v }) => {
  const sec = document.createElement('section');
  sec.className = 'view'; sec.id = `view-${v.id}`;
  main.appendChild(sec);
  v.mount(sec);
});
$('.tabs').innerHTML = VIEWS.map(({ v, label }) => `<button data-view="${v.id}">${label}</button>`).join('');
$('.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-view]');
  if (b) set({ view: b.dataset.view });
});

function showView() {
  VIEWS.forEach(({ v }) => {
    const on = v.id === state.view;
    const sec = $(`#view-${v.id}`);
    if (!on && sec.classList.contains('active')) v.leave?.();
    sec.classList.toggle('active', on);
    if (on) v.render();
  });
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === state.view));
  document.body.classList.toggle('ear-mode', state.view === 'ear');
  maybeHelp();
}

// ---- help: a short "what is this for / try this" card per tab ------------------
const HELP = {
  clock: { t: 'Clock: build a chord', b: `
    <p>The 12 notes in a circle. A chord is just a few of them played together.</p>
    <p>Quickest way in: tap a <b>root</b> in the row of notes, then any chord in the grid under the clock (C, Cm, Cmaj7…) and watch the shape change.</p>
    <p>Or build one yourself:</p>
    <ol><li>Tap <b>Clear notes</b>.</li><li>Tap <b>C</b>, then <b>E</b>, then <b>G</b>. Each note plays alone; the shape grows; the name appears (C major).</li>
    <li>Tap the middle to hear them together.</li><li>Now <b>drag the E</b> one spot over onto <b>D♯</b>: one note moved a half step and it's C minor. Drag any chosen note to try its neighbours.</li></ol>
    <p class="tip">The first note you tap is the root (the lowest note). Same notes from a different first note = a different name.</p>` },
  grid: { t: 'Grid: chords in any octave', b: `
    <p>Every note across four octaves: each row is one octave (low at the bottom), each column one note name. Unlike the Clock, here <b>which octave</b> a note is in matters.</p>
    <ol><li>Tap <b>C3, E3, G3</b>: C major in root position (C at the bottom).</li>
    <li>Tap <b>Invert ↑</b>: the C jumps up an octave, so E is the lowest note. Same chord, new sound: <b>C/E, 1st inversion</b>. Again: G at the bottom, 2nd inversion.</li>
    <li>Watch the numbers between notes: the gaps (3 or 4 half steps, then 5…) change as you invert, which is why each inversion has its own colour of sound.</li></ol>
    <p class="tip">Faint dots mark the same note in other octaves. Try spreading a chord out: C2, G3, E4 is still C major, just wider.</p>` },
  keys: { t: 'Keys: chords on a piano', b: `
    <p>The chord you pick, on a piano keyboard, each note in its colour. The numbers in the circles are <b>fingers</b>: 1 thumb, 2 index, 3 middle, 4 ring, 5 pinky.</p>
    <ol><li>Pick a root and a chord at the bottom. It plays one note at a time (each key lights up), then all together.</li>
    <li>Switch <b>Right hand</b>, <b>Left hand</b> or <b>Both hands</b> (left hand holds the root as an octave, right hand plays the chord).</li>
    <li><b>Invert ↑ / ↓</b> moves the chord through its inversions, and the fingering changes with it.</li></ol>
    <p class="tip">Tap any key to hear it. Chords with a 9th stretch past an octave: use Both hands for those.</p>` },
  ear: { t: 'Ear: train your pitch', b: `
    <p><b>Notes</b>: name the note you hear (starts with 3, adds more at 90%). <b>Degrees</b>: hear a key, name the note's place in it. <b>Sing</b>: sing a note from memory and see how close you are. <b>Imagine</b>: hear it in your head, then check. <b>Progress</b>: your stats.</p>
    <p class="tip">10 minutes a day beats an hour once a week. Do a Sing check first thing, before any music.</p>` },
};
let seenHelp = {};
try { seenHelp = JSON.parse(localStorage.getItem('fretflow.help') || '{}'); } catch {}
function showHelp(id = state.view) {
  const h = HELP[id]; if (!h) return;
  $('#help .sheet-body').innerHTML = `<h2>${h.t}</h2>${h.b}<button class="btn wide primary" data-close>Got it</button>`;
  $('#help').classList.remove('hidden');
  seenHelp[id] = 1; try { localStorage.setItem('fretflow.help', JSON.stringify(seenHelp)); } catch {}
}
function maybeHelp() { if (!seenHelp[state.view]) setTimeout(() => showHelp(), 250); }
$('#helpBtn').addEventListener('click', () => showHelp());
$('#help').addEventListener('click', e => { if (e.target.id === 'help' || e.target.closest('[data-close]')) $('#help').classList.add('hidden'); });

// ---- header + settings sheet ------------------------------------------------
function renderHeader() {
  $('#keyBtn').innerHTML = `<span class="kdot" style="background:${C.noteColor(state.key.tonic)}"></span>${T.keyName(state.key)} ▾`;
  $('#keyglow').style.background = C.keyGlow(T.scalePcs(state.key));
}
$('#keyBtn').addEventListener('click', () => { renderSheet(); $('#sheet').classList.remove('hidden'); });
$('#sheet').addEventListener('click', e => {
  if (e.target.id === 'sheet' || e.target.closest('[data-close]')) return $('#sheet').classList.add('hidden');
  const b = e.target.closest('[data-set]');
  if (!b) return;
  const [k, raw] = b.dataset.set.split('=');
  const v = isNaN(+raw) ? raw : +raw;
  if (k === 'colorMap') C.setColorMap(v);
  if (k === 'tonic') set({ key: { ...state.key, tonic: v } });
  else if (k === 'mode') set({ key: { ...state.key, mode: v } });
  else set({ [k]: v });
  if (k === 'colorMode' && v === 'off') C.clearWash();
  renderSheet();
});
function renderSheet() {
  const flats = T.usesFlats(state.key);
  const opt = (k, v, label, cur) => `<button data-set="${k}=${v}" class="${cur === v ? 'on' : ''}">${label}</button>`;
  $('#sheet .sheet-body').innerHTML = `
    <h3>Key</h3>
    <div class="grid12">${[...Array(12).keys()].map(pc => `<button data-set="tonic=${pc}" class="${pc === state.key.tonic ? 'on' : ''}" style="--c:${C.noteColor(pc)}">${T.noteName(pc, flats)}</button>`).join('')}</div>
    <div class="seg-ctl">${opt('mode', 'major', 'Major', state.key.mode)}${opt('mode', 'minor', 'Minor', state.key.mode)}</div>
    <div class="palette">${T.scalePcs(state.key).slice().sort((a, b) => C.wheelPos(a) - C.wheelPos(b)).map(pc => `<span style="background:${C.noteColor(pc)}">${T.noteName(pc, flats)}</span>`).join('')}</div>
    <p class="sub">Key palette, in colour-wheel order: <b>${C.schemeFor(T.scalePcs(state.key)).name.toLowerCase()}</b>${state.colorMap === 'fifths' ? ' (a key is always one unbroken sweep of the wheel)' : ' (try "By fifths" to see the key as one unbroken sweep)'}.</p>
    <h3>Labels</h3>
    <div class="seg-ctl">${opt('labels', 'note', 'Note names', state.labels)}${opt('labels', 'degree', 'Degrees (1 ♭3 5)', state.labels)}</div>
    <h3>Colour</h3>
    <div class="seg-ctl">${opt('colorMode', 'flash', 'Flash', state.colorMode)}${opt('colorMode', 'hold', 'Hold', state.colorMode)}${opt('colorMode', 'off', 'Off', state.colorMode)}</div>
    <div class="seg-ctl">${opt('colorMap', 'chromatic', 'Chromatic (C red → B rose)', state.colorMap)}${opt('colorMap', 'fifths', 'By fifths (related = similar)', state.colorMap)}</div>
    <div class="strip">${[...Array(12).keys()].map(pc => `<span style="background:${C.noteColor(pc)}">${T.noteName(pc, flats)}</span>`).join('')}</div>
    <h3>Tapping a chord plays</h3>
    <div class="seg-ctl">${opt('tapSound', 'both', 'Notes, then chord', state.tapSound)}${opt('tapSound', 'arp', 'Notes one by one', state.tapSound)}${opt('tapSound', 'strum', 'Whole chord', state.tapSound)}</div>
    <h3>Progression</h3>
    <div class="seg-ctl">${[70, 90, 110, 130].map(t => opt('tempo', t, `${t} bpm`, state.tempo)).join('')}</div>
    <div class="seg-ctl">${opt('loop', true, 'Loop', state.loop)}${opt('loop', false, 'Play once', state.loop)}</div>
    <button class="btn wide" data-close>Done</button>`;
}

// ---- wiring ---------------------------------------------------------------------
function renderAll() { renderHeader(); showView(); }
on('change', patch => {
  if ('balance' in patch) A.setBalance?.(patch.balance);
  if ('view' in patch) return showView();
  if ('ear' in patch) return;
  renderAll();
});
renderAll();

// Keep sound alive on iPhone: unlock on touch, and revive after the screen locks/unlocks.
window.addEventListener('pointerdown', () => { A.audio(); A.revive(); }, { capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) A.revive(); });
window.addEventListener('pageshow', () => A.revive());
window.addEventListener('focus', () => A.revive());

// No zooming from quick double taps or pinches: this is an instrument, not a page.
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
// (double-tap zoom itself is switched off by touch-action: manipulation in the CSS)

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
