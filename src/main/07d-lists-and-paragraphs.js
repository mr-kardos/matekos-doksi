/* bullets, numbering */
const BUL = ['•', '◦', '▪', '–', '➤', '➔', '✓', '★', '◆', '❖', '☐', '→'];
$('#bulGrid').innerHTML = BUL.map(b => `<button data-bul="${b}" aria-label="${b}">${b}</button>`).join('')
  + `<button data-bulimg="matekos" title="Matekos végtelen jel" aria-label="Matekos végtelen jel"><img src="${MATEKOS_BULLET}" alt="" style="height:.7em"></button>`;
/* Lists: a change of symbol / numbering on only some items starts a new list for exactly those items */
function listAround(state, typeName) {
  const { $from, $to } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name === typeName) {
      const pos = $from.before(d);
      if ($to.pos > pos + n.nodeSize) return null;
      let b = n.childCount - 1;
      const $t = state.doc.resolve(Math.min($to.pos, pos + n.nodeSize - 1));
      for (let e = $t.depth; e > 0; e--) if ($t.node(e) === n) { b = $t.index(e); break; }
      return { node: n, pos, a: $from.index(d), b };
    }
  }
  return null;
}
function innermostList(state) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name === 'bulletList' || n.type.name === 'orderedList') return { node: n, pos: $from.before(d) };
  }
  return null;
}
function applyListAttrs(typeName, attrs) {
  const ed = AE();
  const inner = innermostList(ed.state);
  if (!inner || inner.node.type.name !== typeName) { ed.chain().focus()[typeName === 'bulletList' ? 'toggleBulletList' : 'toggleOrderedList']().run(); }
  const st = ed.state, r = listAround(st, typeName);
  if (!r) return;
  const { node, pos, a, b } = r, ordered = typeName === 'orderedList';
  const own = ordered && 'start' in attrs ? { cont: false, restart: true } : {};        // a start number set here: numbering starts again (and stays apart from the list before it)
  if (a === 0 && b === node.childCount - 1) {
    ed.view.dispatch(st.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs, ...own }).scrollIntoView());
    ed.view.focus();
    return;
  }
  const items = []; node.forEach(c => items.push(c));
  const parts = [];
  if (a > 0) parts.push(node.type.create(node.attrs, items.slice(0, a)));
  parts.push(node.type.create({ ...node.attrs, ...(ordered ? { start: 1, cont: false } : {}), ...attrs, ...own }, items.slice(a, b + 1)));
  // the items after it keep counting on (from the last list of their own numbering style on this level)
  if (b < items.length - 1) parts.push(node.type.create({ ...node.attrs, ...(ordered ? { cont: true, restart: false } : {}) }, items.slice(b + 1)));
  const tr = st.tr.replaceWith(pos, pos + node.nodeSize, parts);
  ed.view.dispatch(tr.scrollIntoView()); ed.view.focus();
}
function setBullet(attrs) { applyListAttrs('bulletList', attrs); }
/** "1. a) …": the current line becomes the first item of a list inside the current item, on the same line. */
function nestSameLine(numStyle) {
  const ed = AE(), st = ed.state, { $from } = st.selection;
  let d = $from.depth; while (d > 0 && $from.node(d).type.name !== 'listItem') d--;
  if (d <= 0) { ed.chain().focus().toggleOrderedList().updateAttributes('orderedList', { numStyle }).run(); return; }
  const li = $from.node(d), liPos = $from.before(d), i = $from.index(d), S = st.schema.nodes;
  const kids = []; li.forEach(c => kids.push(c));
  const inner = S.orderedList.create({ numStyle, start: 1 }, [S.listItem.create(null, kids.slice(i))]);
  const content = i === 0 ? [S.paragraph.create(), inner] : [...kids.slice(0, i), inner];
  const tr = st.tr.replaceWith(liPos, liPos + li.nodeSize, S.listItem.create({ ...li.attrs, sameLine: i === 0 }, content));
  // cursor: same place, now inside the inner list
  const off = $from.pos - $from.start(d + 1);
  let target = liPos + 1 + (i === 0 ? 2 : kids.slice(0, i).reduce((x, n) => x + n.nodeSize, 0)) + 1 + 1 + 1 + off;
  try { tr.setSelection(TextSelection.create(tr.doc, Math.min(target, tr.doc.content.size))); } catch (e) { /* keep */ }
  ed.view.dispatch(tr.scrollIntoView()); ed.view.focus();
}
$('#popBullet').addEventListener('click', e => {
  if (e.target.closest('[data-bulimg]')) { closePops(); setBullet({ bulletImage: MATEKOS_BULLET, bulletChar: '', bulletSize: 0.7 }); return; }
  const b = e.target.closest('[data-bul]'); if (!b) return;
  closePops();
  if (b.dataset.bul === 'none') { if (AE().isActive('bulletList')) ch().toggleBulletList().run(); return; }
  setBullet({ bulletChar: b.dataset.bul, bulletImage: '' });
});
$('#popBullet').onopen = () => { const a = AE().isActive('bulletList') ? AE().getAttributes('bulletList') : null;
  $('#bulPicOk').disabled = !(bulPicPending || (a && a.bulletImage)); if (a && a.bulletImage) $('#bulPicSize').value = a.bulletSize || 0.9;
  for (const b of $$('#popBullet [data-bul]')) b.classList.toggle('on', !!a && !a.bulletImage && b.dataset.bul === (a.bulletChar || '')); };
$('#bulCustomBtn').addEventListener('click', () => { const v = $('#bulCustom').value.trim(); if (v) { closePops(); setBullet({ bulletChar: v, bulletImage: '' }); } });
$('#bulCustom').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#bulCustomBtn').click(); } });
let bulPicPending = null;          // a chosen picture, used only when OK is pressed
$('#bulPicBtn').addEventListener('click', () => pickImage(512, url => { bulPicPending = url; $('#bulPicPrev').innerHTML = `<img src="${url}" alt="">`; $('#bulPicOk').disabled = false; }));
$('#bulPicOk').addEventListener('click', () => {
  const a = AE().isActive('bulletList') ? AE().getAttributes('bulletList') : {};
  const url = bulPicPending || a.bulletImage; if (!url) return;
  closePops(); setBullet({ bulletImage: url, bulletChar: '', bulletSize: +$('#bulPicSize').value || 0.9 }); bulPicPending = null; $('#bulPicPrev').innerHTML = '';
});
$('#popNum').addEventListener('click', e => {
  const n = e.target.closest('[data-nest]'); if (n) { closePops(); nestSameLine(n.dataset.nest); return; }
  const b = e.target.closest('[data-num]'); if (!b) return; closePops();
  if (b.dataset.num === 'none') { if (AE().isActive('orderedList')) ch().toggleOrderedList().run(); return; }
  applyListAttrs('orderedList', { numStyle: b.dataset.num });
});
$('#nestOther').addEventListener('change', e => { const v = e.target.value; e.target.value = ''; if (v) { closePops(); nestSameLine(v); } });
$('#numStartOk').addEventListener('click', () => { const v = parseInt($('#numStart').value, 10); if (!(v >= 0)) return; closePops(); applyListAttrs('orderedList', { start: v }); });
$('#numStart').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#numStartOk').click(); } });
$('#popNum').onopen = () => { const on = AE().isActive('orderedList'), a = on ? AE().getAttributes('orderedList') : {};
  const st = on ? (a.numStyle || listDefaults.num) : null;
  for (const b of $$('#popNum [data-num]')) b.classList.toggle('on', b.dataset.num === st);
  $('#numStart').value = on ? (a.start ?? 1) : 1; };

/* line spacing (Prezi: list + own value) */
const LH = [1, 1.15, 1.25, 1.5, 2, 2.5];
$('#lineList').innerHTML = LH.map(v => `<button class="pitem" data-lh="${v}">${String(v).replace('.', ',')}</button>`).join('');
function lineOpen() {
  const a = AE().isActive('heading') ? AE().getAttributes('heading') : AE().getAttributes('paragraph');
  const v = a.lineHeight ? +a.lineHeight : tpl.styles[AE().isActive('heading') ? 'h' + AE().getAttributes('heading').level : 'p'].line;
  for (const b of $('#lineList').children) b.classList.toggle('on', +b.dataset.lh === v);
  $('#lhIn').value = String(v).replace('.', ',');            // always the value in effect
}
$('#lineList').addEventListener('click', e => { const b = e.target.closest('[data-lh]'); if (!b) return; closePops(); ch().setParaAttrs({ lineHeight: +b.dataset.lh }).run(); });
$('#lhOk').onclick = () => { const v = parseFloat(String($('#lhIn').value).replace(',', '.')); if (!(v >= 0.5 && v <= 5)) return; closePops(); ch().setParaAttrs({ lineHeight: Math.round(v * 100) / 100 }).run(); };
$('#lhIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#lhOk').click(); } });

/* paragraph: indents, first line / hanging, spacing (Prezi) */
$('#popPara').onopen = () => {
  lineOpen();
  const a = AE().isActive('heading') ? AE().getAttributes('heading') : AE().getAttributes('paragraph');
  const sk = AE().isActive('heading') ? 'h' + AE().getAttributes('heading').level : 'p';
  for (const inp of $$('#popPara [data-pf]')) {
    const k = inp.dataset.pf;
    if (k === 'keepNext') inp.checked = a.keepNext ?? !!(tpl.styles[sk] && tpl.styles[sk].keepNext);
    else if (k === 'ctx') inp.checked = a.ctx ?? (AE().isActive('listItem') ? !!tpl.lists.contextual : !!(tpl.styles[sk] && tpl.styles[sk].contextual));
    else if (inp.type === 'checkbox') inp.checked = !!a[k];
    else {      // the value in effect: set on the paragraph, or the style's (never an empty box)
      const st = AE().isActive('listItem') && !AE().isActive('heading') ? { ...tpl.styles.p, indentLeft: 0, firstLine: 0 } : tpl.styles[sk] || {};
      const fromStyle = { indentLeft: st.indentLeft, indentRight: st.indentRight, spaceBefore: st.spaceBefore, spaceAfter: st.spaceAfter }[k];
      inp.value = a[k] ?? (fromStyle ?? 0);
    }
  }
  const lst = listAroundAny(AE().state);
  // a list item always hangs: the room of its symbol (as wide as the list's widest symbol needs) – shown with its value
  let listHang = 0;
  if (lst && AE().isActive('listItem')) {
    let room = +lst.node.attrs.gap || 0;
    try { const el = AE().view.nodeDOM(lst.pos), px = el && parseFloat(getComputedStyle(el).getPropertyValue('--gap')); if (px > 0) room = Math.max(room, px / (96 / 2.54)); } catch (e) { /* the setting only */ }
    listHang = Math.round(((room || 0.8) + (+a.hang || 0)) * 100) / 100;
  }
  const hang = listHang || (lst && lst.node.attrs.gap) || a.hang || (a.firstLine < 0 ? -a.firstLine : 0);
  const fl = a.firstLine ?? (AE().isActive('listItem') ? 0 : (tpl.styles[sk] || {}).firstLine || 0);
  const hang2 = hang || (fl < 0 ? -fl : 0);
  $('#pfFirstKind').value = hang2 ? 'hang' : fl > 0 ? 'first' : 'none';
  $('#pfFirstVal').value = hang2 || (fl > 0 ? fl : 0);
};
/** The outermost list around the cursor. */
function listAroundAny(state) {
  const $f = state.selection.$from;
  for (let d = 1; d <= $f.depth; d++) if (/List$/.test($f.node(d).type.name)) return { node: $f.node(d), pos: $f.before(d) };
  return null;
}
function applyFirstLine() {
  const kind = $('#pfFirstKind').value, v = Math.max(0, parseFloat(String($('#pfFirstVal').value).replace(',', '.')) || 0);
  const ed = AE(), { state } = ed, tr = state.tr;
  const outer = listAroundAny(state);
  if (outer && (kind === 'hang' || (outer.node.attrs.gap && kind === 'none'))) {
    // a list: the same symbol-to-text gap on every level; the inner symbols stand where the outer text starts
    tr.setNodeMarkup(outer.pos, undefined, { ...outer.node.attrs, gap: kind === 'hang' && v ? v : null });
    outer.node.descendants((n, rel) => { if (n.type.name === 'paragraph' && (n.attrs.hang || n.attrs.firstLine)) tr.setNodeMarkup(outer.pos + 1 + rel, undefined, { ...n.attrs, hang: null, firstLine: null }); });
    ed.view.dispatch(tr); return;
  }
  let { from, to } = state.selection;
  if (kind === 'hang') {             // in a list: every level of the whole list gets the same hanging indent
    const $f = state.doc.resolve(from);
    for (let d = 1; d <= $f.depth; d++) if (/List$/.test($f.node(d).type.name)) { from = $f.before(d); to = from + $f.node(d).nodeSize; break; }
  }
  state.doc.nodesBetween(from, to, (n, pos) => {
    if (n.type.name !== 'paragraph' && n.type.name !== 'heading') return;
    const inList = state.doc.resolve(pos).parent.type.name === 'listItem', a = n.attrs;
    let na;
    if (kind === 'none' || !v) na = { firstLine: null, hang: null };
    else if (kind === 'first') na = { firstLine: v, hang: null };
    else if (inList && n.type.name === 'paragraph') na = { hang: v, firstLine: null };   // list: more room after the symbol
    else na = { firstLine: -v, hang: null };
    tr.setNodeMarkup(pos, undefined, { ...a, ...na });
  });
  ed.view.dispatch(tr);
}
$('#pfFirstKind').addEventListener('change', applyFirstLine);
/* tab stops of the selected paragraphs */
const TAB_ALIGNS = new Set(['left', 'center', 'right']);
const TAB_LEADERS = new Set(['dot', 'line']);
function sanitizeTabs(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const pos = Number(raw.pos);
    if (!Number.isFinite(pos) || !(pos > 0 && pos < 60)) continue;
    const align = TAB_ALIGNS.has(raw.align) ? raw.align : 'left';
    const entry = { pos: Math.round(pos * 1000) / 1000, align };
    if (TAB_LEADERS.has(raw.leader)) entry.leader = raw.leader;
    out.push(entry);
  }
  return out.sort((a, b) => a.pos - b.pos);
}
/** The stops of the selected paragraph: its own, or – when it has none – those of its paragraph style in the template. */
function tabInfo() {
  const head = AE().isActive('heading'), a = head ? AE().getAttributes('heading') : AE().getAttributes('paragraph');
  if (a.tabStops === 'hf') return { list: [], fromTpl: false };
  if (a.tabStops) { try { return { list: sanitizeTabs(JSON.parse(a.tabStops)), fromTpl: false }; } catch (e) { return { list: [], fromTpl: false }; } }
  const k = head ? 'h' + (a.level || 1) : 'p', st = hfEd ? null : (tpl.styles[k] || {}).tabs;
  const clean = sanitizeTabs(st);
  return clean.length ? { list: clean, fromTpl: true } : { list: [], fromTpl: false };
}
const curTabs = () => tabInfo().list;
const AL = { left: 'balra', center: 'középre', right: 'jobbra' }, LD = { dot: ', pontozott', line: ', vonallal' };
let tabEditing = -1;                 // the row being edited in the popup
function showTabs() {
  const { list: t, fromTpl } = tabInfo();
  $('#tabFromTpl').hidden = !fromTpl;
  const lead = v => `<option value=""${!v ? ' selected' : ''}>üres</option><option value="dot"${v === 'dot' ? ' selected' : ''}>pont</option><option value="line"${v === 'line' ? ' selected' : ''}>vonal</option>`;
  $('#tabList').innerHTML = t.length ? t.map((x, i) => {
    const posNum = Number(x.pos), posAttr = esc(String(posNum)), posTxt = esc(String(posNum).replace('.', ','));
    return i === tabEditing
      ? `<div class="tabrow editing"><input type="number" step="0.25" min="0.25" class="tabEdPos" value="${posAttr}" aria-label="Pozíció (cm)"><span class="unit">cm</span><select class="tabEdLead" aria-label="Kitöltés">${lead(x.leader)}</select><button class="btn primary" data-oktab="${i}">OK</button></div>`
      : `<div class="tabrow${fromTpl ? ' tpl' : ''}"><span>${posTxt} cm – ${AL[x.align] || 'balra'}${LD[x.leader] || ''}${fromTpl ? ' (sablon)' : ''}</span><span class="tabbtns"><button class="tb mini" data-edtab="${i}" title="Pozíció és kitöltés módosítása">${svg('edit')}</button><button class="tb mini" data-deltab="${i}" title="Tabulátor törlése">✕</button></span></div>`;
  }).join('')
    : '<div class="phint" style="margin:2px 0 4px">Nincs tabulátor.</div>';
  const inp = $('#tabList .tabEdPos'); if (inp) { inp.focus(); inp.select(); }
}
/** The stops of the selected paragraphs (an empty list over the template's stops: none here, on purpose). */
function setTabs(list) {
  if (hfEd) { closePops(); toast('Az élőfejben és az élőlábban ez nem használható.'); return; }
  const fromTpl = tabInfo().fromTpl; tabEditing = -1;
  const clean = sanitizeTabs(list);
  AE().chain().setParaAttrs({ tabStops: clean.length ? JSON.stringify(clean) : (fromTpl ? '[]' : null) }).run(); showTabs(); relayout(0);
}
function okTabEdit(i) {
  const row = $('#tabList .tabrow.editing'); if (!row) return;
  const v = parseFloat(String(row.querySelector('.tabEdPos').value).replace(',', '.')), lead = row.querySelector('.tabEdLead').value;
  if (!(v > 0 && v < 60)) { row.querySelector('.tabEdPos').focus(); return; }
  const t = curTabs(), old = t[i]; if (!old) return;
  const { leader: _leader, ...rest } = old;            // (the fill is set anew below)
  t.splice(i, 1);
  setTabs([...t.filter(x => x.pos !== v), { ...rest, pos: v, ...(lead ? { leader: lead } : {}) }]);
}
$('#tabAdd').addEventListener('click', () => { const v = parseFloat(String($('#tabPos').value).replace(',', '.')); if (!(v > 0 && v < 60)) return; setTabs([...curTabs().filter(x => x.pos !== v), { pos: v, align: $('#tabAlign').value, ...($('#tabLeader').value ? { leader: $('#tabLeader').value } : {}) }]); $('#tabPos').value = ''; });
$('#popTabs').onopen = () => { if (hfEd) { closePops(); toast('Az élőfejben és az élőlábban ez nem használható.'); return; } tabEditing = -1; showTabs(); };
$('#tabRightMargin').addEventListener('click', () => {      // right tab exactly at the right margin (width of the text column)
  const v = Math.round(editor.view.dom.clientWidth / (96 / 2.54) * 100) / 100;
  setTabs([...curTabs().filter(x => Math.abs(x.pos - v) > 0.01), { pos: v, align: 'right', ...($('#tabLeader').value ? { leader: $('#tabLeader').value } : {}) }]);
});
$('#tabList').addEventListener('click', e => {
  const ed = e.target.closest('[data-edtab]'); if (ed) { tabEditing = +ed.dataset.edtab; showTabs(); return; }
  const ok = e.target.closest('[data-oktab]'); if (ok) { okTabEdit(+ok.dataset.oktab); return; }
  const b = e.target.closest('[data-deltab]'); if (!b) return; const t = curTabs(); t.splice(+b.dataset.deltab, 1); setTabs(t);
});
$('#tabList').addEventListener('keydown', e => {
  if (!e.target.closest('.tabrow.editing')) return;
  if (e.key === 'Enter') { e.preventDefault(); okTabEdit(tabEditing); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tabEditing = -1; showTabs(); }
});
/* margin-to-margin line above / below the paragraph */
let ruleW = 0.5, ruleC = '#111111';
$('#ruleW').addEventListener('click', e => { const b = e.target.closest('[data-rw]'); if (!b) return; ruleW = +b.dataset.rw; for (const x of $$('#ruleW [data-rw]')) x.classList.toggle('on', x === b); });
$('#popRule').addEventListener('click', e => {
  const b = e.target.closest('[data-rule]'); if (!b) return;
  const a = AE().isActive('heading') ? AE().getAttributes('heading') : AE().getAttributes('paragraph'), val = `${ruleW} ${ruleC}`;
  if (b.dataset.rule === 'none') AE().chain().focus().setParaAttrs({ ruleTop: null, ruleBottom: null }).run();
  else if (b.dataset.rule === 'top') AE().chain().focus().setParaAttrs({ ruleTop: a.ruleTop ? null : val }).run();
  else AE().chain().focus().setParaAttrs({ ruleBottom: a.ruleBottom ? null : val }).run();
  closePops();
});
$('#popRule').onopen = () => { const a = AE().isActive('heading') ? AE().getAttributes('heading') : AE().getAttributes('paragraph');
  $('[data-rule="top"]').classList.toggle('on', !!a.ruleTop); $('[data-rule="bottom"]').classList.toggle('on', !!a.ruleBottom);
  for (const s of $$('#swRule button[data-c]')) s.classList.toggle('on', s.dataset.c.toLowerCase() === ruleC.toLowerCase()); };
swatches($('#swRule'), ['#111111', '#5d6875', '#9aa3ad', '#da291c', '#1f5f74', '#2e4a9e', '#1e8449'], c => {
  ruleC = c === 'none' ? '#111111' : c;
  for (const s of $$('#swRule button[data-c]')) s.classList.toggle('on', s.dataset.c.toLowerCase() === ruleC.toLowerCase());
}, null, true);
$('#pfFirstVal').addEventListener('change', applyFirstLine);
$('#popPara').addEventListener('change', e => {
  const k = e.target.dataset.pf; if (!k) return;
  const v = e.target.type === 'checkbox' ? e.target.checked : (e.target.value === '' ? null : +e.target.value);
  AE().chain().setParaAttrs({ [k]: v }).run();
});
const tg = $('#tgrid');
for (let r = 1; r <= 8; r++) for (let c = 1; c <= 8; c++) { const d = document.createElement('button'); d.className = 'tc'; d.dataset.r = r; d.dataset.c = c; d.setAttribute('aria-label', r + ' × ' + c); tg.appendChild(d); }
const hl = (r, c) => { for (const d of tg.children) d.classList.toggle('on', +d.dataset.r <= r && +d.dataset.c <= c); $('#tlabel').textContent = r ? r + ' × ' + c + ' táblázat' : 'Válassz méretet'; };
tg.addEventListener('pointerover', e => { const d = e.target.closest('.tc'); if (d) hl(+d.dataset.r, +d.dataset.c); });
tg.addEventListener('click', e => { const d = e.target.closest('.tc'); if (d) { closePops(); ch().insertTable({ rows: +d.dataset.r, cols: +d.dataset.c, withHeaderRow: false }).run(); } });
$('#popTable').onopen = () => hl(0, 0);
for (const id of ['#popTblIns', '#popTblDel']) $(id).addEventListener('click', e => {
  const b = e.target.closest('[data-tbl]'); if (!b) return;
  closePops();
  tableCmd(b.dataset.tbl);
});
/** Table commands; a new row / column takes over the look of the one next to it (fill, borders, text position,
 *  paragraph formatting, row height). */
function tableCmd(cmd) {
  const before = tableContext(editor.state);
  editor.chain().focus()[cmd]().run();
  if (!before || !/^add(Row|Column)(Before|After)$/.test(cmd)) return;
  const c = tableContext(editor.state); if (!c) return;
  const { map, table, start } = c, isRow = cmd.startsWith('addRow'), after = cmd.endsWith('After');
  const newIdx = isRow ? (after ? before.rect.bottom : before.rect.top) : (after ? before.rect.right : before.rect.left);
  const srcIdx = after ? newIdx - 1 : newIdx + 1;
  const tr = editor.state.tr, done = new Set();
  const n = isRow ? map.width : map.height;
  for (let k = 0; k < n; k++) {
    const [r, cc, rs, cs] = isRow ? [newIdx, k, srcIdx, k] : [k, newIdx, k, srcIdx];
    if (r >= map.height || cc >= map.width || rs < 0 || cs < 0 || rs >= map.height || cs >= map.width) continue;
    const relN = map.map[r * map.width + cc], relS = map.map[rs * map.width + cs];
    if (relN === relS || done.has(relN)) continue; done.add(relN);
    const nCell = table.nodeAt(relN), sCell = table.nodeAt(relS); if (!nCell || !sCell) continue;
    const keep = { colspan: nCell.attrs.colspan, rowspan: nCell.attrs.rowspan, colwidth: nCell.attrs.colwidth };
    tr.setNodeMarkup(tr.mapping.map(start + relN), undefined, { ...sCell.attrs, ...keep, cmt: null });
    const sp = sCell.firstChild, np = nCell.firstChild;
    if (sp && np && np.type === sp.type) tr.setNodeMarkup(tr.mapping.map(start + relN + 1), undefined, { ...sp.attrs });
  }
  if (isRow) {                                   // the same row height
    let oN = null, oS = null; table.forEach((row, o, i) => { if (i === newIdx) oN = [o, row]; if (i === srcIdx) oS = [o, row]; });
    if (oN && oS) tr.setNodeMarkup(tr.mapping.map(start + oN[0]), undefined, { ...oN[1].attrs, height: oS[1].attrs.height });
  }
  if (tr.docChanged) editor.view.dispatch(tr);
}

/** The document range of the visual line the cursor is in. */
function currentLineRange() {
  const ed = AE(), v = ed.view, sel = ed.state.selection, $p = sel.$from;
  if (!$p.parent.isTextblock || !$p.parent.content.size) return null;
  const k = v.coordsAtPos(sel.from), y = (k.top + k.bottom) / 2;
  const blk = v.nodeDOM($p.before());
  if (!blk || !blk.getBoundingClientRect) return null;
  const br = blk.getBoundingClientRect();
  const a = v.posAtCoords({ left: br.left + 1, top: y }), b = v.posAtCoords({ left: br.right - 1, top: y });
  const lo = $p.start(), hi = $p.end();
  const from = Math.max(lo, Math.min(hi, a ? a.pos : lo)), to = Math.max(lo, Math.min(hi, b ? b.pos : hi));
  return to > from ? { from, to } : null;
}

