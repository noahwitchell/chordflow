// Chord presets: a row of 12 roots and a neat grid of chord types, three families side by side.
// Shared by the Clock and Keys pages. Buttons fire on touch-down so quick taps keep up.
import * as T from '../theory.js';
import * as C from '../color.js';

export const COLS = [
  ['Triads', ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4', 'five']],
  ['7ths', ['dom7', 'maj7', 'min7', 'm7b5', 'dim7', 'mmaj7', 'sus47']],
  ['6ths · 9ths', ['maj6', 'min6', 'add9', 'dom9', 'maj9', 'min9', 's9']],
];

// root: highlighted root; type: highlighted type (null = none lit)
export function pickerHTML(root, type, flats) {
  const roots = [...Array(12).keys()].map(pc =>
    `<button data-root="${pc}" class="${pc === root ? 'on' : ''}" style="--c:${C.noteColor(pc)}">${T.noteName(pc, flats)}</button>`).join('');
  let types = COLS.map(([h]) => `<span class="ph">${h}</span>`).join('');
  for (let i = 0; i < 7; i++) {
    types += COLS.map(([, ks]) => {
      const k = ks[i], t = T.CHORD_TYPES[k];
      return `<button data-type="${k}" class="${k === type ? 'on' : ''}"><b>${T.noteName(root, flats)}${t.sym}</b><small>${t.name}</small></button>`;
    }).join('');
  }
  return `<div class="proots">${roots}</div><div class="ptypes">${types}</div>`;
}

// fn({ root } | { type }) on touch-down
export function wirePicker(box, fn) {
  box.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const r = e.target.closest('[data-root]'); if (r) { e.preventDefault(); return fn({ root: +r.dataset.root }); }
    const t = e.target.closest('[data-type]'); if (t) { e.preventDefault(); return fn({ type: t.dataset.type }); }
  });
}
