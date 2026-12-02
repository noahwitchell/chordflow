// Notes: absolute pitch quiz. Adaptive unlocking, noise between notes, varied timbre and
// reaction time. Everything stays dark until you find the right note: the colour is the reward.
// A miss lets you try again; only the first guess counts toward your score.
import * as T from '../theory.js';
import * as C from '../color.js';
import * as A from '../audio.js';
import { data, save, logNote, unlocked, levelProgress, UNLOCK_ORDER } from './log.js';
import { ring, seg, pct, PLAIN } from './ui.js';
import { state, set } from '../store.js';

let el, usedRef = false, mystery = null, answered = false, misses = [], t0 = 0, streak = 0, sess = { n: 0, ok: 0 }, last = null, busy = false;
// Old saved choices map onto lowest octave + how many octaves
const OLD = { '4': [4, 1], '3-5': [3, 3], '2-6': [2, 5] };
function octs() {
  const o = data.opts;
  if (o.lowOct == null) { const [l, n] = OLD[o.range] || [4, 1]; o.lowOct = l; o.octs = n; }
  const lo = Math.min(7, Math.max(1, +o.lowOct)), n = Math.min(8 - lo, Math.max(1, +o.octs || 1));
  return [lo, lo + n - 1];
}
const NATURALS = [0, 2, 4, 5, 7, 9, 11];

function pool() {
  const p = data.opts.pool;
  if (p === 'adaptive') return unlocked();
  if (p === 'naturals') return NATURALS;
  return [...Array(12).keys()];
}

function fb(msg, cls = '') { const f = el.querySelector('.ear-fb'); f.innerHTML = msg; f.className = `ear-fb ${cls}`; }

function playMystery() {
  // 'mystery' never lights the screen; the colour only comes with the right answer
  A.playNote(mystery.midi, { source: 'mystery', dur: 2.4, timbre: mystery.timbre });
}

function newNote() {
  if (busy) return;
  const pl = pool(), [lo, hi] = octs();
  let pc, oct, guard = 0;
  do {
    pc = pl[Math.floor(Math.random() * pl.length)];
    oct = lo + Math.floor(Math.random() * (hi - lo + 1));
  } while (pl.length > 1 && last && pc === last.pc && guard++ < 20);
  const timbre = data.opts.timbre === 'mix' ? A.TIMBRES[Math.floor(Math.random() * A.TIMBRES.length)] : data.opts.timbre;
  mystery = { pc, midi: (oct + 1) * 12 + pc, timbre };
  answered = false; misses = []; usedRef = false;
  const delay = data.opts.noise && last ? A.scramble(0.7) + 0.35 : 0;
  busy = true;
  fb(delay ? 'Clearing your ears…' : '');
  setTimeout(() => {
    busy = false;
    playMystery(); t0 = performance.now();
    fb(`Which note? <span class="dim">${mystery.timbre}</span>`);
    paint();
  }, delay * 1000);
  paint();
}

function guess(pc) {
  if (!mystery || busy) return newNote();
  if (answered) return A.playNote(60 + pc, { timbre: mystery.timbre }); // free play after solving
  const want = mystery.pc, ok = pc === want;
  if (misses.includes(pc)) return;
  const first = misses.length === 0;
  const rt = performance.now() - t0;
  let newPc = null;
  if (first) {
    sess.n++; if (ok) sess.ok++;
    streak = ok ? streak + 1 : 0;
    newPc = logNote(want, pc, rt, false, usedRef);
  }
  if (!ok) {
    // stay dark: hear what you picked, then the mystery note again, and try again
    misses.push(pc);
    A.stopAll();
    A.playNote(mystery.midi - want + pc, { dur: 0.9, vel: 0.45, timbre: mystery.timbre, source: 'mystery' });
    setTimeout(() => playMystery(), 750);
    const anchor = data.anchors[want];
    fb(`Not ${T.noteName(pc)}. Listen again and try another.${misses.length >= 2 && anchor ? `<br><span class="dim">Hint, your anchor: ${anchor}</span>` : ''}`, 'bad');
    paint(null, misses);
    return;
  }
  // right: the reward. Colour floods in with the note.
  answered = true; last = mystery;
  A.stopAll();
  A.playNote(mystery.midi, { dur: 2, timbre: mystery.timbre, source: 'reveal' });
  const speed = rt < 1500 ? 'fast' : rt < 3000 ? 'ok' : 'slow';
  fb(first ? `✓ ${T.midiName(mystery.midi)} <span class="rt ${speed}">${(rt / 1000).toFixed(1)}s</span>${usedRef ? ' <span class="dim">(with C)</span>' : ''}` : `✓ ${T.midiName(mystery.midi)}, found on try ${misses.length + 1}`, 'good');
  if (newPc !== null) setTimeout(() => fb(`🎉 Unlocked <b>${T.noteName(newPc)}</b>. Listen to it a few times first.`, 'good'), 900);
  paint(want, misses);
  if (newPc === null) setTimeout(() => { if (answered && el.classList.contains('on')) newNote(); }, 1400);
}

function giveUp() {
  if (!mystery || answered || busy) return;
  if (!misses.length) { sess.n++; streak = 0; logNote(mystery.pc, -1, performance.now() - t0, false); }
  answered = true; last = mystery;
  A.stopAll();
  A.playNote(mystery.midi, { dur: 2, timbre: mystery.timbre, source: 'mystery' }); // no colour for a give-up
  fb(`It was <b>${T.midiName(mystery.midi)}</b>. No colour this time: find it next round.`, 'bad');
  paint(null, misses, mystery.pc);
}

function paint(correct = null, wrong = [], shown = null) {
  const allowed = new Set(pool());
  const items = [...Array(12).keys()].map(pc => {
    const p = data.per[pc];
    return {
      k: pc, label: T.noteName(pc), color: pc === correct ? C.noteColor(pc) : PLAIN, disabled: !allowed.has(pc), // plain until answered: no colour-matching shortcut
      sub: p && p.n ? pct(p.ok, p.n) : '',
      cls: `${pc === correct ? 'correct' : ''} ${wrong.includes(pc) ? 'wrong' : ''} ${pc === shown ? 'shown' : ''}`,
      slot: C.wheelPos(pc),
    };
  });
  let center = `<div class="ear-big">${pct(sess.ok, sess.n)}</div><div class="ear-small">${sess.ok}/${sess.n} · streak ${streak}</div>`;
  if (data.opts.pool === 'adaptive') {
    const lp = levelProgress();
    center += `<div class="ear-small">${data.level}/12 notes${data.level < 12 ? ` · next: ${T.noteName(UNLOCK_ORDER[data.level])}<br>${lp.answered}/20 at ${Math.round(lp.acc * 100)}% (need 90%)` : ''}</div>`;
  }
  el.querySelector('.ring-slot').innerHTML = ring(items, center);
}

// The same note at five octaves: they should all sound about equally loud.
function balTest() {
  A.stopAll();
  const timbre = data.opts.timbre === 'mix' ? 'guitar' : data.opts.timbre;
  [36, 48, 60, 72, 84].forEach((m, i) => A.playNote(m, { at: i * 0.45, dur: 1.1, timbre, source: 'mystery' }));
}

// Two rows: the lowest octave, and how many octaves up from it. Choices that would run past
// octave 7 stay in place but are greyed out.
function octRows() {
  const [lo, hi] = octs(), n = hi - lo + 1;
  const b = (name, v, label, on, dis = false) => `<button class="${on ? 'on' : ''}" data-v="${v}" ${dis ? 'disabled' : ''}>${label}</button>`;
  return `<div class="row octrow"><span class="octlbl">Lowest octave</span><div class="seg-ctl" data-name="lowOct">${[1, 2, 3, 4, 5, 6, 7].map(v => b('lowOct', v, v, v === lo)).join('')}</div><span class="octspan"></span></div>
    <div class="row octrow"><span class="octlbl">Octaves</span><div class="seg-ctl" data-name="octs">${[1, 2, 3, 4, 5].map(v => b('octs', v, v, v === n, lo + v - 1 > 7)).join('')}</div><span class="octspan">C${lo}–B${hi}</span></div>`;
}

function controls() {
  const o = data.opts;
  el.querySelector('.ear-controls').innerHTML = `
    <div class="row">${seg('pool', [['adaptive', 'Grow (adaptive)'], ['naturals', 'White keys'], ['chromatic', 'All 12']], o.pool)}</div>
    ${octRows()}
    <div class="row">
      <button class="btn primary" data-act="new">▶ New note</button>
      <button class="btn" data-act="again">↻ Again</button>
      <button class="btn" data-act="refc">Ref C</button>
      <button class="btn ghost" data-act="giveup">Show answer</button>
    </div>`;
  // the rarely-changed options live at the bottom, under the ring
  const open = el.querySelector('.ear-more details')?.open;
  el.querySelector('.ear-more').innerHTML = `
    <details class="more" ${open ? 'open' : ''}><summary>Options</summary>
      <div class="row">${seg('timbre', [['guitar', 'Guitar'], ['piano', 'Piano'], ['sine', 'Pure'], ['pipe', 'Pipe'], ['mix', 'Mix']], o.timbre)}</div>
      <div class="row">${seg('noise', [['true', 'Noise between notes'], ['false', 'No noise']], o.noise)}</div>
      <div class="bal">
        <div class="bal-h">Low / high balance <span class="dim">(whole app)</span></div>
        <div class="bal-row"><span>Lows<br>louder</span><input type="range" data-bal min="-9" max="6" step="1" value="${state.balance ?? -3}"><span>Highs<br>louder</span></div>
        <button class="btn ghost small" data-act="baltest">▶ Test: C2 to C6</button>
      </div>
      <div class="row"><button class="btn ghost small" data-act="hearall">Hear all my notes in a row</button></div>
      <p class="dim small"><b>Ref C</b> plays a C so you can work it out by interval. Answers after a Ref C still count in your stats but not toward unlocking the next note (that's for pure memory).</p>
      <p class="dim small">Noise wipes the last note from memory so you name each one on its own, not relative to the previous. The screen stays dark until you find the note; a miss lets you try again, but only your first guess is scored.</p>
    </details>`;
}

export default {
  id: 'notes', label: 'Notes',
  mount(root) {
    el = root;
    el.innerHTML = `<div class="ear-controls"></div><div class="ring-slot ear-ring-wrap"></div><div class="ear-fb">Tap ▶ New note. Answer fast: real pitch memory is instant.</div><div class="ear-more"></div>`;
    el.addEventListener('click', e => {
      const b = e.target.closest('.ear-btn'); if (b) return guess(+b.dataset.k);
      const sc = e.target.closest('.seg-ctl[data-name] button');
      if (sc) {
        const name = sc.closest('.seg-ctl').dataset.name, v = sc.dataset.v;
        if (sc.disabled) return;
        data.opts[name] = v === 'true' ? true : v === 'false' ? false : v;
        if (name === 'lowOct' || name === 'octs') { data.opts[name] = +v; const lo = +data.opts.lowOct; if (lo + (+data.opts.octs) - 1 > 7) data.opts.octs = 8 - lo; }
        save(); mystery = null; controls(); paint();
        return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'new') newNote();
      if (act === 'again' && mystery && !busy) playMystery();
      if (act === 'giveup') giveUp();
      if (act === 'baltest') balTest();
      if (act === 'refc' && !busy) {
        if (mystery && !answered && !misses.length) usedRef = true;
        A.stopAll();
        A.playNote(60, { dur: 1.6, source: 'mystery', timbre: mystery?.timbre || (data.opts.timbre === 'mix' ? 'guitar' : data.opts.timbre) });
        if (mystery && !answered) fb(`That's <b>C</b>. Tap ↻ Again for the mystery note.`);
      }
      if (act === 'hearall') pool().forEach((pc, i) => A.playNote(60 + pc, { at: i * 0.6, dur: 1, timbre: data.opts.timbre === 'mix' ? 'guitar' : data.opts.timbre }));
    });
    // balance slider: live while dragging, play the test ladder when you let go
    el.addEventListener('input', e => { if (e.target.matches('[data-bal]')) set({ balance: +e.target.value }); });
    el.addEventListener('change', e => { if (e.target.matches('[data-bal]')) balTest(); });
    controls(); paint();
  },
  show() { controls(); paint(); },
};
