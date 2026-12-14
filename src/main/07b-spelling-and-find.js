/* spell checking (Hunspell + Magyar Ispell, the same on every computer) */
queueMicrotask(() => { editor.registerPlugin(spellPlugin()); setSpellEnabled(editor.view, spellOn); });   // after the whole module is set up
let spellTarget = null;
/** Build paragraph text + char-to-ProseMirror-position map around `pos` so words split across inline marks
 *  (bold, highlight, comment…) map cleanly back to exact ProseMirror positions. */
function blockWordAt(doc, pos, wantedWord) {
  const $p = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
  if (!$p.parent.isTextblock) return null;
  const blkStart = $p.start(), chars = [], positions = [];
  $p.parent.forEach((child, off) => {
    if (child.isText) {
      for (let i = 0; i < child.text.length; i++) { chars.push(child.text[i]); positions.push(blkStart + off + i); }
    } else {
      chars.push('\ufffc'); positions.push(blkStart + off);
    }
  });
  const text = chars.join('');
  let idx = positions.findIndex(p => p >= pos);
  if (idx < 0) idx = positions.length - 1;
  const isWordCh = ch => /[\p{L}\p{M}’'-]/u.test(ch);
  let a = idx, b = idx;
  while (a > 0 && isWordCh(text[a - 1])) a--;
  while (b < text.length && isWordCh(text[b])) b++;
  while (a < b && /[’'-]/.test(text[a])) a++;
  while (b > a && /[’'-]/.test(text[b - 1])) b--;
  if (b <= a) return null;
  const found = text.slice(a, b);
  if (wantedWord && found !== wantedWord) {
    // try exact match containing idx
    const k = text.indexOf(wantedWord, Math.max(0, idx - wantedWord.length));
    if (k >= 0 && k <= idx && k + wantedWord.length >= idx) return { from: positions[k], to: positions[k + wantedWord.length - 1] + 1, word: wantedWord };
  }
  return { from: positions[a], to: positions[b - 1] + 1, word: found };
}
function spellDecorations() {
  const pl = editor.state.plugins.find(p => p.key === 'spell$');
  const set = pl ? pl.getState(editor.state) : null;
  return set ? set.find().sort((a, b) => a.from - b.from) : [];
}
function stepSpellError(dir) {
  if (!spellOn) { toast('A helyesírás-ellenőrzés ki van kapcsolva.'); return; }
  const errs = spellDecorations();
  if (!errs.length) { toast('Nincs helyesírási hiba a dokumentumban.'); return; }
  const cur = editor.state.selection.from;
  let hit = null;
  if (dir > 0) hit = errs.find(d => d.from > cur) || errs[0];
  else { for (let i = errs.length - 1; i >= 0; i--) if (errs[i].from < cur) { hit = errs[i]; break; } if (!hit) hit = errs[errs.length - 1]; }
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, hit.from, hit.to)));
  editor.view.focus();
  requestAnimationFrame(() => {
    try {
      const c = editor.view.coordsAtPos(hit.from), wr = ws.getBoundingClientRect();
      ws.scrollTo({ top: ws.scrollTop + (c.top - wr.top) - ws.clientHeight / 2, behavior: 'smooth' });
    } catch (e) { /* ignore */ }
  });
}
function userDictList() {
  return getUserWords();
}
function userDictAdd(w) {
  const clean = String(w || '').trim(); if (!clean) return;
  addUserWord(clean, editor.view);
}
function userDictRemove(w) {
  removeUserWord(w, editor.view);
}
function renderUserDict() {
  const listEl = $('#dictList'); if (!listEl) return;
  const words = [...userDictList()].sort((a, b) => a.localeCompare(b, 'hu'));
  listEl.innerHTML = words.length
    ? words.map(w => `<div class="dictrow"><span>${esc(w)}</span><button class="tb mini" data-dictdel="${esc(w)}" title="Eltávolítás a saját szótárból">×</button></div>`).join('')
    : '<div class="phint">A saját szótár még üres.</div>';
}
function openUserDict() {
  closePops();
  const box = $('#dictBox'); if (!box) return;
  renderUserDict();
  box.hidden = false;
  setTimeout(() => { $('#dictIn')?.focus(); }, 0);
}
function closeUserDict() { const box = $('#dictBox'); if (box) box.hidden = true; }
$('#dictClose')?.addEventListener('click', closeUserDict);
$('#dictDone')?.addEventListener('click', closeUserDict);
$('#dictAdd')?.addEventListener('click', () => {
  const inp = $('#dictIn'), w = inp ? inp.value.trim() : '';
  if (!w) return;
  userDictAdd(w);
  inp.value = '';
  renderUserDict();
  inp.focus();
});
$('#dictIn')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#dictAdd')?.click(); } });
$('#dictList')?.addEventListener('click', e => {
  const b = e.target.closest('[data-dictdel]'); if (!b) return;
  userDictRemove(b.dataset.dictdel);
  renderUserDict();
});
$('#dictBox')?.addEventListener('click', e => { if (e.target === $('#dictBox')) closeUserDict(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#dictBox') && !$('#dictBox').hidden) { e.preventDefault(); closeUserDict(); } });
if ($('#popSpellTools')) {
  $('#popSpellTools').onopen = () => {
    const n = spellOn ? spellDecorations().length : 0;
    const cnt = $('#spellErrCount');
    if (cnt) cnt.textContent = !spellOn ? 'Kikapcsolva' : n ? `${n} hiba` : 'Nincs hiba';
  };
  $('#spellPrev')?.addEventListener('click', () => { closePops(); stepSpellError(-1); });
  $('#spellNext')?.addEventListener('click', () => { closePops(); stepSpellError(1); });
  $('#spellDictOpen')?.addEventListener('click', openUserDict);
}
editor.view.dom.addEventListener('contextmenu', e => {
  const el = e.target.closest && e.target.closest('.spell-err'); if (!el || !spellOn) return;
  e.preventDefault();
  const word = el.dataset.word || el.textContent;
  let pos; try { pos = editor.view.posAtDOM(el, 0); } catch (err) { return; }
  const decos = spellDecorations();
  const hit = decos.find(d => d.from <= pos && d.to > pos && (!d.type || !d.type.attrs || !d.type.attrs['data-word'] || d.type.attrs['data-word'] === word))
    || decos.find(d => d.from <= pos + Math.max(1, el.textContent.length) && d.to >= pos);
  let from, to;
  if (hit) { from = hit.from; to = hit.to; }
  else {
    const bw = blockWordAt(editor.state.doc, pos, word);
    if (!bw) return;
    from = bw.from; to = bw.to;
  }
  spellTarget = { word: editor.state.doc.textBetween(from, to) || word, from, to };
  const sg = suggestions(spellTarget.word);
  $('#spellList').innerHTML = (sg.length ? sg.map(w => `<button class="pitem" data-sug="${esc(w)}"><b>${esc(w)}</b></button>`).join('') : '<div class="phint">Nincs javaslat.</div>');
  $('#spellWord').textContent = `„${spellTarget.word}”`;
  closePops();
  const p = $('#popSpell'); p.hidden = false;
  p.style.left = Math.max(8, Math.min(e.clientX, innerWidth - p.offsetWidth - 8)) + 'px';
  p.style.top = Math.max(8, Math.min(e.clientY + 6, innerHeight - p.offsetHeight - 8)) + 'px';
  openPop = p; openAnchor = el;
});
$('#popSpell').addEventListener('click', e => {
  const t = spellTarget; if (!t) return;
  const sug = e.target.closest('[data-sug]');
  if (sug) {
    if (t.from >= 0 && t.to <= editor.state.doc.content.size && editor.state.doc.textBetween(t.from, t.to) === t.word) {
      const tr = editor.state.tr, marks = editor.state.doc.resolve(Math.min(t.from + 1, t.to)).marks();
      tr.replaceWith(t.from, t.to, editor.state.schema.text(sug.dataset.sug, marks));
      editor.view.dispatch(tr);
    }
  }
  else if (e.target.closest('#spellAdd')) addToDictionary(t.word, editor.view);
  else if (e.target.closest('#spellIgnore')) ignoreWord(t.word, editor.view);
  else if (e.target.closest('#spellDictCtx')) { openUserDict(); return; }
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
/* ---- find also in the headers and footers (search everywhere; replace in their text, optionally in formulas) ---- */
const HF_NAMES = { header: 'élőfejben', footer: 'élőlábban' }, HF_VARS = { odd: 'páratlan oldalak', even: 'páros oldalak', first: 'első oldal' };
const activeHfVars = () => ['odd', ...(tpl.oddEven ? ['even'] : []), ...(tpl.firstDiff ? ['first'] : [])];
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
/** Every match in the headers / footers of the page types in use (plus page-range headers). */
function hfMatches(re) {
  const out = [];
  const vars = activeHfVars();
  for (const kind of ['header', 'footer']) for (const v of vars) for (const cell of ['l', 'c', 'r']) {
    const json = hfOpen && hfOpen.kind === kind && hfOpen.v === v ? (hfEds.find(e => e._cell === cell) || {}).getJSON?.() : (tpl[kind] && tpl[kind][v] && tpl[kind][v][cell]);
    hfDocMatches(json, re).forEach((m, k) => out.push({ kind, v, cell, k }));
  }
  const ranges = Array.isArray(tpl.hfRanges) ? tpl.hfRanges : [];
  ranges.forEach((rg, ri) => {
    if (!rg || typeof rg !== 'object') return;
    for (const cell of ['l', 'c', 'r']) {
      const txt = typeof rg[cell] === 'string' ? rg[cell] : '';
      if (!txt) continue;
      re.lastIndex = 0; let m, k = 0;
      while ((m = re.exec(txt))) {
        if (!m[0]) { re.lastIndex++; continue; }
        out.push({ range: true, ri, cell, k: k++, start: m.index, end: m.index + m[0].length });
      }
    }
  });
  return out;
}
function hfEditorHits(ed, re) {
  const hits = [];
  ed.state.doc.descendants((n, pos) => {
    if (!n.isTextblock) return;
    let run = '', at = 0;
    const flush = () => {
      if (run) { re.lastIndex = 0; let x; while ((x = re.exec(run))) { if (!x[0]) { re.lastIndex++; continue; } hits.push({ from: at + x.index, to: at + x.index + x[0].length }); } }
      run = '';
    };
    n.forEach((c, off) => { if (c.isText) { if (!run) at = pos + 1 + off; run += c.text; } else flush(); });
    flush(); return false;
  });
  return hits;
}
let findHf = -1, findHfItem = null;   // the header / footer match shown now (-1: in the text)
function showHfMatch(list, j, total, before) {
  const m = list[j]; findHf = j; findHfItem = m; clearFind();
  if (m.range) {
    if (hfOpen) closeHF();
    const rg = (tpl.hfRanges || [])[m.ri];
    const inp = $(`#hfRangeList .hfr[data-r="${m.ri}"] input[data-f="${m.cell}"]`);
    if (inp && inp.offsetParent) {
      try { inp.focus({ preventScroll: true }); inp.setSelectionRange(m.start, m.end); } catch (e) { /* ignore */ }
    }
    const span = rg ? `${+rg.from || 1}–${+rg.to || '…'}. oldal` : '';
    $('#findInfo').textContent = `${before + j + 1}. / ${total} találat – élőfej tartomány (${span})`;
    return;
  }
  if (!hfOpen || hfOpen.kind !== m.kind || hfOpen.v !== m.v) editHF(m.kind, m.v, { cell: m.cell });
  const ed = hfEds.find(e => e._cell === m.cell); if (!ed) return;
  const hit = hfEditorHits(ed, findRegex())[m.k] || null;
  hfEd = ed;
  if (hit) { ed.commands.setTextSelection(hit); ed.view.focus(); }
  $('#findInfo').textContent = `${before + j + 1}. / ${total} találat – ${HF_NAMES[m.kind]} (${HF_VARS[m.v] || ''})`;
}
function clearFind() { const f = findKey.getState(editor.state); if (f && f !== DecorationSet.empty) editor.view.dispatch(editor.state.tr.setMeta(findKey, { clear: true }).setMeta('addToHistory', false)); }
let findAt = -1;
const replaceInMath = () => !!($('#frMath') && $('#frMath').checked);
function findStep(dir = 1) {
  const re = findRegex(); if (!re) { clearFind(); return; }
  const all = findMatches(re), hf = hfMatches(re), total = all.length + hf.length;
  if (!total) { clearFind(); $('#findInfo').textContent = 'Nincs találat.'; return; }
  if (dir < 0) {
    // stepping backward: HF matches -> end of body -> earlier body matches -> wrap to last HF/body
    if (findHf >= 0) {
      if (findHf - 1 >= 0) { showHfMatch(hf, findHf - 1, total, all.length); return; }
      findHf = -1;
      if (hfOpen) closeHF();
      if (!all.length) { showHfMatch(hf, hf.length - 1, total, 0); return; }
      findAt = all[all.length - 1].from + 1;
    }
    if (!all.length) { showHfMatch(hf, hf.length - 1, total, 0); return; }
    const from = findAt >= 0 ? findAt : editor.state.selection.from;
    let i = -1;
    for (let k = all.length - 1; k >= 0; k--) if (all[k].from < from) { i = k; break; }
    if (i < 0) { if (hf.length) { showHfMatch(hf, hf.length - 1, total, all.length); return; } i = all.length - 1; }
    if (hfOpen) closeHF();
    findAt = all[i].from;
    editor.view.dispatch(editor.state.tr.setSelection(all[i].math ? NodeSelection.create(editor.state.doc, all[i].from) : TextSelection.create(editor.state.doc, all[i].from, all[i].to)));
    showFind(all, i);
    $('#findInfo').textContent = `${i + 1}. / ${total} találat` + (all[i].math ? (replaceInMath() ? ' – képletben (TeX-kódban cserélhető)' : ' – képletben (a csere a képleteket nem módosítja)') : '');
    return;
  }
  // forward: after the last match in the text come the headers / footers, then the text again from its start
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
  $('#findInfo').textContent = `${i + 1}. / ${total} találat` + (all[i].math ? (replaceInMath() ? ' – képletben (TeX-kódban cserélhető)' : ' – képletben (a csere a képleteket nem módosítja)') : '');
}
function findNext() { findStep(1); }
function replaceOne() {
  const re = findRegex(); if (!re) return;
  const rep = $('#replIn').value;
  if (findHf >= 0 && findHfItem && findHfItem.range) {
    const m = findHfItem, rg = (tpl.hfRanges || [])[m.ri];
    const txt = rg && typeof rg[m.cell] === 'string' ? rg[m.cell] : '';
    const sub = txt.slice(m.start, m.end);
    re.lastIndex = 0; const mm = m.end > m.start && sub.match(re);
    if (mm && mm[0] === sub) {
      rg[m.cell] = txt.slice(0, m.start) + rep + txt.slice(m.end);
      renderHfRanges(); tplChanged();
      const endOff = m.start + rep.length;
      const cellOrd = c => (c === 'l' ? 0 : c === 'c' ? 1 : 2);
      const nextHf = hfMatches(re), all = findMatches(re);
      const idx = nextHf.findIndex(x => x.range && (x.ri > m.ri || (x.ri === m.ri && (cellOrd(x.cell) > cellOrd(m.cell) || (x.cell === m.cell && x.start >= endOff)))));
      if (idx >= 0) { showHfMatch(nextHf, idx, all.length + nextHf.length, all.length); return; }
      findHf = nextHf.length; findHfItem = null;
    }
    findNext(); return;
  }
  if (findHf >= 0 && hfEd && hfOpen) {             // a match in the header / footer being edited (plain text, preserving marks)
    const { from, to } = hfEd.state.selection, t = hfEd.state.doc.textBetween(from, to);
    re.lastIndex = 0; const m = from !== to && t.match(re);
    if (m && m[0] === t) {
      const kind = hfOpen.kind, v = hfOpen.v, cell = hfEd._cell;
      const tr = hfEd.state.tr;
      if (rep) { const marks = hfEd.state.doc.resolve(Math.min(from + 1, to)).marks(); tr.replaceWith(from, to, hfEd.state.schema.text(rep, marks)); }
      else tr.delete(from, to);
      hfEd.view.dispatch(tr);
      const endPos = from + rep.length;
      const skipInCell = hfEditorHits(hfEd, re).filter(h => h.from < endPos).length;
      const nextHf = hfMatches(re), all = findMatches(re);
      const vars = activeHfVars();
      const posKey = x => x.range ? 1e6 + x.ri * 3 + (x.cell === 'l' ? 0 : x.cell === 'c' ? 1 : 2)
        : (x.kind === 'footer' ? vars.length * 3 : 0) + vars.indexOf(x.v) * 3 + (x.cell === 'l' ? 0 : x.cell === 'c' ? 1 : 2);
      const curKey = posKey({ kind, v, cell });
      const idx = nextHf.findIndex(x => {
        const pk = posKey(x);
        return pk > curKey || (pk === curKey && x.k >= skipInCell);
      });
      if (idx >= 0) { showHfMatch(nextHf, idx, all.length + nextHf.length, all.length); return; }
      findHf = nextHf.length; findHfItem = null;
    }
    findNext(); return;
  }
  const selObj = editor.state.selection;
  if (selObj instanceof NodeSelection && selObj.node.type.name === 'math') {
    if (replaceInMath()) {
      const oldTex = String(selObj.node.attrs.tex ?? '');
      re.lastIndex = 0;
      const newTex = oldTex.replace(re, () => rep);
      if (newTex !== oldTex) {
        const tr = editor.state.tr.setNodeMarkup(selObj.from, undefined, { ...selObj.node.attrs, tex: newTex });
        tr.setSelection(NodeSelection.create(tr.doc, selObj.from));
        editor.view.dispatch(tr);
        findAt = selObj.from;
      }
    }
    findNext(); return;
  }
  const { from, to } = selObj, sel = editor.state.doc.textBetween(from, to);
  re.lastIndex = 0;
  if (from !== to && re.test(sel) && sel.match(re)[0] === sel) {
    const tr = editor.state.tr;
    if (rep) { const marks = editor.state.doc.resolve(Math.min(from + 1, to)).marks(); tr.replaceWith(from, to, editor.state.schema.text(rep, marks)); }
    else tr.delete(from, to);
    editor.view.dispatch(tr);
    findAt = from - 1 + rep.length;
  }
  findNext();
}
/** Replace all matches across potentially split text runs inside a header/footer JSON document. */
function replaceInHfJson(json, re, rep) {
  let count = 0;
  (function walk(n) {
    if (!n || !Array.isArray(n.content)) return;
    if (n.type === 'paragraph' || n.type === 'heading') {
      // group contiguous text nodes into runs so cross-mark matches are found and replaced cleanly
      const out = [];
      let i = 0;
      while (i < n.content.length) {
        if (n.content[i].type !== 'text') { out.push(n.content[i]); i++; continue; }
        const runNodes = [];
        while (i < n.content.length && n.content[i].type === 'text') { runNodes.push(n.content[i]); i++; }
        const full = runNodes.map(x => x.text).join('');
        re.lastIndex = 0;
        const hits = []; let m;
        while ((m = re.exec(full))) { if (!m[0]) { re.lastIndex++; continue; } hits.push([m.index, m.index + m[0].length]); }
        if (!hits.length) { out.push(...runNodes); continue; }
        // map char offsets to [node, localOffset]
        const segs = []; let off = 0;
        for (const rn of runNodes) { segs.push({ node: rn, start: off, end: off + rn.text.length }); off += rn.text.length; }
        const emitSlice = (a, b) => {
          for (const sg of segs) {
            const s = Math.max(a, sg.start), e = Math.min(b, sg.end);
            if (e > s) out.push({ ...sg.node, text: sg.node.text.slice(s - sg.start, e - sg.start) });
          }
        };
        let cur = 0;
        for (const [hs, he] of hits) {
          emitSlice(cur, hs);
          count++;
          if (rep) {
            const firstSeg = segs.find(sg => hs >= sg.start && hs < sg.end) || segs[0];
            out.push({ ...firstSeg.node, text: rep });
          }
          cur = he;
        }
        emitSlice(cur, full.length);
      }
      n.content = out.filter(c => c.type !== 'text' || c.text);
      return;
    }
    for (const c of n.content) walk(c);
  })(json || {});
  return count;
}
function replaceAll() {
  const re = findRegex(); if (!re) return;
  const inMathOk = replaceInMath();
  const found = findMatches(re), textHits = found.filter(m => !m.math), mathHits = found.filter(m => m.math);
  const tr = editor.state.tr, rep = $('#replIn').value;
  let nMathRepl = 0;
  for (const m of found.slice().reverse()) {
    if (m.math) {
      if (!inMathOk) continue;
      const node = editor.state.doc.nodeAt(m.from);
      if (!node || node.type.name !== 'math') continue;
      const oldTex = String(node.attrs.tex ?? '');
      re.lastIndex = 0;
      const newTex = oldTex.replace(re, () => { nMathRepl++; return rep; });
      if (newTex !== oldTex) tr.setNodeMarkup(m.from, undefined, { ...node.attrs, tex: newTex });
    } else {
      const marks = editor.state.doc.resolve(Math.min(m.from + 1, m.to)).marks();
      if (rep) tr.replaceWith(m.from, m.to, editor.state.schema.text(rep, marks)); else tr.delete(m.from, m.to);
    }
  }
  if (tr.docChanged) editor.view.dispatch(tr);
  // headers and footers: only active variants, handling cross-mark runs cleanly
  if (hfOpen) closeHF();
  let nHf = 0;
  const vars = activeHfVars();
  for (const kind of ['header', 'footer']) for (const v of vars) for (const cell of ['l', 'c', 'r']) if (tpl[kind] && tpl[kind][v] && tpl[kind][v][cell]) nHf += replaceInHfJson(tpl[kind][v][cell], re, rep);
  for (const rg of (Array.isArray(tpl.hfRanges) ? tpl.hfRanges : [])) {
    if (!rg || typeof rg !== 'object') continue;
    for (const cell of ['l', 'c', 'r']) {
      if (typeof rg[cell] !== 'string' || !rg[cell]) continue;
      re.lastIndex = 0;
      let c = 0;
      const next = rg[cell].replace(re, () => { c++; return rep; });
      if (c) { rg[cell] = next; nHf += c; }
    }
  }
  if (nHf) { renderHfRanges(); tplChanged(); }
  findHf = -1; findHfItem = null;
  const n = textHits.length + nMathRepl + nHf;
  const skippedMath = inMathOk ? 0 : mathHits.length;
  const parts = [];
  if (nMathRepl) parts.push(`${nMathRepl} képletben`);
  if (nHf) parts.push(`${nHf} az élőfejben / élőlábban`);
  $('#findInfo').textContent = (n ? `${n} csere${parts.length ? ` (ebből ${parts.join(', ')})` : ''}.` : skippedMath ? 'A szövegben nincs találat.' : 'Nincs találat.')
    + (skippedMath ? ` ${skippedMath} képlet változatlan maradt (pipáld be a képletcserét, ha bennük is cserélnél).` : '');
}
$('#findPrev')?.addEventListener('click', () => findStep(-1));
$('#findNext').onclick = findNext; $('#findRepl').onclick = replaceOne; $('#findAll').onclick = replaceAll;
$('#findIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); } });
$('#replIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); replaceOne(); } });
$('#findIn').addEventListener('input', () => {        // live highlighting while typing
  findAt = -1; findHf = -1; findHfItem = null; const re = findRegex(); if (!re) { clearFind(); $('#findInfo').textContent = ''; return; }
  const all = findMatches(re), nHf = hfMatches(re).length; if (!all.length && !nHf) { clearFind(); $('#findInfo').textContent = 'Nincs találat.'; return; }
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { all, cur: -1 }).setMeta('addToHistory', false)); $('#findInfo').textContent = `${all.length + nHf} találat` + (nHf ? ` (ebből ${nHf} az élőfejben / élőlábban)` : '');
});
$('#findCase').addEventListener('change', () => $('#findIn').dispatchEvent(new Event('input')));
$('#popFind').onclose = () => { clearFind(); findAt = -1; findHf = -1; findHfItem = null; };
$('#popFind').onopen = () => {
  const { from, to } = editor.state.selection;
  if (from !== to && !(editor.state.selection instanceof NodeSelection)) $('#findIn').value = editor.state.doc.textBetween(from, to).slice(0, 80);
  $('#findInfo').textContent = '';
  if ($('#findIn').value) $('#findIn').dispatchEvent(new Event('input'));
  setTimeout(() => { $('#findIn').focus(); $('#findIn').select(); });
};

