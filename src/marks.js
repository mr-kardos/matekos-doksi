// Formatting marks (the eye button, "Lektor mód"): green signs drawn ABOVE the text in their own layer – they never take
// space in the document, cannot be clicked and are never printed or exported.
const SKIP = '.math,.lm,.pg-sp,.pg-spb,.pin-sp,.ibar,.isize,.ih,.mpending,.pagebreak,.tab,.icap,.wj';
const CM = 96 / 2.54;
const cm = px => (Math.round(px / CM * 100) / 100).toString().replace('.', ',');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let cellFilter = null;                  // td -> is it in the column the cursor is in
export function setCellFilter(fn) { cellFilter = fn; }
/** opts: what to show – text (spaces, tabs, breaks, ¶, runs in another font / size), para (indents, spacing, line
 *  spacing, hidden cell borders), math (every formula on a coloured background, so text that should be a formula stands out). */
export function drawMarks(layer, editorDom, stackEl, scale, styles = null, famLabel = f => f, blank = false, opts = { text: true, para: true, math: false }, selectedBlocks = null) {
  const sr = stackEl.getBoundingClientRect();
  const X = v => (v - sr.left) / scale, Y = v => (v - sr.top) / scale;
  const isSel = b => !!(b && selectedBlocks && selectedBlocks.has(b));
  const isNot08 = px => Math.abs(px / CM - 0.8) > 0.02;
  const out = [];
  const put = (cls, x, y, txt, extra = '') => out.push(`<span class="mk-${cls}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;${extra}">${txt}</span>`);
  const range = document.createRange();
  // formulas: a coloured background on each (drawn first: the other signs stay on top)
  if (opts.math) for (const m of editorDom.querySelectorAll('.math')) {
    if (m.closest('.hf')) continue;
    for (const q of m.getClientRects()) if (q.width > 0 && q.height > 0) out.push(`<span class="mk-math" style="left:${X(q.left) - 1}px;top:${Y(q.top) - 1}px;width:${q.width / scale + 2}px;height:${q.height / scale + 2}px"></span>`);
  }
  // spaces
  const tw = !opts.text ? null : document.createTreeWalker(editorDom, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement && t.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  while (tw && tw.nextNode()) {
    const n = tw.currentNode, d = n.data;
    for (let i = 0; i < d.length; i++) {
      const c = d[i];
      if (c !== ' ' && c !== '\u00a0') continue;
      range.setStart(n, i); range.setEnd(n, i + 1);
      const r = range.getBoundingClientRect(); if (!r.width && !r.height) continue;
      put(c === ' ' ? 'sp' : 'nb', X(r.left + r.width / 2), Y(r.top + r.height / 2), c === ' ' ? '·' : '°');
    }
  }
  // tabs: "tab" and where they end (cm from the left margin)
  const col = editorDom.getBoundingClientRect();
  if (opts.text) for (const t of editorDom.querySelectorAll('span.tab')) {
    const r = t.getBoundingClientRect(), h = parseFloat(getComputedStyle(t.parentElement).fontSize) || 16;
    const end = t.dataset.stop ? String(+t.dataset.stop).replace('.', ',') : cm((r.right - col.left) / scale);
    const blk = t.closest('p,h1,h2,h3');
    const cls = 'tab' + (isSel(blk) ? ' mk-sel' : '') + (blk && blk.hasAttribute('data-tabs') ? ' diff' : '');
    put(cls, X(r.left), Y(r.bottom) - h * 0.45, `<s>tab</s><b>${end}</b>`, `width:${Math.max(18, r.width / scale)}px`);
  }
  // table cells with hidden borders: dashed lines
  if (opts.para) for (const c of editorDom.querySelectorAll('td,th')) {
    if (c.closest('.pg-row')) continue;
    const cs = getComputedStyle(c), r = c.getBoundingClientRect();
    const hid = side => cs['border' + side + 'Style'] === 'hidden' || cs['border' + side + 'Style'] === 'none' || !parseFloat(cs['border' + side + 'Width']);
    const x0 = X(r.left), y0 = Y(r.top), w = r.width / scale, h = r.height / scale;
    if (hid('Top')) out.push(`<span class="mk-cb h" style="left:${x0}px;top:${y0}px;width:${w}px"></span>`);
    if (hid('Bottom')) out.push(`<span class="mk-cb h" style="left:${x0}px;top:${y0 + h}px;width:${w}px"></span>`);
    if (hid('Left')) out.push(`<span class="mk-cb v" style="left:${x0}px;top:${y0}px;height:${h}px"></span>`);
    if (hid('Right')) out.push(`<span class="mk-cb v" style="left:${x0 + w}px;top:${y0}px;height:${h}px"></span>`);
  }
  // line breaks (Shift+Enter) and paragraph ends (Enter)
  if (opts.text) for (const br of editorDom.querySelectorAll('br:not(.ProseMirror-trailingBreak)')) {
    if (br.closest(SKIP)) continue;
    let r = null;
    const prev = br.previousSibling;
    if (prev && prev.nodeType === 3 && prev.data.length) { range.setStart(prev, prev.data.length - 1); range.setEnd(prev, prev.data.length); const q = range.getClientRects(); r = q[q.length - 1]; if (r) r = { left: r.right, top: r.top, height: r.height }; }
    if (!r) { const q = br.getClientRects()[0] || br.getBoundingClientRect(); r = { left: q.left, top: q.top, height: q.height || 16 }; }
    put('br', X(r.left) + 1, Y(r.top + r.height / 2), '↵');
  }
  if (opts.text || opts.para) for (const b of editorDom.querySelectorAll('p,h1,h2,h3')) {
    if (b.closest('.hf')) continue;
    if (b.classList.contains('lm-collapsed') || b.closest('li[data-ghost]') === b.parentElement && b === b.parentElement.firstElementChild && b.parentElement.hasAttribute('data-ghost') || b.getBoundingClientRect().height < 1) continue;   // hidden holder lines
    // Collect content rects excluding list markers, pagination/pin spacers, and pinned/floated images so anchors never hijack ¶ or indent labels
    const rects = [];
    for (let ch = b.firstChild; ch; ch = ch.nextSibling) {
      if (ch.nodeType === 1 && ch.matches('.lm,.pg-sp,.pg-spb,.pin-sp,.icap,.wj,.imgw.pinned,.imgw.wl,.imgw.wr')) continue;
      range.selectNode(ch);
      for (const q of range.getClientRects()) if (q.width > 0 || q.height > 0) rects.push(q);
    }
    const last = rects[rects.length - 1], br = b.getBoundingClientRect(), cs = getComputedStyle(b);
    let hasContent = false;
    for (let ch = b.firstChild; ch; ch = ch.nextSibling) {
      if (ch.nodeType === 3 && ch.data.length) { hasContent = true; break; }
      if (ch.nodeType === 1 && !ch.matches('.lm,.pg-sp,.pg-spb,.pin-sp,.icap,.wj,.imgw.pinned,.imgw.wl,.imgw.wr,br.ProseMirror-trailingBreak')) { hasContent = true; break; }
    }
    let x, y;
    if (last && hasContent) { x = X(last.right) + 1; y = Y(last.top + last.height / 2); }
    else { x = X(br.left) + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.textIndent) || 0); y = Y(br.top) + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.lineHeight) || 20) / 2; }
    if (opts.text) put('par', x, y, '¶');
    // in a table: indents and spacing only in the column being worked in (otherwise they would cover the table)
    const cellEl = b.closest('td,th');
    if (cellEl && !(cellFilter && cellFilter(cellEl))) continue;
    const bSel = isSel(b);
    const st = styles ? styles[b.tagName === 'P' ? 'p' : b.tagName.toLowerCase()] : null;
    if (opts.para) {
      // indentation: from the margin to where the text starts, at the height of the text; labels in the margins
      const ml = parseFloat(cs.marginLeft) || 0, mr = parseFloat(cs.marginRight) || 0, ti = parseFloat(cs.textIndent) || 0, hang = parseFloat(b.getAttribute('data-hang')) || 0;
      const pl = parseFloat(cs.paddingLeft) || 0;
      const first = rects[0], mid = first ? Y(first.top + first.height / 2) : Y(br.top) + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.lineHeight) || 20) / 2;
      const second = rects.find(q => first && q.top > first.bottom - 1), mid2 = second ? Y(second.top + second.height / 2) : mid;
      // a list item's first line hangs too: the room of its symbol up to the text
      const listFirst = !hang && b.parentElement && b.parentElement.tagName === 'LI' && b.parentElement.firstElementChild === b;
      const lmEl = listFirst ? b.querySelector(':scope > .lm:not(.lm-up)') : null, lr = lmEl && lmEl.getBoundingClientRect();
      // a list item's left indent goes to the second line when its first line hangs; a hanging paragraph keeps left indent on line 1
      const paraHang = ti < -0.5;
      const listHangRow = hang > 0 || !!(lr && lr.width > 1);
      const mlY = listHangRow && second ? mid2 : mid;
      const segs = [];
      if (ml > 0.5) segs.push({ cls: 'lft', x: X(br.left) - ml, y: mlY, w: ml, t: `behúzás ${cm(ml)}`, diff: isNot08(ml) });
      if (mr > 0.5) segs.push({ cls: 'rgt', x: X(br.right), y: mid, w: mr, t: `jobb behúzás ${cm(mr)}`, diff: !blank && (!st || Math.abs(mr / CM - (+st.indentRight || 0)) > 0.02) });
      if (ti > 0.5) segs.push({ cls: 'lft fl', x: X(br.left) + pl, y: mid, w: ti, t: `első sor ${cm(ti)}`, diff: !blank && (!st || Math.abs(ti / CM - Math.max(0, +st.firstLine || 0)) > 0.02) });
      if (paraHang) {
        const hw = Math.abs(ti);
        if (second) segs.push({ cls: 'lft fl', x: X(br.left), y: mid2, w: hw, t: `függő ${cm(hw)}`, diff: isNot08(hw) });
        else segs.push({ cls: 'lft fl noline', x: X(br.left), y: mid, w: 0, t: `függő ${cm(hw)}`, diff: isNot08(hw) });
      }
      if (hang > 0) segs.push({ cls: 'lft fl', x: X(br.left), y: mid2, w: pl, t: `függő ${cm(pl)}`, diff: isNot08(pl) });
      if (lr && lr.width > 1) segs.push({ cls: 'lft fl', x: X(lr.left), y: mid, w: lr.width / scale, t: `függő ${cm(lr.width / scale)}`, diff: isNot08(lr.width / scale) });
      // indents in the same row on the same side: their values in one label (at the leftmost / rightmost one), so the
      // labels never cover each other or the next line's labels
      const sideOf = g => g.cls.split(' ')[0];
      segs.forEach((g, k) => {
        const row = segs.filter(o => sideOf(o) === sideOf(g) && Math.abs(o.y - g.y) < 6);
        const lead = sideOf(g) === 'lft' ? row.reduce((m, o) => o.x < m.x ? o : m, row[0]) : row.reduce((m, o) => o.x + o.w > m.x + m.w ? o : m, row[0]);
        const label = g === lead ? `<i>${row.map(o => o.t).join(' · ')}</i>` : '';
        const diffCls = (g === lead ? row.some(o => o.diff) : g.diff) ? ' diff' : '';
        out.push(`<span class="mk-ind ${g.cls}${bSel ? ' mk-sel' : ''}${diffCls}" style="left:${g.x}px;top:${g.y}px;width:${g.w}px">${label}</span>`);
      });
    }
    // differences from the template's paragraph style
    if (styles) {
      const inCell = !!b.closest('td,th');
      const notes = [];
      const lh = b.getAttribute('data-lh'), sb = b.getAttribute('data-sb'), sa = b.getAttribute('data-sa');
      if (!blank && !inCell && st && lh != null && Math.abs(+lh - (+st.line || 0)) > 0.001) notes.push('sorköz ' + String(+lh).replace('.', ','));
      // space before / after: always shown when it is not 0 (whatever sets it: the paragraph, its style, a list…)
      const ptOf = v => { const m = /^(-?[\d.]+)(pt|px)?$/.exec(String(v).trim()); if (!m) return 0; return m[2] === 'px' ? +m[1] * 0.75 : +m[1]; };
      const csb = ptOf(cs.getPropertyValue('--sb') || '0'), csa = ptOf(cs.getPropertyValue('--sa') || cs.getPropertyValue('--after') || '0');
      const fmt = v => String(Math.round(v * 10) / 10).replace('.', ',');
      // template-matching values stay green; deviations from template are orange; filled when the paragraph is selected
      const same = [];
      const own = (v, k) => v != null && st && Math.abs(+v - (+st[k] || 0)) > 0.01;
      if (Math.abs(csb) > 0.05) (own(sb, 'spaceBefore') ? notes : same).push('előtte ' + fmt(csb) + ' pt');
      if (Math.abs(csa) > 0.05) (own(sa, 'spaceAfter') ? notes : same).push('utána ' + fmt(csa) + ' pt');
      if (opts.para && (notes.length || same.length)) out.push(`<span class="mk-devs${inCell ? ' incell' : ''}${bSel ? ' mk-sel' : ''}" style="left:${inCell ? X(br.right) - 2 : X(br.right) + 22}px;top:${Y(br.top) + 1}px">${notes.length ? `<span class="mk-dev">${notes.join(' · ')}</span>` : ''}${same.length ? `<span class="mk-same">${same.join(' · ')}</span>` : ''}</span>`);
      // text runs with their own font, size or letter spacing
      if (opts.text && st && !inCell) for (const sp of b.querySelectorAll('span[style]')) {
        if (sp.closest(SKIP)) continue;
        const ss = sp.style, n2 = [];
        if (ss.fontSize && !blank) { const v = parseFloat(ss.fontSize); if (Math.abs(v - (+st.size || 0)) > 0.01) n2.push(String(v).replace('.', ',') + ' pt'); }
        if (ss.fontFamily && !blank) n2.push(famLabel(ss.fontFamily));   // no template: font, size, line spacing are not 'differences'
        if (ss.letterSpacing && ss.letterSpacing !== 'normal') { const v = parseFloat(ss.letterSpacing); if (Math.abs(v - (+st.letter || 0)) > 0.01) n2.push('betűköz ' + String(v).replace('.', ',') + ' pt'); }
        if (!n2.length) continue;
        const rs = Array.from(sp.getClientRects()).filter(q => q.width > 0);
        const label = esc(n2.join(' · '));
        rs.forEach((q, k) => out.push(`<span class="mk-run${bSel ? ' mk-sel' : ''}" style="left:${X(q.left)}px;top:${Y(q.top)}px;width:${q.width / scale}px;height:${q.height / scale}px">${k === 0 ? `<i>${label}</i>` : ''}</span>`));
      }
    }
  }
  layer.innerHTML = out.join('');
}
