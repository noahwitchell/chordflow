// Keys: the chosen chord on a piano, each note in its own colour, with fingerings
// (1 thumb … 5 pinky) for the right hand, the left hand, or both together.
import { state } from '../store.js';
import * as T from '../theory.js';
import * as C from '../color.js';
import * as A from '../audio.js';
import { selectChord } from '../actions.js';
import { pickerHTML, wirePicker } from './picker.js';

let el, inv = 0, synced = '';
let hands = (() => { try { return localStorage.getItem('fretflow.keysHands') || 'right'; } catch { return 'right'; } })();
const ck = c => `${c.root}:${c.type}`;
const RH = [60, 88], LH = [36, 64]; // C4–E6 and C2–E4
const BLACK = new Set([1, 3, 6, 8, 10]);
const ORD = ['root position', '1st inversion', '2nd inversion', '3rd inversion', '4th inversion'];

// Close-position voicing, relative to the root, for inversion k (lowest k notes up an octave).
function rel(c, k) {
  const iv = [...T.CHORD_TYPES[c.type].iv].sort((a, b) => a - b), n = iv.length;
  k = ((k % n) + n) % n;
  return iv.map((v, i) => v + (i < k ? 12 : 0)).sort((a, b) => a - b);
}
// Put a voicing in a register: lowest note inside [lo, lo+11], dropped an octave if the top runs past hi.
function place(r, root, lo, hi) {
  const shift = lo + T.mod12(root + r[0]) - (root + r[0]);
  let ns = r.map(x => root + x + shift);
  if (ns[ns.length - 1] > hi && ns[0] - 12 >= lo - 12) ns = ns.map(m => m - 12);
  return ns;
}

// Standard block-chord fingerings. Right hand: thumb on the lowest note, pinky on the top.
function fingersRH(ns) {
  const n = ns.length, g = i => ns[i + 1] - ns[i];
  if (n === 1) return [1];
  if (n === 2) { const d = ns[1] - ns[0]; return [1, d >= 7 ? 5 : d >= 5 ? 4 : d >= 3 ? 3 : 2]; }
  if (n === 3) { const top = g(1); return [1, top >= 5 ? 2 : top <= 2 ? 4 : 3, 5]; } // 1-3-5, 1-2-5 (1st inv), 1-4-5 (sus4)
  if (n === 4) return g(2) <= 2 ? [1, 2, 4, 5] : [1, 2, 3, 5];
  return [1, 2, 3, 4, 5].slice(0, n);
}
// Left hand is the mirror: pinky on the lowest note, thumb on the top.
const fingersLH = ns => fingersRH(ns.map(m => -m).reverse()).reverse();

// What each hand plays: [{ m, f, hand }]
function layout() {
  const c = state.chord, r = rel(c, inv), out = [];
  if (hands === 'right' || hands === 'both') {
    // with both hands, a 4- or 5-note chord's right hand leaves the root to the left hand (as pianists do)
    const rr = hands === 'both' && r.length >= 4 ? r.filter(x => T.mod12(x) !== 0) : r;
    const ns = place(rr, c.root, RH[0], RH[1]);
    fingersRH(ns).forEach((f, i) => out.push({ m: ns[i], f, hand: 'R' }));
  }
  if (hands === 'left') {
    const ns = place(r, c.root, 48, LH[1]);
    fingersLH(ns).forEach((f, i) => out.push({ m: ns[i], f, hand: 'L' }));
  }
  if (hands === 'both') {
    // left hand holds the root as an octave (pinky + thumb) under the right-hand chord
    const lo = 36 + T.mod12(c.root);
    out.push({ m: lo, f: 5, hand: 'L' }, { m: lo + 12, f: 1, hand: 'L' });
  }
  return out.sort((a, b) => a.m - b.m);
}

function keyboard([lo, hi], notes, label) {
  const whites = [], blacks = [];
  for (let m = lo; m <= hi; m++) (BLACK.has(T.mod12(m)) ? blacks : whites).push(m);
  const W = 20, H = 96, BW = 12, BH = 58, flats = T.usesFlats(state.key);
  const at = new Map(notes.map(n => [n.m, n]));
  const xOf = m => whites.indexOf(m) * W;
  let s = '';
  whites.forEach(m => {
    const n = at.get(m), x = xOf(m);
    s += `<g class="k w ${n ? 'on' : ''}" data-m="${m}"><rect x="${x + 0.5}" y="0.5" width="${W - 1}" height="${H - 1}" rx="3" style="${n ? `fill:${C.midiColor(m)}` : ''}"/>
      ${n ? `<text class="kn" x="${x + W / 2}" y="${H - 34}">${T.noteName(m, flats)}</text><circle class="fc" cx="${x + W / 2}" cy="${H - 14}" r="8.5"/><text class="fn" x="${x + W / 2}" y="${H - 10}">${n.f}</text>` : ''}
      ${T.mod12(m) === 0 && !n ? `<text class="kc" x="${x + W / 2}" y="${H - 7}">C${Math.floor(m / 12) - 1}</text>` : ''}</g>`;
  });
  blacks.forEach(m => {
    const n = at.get(m), x = xOf(m - 1) + W - BW / 2;
    s += `<g class="k b ${n ? 'on' : ''}" data-m="${m}"><rect x="${x}" y="0" width="${BW}" height="${BH}" rx="2" style="${n ? `fill:${C.midiColor(m)}` : ''}"/>
      ${n ? `<circle class="fc" cx="${x + BW / 2}" cy="${BH - 11}" r="7.5"/><text class="fn sm" x="${x + BW / 2}" y="${BH - 7.5}">${n.f}</text>` : ''}</g>`;
  });
  return `<div class="kb"><div class="kb-l">${label}</div><svg viewBox="0 0 ${whites.length * W} ${H}" class="piano">${s}</svg></div>`;
}

function render() {
  if (ck(state.chord) !== synced) { synced = ck(state.chord); inv = 0; }
  const c = state.chord, flats = T.usesFlats(state.key), t = T.CHORD_TYPES[c.type];
  const notes = layout();
  const r = notes.filter(n => n.hand === 'R'), l = notes.filter(n => n.hand === 'L');
  el.querySelector('.khands').innerHTML = [['right', 'Right hand'], ['left', 'Left hand'], ['both', 'Both hands']]
    .map(([v, lab]) => `<button data-hands="${v}" class="${v === hands ? 'on' : ''}">${lab}</button>`).join('');
  el.querySelector('.kboards').innerHTML =
    keyboard(RH, r, `Right hand <span>C4–E6</span>`) + keyboard(LH, l, `Left hand <span>C2–E4</span>`);
  const main = hands === 'left' ? l : r, n = t.iv.length, k = ((inv % n) + n) % n;
  const span = main.length ? main[main.length - 1].m - main[0].m : 0;
  el.querySelector('.kname').innerHTML = `<b>${T.chordName(c, flats)}</b> · ${t.name} · ${ORD[k]}`;
  el.querySelector('.kfing').innerHTML = notes.map(x => `<span style="--c:${C.midiColor(x.m)}">${x.hand}${x.f}<i>${T.midiName(x.m, flats)}</i></span>`).join('')
    + (span > 12 && hands !== 'both' ? `<em>wide stretch:<br>try Both hands</em>` : '');
  el.querySelector('.picker').innerHTML = pickerHTML(c.root, c.type, flats);
}

// Light a key as its note sounds
function flash(m) {
  el.querySelectorAll(`.k[data-m="${m}"]`).forEach(k => { k.classList.remove('hit'); void k.getBBox; k.classList.add('hit'); setTimeout(() => k.classList.remove('hit'), 280); });
}

function play(style) {
  const ns = layout().map(x => x.m);
  A.stopAll();
  if (style === 'together') { ns.forEach((m, i) => A.playNote(m, { at: i * 0.012, dur: 2.4, vel: 0.5, source: 'keys' })); return; }
  ns.forEach((m, i) => A.playNote(m, { at: i * 0.38, dur: 1.4, source: 'keys' }));
  const at = ns.length * 0.38 + 0.2;
  ns.forEach((m, i) => A.playNote(m, { at: at + i * 0.012, dur: 2.4, vel: 0.5, source: 'keys' }));
}

export default {
  id: 'keys',
  mount(root) {
    el = root;
    el.innerHTML = `<div class="seg-ctl khands"></div>
      <div class="kname"></div>
      <div class="kboards"></div>
      <div class="kfing"></div>
      <div class="kacts"><button class="btn" data-k="seq">▶ One by one</button><button class="btn" data-k="together">▶ Together</button>
        <button class="btn small" data-k="dn">Invert ↓</button><button class="btn small" data-k="up">Invert ↑</button></div>
      <div class="picker"></div>`;
    A.onNote((m, source) => { if (source === 'keys' && el.classList.contains('active')) flash(m); });
    el.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      const key = e.target.closest('.k');
      if (key) { e.preventDefault(); A.playNote(+key.dataset.m, { dur: 1.4, source: 'keys' }); return; }
      const h = e.target.closest('[data-hands]');
      if (h) { hands = h.dataset.hands; try { localStorage.setItem('fretflow.keysHands', hands); } catch {} render(); play('together'); return; }
      const b = e.target.closest('[data-k]')?.dataset.k;
      if (!b) return;
      if (b === 'seq' || b === 'together') play(b);
      if (b === 'up' || b === 'dn') { inv += b === 'up' ? 1 : -1; render(); play('together'); }
    });
    wirePicker(el.querySelector('.picker'), p => {
      const c = { root: p.root ?? state.chord.root, type: p.type ?? state.chord.type };
      selectChord(c, { play: false });
      play('seq');
    });
  },
  render,
};
