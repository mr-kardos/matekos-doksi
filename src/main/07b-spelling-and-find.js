/* spell checking (Hunspell + Magyar Ispell, the same on every computer) */
queueMicrotask(() => { editor.registerPlugin(spellPlugin()); setSpellEnabled(editor.view, spellOn); });   // after the whole module is set up
let spellTarget = null;
editor.view.dom.addEventListener('contextmenu', e => {
  const el = e.target.closest && e.target.closest('.spell-err'); if (!el || !spellOn) return;
  e.preventDefault();
  const word = el.dataset.word || el.textContent;
  let from; try { from = editor.view.posAtDOM(el, 0); } catch (err) { return; }
  spellTarget = { word, from, to: from + word.length };
  const sg = suggestions(word);
  $('#spellList').innerHTML = (sg.length ? sg.map(w => `<button class="pitem" data-sug="${esc(w)}"><b>${esc(w)}</b></button>`).join('') : '<div class="phint">Nincs javaslat.</div>');
  $('#spellWord').textContent = `„${word}”`;
  closePops();
  const p = $('#popSpell'); p.hidden = false;
  p.style.left = Math.min(e.clientX, innerWidth - p.offsetWidth - 8) + 'px'; p.style.top = Math.min(e.clientY + 6, innerHeight - p.offsetHeight - 8) + 'px';
  openPop = p; openAnchor = el;
});
$('#popSpell').addEventListener('click', e => {
  const t = spellTarget; if (!t) return;
  const sug = e.target.closest('[data-sug]');
  if (sug) { const tr = editor.state.tr, marks = editor.state.doc.resolve(t.from + 1).marks(); tr.replaceWith(t.from, t.to, editor.state.schema.text(sug.dataset.sug, marks)); editor.view.dispatch(tr); }
  else if (e.target.closest('#spellAdd')) addToDictionary(t.word, editor.view);
  else if (e.target.closest('#spellIgnore')) ignoreWord(t.word, editor.view);
  else return;
  closePops(); editor.view.focus();
});

/* all matches are highlighted; the current one is shown and scrolled into the middle of the view */
const findKey = new PluginKey('find');
queueMicrotask(() => editor.registerPlugin(new Plugin({
  key: findKey,
  state: { init: () => DecorationSet.empty,
    apply(tr, old) { const m = tr.getMeta(findKey); if (m) return m.clear ? DecorationSet.empty : DecorationSet.create(tr.doc, m.all.map((x, i) => (x.math ? Decoration.node : Decoration.inline)(x.from, x.to, { class: i === m.cur ? 'find-hit cur' : 'find-hit' }))); return tr.docChanged ? DecorationSet.empty : old; } },
  props: { decorations(st) { return findKey.getState(st); } }
})));
function showFind(all, cur) {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { all, cur }).setMeta('addToHistory', false));
  const m = all[cur]; if (!m) return;
  requestAnimationFrame(() => {
    try {
      const c = editor.view.coordsAtPos(m.from), wr = ws.getBoundingClientRect();
      ws.scrollTo({ top: ws.scrollTop + (c.top - wr.top) - ws.clientHeight / 2, behavior: 'smooth' });
    } catch (e) { /* ignore */ }
  });
}
/* ---- find also in the headers and footers (search everywhere; replace in their text, never in formulas) ---- */
const HF_NAMES = { header: 'élőfejben', footer: 'élőlábban' }, HF_VARS = { odd: 'páratlan oldalak', even: 'páros oldalak', first: 'első oldal' };
/** Text matches inside one header / footer cell document (JSON): [{p (paragraph index), from, to}] in the run texts. */
function hfDocMatches(json, re) {
  const out = []; let pi = 0;
  (function walk(n) {
    if (n.type === 'paragraph' || n.type === 'heading') {
      const t = (n.content || []).map(c => c.type === 'text' ? c.text : '\ufffc').join('');
      re.lastIndex = 0; let m; while ((m = re.exec(t))) { if (!m[0]) { re.lastIndex++; continue; } out.push({ p: pi, from: m.index, to: m.index + m[0].length }); }
      pi++; return;
    }
    (n.content || []).forEach(walk);
  })(json || {});
  return out;
}
/** Every match in the headers / footers of the page types in use: [{kind, v, cell, k (its number in the cell)}]. */
function hfMatches(re) {
  const out = [];
  const vars = ['odd', ...(tpl.oddEven ? ['even'] : []), ...(tpl.firstDiff ? ['first'] : [])];
  for (const kind of ['header', 'footer']) for (const v of vars) for (const cell of ['l', 'c', 'r']) {
    const json = hfOpen && hfOpen.kind === kind && hfOpen.v === v ? (hfEds.find(e => e._cell === cell) || {}).getJSON?.() : (tpl[kind] && tpl[kind][v] && tpl[kind][v][cell]);
    hfDocMatches(json, re).forEach((m, k) => out.push({ kind, v, cell, k }));
  }
  return out;
}
let findHf = -1;                      // the header / footer match shown now (-1: in the text)
function showHfMatch(list, j, total, before) {
  const m = list[j]; findHf = j; clearFind();
  if (!hfOpen || hfOpen.kind !== m.kind || hfOpen.v !== m.v) editHF(m.kind, m.v, { cell: m.cell });
  const ed = hfEds.find(e => e._cell === m.cell); if (!ed) return;
  // the k-th match in this cell editor
  const re = findRegex(); let k = 0, hit = null;
  ed.state.doc.descendants((n, pos) => {
    if (hit || !n.isTextblock) return hit ? false : undefined;
    let run = '', at = 0;
    const flush = () => { if (run && !hit) { re.lastIndex = 0; let x; while ((x = re.exec(run))) { if (!x[0]) { re.lastIndex++; continue; } if (k++ === m.k) { hit = { from: at + x.index, to: at + x.index + x[0].length }; break; } } } run = ''; };
    n.forEach((c, off) => { if (c.isText) { if (!run) at = pos + 1 + off; run += c.text; } else flush(); });
    flush(); return false;
  });
  hfEd = ed;
  if (hit) ed.chain().focus().setTextSelection(hit).run();
  $('#findInfo').textContent = `${before + j + 1}. / ${total} találat – ${HF_NAMES[m.kind]} (${HF_VARS[m.v] || ''})`;
}
function clearFind() { const f = findKey.getState(editor.state); if (f && f !== DecorationSet.empty) editor.view.dispatch(editor.state.tr.setMeta(findKey, { clear: true })); }
let findAt = -1;
function findNext() {
  const re = findRegex(); if (!re) { clearFind(); return; }
  const all = findMatches(re), hf = hfMatches(re), total = all.length + hf.length;
  if (!total) { clearFind(); $('#findInfo').textContent = 'Nincs találat.'; return; }
  // after the last match in the text come the headers / footers, then the text again from its start
  if (findHf >= 0) {
    if (findHf + 1 < hf.length) { showHfMatch(hf, findHf + 1, total, all.length); return; }
    findHf = -1; findAt = -1;
    if (hfOpen) closeHF();
    if (!all.length) { showHfMatch(hf, 0, total, 0); return; }
    findAt = -2;                     // from the start of the text
  }
  if (!all.length) { showHfMatch(hf, 0, total, 0); return; }
  const from = findAt === -2 ? -1 : findAt >= 0 ? findAt : editor.state.selection.from;
  let i = all.findIndex(x => x.from > from);
  if (i < 0) { if (hf.length) { showHfMatch(hf, 0, total, all.length); return; } i = 0; }
  if (hfOpen) closeHF();
  findAt = all[i].from;
  editor.view.dispatch(editor.state.tr.setSelection(all[i].math ? NodeSelection.create(editor.state.doc, all[i].from) : TextSelection.create(editor.state.doc, all[i].from, all[i].to)));
  showFind(all, i);
  $('#findInfo').textContent = `${i + 1}. / ${total} találat` + (all[i].math ? ' – képletben (a csere a képleteket nem módosítja)' : '');
}
function replaceOne() {
  const re = findRegex(); if (!re) return;
  if (findHf >= 0 && hfEd) {                     // a match in the header / footer being edited
    const { from, to } = hfEd.state.selection, t = hfEd.state.doc.textBetween(from, to);
    re.lastIndex = 0; const m = from !== to && t.match(re);
    if (m && m[0] === t) { hfEd.chain().insertContentAt({ from, to }, $('#replIn').value).run(); findHf--; }
    findNext(); return;
  }
  const { from, to } = editor.state.selection, sel = editor.state.selection instanceof NodeSelection ? '' : editor.state.doc.textBetween(from, to);
  re.lastIndex = 0;
  if (from !== to && re.test(sel) && sel.match(re)[0] === sel) { editor.chain().insertContentAt({ from, to }, $('#replIn').value).run(); findAt = from - 1 + $('#replIn').value.length; }
  findNext();
}
function replaceAll() {
  const re = findRegex(); if (!re) return;
  const found = findMatches(re), all = found.filter(m => !m.math), inMath = found.length - all.length, tr = editor.state.tr, rep = $('#replIn').value;
  for (const m of all.reverse()) { const marks = editor.state.doc.resolve(m.from + 1).marks(); if (rep) tr.replaceWith(m.from, m.to, editor.state.schema.text(rep, marks)); else tr.delete(m.from, m.to); }
  if (all.length) editor.view.dispatch(tr);
  // the headers and footers: in their text runs (a formula there is not changed either)
  if (hfOpen) closeHF();
  let nHf = 0;
  const replIn = json => {
    (function walk(n) {
      if (n.content) for (const c of n.content) {
        if (c.type === 'text') { re.lastIndex = 0; const t = c.text.replace(re, () => { nHf++; return rep; }); c.text = t; }
        else walk(c);
      }
      if (n.content) n.content = n.content.filter(c => c.type !== 'text' || c.text);
    })(json || {});
  };
  for (const kind of ['header', 'footer']) for (const v of Object.keys(tpl[kind] || {})) for (const cell of ['l', 'c', 'r']) if (tpl[kind][v] && tpl[kind][v][cell]) replIn(tpl[kind][v][cell]);
  if (nHf) tplChanged();
  findHf = -1;
  const n = all.length + nHf;
  $('#findInfo').textContent = (n ? `${n} csere${nHf ? ` (ebből ${nHf} az élőfejben / élőlábban)` : ''}.` : inMath ? 'A szövegben nincs találat.' : 'Nincs találat.') + (inMath ? ` ${inMath} képlet változatlan maradt (bennük csak keresni lehet).` : '');
}
$('#findNext').onclick = findNext; $('#findRepl').onclick = replaceOne; $('#findAll').onclick = replaceAll;
$('#findIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findNext(); } });
$('#findIn').addEventListener('input', () => {        // live highlighting while typing
  findAt = -1; findHf = -1; const re = findRegex(); if (!re) { clearFind(); $('#findInfo').textContent = ''; return; }
  const all = findMatches(re), nHf = hfMatches(re).length; if (!all.length && !nHf) { clearFind(); $('#findInfo').textContent = 'Nincs találat.'; return; }
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { all, cur: -1 })); $('#findInfo').textContent = `${all.length + nHf} találat` + (nHf ? ` (ebből ${nHf} az élőfejben / élőlábban)` : '');
});
$('#findCase').addEventListener('change', () => $('#findIn').dispatchEvent(new Event('input')));
$('#popFind').onclose = () => { clearFind(); findAt = -1; };
$('#popFind').onopen = () => { const { from, to } = editor.state.selection; if (from !== to) $('#findIn').value = editor.state.doc.textBetween(from, to).slice(0, 80); $('#findInfo').textContent = ''; setTimeout(() => { $('#findIn').focus(); $('#findIn').select(); }); };

