// Chord Clock: the 12 notes as a clock face. A chord is a shape; transposing = rotating it.
import { state } from '../store.js';
import * as T from '../theory.js';
import * as C from '../color.js';
import { selectChord, playMidi } from '../actions.js';
import * as A from '../audio.js';
import { pickerHTML, wirePicker } from './picker.js';

// Notes in the order you tapped them. The first one is the root (and the lowest note).
let el, built = [], synced = '', inv = 0, drag = null, justDragged = false; // inv = inversion step: +1 moves the lowest note up an octave
const ck = c => `${c.root}:${c.type}`;

// One fixed pitch per note: the root sits between G3 and F♯4 and every other note stacks
// upward from it, so a note sounds the same when tapped and when the chord plays back.
const rootMidi = r => 55 + T.mod12(r - 7);
const stackOf = pc => (built.length ? rootMidi(built[0]) + T.mod12(pc - built[0]) : rootMidi(pc));

// The voicing for inversion step k: notes stacked from the root, then the lowest k jump up an
// octave (negative k: the highest drop down). k = n is root position again, an octave higher.
function voicing(k = inv) {
  const s = built.map(stackOf).sort((a, b) => a - b), n = s.length;
  return s.map((m, i) => m + 12 * (Math.floor((k - 1 - i) / n) + 1)).sort((a, b) => a - b);
}
const inRange = v => v.length > 1 && v[0] >= 40 && v[v.length - 1] <= 88; // E2 … E6
const pitchOf = pc => voicing().find(m => T.mod12(m) === pc) ?? stackOf(pc);
const ORD = ['root position', '1st inversion', '2nd inversion', '3rd inversion', '4th inversion', '5th inversion', '6th inversion'];

// Name the tapped notes from the first-tapped root; if they only spell a chord on another
// root, it's that chord with your root in the bass, written as a slash chord (G7/D).
function nameNotes(flats) {
  if (built.length < 2) return null;
  const root = built[0];
  const hit = T.identifyAny(built, root);
  if (!hit) return null;
  if (hit.root === root) return { chord: hit, label: T.chordName(hit, flats), sub: T.CHORD_TYPES[hit.type].name };
  return {
    chord: hit, slash: true,
    label: `${T.chordName(hit, flats)}/${T.noteName(root, flats)}`,
    sub: `${T.chordName(hit, flats)} over a ${T.noteName(root, flats)} bass`,
  };
}
const R = 150;
// position follows the colour map, so the clock IS the colour wheel
const slot = (s, r = R) => {
  const a = (s / 12) * Math.PI * 2;
  return [r * Math.sin(a), -r * Math.cos(a)];
};
const pos = (pc, r = R) => slot(C.wheelPos(pc), r);

function hueRing() {
  // thin ring of the actual note colours, blended between slots
  let out = '';
  const byslot = [...Array(12).keys()].map(s => [...Array(12).keys()].find(pc => C.wheelPos(pc) === s));
  for (let i = 0; i < 96; i++) {
    const s0 = i / 8, a0 = (s0 / 12) * Math.PI * 2, a1 = ((s0 + 1 / 8) / 12) * Math.PI * 2;
    const lo = Math.floor(s0) % 12; // arc i spans slot-0.5 … so floor(s0) is its slot
    const p = (r, a) => `${(r * Math.sin(a)).toFixed(1)} ${(-r * Math.cos(a)).toFixed(1)}`;
    out += `<path d="M${p(R + 32, a0 - Math.PI / 12)} A${R + 32} ${R + 32} 0 0 1 ${p(R + 32, a1 - Math.PI / 12 + 0.002)}" stroke="${C.noteColor(byslot[lo], 4, 0.55)}" stroke-width="5" fill="none"/>`;
  }
  return `<g class="hue-ring">${out}</g>`;
}

function render() {
  const key = state.key, flats = T.usesFlats(key);
  // follow chords chosen elsewhere; otherwise keep the notes tapped here
  if (ck(state.chord) !== synced) { built = [...new Set(T.chordPcs(state.chord))]; synced = ck(state.chord); inv = 0; }
  const pcs = built;
  let nm = nameNotes(flats);
  const v = built.length ? voicing() : [];
  const bass = v.length ? T.mod12(v[0]) : null;
  if (nm && inv !== 0) {
    // name it from the chord's real root, with whatever is now in the bass
    const t = T.CHORD_TYPES[nm.chord.type];
    const idx = t.iv.findIndex(x => T.mod12(nm.chord.root + x) === bass);
    const base = T.chordName(nm.chord, flats);
    nm = { ...nm,
      label: idx > 0 ? `${base}/${T.noteName(bass, flats)}` : base,
      sub: idx > 0 ? `${ORD[idx]} · ${t.deg[idx]} in bass` : `root position, ${inv > 0 ? 'up' : 'down'} an octave` };
  }
  const root = pcs.length ? pcs[0] : null;
  const chord = { root: root ?? state.chord.root, type: 'maj' };
  const scale = new Set(T.scalePcs(key));
  const scheme = C.schemeFor(pcs);
  // walk the chord tones in wheel order, starting from the root
  const rootSlot = C.wheelPos(chord.root);
  const sorted = [...new Set(pcs)].sort((a, b) => T.mod12(C.wheelPos(a) - rootSlot) - T.mod12(C.wheelPos(b) - rootSlot));
  const shapePts = sorted.map(pc => pos(pc, R).map(v => v.toFixed(1)).join(',')).join(' ');

  // slots between neighbouring chord tones (×30° of hue), along the shape's sides
  let sides = '';
  if (sorted.length > 1) {
    sorted.forEach((pc, i) => {
      const next = sorted[(i + 1) % sorted.length];
      const gap = T.mod12(C.wheelPos(next) - C.wheelPos(pc)) || 12;
      const [x, y] = slot(C.wheelPos(pc) + gap / 2, R * 0.62);
      sides += `<text class="gap" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${gap}</text>`;
    });
  }

  let notes = '';
  for (let pc = 0; pc < 12; pc++) {
    const [x, y] = pos(pc);
    const inChord = pcs.includes(pc), isRoot = pc === root, inScale = scale.has(pc);
    const rel = root != null ? T.DEGREE_NAMES[T.mod12(pc - root)] : '';
    const label = state.labels === 'degree' ? (inChord ? rel : T.DEGREE_NAMES[T.mod12(pc - key.tonic)]) : T.noteName(pc, flats);
    // under each chosen note: its interval from your root ("1" marks the root itself)
    const tag = inChord && state.labels !== 'degree' ? `<text class="rel" dy="17">${isRoot ? 'root' : rel}</text>` : '';
    const isBass = pcs.length > 1 && pc === bass;
    notes += `<g class="cnode ${inChord ? 'on' : ''} ${drag && drag.moved && drag.cur === pc ? 'drag' : ''} ${inScale ? 'scale' : 'out'} ${isRoot ? 'root' : ''}" data-pc="${pc}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
      ${isBass ? '<circle r="31" class="bassring"/>' : ''}<circle r="${inChord ? 25 : 19}" fill="${C.noteColor(pc, 4, inChord ? 1 : inScale ? 0.38 : 0.14)}"/>
      <text dy="${tag ? 2 : 5}">${label}</text>${tag}</g>`;
  }

  el.querySelector('.stage').innerHTML = `
    <svg viewBox="-200 -200 400 400" class="clock">
      ${hueRing()}
      <circle r="${R}" class="ring"/>
      ${pcs.length > 1 ? `<polygon points="${shapePts}" class="shape" style="fill:${C.noteColor(chord.root, 4, 0.22)};stroke:${C.noteColor(chord.root, 5, 0.95)}"/>` : ''}
      ${sides}
      ${notes}
      <circle r="62" class="center-hit"/>
      <text class="center-name ${nm && nm.label.length > 7 ? 'long' : ''}" y="-8">${nm ? nm.label : pcs.length ? pcs.map(p => T.noteName(p, flats)).join(' ') : '…'}</text>
      <text class="center-sub" y="14">${nm ? nm.sub : pcs.length < 2 ? 'first note you tap = root' : 'not a named chord'}</text>
      ${pcs.length >= 2 ? `<text class="scheme-name" y="32">${scheme.name}</text><text class="center-play" y="52">▶ hear it</text>` : ''}
      ${v.length > 1 ? `<text class="voicing" y="198">low → high: ${v.map(m => T.midiName(m, flats)).join(' · ')}<tspan class="dimt">  (dashed ring = bass)</tspan></text>` : ''}
    </svg>`;
  // presets: the root you're on, and the chord type when your notes spell it from that root
  const pr = built.length ? built[0] : state.chord.root;
  el.querySelector('.picker').innerHTML = pickerHTML(pr, nm && !nm.slash && nm.chord.root === pr ? nm.chord.type : null, flats);
  const can = built.length > 1;
  el.querySelector('[data-inv="-1"]').disabled = !can || !inRange(voicing(inv - 1));
  el.querySelector('[data-inv="1"]').disabled = !can || !inRange(voicing(inv + 1));
}

// The voiced pitches, low to high: one at a time, then together (quicker after an inversion,
// so cycling through them you mostly hear the chord's colour change).
function hear(quick = false) {
  if (!built.length) return;
  A.stopAll();
  const ms = voicing(), step = quick ? 0.16 : 0.3;
  ms.forEach((m, i) => playMidi(m, { at: i * step, dur: 1.4 }));
  const at = ms.length * step + 0.15;
  ms.forEach((m, i) => playMidi(m, { at: at + i * 0.03, dur: 2.2, notify: false }));
}

export default {
  id: 'clock',
  mount(root) {
    el = root;
    el.innerHTML = `<div class="clock-tools"><button class="btn small" data-inv="-1" title="Highest note drops an octave">Invert ↓</button><button class="btn small" data-inv="1" title="Lowest note jumps up an octave">Invert ↑</button><span class="sp"></span><button class="btn small" data-clear>Clear notes</button></div><div class="stage"></div>
      <div class="picker"></div>`;
    wirePicker(el.querySelector('.picker'), p => {
      const root = p.root ?? (built.length ? built[0] : state.chord.root);
      const nm = nameNotes(false);
      const type = p.type ?? (nm && !nm.slash ? nm.chord.type : state.chord.type);
      const c = { root, type };
      built = T.chordPcs(c); inv = 0; synced = ck(c);
      selectChord(c, { play: false });
      render(); hear(true);
    });
    // drag a chosen note round the ring: each spot it passes plays, the shape follows,
    // and letting go plays the new chord. A short touch without moving is still a tap.
    const stage = el.querySelector('.stage');
    stage.addEventListener('pointerdown', e => {
      const g = e.target.closest('.cnode'); if (!g) return;
      const pc = +g.dataset.pc; if (!built.includes(pc)) return;
      drag = { from: pc, cur: pc, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    });
    stage.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
        drag.moved = true;
        try { stage.setPointerCapture(e.pointerId); } catch {}
      }
      e.preventDefault();
      const r = stage.querySelector('svg.clock').getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < r.width * 0.15) return; // over the middle: no spot
      const s = Math.round(((Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360) / 30) % 12;
      const pc = [...Array(12).keys()].find(p => C.wheelPos(p) === s);
      if (pc === drag.cur || built.includes(pc)) return;
      built = built.map(p => (p === drag.cur ? pc : p)); drag.cur = pc;
      if (built.length > 1 && !inRange(voicing())) inv = 0;
      A.stopAll(); playMidi(pitchOf(pc), { dur: 0.9, vel: 0.5 });
      render();
    });
    const endDrag = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      justDragged = true; setTimeout(() => { justDragged = false; }, 400);
      const nm = nameNotes(false);
      if (nm) { synced = ck(nm.chord); selectChord(nm.chord, { play: false }); }
      render();
      if (d.cur !== d.from) hear(true);
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    el.addEventListener('click', e => {
      if (justDragged) { justDragged = false; return; }
      if (e.target.closest('[data-clear]')) { built = []; inv = 0; render(); return; }
      const ib = e.target.closest('[data-inv]');
      if (ib) {
        const k = inv + +ib.dataset.inv;
        if (built.length < 2 || !inRange(voicing(k))) return;
        inv = k; render(); hear(true);
        return;
      }
      if (e.target.closest('.center-hit')) { hear(); return; }
      const g = e.target.closest('.cnode');
      if (!g) return;
      const pc = +g.dataset.pc;
      // build note by note: each tap plays just that note (at its fixed pitch) and adds/removes it
      if (built.includes(pc)) { playMidi(pitchOf(pc), { dur: 1.2, vel: 0.4 }); built = built.filter(p => p !== pc); inv = 0; }
      else { built = [...built, pc]; inv = 0; playMidi(pitchOf(pc), { dur: 1.6 }); }
      const nm = nameNotes(false);
      if (nm) { synced = ck(nm.chord); selectChord(nm.chord, { play: false }); }
      else render();
    });
  },
  render,
};
