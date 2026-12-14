/* ------------------------------------------------------------------ */
/* Layout: sheets, editor column, zoom                                 */
/* ------------------------------------------------------------------ */
function applyLayout(n) {
  pageCount = n;
  showPageCount();
  const g = geometry(tpl), dom = editor.view.dom;
  dom.style.left = g.maxL + 'px';
  dom.style.top = g.mt + 'px';
  dom.style.width = g.colW + 'px';
  dom.style.minHeight = Math.max(0, (n - 1) * g.P + g.H - g.mb - g.mt) + 'px';
  // the header/footer being edited is kept alive (preserving cursor, focus and undo history) across sheet redraws
  let reopen = null, liveHfBox = null;
  if (hfOpen) {
    flushHF();
    const { kind, v } = hfOpen;
    reopen = { kind, v, i: hfOpen.i, cell: hfEd && hfEd._cell, focus: hfFocusPending || hfEds.some(e => e.isFocused) };
    if (hfOpen.box && hfOpen.box.isConnected) liveHfBox = hfOpen.box;
  }
  const before = pagesEl.firstChild;
  renderSheets(pagesEl, n, tpl, $('#docTitle').value);
  if (reopen && (pagesEl.firstChild !== before || !hfOpen.box.isConnected)) {
    const target = liveHfBox && pagesEl.querySelector(`.hf[data-hf="${reopen.kind}"][data-i="${reopen.i}"]`);
    if (target) {
      target.replaceWith(liveHfBox);
      hfOpen.box = liveHfBox;
      if (reopen.focus && hfEd && !hfEd.isDestroyed) hfEd.view.focus();
    } else {
      discardHF();
      editHF(reopen.kind, reopen.v, reopen);
    }
  }
  hfRules();
  const stackW = Math.max(g.sheetX(0), g.sheetX(1)) + g.W;
  stack.style.width = stackW + 'px';
  stack.style.height = (n * g.P - GAP) + 'px';
  applyZoom();
  if (spreadOn) spreadSoon();
  drawShadeBands($('#shadeLayer'), dom, stack, scale, y => Math.floor(y / g.P), Object.fromEntries(['p', 'h1', 'h2', 'h3'].map(k => [k, !!tpl.styles[k].shade])));
  updateOverlays();
  thumbsSoon();
  marksSoon();
  pinsSoon();
  drawComments();
  statsSoon();
}
/* ---- freely placed pictures / tables: their place on the page, and the text kept clear of them ---- */
let pinRaf = 0, pinPrev = '', pinRounds = 0, pinInputs = '', docVersion = 0, pinLast = [], pinTurns = 0, pinBurstAt = 0, pinSettleT = 0, pinSeen = [], pinSettledFor = '';
const PIN_ROUNDS = 6;               // rounds per change: the floats and the lines they push aside settle in 2–3, rarely more
/** The text line at height y (screen coordinates): {pos, top} – the line start in the document. Pinned
 *  elements, tables and the spacers are left out; works also for parts of the document that are not on screen. */
/** The paragraphs and headings of the text (not in tables or free objects) with their boxes, measured once. */
function textBlocks() {
  const out = [];
  for (const b of editor.view.dom.querySelectorAll('p,h1,h2,h3')) { if (b.closest('.pinned,td,th')) continue; out.push({ b, br: b.getBoundingClientRect() }); }
  return out;
}
function lineAtY(y, skipEl, list) {
  const view = editor.view;
  for (const { b, br } of list || textBlocks()) {       // `list`: the boxes measured once for many questions (long documents)
    if (skipEl && skipEl.contains(b)) continue;
    if (br.bottom <= y || !br.height) continue;
    const pt = parseFloat(getComputedStyle(b).paddingTop) || 0;
    if (br.top + pt >= y) { try { return { pos: view.posAtDOM(b, 0), top: br.top + pt }; } catch (e) { return null; } }
    // inside this paragraph: the first character whose line reaches below y
    const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement.closest('.lm,.math,.pin-sp,.pg-sp,.imgw') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });   // a picture's captions are not lines of the text
    const lhPx = parseFloat(getComputedStyle(b).lineHeight), pitch = lhPx > 0 ? lhPx * scale : Infinity;
    const rg = document.createRange();
    let hadText = false;
    while (tw.nextNode()) {
      const t = tw.currentNode; if (!t.data.length) continue;
      hadText = true;
      // a line "reaches below y" when its line box does (never any overlap with the object): the glyph box of a font can
      // be taller than the line pitch, so the line box is worked out from the glyph box's middle and the line height
      const below = q => (q.top + q.bottom) / 2 + Math.min(q.height, pitch) / 2 > y - 1;
      rg.selectNodeContents(t); const tq = rg.getClientRects(); if (!tq.length || !below(tq[tq.length - 1])) continue;
      let lo = 0, hi = t.data.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; rg.setStart(t, mid); rg.setEnd(t, mid + 1); const q = rg.getClientRects(); const cr = q[q.length - 1]; if (cr && below(cr)) hi = mid; else lo = mid + 1; }
      // back to the start of that line
      rg.setStart(t, lo); rg.setEnd(t, lo + 1); const top0 = rg.getBoundingClientRect().top;
      let s0 = lo, tn = t; while (s0 > 0) { rg.setStart(tn, s0 - 1); rg.setEnd(tn, s0); if (Math.abs(rg.getBoundingClientRect().top - top0) > 2) break; s0--; }
      // the line may begin in an earlier text piece (marks, spell-check underlines split the text)
      if (s0 === 0) {
        const back = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: x => x.parentElement.closest('.lm,.math,.pin-sp,.pg-sp,.imgw') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
        back.currentNode = tn;
        while (back.previousNode()) {
          const pt = back.currentNode; if (!pt.data.length) continue;
          rg.setStart(pt, pt.data.length - 1); rg.setEnd(pt, pt.data.length);
          if (Math.abs(rg.getBoundingClientRect().top - top0) > 2) break;
          tn = pt; s0 = pt.data.length - 1;
          while (s0 > 0) { rg.setStart(tn, s0 - 1); rg.setEnd(tn, s0); if (Math.abs(rg.getBoundingClientRect().top - top0) > 2) break; s0--; }
          if (s0 > 0) break;
        }
      }
      try { return { pos: view.posAtDOM(tn, s0), top: top0 }; } catch (e) { return null; }
    }
    if (hadText) continue;
    try { return { pos: view.posAtDOM(b, 0), top: br.top + pt }; } catch (e) { return null; }
  }
  return null;
}
function pinsSoon() { if (!pinRaf) pinRaf = requestAnimationFrame(() => { pinRaf = 0; updatePins(); }); }
function updatePins() {
  const dom = editor.view.dom, g = geometry(tpl), er = dom.getBoundingClientRect();
  // 0. pictures wrapped the older way (anchored in the text) become freely placed where they are
  const legacy = [...dom.querySelectorAll('.imgw.wl, .imgw.wr, .imgw.over, .imgw.under')].filter(el => el._kv && !el.classList.contains('pinned'));
  if (legacy.length) {
    let converted = false;
    for (const el of legacy) if (el._kv.pinHere()) converted = true;
    if (converted) return;       // the change brings us back here (never abort on 0-width loading/broken image)
  }
  // pictures fixed to a page (0.8.7 – 0.9.4): migrate to paragraph-relative only when anchored on the same page
  const srMig = stack.getBoundingClientRect();
  const fixed = [...dom.querySelectorAll('.imgw.pinned')].filter(el => {
    if (!el._kv || el.dataset.rel) return false;
    const host = el.parentElement && el.parentElement.closest('p,h1,h2,h3');
    if (!host || host.closest('td,th')) return false;
    const hpg = Math.max(0, Math.min(pageCount - 1, Math.floor((host.getBoundingClientRect().top - srMig.top) / scale / g.P)));
    return hpg === (+el.dataset.pg || 0);
  });
  if (fixed.length) {
    let converted = false;
    for (const el of fixed) if (el._kv.makeRel()) converted = true;
    if (converted) return;
  }
  const els = [...dom.querySelectorAll('.pinned')];
  // 1. exact place: correct for whatever box the element is measured from
  for (const el of els) {
    const pg = +el.dataset.pg || 0, px = +el.dataset.px || 0, py = +el.dataset.py || 0;
    const wantL = er.left + px * scale;
    let wantT = er.top + (pg * g.P + py) * scale;
    if (el.dataset.rel) {                 // moves with its paragraph; kept inside the text area of that page
      const host = el.parentElement && el.parentElement.closest('p,h1,h2,h3');
      if (host) {
        wantT = host.getBoundingClientRect().top + py * scale;
        const sr1 = stack.getBoundingClientRect(), i = Math.max(0, Math.min(pageCount - 1, Math.floor((host.getBoundingClientRect().top - sr1.top) / scale / g.P)));
        const ctEl = el.querySelector('.icap.top:not([hidden])'), cbEl = el.querySelector('.icap.bot:not([hidden])');
        const capT = ctEl ? ctEl.getBoundingClientRect().height : (+el.dataset.capT || 0) * scale;
        const capB = cbEl ? cbEl.getBoundingClientRect().height : (+el.dataset.capB || 0) * scale;
        const cTop = sr1.top + g.contentTop(i) * scale + capT, cBot = sr1.top + g.contentBottom(i) * scale - capB, h = el.getBoundingClientRect().height;
        wantT = Math.min(Math.max(wantT, cTop), Math.max(cTop, cBot - h));
      }
    }
    const r = el.getBoundingClientRect();
    if (Math.abs(r.left - wantL) > 0.5) el.style.left = (parseFloat(el.style.left) || 0) + (wantL - r.left) / scale + 'px';
    if (Math.abs(r.top - wantT) > 0.5) el.style.top = (parseFloat(el.style.top) || 0) + (wantT - r.top) / scale + 'px';
  }
  // the floats are worked out again only when the text or a pinned element changed –
  // their own effect on the layout must not start an endless loop
  const elBoxOf = el => {
    const r = el.getBoundingClientRect();
    const ct = el.querySelector('.icap.top:not([hidden])'), cb = el.querySelector('.icap.bot:not([hidden])');
    const t = ct ? Math.min(r.top, ct.getBoundingClientRect().top) : r.top - (+el.dataset.capT || 0) * scale;
    const b = cb ? Math.max(r.bottom, cb.getBoundingClientRect().bottom) : r.bottom + (+el.dataset.capB || 0) * scale;
    return { l: r.left, t, r: r.right, b, el };
  };
  const elBoxes = els.map(elBoxOf);
  const stableSig = editor.state.doc.content.size + ':' + docVersion + ':' + pageCount + ':' + elBoxes.map(bx => [bx.el.dataset.pg, bx.el.dataset.px, bx.el.dataset.py, Math.round(bx.r - bx.l), Math.round(bx.b - bx.t)].join(',')).join('|');
  const inputs = editor.state.doc.toJSON ? (stableSig + ':' + elBoxes.map(bx => Math.round(bx.t) + ',' + Math.round(bx.b)).join('|') + ':' + Math.round(dom.scrollHeight / 4)) : '';
  if (inputs === pinInputs && pinRounds >= PIN_ROUNDS) return;
  // break any pagination <-> float oscillation after a few quick turns, allowing at most one final settle per stableSig
  const nowT = performance.now();
  if (nowT - pinBurstAt > 600) pinTurns = 0;
  pinBurstAt = nowT;
  if (pinTurns >= 4) {
    if (pinSettledFor !== stableSig) {
      pinSettledFor = stableSig;
      clearTimeout(pinSettleT);
      pinSettleT = setTimeout(() => { pinTurns = 0; pinBurstAt = 0; pinInputs = ''; pinsSoon(); }, 700);
    }
    return;
  }
  if (inputs !== pinInputs) { pinInputs = inputs; pinRounds = 0; pinLast = []; pinSeen = []; }
  pinRounds++;
  // 2. invisible floats in the text beside them (text on the side with more room) – measured on the text without the
  //    present floats (they would move the very lines they are anchored to). Objects lying on each other count as
  //    one (their outer outline, one margin); only the lines beside them make room, whatever the paragraph indents.
  const gap = (tpl.imgGap ?? 4) * MM, specs = [];
  const old = [];   // measured with the present floats: each paragraph's float only covers its own lines, so they do not chain
  const boxes = elBoxes.filter(x => !x.el.classList.contains('over') && !x.el.classList.contains('under') && x.r > x.l && x.b > x.t);
  const groups = [];
  for (const bx of boxes.sort((p, q) => p.t - q.t)) {
    const gp = gap * scale, hit = groups.find(G => bx.l < G.r + gp && bx.r > G.l - gp && bx.t < G.b + gp && bx.b > G.t - gp);
    if (hit) { hit.l = Math.min(hit.l, bx.l); hit.r = Math.max(hit.r, bx.r); hit.t = Math.min(hit.t, bx.t); hit.b = Math.max(hit.b, bx.b); hit.els.push(bx.el); }
    else groups.push({ ...bx, els: [bx.el] });
  }
  const sr0 = stack.getBoundingClientRect();
  // every paragraph is measured once for all the objects (this used to be done again for every object and every line
  // beside it – seconds in a long document with many pictures)
  const TB = groups.length ? textBlocks() : [], rectOf = new Map(TB.map(x => [x.b, x.br]));
  for (const [ei, G0] of groups.entries()) {
    // the margin around an object: the set value at the sides, half of it below – none above: a line that ends above
    // the object is not beside it (a margin there pushed the last line of the paragraph before the object aside,
    // made that paragraph a line longer, and the layout could swing between two states)
    const vg = gap * scale * 0.5, G = { ...G0, t: G0.t, b: G0.b + vg };
    const keepOld = () => { if (pinRounds > 1 && pinLast[ei]) specs.push(...pinLast[ei]); };   // a second round never takes floats away
    const textLeft = (G.l - er.left) >= (er.right - G.r);
    const side = textLeft ? 'right' : 'left';
    // the paragraphs with lines beside the object: each gets its own invisible float, only over its own lines
    const blocks = TB.filter(({ br: r0 }) => r0.height > 0 && r0.top < G.b && r0.bottom > G.t).map(x => x.b);
    if (!blocks.length) { keepOld(); continue; }
    // Preserve every wrapped paragraph's relative indentation (left, right, first-line, hanging, and list markers)
    // by computing one rigid shift so the outermost visual edge clears the object without overlapping under it.
    const mine = [];
    // room a paragraph's list symbols need left of its text (a same-line inner list carries the outer symbols too)
    const liRoom = blk => {
      const li = blk.closest('li'); if (!li || li.firstElementChild !== blk) return 0;
      const pad = (parseFloat(getComputedStyle(li).paddingLeft) || 0) * scale;
      const ups = [...blk.querySelectorAll(':scope > .lm')].map(m => (+m.style.getPropertyValue('--up') || 0) + 1);
      return pad * Math.max(1, ...ups);
    };
    const blockInfos = [];
    for (const blk of blocks) {
      const br = rectOf.get(blk), bcs = getComputedStyle(blk);
      const found = lineAtY(Math.max(G.t, br.top) + 1, null, TB);
      if (!found || found.top >= G.b) continue;
      let pos = found.pos; const lineTop = found.top;
      try { const d = editor.view.domAtPos(pos), host = (d.node.nodeType === 1 ? d.node : d.node.parentElement).closest('p,h1,h2,h3'); if (host !== blk) pos = editor.view.posAtDOM(blk, 0); } catch (e) { continue; }
      const padL = parseFloat(bcs.paddingLeft) || 0, padR = parseFloat(bcs.paddingRight) || 0;
      const cbL = br.left + padL * scale, cbR = br.right - padR * scale;
      const ti = (parseFloat(bcs.textIndent) || 0) * scale;
      const firstLine = Math.abs(lineTop - (br.top + (parseFloat(bcs.paddingTop) || 0) * scale)) < 3;
      const li = blk.closest('li'), symbolHere = !!li && firstLine && li.firstElementChild === blk;
      const markLeft = symbolHere ? liRoom(blk) + (blk.hasAttribute('data-hang') ? padL * scale : 0) : 0;
      blockInfos.push({ blk, br, pos, lineTop, cbL, cbR, ti, firstLine, markLeft });
    }
    const imgBound = textLeft ? G.l - gap * scale : G.r + gap * scale;
    const rigidShift = setPinSpacers.computeWrapShift(blockInfos, imgBound, textLeft);
    blockInfos.forEach((info, bi) => {
      const { br, lineTop, cbL, cbR, ti, firstLine, markLeft } = info;
      let pos = info.pos;
      // a float placed right before a line's first character goes onto the line before it (that is where the browser
      // still is when it meets it), pushing that line aside instead: inside a paragraph it goes after the first character
      if (!firstLine) { const $p = editor.state.doc.resolve(pos), nx = $p.nodeAfter; if (nx && $p.parent.isTextblock && pos + 1 < $p.end()) pos += 1; }
      let wPx = rigidShift;
      if (wPx <= 1) return;
      // Ensure we never collapse a deeply indented paragraph to zero width while still guaranteeing zero image overlap
      const minClear = textLeft
        ? Math.max(0, cbR - imgBound)
        : Math.max(0, imgBound - Math.min(cbL, firstLine && ti < 0 ? cbL + ti : cbL, markLeft > 0 ? cbL - markLeft : cbL));
      const maxFit = Math.max(0, (cbR - cbL) - 24 * scale);
      if (wPx > maxFit && maxFit >= minClear) wPx = Math.max(minClear, maxFit);
      if (wPx <= 1) return;
      const last = bi === blockInfos.length - 1;
      // a float ends a little before the next paragraph starts: two floats must never touch (they would stand side by side)
      const nextTop = last ? Infinity : blockInfos[bi + 1].br.top;
      let top = Math.max(G.t, lineTop); const bottom = last ? G.b : Math.min(G.b, br.bottom, nextTop) - 2;
      if (bottom - top < 2) top = Math.max(lineTop, bottom - 2);       // a line that only just reaches the object still makes room (never any overlap)
      const dy = Math.floor(Math.max(0, (top - lineTop) / scale)), h = Math.ceil((bottom - top) / scale);
      if (h <= 0) return;
      const pgOf = Math.floor((lineTop - sr0.top) / scale / g.P);
      const atPageTop = (lineTop - (sr0.top + g.contentTop(pgOf) * scale)) / scale < 24;
      mine.push({ pos, side, after: atPageTop, w: Math.round(wPx / scale), h, dy, key: `pin${side}${atPageTop ? 'a' : 'b'}${Math.round(wPx / scale)}x${Math.round(h)}+${Math.round(dy)}` });   // the key has no position: a float that only moved along with the text keeps its element
    });
    if (!mine.length) { keepOld(); continue; }
    specs.push(...mine); pinLast[ei] = mine; 
  }
  for (const o of old) o.style.display = '';
  let sig = JSON.stringify(specs);
  if (sig === pinPrev) return;
  // stopped too early, the floats stayed as worked out for an earlier state of the lines: one too short (the last
  // line of a paragraph slipped under the picture), one too long further down (an empty band, then lines pushed
  // aside beside nothing). Now the rounds go on until nothing changes; should two states keep turning into each
  // other, the one that keeps more room beside the objects stays (text under a picture is the worse mistake).
  const area = l => l.reduce((t, x) => t + x.w * x.h, 0);
  const seen = pinSeen.find(x => x.sig === sig);
  if (seen) {
    const best = pinSeen.slice(pinSeen.indexOf(seen)).reduce((m, x) => x.area > m.area ? x : m, seen);
    pinRounds = PIN_ROUNDS;
    if (best.sig === pinPrev) return;
    sig = best.sig; specs.length = 0; specs.push(...best.specs);
  } else pinSeen.push({ sig, specs: specs.slice(), area: area(specs) });
  pinPrev = sig;
  setPinSpacers(editor.view, specs);
  // settle right away, before anything is painted: the next rounds run now (the layout is up to date after the
  // dispatch), so the text does not visibly jump through the intermediate states
  if (!pinNested) { pinNested = true; try { for (let k = 0; k < PIN_ROUNDS - 1; k++) { const before = pinPrev; updatePins(); if (pinPrev === before) break; } } finally { pinNested = false; } pinTurns++; relayout(0); }
}
let pinNested = false;
setPinTop((pg, py) => pg * geometry(tpl).P + py);
// eye mode in tables: the column of the cursor only
setCellFilter(td => {
  const c = tableContext(editor.state); if (!c) return false;
  const tbl = editor.view.nodeDOM(c.pos); if (!tbl || !tbl.contains(td)) return false;
  const $f = editor.state.selection.$from; let cellDom = null;
  for (let d = $f.depth; d > 0; d--) if (/^table(Cell|Header)$/.test($f.node(d).type.name)) { cellDom = editor.view.nodeDOM($f.before(d)); break; }
  if (!cellDom) return false;
  const a = cellDom.getBoundingClientRect(), b = td.getBoundingClientRect();
  return Math.abs(a.left - b.left) < 1 && Math.abs(a.right - b.right) < 1;
});
setStyleTabs(b => { const k = /^H[123]$/.test(b.tagName) ? b.tagName.toLowerCase() : 'p'; return (tpl.styles[k] || {}).tabs || null; });
editor.view.dom.addEventListener('kv-pin', pinsSoon);
/* formatting marks (eye button) */
let showMarks = load('matekosdoksi.marks') === '1', marksRaf = 0;
// what the eye mode shows (the menu next to the eye button): text formatting, paragraph formatting, formulas highlighted
const marksOpts = (() => { try { return { text: true, para: true, math: false, ...JSON.parse(load('matekosdoksi.marksOpts') || '{}') }; } catch (e) { return { text: true, para: true, math: false }; } })();
let marksT = 0, marksActiveRaf = 0, lastSelBlocks = new Set();
const pendingActiveBlocks = new Set();
const marksFamLabel = css => { const f = familyFromCSS(css); return f ? familyLabel(f).replace(/ \(.*\)$/, '') : css.split(',')[0].replace(/['"]/g, ''); };
function getSelBlocks() {
  const selBlocks = new Set();
  try {
    const st = editor.state, sel = st.selection;
    if (sel.empty) {
      const $f = sel.$from;
      if ($f.depth) { const d = editor.view.nodeDOM($f.before()); if (d && d.nodeType === 1) selBlocks.add(d); }
    } else {
      st.doc.nodesBetween(sel.from, sel.to, (n, pos) => {
        if (n.type.name === 'paragraph' || n.type.name === 'heading') {
          const d = editor.view.nodeDOM(pos);
          if (d && d.nodeType === 1) selBlocks.add(d);
          return false;
        }
      });
    }
  } catch (e) { /* ignore */ }
  return selBlocks;
}
function isSingleBlockEdit(tr, state) {
  if (!tr.docChanged || !tr.steps.length) return false;
  const sel = state.selection;
  if (!sel.empty || sel.$from.depth < 1) return false;
  const $f = sel.$from;
  if (!$f.parent.isTextblock) return false;
  const bStart = $f.start(), bEnd = $f.end();
  for (let i = 0; i < tr.steps.length; i++) {
    const s = tr.steps[i];
    if (typeof s.from !== 'number' || typeof s.to !== 'number') return false;
    if (s.slice) {
      if (s.slice.openStart > 0 || s.slice.openEnd > 0) return false;
      let allInline = true;
      s.slice.content.forEach(c => { if (!c.isInline) allInline = false; });
      if (!allInline) return false;
    }
    const docBefore = tr.docs[i];
    if (!docBefore || !docBefore.resolve(s.from).sameParent(docBefore.resolve(s.to))) return false;
    const m = tr.mapping.slice(i);
    if (m.map(s.from, 1) < bStart || m.map(s.to, -1) > bEnd) return false;
  }
  return true;
}
function marksActiveSoon() {
  if (!showMarks || marksActiveRaf) return;
  marksActiveRaf = requestAnimationFrame(() => {
    marksActiveRaf = 0;
    if (!showMarks || marksRaf) { pendingActiveBlocks.clear(); return; }
    const l = $('#marksLayer');
    if (!l || !l._mk) { pendingActiveBlocks.clear(); marksSoon(0); return; }
    const selBlocks = getSelBlocks();
    let needsFull = false;
    for (const blk of pendingActiveBlocks) {
      const res = updateBlockMarks(l, blk, editor.view.dom, stack, scale, tpl.styles, marksFamLabel, tpl.preset === 'ures', marksOpts, selBlocks.has(blk));
      if (!res.updated || res.layoutShifted) needsFull = true;
    }
    pendingActiveBlocks.clear();
    lastSelBlocks = selBlocks;
    if (needsFull) marksSoon(140);
  });
}
function marksOnTransaction(tr) {
  if (!showMarks) return;
  const l = $('#marksLayer');
  if (!l || !l._mk) { marksSoon(tr.docChanged ? 140 : 0); return; }
  const selBlocks = getSelBlocks();
  if (!tr.docChanged) {
    let same = selBlocks.size === lastSelBlocks.size;
    if (same) for (const b of selBlocks) if (!lastSelBlocks.has(b)) { same = false; break; }
    if (same) return;
    for (const b of selBlocks) if (b.closest && b.closest('td,th')) { marksSoon(0); return; }
    for (const b of lastSelBlocks) if (b.closest && b.closest('td,th')) { marksSoon(0); return; }
    for (const b of lastSelBlocks) if (!selBlocks.has(b)) pendingActiveBlocks.add(b);
    for (const b of selBlocks) if (!lastSelBlocks.has(b)) pendingActiveBlocks.add(b);
    marksActiveSoon();
    return;
  }
  if (isSingleBlockEdit(tr, editor.state)) {
    const $f = editor.state.selection.$from;
    const active = editor.view.nodeDOM($f.before());
    if (active && active.nodeType === 1 && !active.closest('.hf')) {
      pendingActiveBlocks.add(active);
      for (const b of lastSelBlocks) if (!selBlocks.has(b)) pendingActiveBlocks.add(b);
      marksActiveSoon();
      return;
    }
  }
  marksSoon(140);
}
function marksSoon(delay = 0) {
  if (!showMarks) {
    if (marksT) { clearTimeout(marksT); marksT = 0; }
    if (marksRaf) { cancelAnimationFrame(marksRaf); marksRaf = 0; }
    if (marksActiveRaf) { cancelAnimationFrame(marksActiveRaf); marksActiveRaf = 0; }
    pendingActiveBlocks.clear();
    lastSelBlocks = new Set();
    const l = $('#marksLayer'); if (l) { if (l.innerHTML) l.innerHTML = ''; l._mk = null; }
    return;
  }
  const run = () => {
    marksT = 0;
    if (marksRaf) return;
    marksRaf = requestAnimationFrame(() => {
      marksRaf = 0;
      if (marksActiveRaf) { cancelAnimationFrame(marksActiveRaf); marksActiveRaf = 0; }
      pendingActiveBlocks.clear();
      const l = $('#marksLayer');
      if (!showMarks) { l.innerHTML = ''; l._mk = null; return; }
      const selBlocks = getSelBlocks();
      lastSelBlocks = selBlocks;
      drawMarks(l, editor.view.dom, stack, scale, tpl.styles, marksFamLabel, tpl.preset === 'ures', marksOpts, selBlocks);
    });
  };
  if (delay > 0) { clearTimeout(marksT); marksT = setTimeout(run, delay); }
  else { if (marksT) { clearTimeout(marksT); marksT = 0; } run(); }
}
function applyZoom() {
  const g = geometry(tpl);
  const stackW = Math.max(g.sheetX(0), g.sheetX(1)) + g.W;
  scale = zoomMode === 'auto' ? Math.min(1, (ws.clientWidth - 24) / stackW) : (+zoomMode / 100);
  if (!(scale > 0)) scale = 1;
  stack.style.transform = `scale(${scale})`;
  outer.style.width = stackW * scale + 'px';
  outer.style.height = (parseFloat(stack.style.height) || g.H) * scale + 'px';
  for (const el of [$('#imgFrame'), $('#tblHandles'), $('#picAnchors')]) if (el) el.style.setProperty('--inv', 1 / scale);
  updateOverlays();
  if (!spreadFits(g)) spreadKeep = zoomMode;          // the last zoom with one page in a row (a click on a page goes back to it)
  checkSpread();
}

/* ---------------- two pages side by side ----------------
   When the zoom is so small that two pages fit next to each other, the pages are shown in pairs (in a book – mirrored
   margins – the first page stands alone on the right, as in a printed book). These are pictures of the pages (as the
   miniatures): a click on a page goes back to the last zoom with one page in a row, at the place clicked. */
let spreadOn = false, spreadT = 0, spreadKeep = 'auto', spreadCache = [];
const spreadBox = document.createElement('div'); spreadBox.id = 'spread'; spreadBox.hidden = true; ws.appendChild(spreadBox);
const spreadFits = g => pageCount > 1 && scale < 0.99 && 2 * g.W * scale + 24 <= ws.clientWidth - 48;
function checkSpread() {
  const want = $('#home').hidden && spreadFits(geometry(tpl));
  if (want === spreadOn) { if (want) spreadSoon(); return; }
  const page = curPage;
  spreadOn = want; ws.classList.toggle('spreadmode', want); spreadBox.hidden = !want;
  if (want) {
    if (editor.view.hasFocus()) editor.view.dom.blur();
    renderSpread();
    const el = spreadBox.querySelector(`.spage[data-i="${page}"]`); if (el) ws.scrollTop = el.offsetTop - 16;
  } else {
    spreadBox.replaceChildren(); spreadCache = [];
    ws.scrollTop = outer.offsetTop + page * geometry(tpl).P * scale - 12;
  }
}
function spreadSoon() { clearTimeout(spreadT); spreadT = setTimeout(renderSpread, 250); }
function renderSpread() {
  if (!spreadOn) return;
  const E = pageEnv(), g = E.g;
  spreadBox.style.setProperty('--sw', g.W * scale + 'px'); spreadBox.style.setProperty('--sh', g.H * scale + 'px'); spreadBox.style.setProperty('--sk', scale);
  const nodes = [], cache = [];
  if (tpl.mirror) { const b = document.createElement('div'); b.className = 'spage blank'; nodes.push(b); }
  for (let i = 0; i < pageCount; i++) {
    const P = pageParts(i, E), sig = P.sig + '|' + scale, old = spreadCache[i];
    if (old && old.sig === sig) { nodes.push(old.node); cache[i] = old; continue; }
    const d = document.createElement('div'); d.className = 'spage'; d.dataset.i = i;
    d.title = `${i + (+tpl.startPage || 1)}. oldal – kattints a szerkesztéshez`;
    d.appendChild(pagePicture(i, E, P));
    nodes.push(d); cache[i] = { sig, node: d };
  }
  spreadCache = cache;
  nodes.forEach((n, k) => { const at = spreadBox.children[k]; if (at !== n) { if (at) spreadBox.insertBefore(n, at); else spreadBox.appendChild(n); } });
  while (spreadBox.children.length > nodes.length) spreadBox.lastElementChild.remove();
}
spreadBox.addEventListener('click', e => {
  const sp = e.target.closest('.spage[data-i]'); if (!sp) return;
  const i = +sp.dataset.i, r = sp.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  zoomMode = spreadKeep; zoomButton(); applyZoom();                     // one page in a row again
  if (spreadOn) { zoomMode = '100'; zoomButton(); applyZoom(); }
  requestAnimationFrame(() => {
    const g = geometry(tpl), y = outer.offsetTop + (i * g.P + fy * g.H) * scale;
    ws.scrollTop = y - ws.clientHeight / 2;
    const sr = stack.getBoundingClientRect(), hit = editor.view.posAtCoords({ left: sr.left + (g.sheetX(i) + fx * g.W) * scale, top: sr.top + (i * g.P + fy * g.H) * scale });
    editor.view.focus();
    if (hit) editor.commands.setTextSelection(hit.pos);
    setCurPage(i);
  });
});
const safeCssCol = (c, fb = '#111111') => { const s = String(c ?? '').trim(); return /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.,%\s]+\)|[a-z]{3,20})$/i.test(s) ? s : fb; };
const safeCssAlign = a => /^(left|center|right|justify)$/.test(a || '') ? a : 'left';
const safeCssFam = f => { const s = String(f ?? '').trim(); return /^[a-z0-9_-]{1,40}$/i.test(s) ? s : ''; };
/** Return human-readable Hungarian warnings for any header / footer exceeding the page margins. */
function getHFOverflow() {
  const g = geometry(tpl), warnings = [], seen = new Set();
  const vName = { odd: tpl.oddEven ? 'páratlan oldal' : 'minden oldal', even: 'páros oldal', first: 'első oldal' };
  for (const box of pagesEl.querySelectorAll('.hf')) {
    const pageEl = box.closest('.page'); if (!pageEl) continue;
    const pr = pageEl.getBoundingClientRect(), br = box.getBoundingClientRect();
    if (!pr.height || !br.height) continue;
    const kind = box.dataset.hf, v = box.dataset.v || 'odd', key = kind + ':' + v;
    if (seen.has(key)) continue;
    if (kind === 'header') {
      const bot = (br.bottom - pr.top) / scale;
      if (bot > g.mt + 1) {
        seen.add(key);
        warnings.push(`Az élőfej (${vName[v] || v}) kb. ${Math.ceil((bot - g.mt) / MM)} mm-rel belóg a szövegterületbe.`);
      }
    } else if (kind === 'footer') {
      const topFromBottom = (pr.bottom - br.top) / scale;
      if (topFromBottom > g.mb + 1) {
        seen.add(key);
        warnings.push(`Az élőláb (${vName[v] || v}) kb. ${Math.ceil((topFromBottom - g.mb) / MM)} mm-rel belóg a szövegterületbe.`);
      }
    }
  }
  return warnings;
}
/** CSS of the paragraph styles of the template (Normál, Főcím, Cím, Alcím). Paragraph-level settings of a
 *  single paragraph (attributes) still win, because they are inline styles. */
function styleCSS() {
  const fam = f => { const sf = safeCssFam(f); return sf ? `${familyCSS(sf)}, var(--doc-font)` : 'var(--doc-font)'; };
  const type = s => `font-family:${fam(s.font)};font-size:${+s.size || 12}pt;color:${safeCssCol(s.color)};font-weight:${s.bold ? 700 : 400};font-style:${s.italic ? 'italic' : 'normal'};text-decoration:${s.underline ? 'underline' : 'none'};letter-spacing:${+s.letter ? (+s.letter) + 'pt' : 'normal'};`;
  const para = s => {
    const fl = +s.firstLine || 0;
    return `${s.shade ? `--style-shade:${safeCssCol(s.shade, 'transparent')};` : ''}text-align:${safeCssAlign(s.align)};line-height:${+s.line || 1.25};--sb:${+s.spaceBefore || 0}pt;--sa:${+s.spaceAfter || 0}pt;`
      + `margin-left:${+s.indentLeft || 0}cm;margin-right:${+s.indentRight || 0}cm;text-indent:${fl}cm;--pl:${fl < 0 ? -fl : 0}cm;`;
  };
  const st = tpl.styles;
  let css = `.docbody p{${type(st.p)}}\n.docbody > p{${para(st.p)}}\n.docbody li > p{text-align:${safeCssAlign(st.p.align)};line-height:${+st.p.line || 1.25};}\n`;
  for (const k of ['h1', 'h2', 'h3']) css += `.docbody ${k}{${type(st[k])}${para(st[k])}}\n`;
  css += `.docbody .own-shade{background-color:transparent !important}\n`;   // its own line shading is drawn instead
  // "no space between paragraphs of the same style" – stronger than the spacing set on a paragraph
  for (const tag of ['p', 'h1', 'h2', 'h3']) {
    const on = st[tag].contextual ? ':not([data-ctx="0"])' : '[data-ctx="1"]';      // style setting, or set on the paragraph
    css += `.docbody > ${tag} + ${tag}${on}{--sb:0pt !important}\n.docbody > ${tag}${on}:has(+ ${tag}){--sa:0pt !important}\n`;
  }
  const lon = tpl.lists.contextual ? ':not([data-ctx="0"])' : '[data-ctx="1"]';
  // the end of a list: the space after it is the normal text's (or what is set on that last item itself)
  // space before and after are set on each item on its own: one set value never brings back the other side's default
  css += `.docbody li > p${lon}:not([data-sb]){--sb:0pt !important}\n.docbody li > p${lon}:not([data-sa]){--sa:0pt !important}\n`;
  // a list split in two (numbering restarted, another symbol on some items…) is still one list: no end-of-list space inside it
  css += `.docbody > :is(ul,ol):not(:has(+ :is(ul,ol))) > li:last-child > p:last-child:not([data-sa]){--sa:${+st.p.spaceAfter || 0}pt !important}\n`;
  return css;
}
/** Mathematical signs typed as text (=, +, <, °, parentheses…) are drawn with the glyphs of the formulas: the symbol
 *  font is made from the document's math font, at the size the formulas are drawn next to this text font. */
let symbolsFor = '', fontsReady = Promise.resolve();
function symbolsSoon(fs) {
  if (symbolsFor === fs.math + '|' + fs.text) return;
  symbolsFor = fs.math + '|' + fs.text;
  const fam = fs.text === 'bonum' ? 'TeX Gyre Bonum' : 'MP ' + fs.text;
  (async () => {
    try {
      if (fs.text === 'bonum') await fontsReady;
      else await loadTextFamily(fs.text);
      await document.fonts.load(`16px "${fam}"`);
      // formulas are drawn to the x-height of the text around them: MathJax divides by its own font.params.x_height
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute;left:-9999px;visibility:hidden;display:inline-block;height:1px;width:1ex;font:100px "${fam}"`;
      document.body.appendChild(probe); const textEx = probe.getBoundingClientRect().width / 100 || 0.5; probe.remove();
      const glyphs = await mathGlyphs(fs.math === 'bonum' ? null : fs.math, SYM_FORCE);
      const k = textEx / (glyphs.xHeight || 0.5);
      if (symbolsFor === fs.math + '|' + fs.text && setSymbolGlyphs(fs.math, glyphs, k)) { await document.fonts.ready; relayout(30); }
    } catch (e) { console.warn('symbols', e); }
  })();
}
/** Redraw formulas whose look (font, bold – from marks or the paragraph style) changed; all of them when forced. */
function repaintMath(all) {
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name !== 'math') return;
    const m = editor.view.nodeDOM(pos);
    if (!m) return;
    const lk = lookOf(n, m), key = lk.font + '|' + lk.bold;
    if (!all && m._lk === key) return;
    m._lk = key;
    // exactly as the formula's node view draws it: $…$ and $$…$$ formulas look and behave the same (on purpose)
    renderInto(m, n.attrs.tex, false, () => relayout(60), lk.bold, n.attrs.wrap || n.attrs.display, lk.font);
  });
}
function applyTpl(rerenderMath) {
  invalidateListGaps();                      // the list symbols may look different now: their room is measured again
  setFirstPage(tpl.startPage);
  const dom = editor.view.dom, P = tpl.styles.p;
  dom.style.fontSize = (+P.size || 12) + 'pt';
  dom.style.color = safeCssCol(P.color);
  dom.style.lineHeight = String(+P.line || 1.25);
  dom.style.setProperty('--after', (+P.spaceAfter || 0) + 'pt');
  dom.style.setProperty('--img-gap', (tpl.imgGap ?? 4) + 'mm');
  const cap = tpl.cap || {};                                           // the look of the picture captions
  dom.style.setProperty('--cap-size', (+cap.size || 9) + 'pt'); dom.style.setProperty('--cap-color', safeCssCol(cap.color, '#59616b'));
  dom.style.setProperty('--cap-style', cap.italic ? 'italic' : 'normal'); dom.style.setProperty('--cap-weight', cap.bold ? '700' : '400');
  dom.style.setProperty('--cap-deco', cap.underline ? 'underline' : 'none');
  const capFam = safeCssFam(cap.font);
  if (capFam) dom.style.setProperty('--cap-font', `'MP ${capFam}', var(--doc-font)`); else dom.style.removeProperty('--cap-font');
  queueMicrotask(syncHyphenation);
  // font set of the template: text font + its matching math font
  const fs = fontSet(tpl.font);
  document.documentElement.style.setProperty('--doc-font', fs.text === 'bonum' ? "'TeX Gyre Bonum', Georgia, serif" : `${familyCSS(fs.text)}, 'TeX Gyre Bonum', Georgia, serif`);
  if (fs.text !== 'bonum') loadTextFamily(fs.text).then(() => relayout(30));
  for (const k of ['p', 'h1', 'h2', 'h3']) if (tpl.styles[k].font) loadTextFamily(tpl.styles[k].font).then(() => relayout(30));
  if (setDocMathFont(fs.math)) rerenderMath = true;
  symbolsSoon(fs);
  let sheet = document.getElementById('tplStyles');
  if (!sheet) { sheet = document.createElement('style'); sheet.id = 'tplStyles'; document.head.appendChild(sheet); }
  const css = styleCSS(); if (sheet.textContent !== css) sheet.textContent = css;
  // default list symbol / numbering
  if (listDefaults.bullet !== tpl.lists.bullet || listDefaults.num !== tpl.lists.num) {
    listDefaults.bullet = tpl.lists.bullet; listDefaults.num = tpl.lists.num;
    listDefaults.img = tpl.lists.bullet === 'matekos' ? MATEKOS_BULLET : null;
    editor.view.dispatch(editor.state.tr.setMeta('listDefaults', true).setMeta('addToHistory', false));
  }
  hfRenderCache();
  if (mathOpts.hunTrig !== tpl.hunTrig || mathOpts.decComma !== tpl.decComma || mathOpts.displayInline !== tpl.displayInline || mathOpts.mathWrap !== (tpl.mathWrap !== false) || mathOpts.mathJustify !== (tpl.mathJustify !== false) || rerenderMath) {
    mathOpts.hunTrig = tpl.hunTrig; mathOpts.decComma = tpl.decComma; mathOpts.displayInline = tpl.displayInline; mathOpts.mathWrap = tpl.mathWrap !== false; mathOpts.mathJustify = tpl.mathJustify !== false; clearMathCache();
    repaintMath(true);
  } else requestAnimationFrame(() => repaintMath(false));    // a style's font / weight may have changed
  applyLayout(pageCount);
  relayout(0);
}

