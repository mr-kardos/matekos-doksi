/* table tools */
function curTable() {
  if (tblCtx) {
    const table = tblCtx.pos >= 0 && tblCtx.pos < editor.state.doc.content.size ? editor.state.doc.nodeAt(tblCtx.pos) : null;
    if (table && table.type.name === 'table') {
      const map = TableMap.get(table), r = tblCtx.rect;
      if (r && r.left >= 0 && r.top >= 0 && r.right <= map.width && r.bottom <= map.height) {
        return { table, pos: tblCtx.pos, start: tblCtx.pos + 1, map, rect: r };
      }
    }
    tblCtx = null;
  }
  return tableContext(editor.state);
}
function reselectCells(c) {
  try {
    const { map, rect, start, table } = c;
    const pa = start + map.positionAt(rect.top, rect.left, table), pb = start + map.positionAt(rect.bottom - 1, rect.right - 1, table);
    if (pa !== pb) editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc, pa, pb)));
  } catch (e) { /* ignore */ }
}
// scope: 'cells' = selected cells, 'cols' = selected columns in every row, 'table' = whole table
function forCells(scope, fn) {
  const c = curTable(); if (!c) return;
  const { map, rect, start, table } = c;
  const r = scope === 'table' ? { left: 0, top: 0, right: map.width, bottom: map.height }
    : scope === 'cols' ? { left: rect.left, right: rect.right, top: 0, bottom: map.height } : rect;
  const tr = editor.state.tr, seen = new Set();
  for (let row = r.top; row < r.bottom; row++) for (let col = r.left; col < r.right; col++) {
    const rel = map.map[row * map.width + col];
    if (rel == null || seen.has(rel)) continue; seen.add(rel);
    const node = table.nodeAt(rel);
    if (!node) continue;
    const attrs = fn(node, row, col);
    if (attrs) tr.setNodeMarkup(start + rel, undefined, { ...node.attrs, ...attrs });
  }
  editor.view.dispatch(tr);
  reselectCells(curTable());
}
function fillTableFields() {
  const c = curTable(); if (!c) return;
  const act = document.activeElement;
  if (act !== $('#tpWidth')) $('#tpWidth').value = c.table.attrs.width || 100;
  // always the value in effect (also when it is automatic): measured on the page
  const r1 = n => Math.round(n * 10) / 10;
  const rowIdx = Math.min(c.rect.top, c.table.childCount - 1), row = c.table.child(rowIdx);
  let rowOff = 0; c.table.forEach((r, o, i) => { if (i === rowIdx) rowOff = o; });
  const rowDom = editor.view.nodeDOM(c.start + rowOff);
  if (act !== $('#tpRowH')) $('#tpRowH').value = row.attrs.height || (rowDom ? r1(rowDom.getBoundingClientRect().height / scale / MM) : '');
  const cellRel = c.map.map[c.rect.top * c.map.width + c.rect.left], cell = c.table.nodeAt(cellRel), cellDom = editor.view.nodeDOM(c.start + cellRel);
  if (act !== $('#tpColW')) $('#tpColW').value = cell && cell.attrs.colwidth && cell.attrs.colwidth[0] ? r1(cell.attrs.colwidth[0] / MM) : (cellDom ? r1(cellDom.getBoundingClientRect().width / scale / MM) : '');
  const ccs = cellDom ? getComputedStyle(cellDom) : null;
  $('#tblPin').classList.toggle('on', !!c.table.attrs.pin);
  for (const b of $$('#tableBar [data-talign]')) b.disabled = !!c.table.attrs.pin;   // alignment means nothing for a free table
  if (act !== $('#tpPadV')) $('#tpPadV').value = c.table.attrs.padV ?? (ccs ? r1(parseFloat(ccs.paddingTop) / MM) : '');
  if (act !== $('#tpPadH')) $('#tpPadH').value = c.table.attrs.padH ?? (ccs ? r1(parseFloat(ccs.paddingLeft) / MM) : '');
  for (const b of $$('#tableBar [data-talign]')) b.classList.toggle('on', (c.table.attrs.align || 'left') === b.dataset.talign);
}
for (const [id, k] of [['#tpPadV', 'padV'], ['#tpPadH', 'padH']]) $(id).addEventListener('change', e => {
  const v = e.target.value === '' ? null : Math.max(0, Math.min(20, parseFloat(String(e.target.value).replace(',', '.')) || 0));
  setTableAttrs({ [k]: v });
});
for (const id of ['#tpWidth', '#tpRowH', '#tpColW', '#tpPadV', '#tpPadH']) {
  $(id).addEventListener('focus', rememberTable);
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.dispatchEvent(new Event('change')); } });
}
function setTableAttrs(attrs) {
  const c = curTable(); if (!c) return;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(c.pos, undefined, { ...c.table.attrs, ...attrs }));
  reselectCells(curTable());
}
$('#tpWidth').addEventListener('change', e => {
  const pct = Math.max(10, Math.min(100, +e.target.value || 100));
  const c = curTable(); if (!c) return;
  const tr = editor.state.tr;
  tr.setNodeMarkup(c.pos, undefined, { ...c.table.attrs, width: pct === 100 ? null : pct });
  // if every column has a fixed width, scale them so the table gets the requested width
  const cells = []; let all = true, sum = 0;
  c.table.firstChild.forEach(cell => { const w = cell.attrs.colwidth; if (!w || !w[0]) all = false; else sum += w.reduce((x, y) => x + (y || 0), 0); });
  if (all && sum > 0) {
    const k = (editor.view.dom.clientWidth * pct / 100) / sum;
    c.table.descendants((n, rel) => { if (n.type.spec.tableRole && n.type.spec.tableRole.includes('cell') && n.attrs.colwidth) cells.push([rel, n]); return !n.type.spec.tableRole || !n.type.spec.tableRole.includes('cell'); });
    for (const [rel, n] of cells) tr.setNodeMarkup(c.start + rel, undefined, { ...n.attrs, colwidth: n.attrs.colwidth.map(w => Math.round(w * k)) });
  }
  editor.view.dispatch(tr);
  reselectCells(curTable());
});
$('#tpRowH').addEventListener('change', e => {
  const raw = parseFloat(String(e.target.value).replace(',', '.'));
  if (e.target.value !== '' && !Number.isFinite(raw)) return;
  const v = e.target.value === '' ? null : Math.max(3, raw);
  const c = curTable(); if (!c) return;
  const tr = editor.state.tr;
  c.table.forEach((row, o, i) => { if (i >= c.rect.top && i < c.rect.bottom) tr.setNodeMarkup(c.start + o, undefined, { ...row.attrs, height: v }); });
  editor.view.dispatch(tr);
  reselectCells(curTable());
});
$('#tpColW').addEventListener('change', e => {
  const raw = parseFloat(String(e.target.value).replace(',', '.'));
  if (e.target.value !== '' && !Number.isFinite(raw)) return;
  const v = e.target.value === '' ? null : Math.round(Math.max(5, raw) * MM);
  const c = curTable(); if (!c) return;
  const { map, rect, start, table } = c;
  const tr = editor.state.tr, seen = new Set();
  for (let row = 0; row < map.height; row++) {
    for (let col = rect.left; col < rect.right; col++) {
      const rel = map.map[row * map.width + col];
      if (rel == null || seen.has(rel)) continue; seen.add(rel);
      const node = table.nodeAt(rel); if (!node) continue;
      const cs = node.attrs.colspan || 1;
      if (cs === 1) {
        tr.setNodeMarkup(start + rel, undefined, { ...node.attrs, colwidth: v ? [v] : null });
      } else {
        const box = map.findCell(rel);
        const cw = Array.isArray(node.attrs.colwidth) ? node.attrs.colwidth.slice(0, cs) : new Array(cs).fill(0);
        while (cw.length < cs) cw.push(0);
        for (let k = Math.max(box.left, rect.left); k < Math.min(box.right, rect.right); k++) cw[k - box.left] = v || 0;
        tr.setNodeMarkup(start + rel, undefined, { ...node.attrs, colwidth: cw.some(x => x > 0) ? cw : null });
      }
    }
  }
  if (tr.docChanged) editor.view.dispatch(tr);
  reselectCells(curTable());
});
let borderScope = 'cells';
$('#popBorders').addEventListener('click', e => {
  const sc = e.target.closest('[data-scope]');
  if (sc) { borderScope = sc.dataset.scope; for (const b of $$('#popBorders [data-scope]')) b.classList.toggle('on', b === sc); return; }
  const bw = e.target.closest('[data-bw]');
  if (bw) forCells(borderScope === 'table' ? 'table' : 'cells', () => ({ borderWidth: bw.dataset.bw === '' ? null : +bw.dataset.bw }));
});
swatches($('#swBorder'), ['#7d8590', '#111111', '#1f5f74', '#2e4a9e', '#c0392b', '#1e8449', '#b7950b'], c => forCells(borderScope === 'table' ? 'table' : 'cells', () => ({ borderColor: c === 'none' ? null : c })), 'Alapértelmezett');

