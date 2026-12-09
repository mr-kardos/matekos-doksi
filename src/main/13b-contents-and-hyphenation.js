/* ---------------- table of contents ----------------
   Ordinary paragraphs (marked as lines of the table of contents): the heading's text, a dotted right tab, the page
   number. Written by the app from the headings; refreshed by the same button and before a PDF / printing. */
const CM_PX = 96 / 2.54;
function tocRun() {                                   // the first run of table-of-contents lines: {from, to, json, nodes} or null
  let from = null, to = null; const json = [], nodes = [];
  editor.state.doc.forEach((n, pos) => {
    if (to != null) return;
    if (n.type.name === 'paragraph' && n.attrs.toc) { if (from == null) from = pos; json.push(n.toJSON()); nodes.push(n); }
    else if (from != null) to = pos;
  });
  if (from == null) return null;
  return { from, to: to ?? editor.state.doc.content.size, json, nodes };
}
/** The text of inline content as a comparable signature (formulas by their TeX code). */
const tocSig = content => (content || []).map(c => c.type === 'text' ? c.text : c.type === 'math' ? '$' + (c.attrs && c.attrs.tex) + '$' : c.type === 'tab' ? ' ' : '').join('').replace(/\s+/g, ' ').trim();
const lastTab = content => { let k = -1; (content || []).forEach((c, i) => { if (c.type === 'tab') k = i; }); return k; };
const beforeTab = content => { const k = lastTab(content); return k < 0 ? (content || []) : content.slice(0, k); };
const textMarks = content => { const t = (content || []).find(c => c.type === 'text'); return t && t.marks ? t.marks : null; };
const markAll = (content, marks) => content.map(c => { if (c.type !== 'text') return c; const { marks: _m, ...rest } = c; return marks && marks.length ? { ...rest, marks } : rest; });
/** The headings: {level, content (inline JSON), sig, page} – also inside tables / two-column layouts. */
function tocEntries() {
  const g = geometry(tpl), dom = editor.view.dom, top0 = dom.getBoundingClientRect().top, out = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name !== 'heading') return;
    const content = [];
    n.forEach(c => { if (c.isText) content.push({ type: 'text', text: c.text }); else if (c.type.name === 'math') content.push(c.toJSON()); else if (c.type.name === 'tab') content.push({ type: 'text', text: ' ' }); });
    const sig = tocSig(content); if (!sig) return false;
    let pg = 0; try { pg = Math.max(0, Math.floor(((editor.view.coordsAtPos(pos + 1).top - top0) / scale + g.mt) / g.P)); } catch (e) { /* not laid out yet */ }
    out.push({ level: n.attrs.level, content, sig, page: String(pg + (+tpl.startPage || 1)) });
    return false;
  });
  return out;
}
const tocWidthCm = () => Math.round((geometry(tpl).colW || editor.view.dom.clientWidth) / CM_PX * 100) / 100;
/** The lines of the table of contents. A line that already exists keeps its own text, look and paragraph settings
 *  (only its page number and right tab stop width are renewed – and its text, when its heading was renamed); a new
 *  line takes the look of an existing line of the same level. */
function tocLines(olds = []) {
  const entries = tocEntries(), width = tocWidthCm(), look = tocLook();
  const srcOf = o => o.attrs.tocSrc || tocSig(beforeTab(o.toJSON().content));
  // 1. the same heading text (in order), 2. the remaining ones of the same level, keeping the order
  const used = new Set(), match = entries.map(() => -1);
  entries.forEach((e, i) => { const j = olds.findIndex((o, k) => !used.has(k) && o.attrs.toc === e.level && srcOf(o) === e.sig); if (j >= 0) { match[i] = j; used.add(j); } });
  let last = -1;
  entries.forEach((e, i) => {
    if (match[i] >= 0) { last = match[i]; return; }
    const next = match.slice(i + 1).find(m => m >= 0), lim = next == null ? olds.length : next;
    const j = olds.findIndex((o, k) => k > last && k < lim && !used.has(k) && o.attrs.toc === e.level);
    if (j >= 0) { match[i] = j; used.add(j); last = j; }
  });
  return entries.map((e, i) => {
    const old = match[i] >= 0 ? olds[match[i]] : null;
    const tmpl = old || olds.find(o => o.attrs.toc === e.level) || null;
    if (tmpl) {
      const j = tmpl.toJSON(), c = j.content || [], k = lastTab(c);
      let before = k < 0 ? c : c.slice(0, k);
      const after = k < 0 ? [] : c.slice(k + 1), numMarks = textMarks(after);
      if (!old || tocSig(before) !== e.sig && srcOf(old) !== e.sig) before = markAll(e.content, textMarks(before));   // new line, or the heading was renamed
      return { ...j, attrs: { ...j.attrs, toc: e.level, tocSrc: e.sig, tabStops: tocTabs(width, look) }, content: [...before, { type: 'tab' }, { type: 'text', text: e.page, ...(numMarks ? { marks: numMarks } : {}) }] };
    }
    const lvl = e.level;
    return { type: 'paragraph', attrs: { toc: lvl, tocSrc: e.sig, tabStops: tocTabs(width, look), indentLeft: tocIndent(lvl, look), spaceBefore: lvl === 1 ? 4 : 0, spaceAfter: 1, keepNext: false },
      content: [...markAll(e.content, lvl === 1 && look.bold ? [{ type: 'bold' }] : null), { type: 'tab' }, { type: 'text', text: e.page }] };
  });
}
/* the look of the table of contents (template → toc): no indent by default, bold main headings, dots to the number */
const tocLook = () => ({ indent: false, bold: true, leader: 'dot', ...(docToc || {}) });
const tocIndent = (lvl, look) => look.indent && lvl > 1 ? (lvl - 1) * 0.6 : null;
const tocTabs = (width, look) => JSON.stringify([{ pos: width, align: 'right', ...(look.leader ? { leader: look.leader } : {}) }]);
/** A new look for the existing lines: their indent, the fill to the number and the bold main headings (the rest stays). */
function restyleTOC() {
  const run = tocRun(); if (!run) return;
  const look = tocLook(), width = tocWidthCm(), tr = editor.state.tr, bold = editor.schema.marks.bold;
  run.nodes.forEach((n, k) => {
    let pos = run.from; for (let j = 0; j < k; j++) pos += run.nodes[j].nodeSize;
    const lvl = n.attrs.toc;
    tr.setNodeMarkup(pos, undefined, { ...n.attrs, indentLeft: tocIndent(lvl, look), tabStops: tocTabs(width, look) });
    if (lvl === 1 && bold) {
      let end = pos + 1; n.forEach((c, off) => { if (c.type.name === 'tab') end = pos + 1 + off; });
      if (end > pos + 1) { if (look.bold) tr.addMark(pos + 1, end, bold.create()); else tr.removeMark(pos + 1, end, bold); }
    }
  });
  editor.view.dispatch(tr);
}
let tocBusy = false;
/** Insert the table of contents before the block the cursor is in – or refresh the one the document has.
 *  The page numbers are worked out again until they stop changing (the table itself may push the text on). */
async function updateTOC(byUser) {
  if (hfEd || tocBusy) return;
  let run = tocRun();
  if (!run && !byUser) return;
  if (!tocEntries().length) { if (byUser) toast('Nincs címsor a dokumentumban – a tartalomjegyzék a Főcím, Cím és Alcím stílusú bekezdésekből készül.'); return; }
  tocBusy = true;
  const wasDirty = dirty, wasEdited = editedNow, prevSeq = editSeq;
  try {
    if (byUser) try { editor.view.dispatch(closeHistory(editor.state.tr)); } catch (e) { /* ignore */ }
    let changed = false;
    for (let round = 0; round < 4; round++) {
      run = tocRun();
      const lines = tocLines(run ? run.nodes : []);
      const st = editor.state, same = run && JSON.stringify(run.json) === JSON.stringify(lines.map(l => st.schema.nodeFromJSON(l).toJSON()));
      if (same) break;
      const nodes = lines.map(l => st.schema.nodeFromJSON(l));
      let from, to;
      if (run) { from = run.from; to = run.to; }
      else { const $f = st.selection.$from; from = to = $f.depth ? $f.before(1) : 0; }
      const tr = st.tr.replaceWith(from, to, nodes);
      if (!byUser) tr.setMeta('addToHistory', false);
      editor.view.dispatch(tr);
      changed = true;
      await ready();
    }
    if (!byUser && !wasDirty) { dirty = false; editedNow = wasEdited; editSeq = prevSeq; setStatus(); }
    if (byUser) toast(changed ? 'A tartalomjegyzék elkészült / frissült.' : 'A tartalomjegyzék naprakész.');
  } finally { tocBusy = false; }
}

/* ---------------- automatic hyphenation (template: "Automatikus elválasztás") ----------------
   The words standing at the start of a line get their Hungarian hyphenation points (soft hyphens, as decorations –
   see Hyphens in extensions.js), so the browser may pull their first part up to the line before. Only the blocks
   that changed are looked at again; long documents are worked through in small portions. */
let hyphenFn = null, hyT = 0, hyDone = new WeakMap(), hyLoading = false;
const hyphenSoon = (d = 250) => { clearTimeout(hyT); hyT = setTimeout(hyphenPass, d); };
function syncHyphenation() {
  if (!tpl.hyphenate) {
    clearTimeout(hyT);
    const set = hyphenKey.getState(editor.state);
    if (set && set.find().length) { editor.view.dispatch(editor.state.tr.setMeta(hyphenKey, { clear: true }).setMeta('addToHistory', false)); relayout(60); }
    return;
  }
  hyDone = new WeakMap();                              // the line widths may have changed: every block is looked at again
  if (hyphenFn) { hyphenSoon(); return; }
  if (hyLoading) return;
  hyLoading = true;
  import('hyphen/hu').then(m => {
    const fn = m.hyphenateSync || (m.default && m.default.hyphenateSync);
    // break points of a word: the numbers of letters before each point (at least two letters on both sides)
    hyphenFn = word => { const parts = fn(word, { hyphenChar: '\u00AD' }).split('\u00AD'), out = []; let k = 0; for (let i = 0; i < parts.length - 1; i++) { k += parts[i].length; if (k >= 2 && word.length - k >= 2) out.push(k); } return out; };
    hyLoading = false; hyphenSoon(0);
  }).catch(() => { hyLoading = false; toast('Az elválasztási szabályok nem tölthetők be.'); });
}
/** The hyphenation points (document positions) of the words that start a line in paragraph `p`. */
function lineStartPoints(p, set, add) {
  const al = getComputedStyle(p).textAlign; if (al === 'center' || al === 'right' || al === 'end') return;
  const rg = document.createRange(), frags = [];           // everything that stands in the lines: {top, left, h, n?, j?}
  const tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => {
    if (n.nodeType === 1) return n.matches('.math, .imgw, .tab, .lm, .shy, .pg-sp, .pg-spb, .pin-sp, .pinned') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    return NodeFilter.FILTER_ACCEPT;
  } });
  for (const e of p.querySelectorAll('.math, .imgw.inl, .tab, .lm')) { const r = e.getBoundingClientRect(); if (r.width > 0.5) frags.push({ top: r.top, left: r.left, h: r.height }); }
  const nodes = [];
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (!n.data.trim()) continue;
    rg.selectNodeContents(n);
    const lines = [];
    for (const r of rg.getClientRects()) { if (r.width < 0.5 || !r.height) continue; const l = lines[lines.length - 1]; if (l && Math.abs(r.top - l.top) < r.height * 0.5) l.left = Math.min(l.left, r.left); else lines.push({ top: r.top, left: r.left, h: r.height }); }
    lines.forEach((l, j) => frags.push({ ...l, n, j }));
    nodes.push({ n, lines });
  }
  if (!nodes.length) return;
  const firstTop = Math.min(...frags.map(f => f.top));
  const charTop = (n, o) => { rg.setStart(n, o); rg.setEnd(n, o + 1); const r = rg.getBoundingClientRect(); return r.height ? r.top : null; };
  for (const { n, lines } of nodes) lines.forEach((l, j) => {
    if (l.top - firstTop < l.h * 0.5) return;                                        // the paragraph's first line
    if (frags.some(f => f !== l && !(f.n === n && f.j === j) && Math.abs(f.top - l.top) < Math.max(f.h, l.h) * 0.6 && f.left < l.left - 0.5)) return;   // something stands before it in the line
    // where this line's part of the text node starts
    let s = 0;
    if (j > 0) {
      let lo = 0, hi = n.data.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1, t = charTop(n, mid); if (t != null && t > l.top - l.h * 0.5) hi = mid; else lo = mid + 1; }
      s = lo;
    } else if (n.previousSibling && n.previousSibling.nodeType === 1 && n.previousSibling.classList.contains('shy')) return;   // the rest of a word already broken here
    while (s < n.data.length && /\s/.test(n.data[s])) s++;
    if (s > 0 && /[\p{L}\p{N}\u00AD-]/u.test(n.data[s - 1])) return;               // inside a word
    let lead = s;
    while (lead < n.data.length && /[„”«»"'([{–—]/.test(n.data[lead])) lead++;     // opening quote / parenthesis / dash before word
    const m = /^\p{L}{5,}/u.exec(n.data.slice(lead)); if (!m) return;
    const word = m[0];
    if (lead + word.length === n.data.length && n.nextSibling && n.nextSibling.nodeType === 1 && n.nextSibling.classList.contains('shy')) return;   // it has its points already
    let base; try { base = editor.view.posAtDOM(n, lead); } catch (e) { return; }
    if (set.find(base, base + word.length).length) return;
    for (const k of hyphenFn(word)) add.push(base + k);
  });
}
function hyphenPass() {
  if (!tpl.hyphenate || !hyphenFn || !$('#home').hidden) return;                   // resumed by showHome(false)
  const dom = editor.view.dom, set = hyphenKey.getState(editor.state), add = [], t0 = performance.now();
  let more = false;
  for (const block of dom.children) {
    const ver = verOf(block); if (hyDone.get(block) === ver) continue;
    if (performance.now() - t0 > 14) { more = true; break; }
    try { for (const p of (block.matches('p') ? [block] : block.querySelectorAll('p'))) if (!p.hasAttribute('data-toc')) lineStartPoints(p, set, add); } catch (e) { /* this block is skipped */ }
    hyDone.set(block, ver);
  }
  if (add.length) { editor.view.dispatch(editor.state.tr.setMeta(hyphenKey, { add: [...new Set(add)] }).setMeta('addToHistory', false)); relayout(60); }
  if (add.length || more) hyphenSoon(add.length ? 90 : 0);      // the new line breaks may bring new words to the line starts
}

