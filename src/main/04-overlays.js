/* ------------------------------------------------------------------ */
/* Overlays drawn outside the text: picture frame, table selectors     */
/* (they sit above the page, so they can never move any text)          */
/* ------------------------------------------------------------------ */
function updateOverlays(mode) {
  if (mode === 'moving') { imgMoving = true; $('#imgFrame').hidden = true; drawPicAnchors(); return; }
  imgMoving = false;
  if (ovRaf) return;
  ovRaf = requestAnimationFrame(() => { ovRaf = 0; drawImgFrame(); drawPicAnchors(); drawTableHandles(); drawMathCaret(); });
}
// visible text cursor right before / after a formula (browsers often hide it there)
function drawMathCaret() {
  const c = $('#fcaret'), v = editor.view, sel = editor.state.selection;
  const $p = sel.$from;
  const near = sel.empty && v.hasFocus() && ((($p.nodeBefore && $p.nodeBefore.type.name === 'math') || ($p.nodeAfter && $p.nodeAfter.type.name === 'math')));
  if (!near) { c.hidden = true; return; }
  try {
    const k = v.coordsAtPos(sel.from, $p.nodeAfter && $p.nodeAfter.type.name === 'math' ? 1 : -1);
    const sr = stack.getBoundingClientRect();
    const blk = $p.depth ? v.nodeDOM($p.before()) : null;
    const fs = blk && blk.nodeType === 1 ? (parseFloat(getComputedStyle(blk).fontSize) || 16) : 16;
    const rawH = (k.bottom - k.top) / scale;
    const h = Math.min(rawH, fs * 1.2);
    const midY = ((k.top + k.bottom) / 2 - sr.top) / scale;
    Object.assign(c.style, { left: (k.left - sr.left) / scale + 'px', top: (midY - h / 2) + 'px', height: h + 'px', borderLeftWidth: 1.5 / scale + 'px' });
    c.hidden = false;
  } catch (e) { c.hidden = true; }
}
const toStack = r => { const sr = stack.getBoundingClientRect(); return { x: (r.left - sr.left) / scale, y: (r.top - sr.top) / scale, w: r.width / scale, h: r.height / scale }; };
function selectedImageDom() {
  const sel = editor.state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image') return null;
  const d = editor.view.nodeDOM(sel.from);
  return d && d._kv ? d : null;
}
function drawImgFrame() {
  const f = $('#imgFrame'), d = imgMoving ? null : selectedImageDom();
  if (!d) { f.hidden = true; return; }
  const r = toStack(d.getBoundingClientRect());   // the visible part of the picture (follows the cropping while dragging)
  Object.assign(f.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  f.hidden = false;
}
/* MS Word-style anchor icon in the left margin next to the paragraph where a pinned/wrapped picture is anchored */
const ANCHOR_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="3.5" r="1.7"/><path d="M8 5.2V13.5M5.3 7.5h5.4M3 10.4c.8 2 2.8 3.1 5 3.1s4.2-1.1 5-3.1"/><path d="M2.4 11.2l.6-.8 1 .5M13.6 11.2l-.6-.8-1 .5"/></svg>';
let picAnchorLayer = null, hoveredAnchorBlk = null;
function ensurePicAnchorLayer() {
  if (picAnchorLayer && picAnchorLayer.isConnected) return picAnchorLayer;
  picAnchorLayer = document.createElement('div');
  picAnchorLayer.id = 'picAnchors';
  picAnchorLayer.setAttribute('aria-hidden', 'true');
  stack.appendChild(picAnchorLayer);
  picAnchorLayer.addEventListener('mousedown', e => {
    const btn = e.target.closest('.pic-anchor[data-pos]'); if (!btn || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const pos = +btn.dataset.pos;
    if (Number.isFinite(pos) && pos >= 0 && pos < editor.state.doc.content.size) {
      const n = editor.state.doc.nodeAt(pos);
      if (n && n.type.name === 'image') {
        editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)));
        if (!editor.view.hasFocus()) editor.view.dom.focus({ preventScroll: true });
      }
    }
  });
  return picAnchorLayer;
}
function isWrappedOrPinnedImage(n) {
  return n && n.type.name === 'image' && !!(n.attrs.pin || n.attrs.wrap === 'wl' || n.attrs.wrap === 'wr' || n.attrs.wrap === 'over' || n.attrs.wrap === 'under');
}
function drawPicAnchors() {
  const layer = ensurePicAnchorLayer();
  const inv = 1 / (scale || 1);
  layer.style.setProperty('--inv', inv);
  const v = editor.view, st = editor.state, sel = st.selection;
  const byHost = new Map();
  const addHost = (host, pos, stateKind) => {
    if (!host || !host.isConnected) return;
    let entry = byHost.get(host);
    if (!entry) { entry = { host, firstPos: pos, count: 0, on: false, inSel: false }; byHost.set(host, entry); }
    entry.count++;
    if (stateKind === 'on') { entry.on = true; entry.firstPos = pos; }
    else if (stateKind === 'inSel') { entry.inSel = true; entry.firstPos = pos; }
  };
  const activeBlockFrom = sel.$from.depth ? v.nodeDOM(sel.$from.before()) : null;
  const activeBlockTo = sel.$to.depth ? v.nodeDOM(sel.$to.before()) : null;
  st.doc.descendants((n, pos) => {
    if (!isWrappedOrPinnedImage(n)) return;
    const d = v.nodeDOM(pos);
    const host = d && d.parentElement && d.parentElement.closest('p,h1,h2,h3');
    if (!host || host.closest('td,th,.pinned')) return;
    const isNodeSel = sel instanceof NodeSelection && sel.from === pos;
    const isInTextSel = !sel.empty && !(sel instanceof NodeSelection) && sel.from <= pos && pos < sel.to;
    const isHostActive = host === activeBlockFrom || host === activeBlockTo || host === hoveredAnchorBlk;
    if (isNodeSel) addHost(host, pos, 'on');
    else if (isInTextSel) addHost(host, pos, 'inSel');
    else if (isHostActive) addHost(host, pos, 'show');
  });
  if (!byHost.size) { if (layer.innerHTML) layer.innerHTML = ''; layer._key = ''; return; }
  const g = geometry(tpl);
  const edLeft = toStack(v.dom.getBoundingClientRect()).x;
  // measure left-margin lektor labels once so anchors shift left of them instead of covering them
  const indLabels = showMarks ? [...$('#marksLayer').querySelectorAll('.mk-ind.lft i')].map(el => toStack(el.getBoundingClientRect())) : [];
  let html = '';
  for (const entry of byHost.values()) {
    const hr = toStack(entry.host.getBoundingClientRect());
    const padT = parseFloat(getComputedStyle(entry.host).paddingTop) || 0;
    const y = hr.y + padT;
    const pg = Math.max(0, Math.min(pageCount - 1, Math.floor(y / g.P)));
    const aSize = 18 * inv;
    let x = Math.max(g.sheetX(pg) + 4 * inv, edLeft - 24 * inv);
    if (indLabels.length) {
      let minL = Infinity;
      for (const lr of indLabels) {
        if (lr.y < y + aSize + 2 && lr.y + lr.h > y - 2 && lr.x < x + aSize + 2 && lr.x + lr.w > x - 2) {
          if (lr.x < minL) minL = lr.x;
        }
      }
      if (minL < Infinity) x = Math.max(g.sheetX(pg) + 2 * inv, minL - aSize - 4 * inv);
    }
    const cls = 'pic-anchor' + (entry.inSel ? ' in-sel' : entry.on ? ' on' : '');
    const tip = entry.count > 1
      ? `${entry.count} kép horgonya – a bekezdés törlése a képeket is törli (kattints a kijelöléshez)`
      : 'Kép horgonya – a kép ehhez a bekezdéshez tartozik (kattints a kijelöléshez)';
    html += `<button type="button" class="${cls}" data-pos="${entry.firstPos}" title="${tip}" style="left:${x}px;top:${y}px">${ANCHOR_SVG}${entry.count > 1 ? `<span class="pa-cnt">${entry.count}</span>` : ''}</button>`;
  }
  if (layer._key !== html) { layer.innerHTML = html; layer._key = html; }
}
editor.view.dom.addEventListener('pointerover', e => {
  const t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
  const img = t && t.closest && t.closest('.imgw.pinned,.imgw.wl,.imgw.wr');
  const blk = img ? (img.parentElement && img.parentElement.closest('p,h1,h2,h3')) : (t && t.closest && t.closest('p,h1,h2,h3'));
  const next = blk && blk.querySelector(':scope > .imgw.pinned, :scope > .imgw.wl, :scope > .imgw.wr') ? blk : null;
  if (next !== hoveredAnchorBlk) { hoveredAnchorBlk = next; drawPicAnchors(); }
});
editor.view.dom.addEventListener('pointerleave', () => {
  if (hoveredAnchorBlk) { hoveredAnchorBlk = null; drawPicAnchors(); }
});
$('#imgFrame').addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const d = selectedImageDom(); if (!d) return;
  const h = e.target.dataset && e.target.dataset.h;
  if (cropMode) { if (h) d._kv.cropDrag(e, h); return; }            // cropping: the handles cut the picture
  if (h) d._kv.resize(e, h, $('#imgFrame .isize')); else d._kv.move(e);
});
/* picture row under the ribbon: crop, original picture, opacity, placement, replace, delete */
let cropMode = false;
const selImgDom = () => { const sel = editor.state.selection; return sel.node && sel.node.type.name === 'image' ? editor.view.nodeDOM(sel.from) : null; };
function updateImgBar() {
  const d = selImgDom(); $('#imgBar').hidden = !d;
  if (!d) { if (cropMode) { cropMode = false; $('#imgFrame').classList.remove('cropping'); } return; }
  const a = d._kv.node().attrs;
  $('#imgCrop').classList.toggle('on', cropMode); $('#imgUncrop').disabled = !a.crop;
  const op = Math.round((a.opacity ?? 1) * 100);
  if (document.activeElement !== $('#imgOpN')) $('#imgOpN').value = op;
  $('#imgOpR').value = op;
  const rd = Math.round(a.radius || 0);
  if (document.activeElement !== $('#imgRadN')) $('#imgRadN').value = rd;
  $('#imgRadR').value = rd;
  $('#imgWrapSel').value = a.wrap === 'wr' ? 'wl' : (a.wrap || 'wl');
  $('#imgCap').classList.toggle('on', !!(a.capTop || a.capBot));
}
const endCrop = () => { cropMode = false; $('#imgFrame').classList.remove('cropping'); updateImgBar(); updateOverlays(); };
$('#imgCrop').addEventListener('click', () => { if (cropMode) return endCrop(); if (!selImgDom()) return; cropMode = true; $('#imgFrame').classList.add('cropping'); updateImgBar(); updateOverlays(); });
$('#imgUncrop').addEventListener('click', () => { const d = selImgDom(); if (d) { d._kv.uncrop(); endCrop(); } });
const setOp = v => { const d = selImgDom(); if (d && Number.isFinite(v)) d._kv.setOpacity(v / 100); };
$('#imgOpR').addEventListener('input', e => { $('#imgOpN').value = e.target.value; const d = selImgDom(); if (d) d.querySelector('img').style.opacity = e.target.value / 100; });
$('#imgOpR').addEventListener('change', e => setOp(+e.target.value));
$('#imgOpN').addEventListener('change', e => setOp(+e.target.value));
const setRad = v => { const d = selImgDom(); if (d && Number.isFinite(v)) d._kv.setRadius(Math.min(50, Math.max(0, v))); };
$('#imgRadR').addEventListener('input', e => { $('#imgRadN').value = e.target.value; const d = selImgDom(); if (d && d._kv) d._kv.previewRadius(+e.target.value); });
$('#imgRadR').addEventListener('change', e => setRad(+e.target.value));
$('#imgRadN').addEventListener('change', e => setRad(+e.target.value));
$('#imgWrapSel').addEventListener('change', e => { const d = selImgDom(); if (d) d._kv.setWrap(e.target.value); });
/* captions: a text above and / or below the picture (centred to it, moving with it; their look is in the template) */
$('#imgCap').addEventListener('mousedown', e => e.preventDefault());       // the picture stays selected
$('#imgCap').addEventListener('click', e => showPop('popImgCap', e.currentTarget));
$('#popImgCap').onopen = () => { const d = selImgDom(), a = d ? d._kv.node().attrs : {}; $('#capTopIn').value = a.capTop || ''; $('#capBotIn').value = a.capBot || ''; setTimeout(() => $('#capTopIn').focus(), 0); };
function setCaptions() {   // applied with the OK button (or Enter); keeps the picture selected
  const sel = editor.state.selection; if (!(sel.node && sel.node.type.name === 'image')) return;
  const capTop = $('#capTopIn').value.trim(), capBot = $('#capBotIn').value.trim();
  if (capTop === (sel.node.attrs.capTop || '') && capBot === (sel.node.attrs.capBot || '')) {
    if (!editor.view.hasFocus()) editor.view.dom.focus({ preventScroll: true });
    return;
  }
  const tr = editor.state.tr.setNodeMarkup(sel.from, undefined, { ...sel.node.attrs, capTop, capBot });
  tr.setSelection(NodeSelection.create(tr.doc, sel.from));
  editor.view.dispatch(tr);
  if (!editor.view.hasFocus()) editor.view.dom.focus({ preventScroll: true });
}
for (const id of ['#capTopIn', '#capBotIn']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setCaptions(); closePops(); } });
$('#capOk').addEventListener('click', () => { setCaptions(); closePops(); });
/* links: set on the selection (or the URL itself as the text); Ctrl/⌘ + click opens one */
$('#popLink').onopen = () => { $('#linkIn').value = editor.getAttributes('link').href || ''; $('#linkDel').disabled = !editor.isActive('link'); setTimeout(() => { $('#linkIn').focus(); $('#linkIn').select(); }, 0); };
function applyLink() {
  let href = $('#linkIn').value.trim(); closePops();
  if (!href) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) href = (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(href) ? 'mailto:' : 'https://') + href;
  const c = editor.chain().focus();
  if (editor.state.selection.empty && !editor.isActive('link')) c.insertContent({ type: 'text', text: href.replace(/^mailto:/, ''), marks: [{ type: 'link', attrs: { href } }] }).run();
  else c.extendMarkRange('link').setLink({ href }).run();
}
$('#linkOk').addEventListener('click', applyLink);
$('#linkDel').addEventListener('click', () => { closePops(); editor.chain().focus().extendMarkRange('link').unsetLink().run(); });
$('#linkIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } });
editor.view.dom.addEventListener('click', e => {
  const a = (e.ctrlKey || e.metaKey) && e.target.closest && e.target.closest('a[href]');
  if (a && editor.view.dom.contains(a)) { e.preventDefault(); openLink(a.getAttribute('href')); }
});
$('#capCancel').addEventListener('click', () => closePops());
$('#imgReplace').addEventListener('click', () => { const d = selImgDom(); if (d) pickImage(1600, url => d._kv.replace(url)); });
$('#imgDel').addEventListener('click', () => { const d = selImgDom(); if (d) d._kv.remove(); });
addEventListener('keydown', e => { if (cropMode && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); endCrop(); } }, true);

function drawTableHandles() {
  const layer = $('#tblHandles');
  const c = tableContext(editor.state);
  if (!c) { if (layer.innerHTML) layer.innerHTML = ''; layer._key = ''; return; }
  const wrap = editor.view.nodeDOM(c.pos); if (!wrap) return;
  const tbl = wrap.tagName === 'TABLE' ? wrap : wrap.querySelector('table'); if (!tbl) return;
  const { map, start, table } = c;
  const tr = toStack(tbl.getBoundingClientRect());
  const cols = [];
  for (let col = 0; col < map.width; col++) {
    let rr = null;
    for (let row = 0; row < map.height && !rr; row++) {
      const rel = map.map[row * map.width + col], n = table.nodeAt(rel);
      if (n && n.attrs.colspan === 1) { const dom = editor.view.nodeDOM(start + rel); if (dom) rr = toStack(dom.getBoundingClientRect()); }
    }
    cols.push(rr);
  }
  const rows = [];
  table.forEach((row, off) => { const dom = editor.view.nodeDOM(start + off); rows.push(dom ? toStack(dom.getBoundingClientRect()) : null); });
  const sel = editor.state.selection, cs = sel instanceof CellSelection;
  const rect = c.rect;
  const colOn = i => cs && sel.isColSelection() && i >= rect.left && i < rect.right;
  const rowOn = i => cs && sel.isRowSelection() && i >= rect.top && i < rect.bottom;
  const allOn = cs && sel.isColSelection() && sel.isRowSelection();
  const inv = 1 / scale, gapY = 18 * inv, gapX = 18 * inv, colTop = tr.y - 7 * inv;
  let h = `<button class="th-btn${allOn ? ' on' : ''}" data-ts="all" title="A teljes táblázat kijelölése" style="left:${tr.x - gapX}px;top:${tr.y - 12 * inv}px">◢</button>`;
  cols.forEach((r, i) => { if (r) h += `<button class="th-btn col${colOn(i) ? ' on' : ''}" data-ts="col" data-i="${i}" title="Oszlop kijelölése" style="left:${r.x + r.w / 2 - 8 * inv}px;top:${colTop}px">▼</button>`; });
  rows.forEach((r, i) => { if (r && r.h > 0) h += `<button class="th-btn row${rowOn(i) ? ' on' : ''}" data-ts="row" data-i="${i}" title="Sor kijelölése" style="left:${tr.x - gapX}px;top:${r.y + r.h / 2 - 8 * inv}px">▶</button>`; });
  if (table.attrs.pin) {
    const wr = toStack(wrap.getBoundingClientRect());
    h += `<div class="tbl-frame" style="left:${wr.x - 3 * inv}px;top:${wr.y - 3 * inv}px;width:${wr.w + 6 * inv}px;height:${wr.h + 6 * inv}px"></div>`
      + `<button class="th-btn mv" data-ts="move" title="A táblázat áthelyezése (húzd)" style="left:${wr.x + wr.w / 2 - 12 * inv}px;top:${wr.y - gapY - 22 * inv}px">${svg('move')}</button>`;   // above the column selectors
  }
  if (layer._key !== h) { layer.innerHTML = h; layer._key = h; }
}
function selectTableRange(r0, c0, r1, c1) {
  const c = tableContext(editor.state); if (!c) return;
  const { map, start, table } = c;
  const pa = start + map.positionAt(r0, c0, table), pb = start + map.positionAt(r1, c1, table);
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, pa, pb)));
  if (!editor.view.hasFocus()) editor.view.dom.focus({ preventScroll: true });
}
/* dragging a freely placed table by its ✥ handle: it moves on its own layer, inside the page margins */
$('#tblHandles').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-ts="move"]'); if (!b || e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const c = tableContext(editor.state); if (!c) return;
  const wrap = editor.view.nodeDOM(c.pos); if (!wrap) return;
  const r0 = wrap.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
  const l0 = parseFloat(wrap.style.left) || 0, t0 = parseFloat(wrap.style.top) || 0;
  let last = { l: r0.left, t: r0.top };
  const mv = ev => {
    let gx = r0.left + ev.clientX - sx, gy = r0.top + ev.clientY - sy;
    const bx = editor.extensionManager.extensions.find(x => x.name === 'image').options.pageBox(ev.clientY);
    if (bx) { gx = Math.min(Math.max(gx, bx.left), Math.max(bx.left, bx.right - r0.width)); gy = Math.min(Math.max(gy, bx.top), Math.max(bx.top, bx.bottom - r0.height)); }
    const wr = ws.getBoundingClientRect();
    if (ev.clientY < wr.top + 40) ws.scrollTop -= 14; else if (ev.clientY > wr.bottom - 40) ws.scrollTop += 14;
    last = { l: gx, t: gy };
    wrap.style.left = l0 + (gx - r0.left) / scale + 'px'; wrap.style.top = t0 + (gy - r0.top) / scale + 'px';
    updateOverlays();
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    const bx = editor.extensionManager.extensions.find(x => x.name === 'image').options.pageBox(last.t + 1); if (!bx) return;
    const c2 = tableContext(editor.state); if (!c2) return;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(c2.pos, undefined, { ...c2.table.attrs, pin: true, pg: bx.page, px: Math.round((last.l - bx.left) / scale * 10) / 10, py: Math.round((last.t - bx.top) / scale * 10) / 10 }));
    pinsSoon();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}, true);
/* free placement of a table on / off (table toolbar) */
queueMicrotask(() => $('#tblPin').addEventListener('click', () => { toggleTablePin(); updateToolbar(); }));
function toggleTablePin() {
  const c = tableContext(editor.state); if (!c) return;
  const wrap = editor.view.nodeDOM(c.pos);
  if (c.table.attrs.pin) { editor.view.dispatch(editor.state.tr.setNodeMarkup(c.pos, undefined, { ...c.table.attrs, pin: false })); return; }
  const r = wrap.getBoundingClientRect(), bx = editor.extensionManager.extensions.find(x => x.name === 'image').options.pageBox(r.top + 1); if (!bx) return;
  // a free table gets a width of its own (60 % unless it has one), so it can move and text can wrap beside it
  editor.view.dispatch(editor.state.tr.setNodeMarkup(c.pos, undefined, { ...c.table.attrs, width: c.table.attrs.width && c.table.attrs.width < 100 ? c.table.attrs.width : 60, pin: true, pg: bx.page, px: Math.max(0, Math.round((r.left - bx.left) / scale)), py: Math.max(0, Math.round((r.top - bx.top) / scale)) }));
  toast('A táblázat szabadon mozgatható: húzd a keret tetején középen lévő fogóval. A szöveg körbefut rajta.');
}
$('#tblHandles').addEventListener('mousedown', e => {
  const b = e.target.closest('.th-btn'); if (!b || b.dataset.ts === 'move' || e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  const c = tableContext(editor.state); if (!c) return;
  const { map } = c, i = +b.dataset.i;
  const sel = editor.state.selection, ext = e.shiftKey && sel instanceof CellSelection;
  if (b.dataset.ts === 'all') return selectTableRange(0, 0, map.height - 1, map.width - 1);
  if (b.dataset.ts === 'col') {
    const a = ext && sel.isColSelection() ? Math.min(c.rect.left, i) : i, z = ext && sel.isColSelection() ? Math.max(c.rect.right - 1, i) : i;
    return selectTableRange(0, a, map.height - 1, z);
  }
  const a = ext && sel.isRowSelection() ? Math.min(c.rect.top, i) : i, z = ext && sel.isRowSelection() ? Math.max(c.rect.bottom - 1, i) : i;
  selectTableRange(a, 0, z, map.width - 1);
});

