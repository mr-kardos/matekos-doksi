/* ------------------------------------------------------------------ */
/* Comments: attached to text (a mark), a picture or table cells (an  */
/* attribute); listed in the order of the document; saved in the file */
/* ------------------------------------------------------------------ */
let docToc = null;                   // the look of the table of contents of this document (null: the default look)
let docComments = [];               // [{id, text, at, done, replies:[{text, at}]}]
const cmtDate = t => new Date(t).toLocaleString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Where each comment is in the document: id -> first position */
function commentPlaces() {
  const at = {};
  editor.state.doc.descendants((n, pos) => {
    if (n.attrs && n.attrs.cmt) for (const id of String(n.attrs.cmt).split(' ')) if (id && at[id] == null) at[id] = pos;
    for (const m of n.marks || []) if (m.type.name === 'comment' && at[m.attrs.id] == null) at[m.attrs.id] = pos;
  });
  return at;
}
let cmtFilter = load('matekosdoksi.cmtfilter') === 'open' ? 'open' : 'all';      // 'open': resolved comments are not listed
/** Every reviewer has a colour of their own (from the name), shown behind the profile icon. */
function avatarColor(name) { let h = 0; for (const ch of String(name).trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)) % 360; return `hsl(${h} 55% 45%)`; }
/** The name written on new comments and replies (asked once, kept by the app). Null (and a hint) while it is missing. */
function cmtAuthor() {
  const inp = $('#cmtAuthor'), name = inp.value.trim().slice(0, 40);
  if (!name) { toast('Írd be a neved – ez kerül a megjegyzéseidre.'); inp.focus(); return null; }
  store('matekosdoksi.author', name); return name;
}
const orderedComments = (at = commentPlaces()) => [...docComments].sort((a, b) => (at[a.id] ?? 1e12) - (at[b.id] ?? 1e12));
/** Jump to the next / previous unresolved comment (dir = 1 / -1), going round at the ends. */
function stepOpenComment(dir) {
  const open = orderedComments().filter(c => !c.done);
  if (!open.length) { toast('Nincs nyitott megjegyzés.'); return; }
  const i = open.findIndex(c => c.id === activeCmt);
  const c = open[i < 0 ? (dir > 0 ? 0 : open.length - 1) : (i + dir + open.length) % open.length];
  showCommentPlace(c.id); renderComments(); focusCard(c.id);
}
function renderComments() {
  const at = commentPlaces();
  const all = orderedComments(at), nOpen = all.filter(c => !c.done).length;
  const list = cmtFilter === 'open' ? all.filter(c => !c.done) : all;
  $('#cmtCount').textContent = all.length ? `${nOpen} nyitott / ${all.length}` : '';
  for (const b of $$('#cmtView [data-cflt]')) b.classList.toggle('on', b.dataset.cflt === cmtFilter);
  $('#cmtPrev').disabled = $('#cmtNext').disabled = !nOpen;
  const who = x => x.by ? `<span class="cav" style="--c:${avatarColor(x.by)}">${svg('user')}</span><b class="cby">${esc(x.by)}</b>` : '';
  $('#cmtList').innerHTML = list.length ? list.map(c => `<div class="cmtcard${c.done ? ' done' : ''}${c.id === activeCmt ? ' act' : ''}" data-cid="${esc(c.id)}">
      <div class="ctop"><span class="cdate">${who(c)}${cmtDate(c.at)}</span>
        <button class="tb mini${c.done ? ' on' : ''}" data-cact="done" title="${c.done ? 'Mégsem megoldott' : 'Megoldva'}">${svg('tick')}</button>
        <button class="tb mini" data-cact="del" title="Megjegyzés törlése">${svg('xmark')}</button></div>
      <div class="ctext">${esc(c.text).replace(/\n/g, '<br>')}</div>
      ${(c.replies || []).map(r => `<div class="creply"><span class="cdate">${who(r)}${cmtDate(r.at)}</span><div>${esc(r.text).replace(/\n/g, '<br>')}</div></div>`).join('')}
      <div class="crow"><input type="text" class="cin" aria-label="Válasz a megjegyzésre" placeholder="Válasz…"><button class="btn mini" data-cact="reply">Válasz</button></div>
    </div>`).join('') : all.length ? '<div class="phint" style="padding:6px 2px">Nincs nyitott megjegyzés – minden meg van oldva. A „Mind” gombbal a megoldottak is látszanak.</div>' : '<div class="phint" style="padding:6px 2px">Még nincs megjegyzés. Jelölj ki valamit a dokumentumban, írd be a megjegyzést fent, és kattints a „Megjegyzés hozzáadása” gombra.</div>';
  drawComments();  thumbsSoon();                       // the comment counts on the page miniatures
}
function addComment() {
  const text = $('#cmtText').value.trim();
  const st = editor.state;
  let sel = st.selection;
  if (cmtSel && sel.empty) { try { sel = cmtSel.node ? NodeSelection.create(st.doc, cmtSel.from) : TextSelection.create(st.doc, cmtSel.from, cmtSel.to); } catch (e) { /* keep */ } }
  if (!text) { toast('Írd be a megjegyzés szövegét.'); $('#cmtText').focus(); return; }
  const by = cmtAuthor(); if (!by) return;
  const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const tr = st.tr;
  const addId = v => (v ? v + ' ' : '') + id;
  if (sel instanceof NodeSelection && sel.node.type.name === 'image') tr.setNodeMarkup(sel.from, undefined, { ...sel.node.attrs, cmt: addId(sel.node.attrs.cmt) });
  else if (sel instanceof CellSelection) sel.forEachCell((cell, pos) => tr.setNodeMarkup(pos, undefined, { ...cell.attrs, cmt: addId(cell.attrs.cmt) }));
  else if (!sel.empty) tr.addMark(sel.from, sel.to, st.schema.marks.comment.create({ id }));
  else { toast('Előbb jelölj ki szöveget, egy képet vagy táblázatcellát.'); return; }
  editor.view.dispatch(tr);
  docComments.push({ id, text, by, at: Date.now(), done: false, replies: [] });
  $('#cmtText').value = ''; cmtSel = null;
  markDirty(); saveSoon(); activeCmt = id; renderComments(); focusCard(id);
}
function removeCommentAnchors(id) {
  const st = editor.state, tr = st.tr, type = st.schema.marks.comment;
  st.doc.descendants((n, pos) => {
    if (n.attrs && n.attrs.cmt && String(n.attrs.cmt).split(' ').includes(id)) { const rest = String(n.attrs.cmt).split(' ').filter(x => x && x !== id).join(' '); tr.setNodeMarkup(pos, undefined, { ...n.attrs, cmt: rest || null }); }
    if (n.isInline) for (const m of n.marks) if (m.type === type && m.attrs.id === id) tr.removeMark(pos, pos + n.nodeSize, m);   // text and formulas
  });
  // not undoable on its own: the comment itself is gone, so an undo must not bring back its highlight
  if (tr.docChanged) editor.view.dispatch(tr.setMeta('addToHistory', false));
}
/** The page elements of a comment (text pieces, picture, cells). */
const commentEls = id => [...editor.view.dom.querySelectorAll(`[data-cmt~="${id}"]`)];
/** Scroll `box` to `top` in a short animation of our own. */
const glides = new WeakMap();
function glideTo(box, top) {
  top = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  cancelAnimationFrame(glides.get(box) || 0);
  const from = box.scrollTop, d = top - from; if (Math.abs(d) < 1) { box.scrollTop = top; return; }
  const t0 = performance.now(), T = Math.min(420, 180 + Math.abs(d) / 12);
  const step = now => { const k = Math.min(1, (now - t0) / T), e = 1 - Math.pow(1 - k, 3); box.scrollTop = from + d * e; if (k < 1) glides.set(box, requestAnimationFrame(step)); };
  glides.set(box, requestAnimationFrame(step));
}
/** Scroll `box` (instantly) so that `el` is fully visible in it. */
function keepVisible(box, el) {
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (r.top < b.top) box.scrollTop += r.top - b.top - 6; else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 6;
}
function focusCard(id) {
  const card = $(`#cmtList [data-cid="${id}"]`); if (!card) return;
  for (const c of $$('#cmtList .cmtcard.act')) c.classList.remove('act');
  card.classList.add('act');
  let box = card.parentElement; while (box && box !== document.body && !(box.scrollHeight > box.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (box && box !== document.body) keepVisible(box, card);
  activeCmt = id; drawComments();
}
/** Scroll the document to a comment's place (its first highlighted part, a third down the window). */
function showCommentPlace(id) {
  const els = commentEls(id);
  let r = els.length ? els[0].getBoundingClientRect() : null;
  if (!r || (!r.width && !r.height)) {                     // not drawn as an element (e.g. on an empty paragraph): its position
    const at = commentPlaces()[id]; if (at == null) return;
    try { const c = editor.view.coordsAtPos(Math.min(at + 1, editor.state.doc.content.size)); r = { top: c.top }; } catch (e) { return; }
  }
  const wr = ws.getBoundingClientRect();
  glideTo(ws, ws.scrollTop + r.top - wr.top - ws.clientHeight / 3);
  activeCmt = id; drawComments();
}
var keptSel = null;                 // the text selection shown while a box of a popup / the panel has the focus
document.addEventListener('focusin', e => {
  const t = e.target;
  if (editor.view.dom.contains(t)) { if (keptSel) { keptSel = null; drawComments(); } return; }
  if (!t.matches || !t.matches('input, select, textarea')) return;
  const s0 = editor.state.selection;
  if (!s0.empty && !(s0 instanceof NodeSelection)) { keptSel = { from: s0.from, to: s0.to }; drawComments(); }
});
let activeCmt = null, cmtRaf = 0, cmtSel = null, cmtHidden = load('matekosdoksi.cmthide') === '1';
/** Screen rectangles of a selection {from, to, node}. */
function selRects(sel) {
  try {
    if (sel.node) { const d = editor.view.nodeDOM(sel.from); return d ? [d.getBoundingClientRect()] : []; }
    const a = editor.view.domAtPos(sel.from), b = editor.view.domAtPos(sel.to), rg = document.createRange();
    rg.setStart(a.node, a.offset); rg.setEnd(b.node, b.offset);
    return [...rg.getClientRects()].filter(q => q.width > 0 && q.height > 0);
  } catch (e) { return []; }
}
function setCmtHidden(v) {
  cmtHidden = v; lsSet('matekosdoksi.cmthide', v ? '1' : '0');
  $('#cmtHide').classList.toggle('on', v);
  $('#cmtHide').title = v ? 'A megjegyzések jelölése el van rejtve a lapon, amíg a panel zárva van – kattints a megjelenítéshez' : 'A megjegyzések jelölése a lapon akkor is látszik, ha a panel zárva van – kattints az elrejtéshez';
  drawComments();
}
const cmtShown = () => !(cmtHidden && panelView() !== 'cmt');
let cmtShownWas = null;
function drawComments() {
  // the miniatures' comment marks follow (later: this runs already while the app starts, before the miniatures exist)
  if (cmtShownWas !== cmtShown()) { cmtShownWas = cmtShown(); setTimeout(() => thumbsSoon(true), 0); }
  if (cmtRaf) return;
  cmtRaf = requestAnimationFrame(() => {
    cmtRaf = 0;
    const layer = $('#cmtLayer'), sr = stack.getBoundingClientRect(), out = [], top = [];
    if (cmtHidden && panelView() !== 'cmt') { layer.innerHTML = ''; $('#cmtTop').innerHTML = ''; return; }
    const done = new Set(docComments.filter(c => c.done).map(c => c.id));
    const txt = [], obj = [];
    for (const el of editor.view.dom.querySelectorAll('[data-cmt]')) {
      const ids = el.dataset.cmt.split(' ').filter(Boolean);
      const text = el.tagName === 'SPAN' && !el.classList.contains('imgw');
      if (!text) { const q = el.getBoundingClientRect(); if (q.width && q.height) obj.push({ l: q.left, t: q.top, r: q.right, b: q.bottom, ids }); continue; }
      // a formula counts with its own drawing (not with the room around it), text with its line pieces
      const maths = [...el.querySelectorAll('.math')].map(m => (m.querySelector('mjx-container') || m).getBoundingClientRect());
      const own = [...el.getClientRects()].filter(q => !maths.some(m => q.left >= m.left - 1 && q.right <= m.right + 1));
      for (const q of [...own, ...maths]) if (q.width && q.height) txt.push({ l: q.left, t: q.top, r: q.right, b: q.bottom, ids });
    }
    // pieces on the same line that touch or overlap become one band (no doubled colour, the height of the tallest)
    const merge = list => {
      list.sort((p, q) => p.t - q.t || p.l - q.l);
      const out2 = [];
      for (const x of list) {
        const m = out2.find(y => x.l <= y.r + 1 && x.r >= y.l - 1 && Math.min(x.b, y.b) - Math.max(x.t, y.t) > Math.min(x.b - x.t, y.b - y.t) * 0.4);
        if (m) { m.l = Math.min(m.l, x.l); m.r = Math.max(m.r, x.r); m.t = Math.min(m.t, x.t); m.b = Math.max(m.b, x.b); for (const id of x.ids) if (!m.ids.includes(id)) m.ids.push(id); }
        else out2.push({ ...x, ids: [...x.ids] });
      }
      return out2;
    };
    const cls = ids => (ids.every(id => done.has(id)) ? ' done' : '') + (ids.includes(activeCmt) ? ' act' : '');
    const box = (q, extra) => `<div class="cmt-hl${extra}" style="left:${(q.l - sr.left) / scale}px;top:${(q.t - sr.top) / scale}px;width:${(q.r - q.l) / scale}px;height:${(q.b - q.t) / scale}px"></div>`;
    for (const q of merge(txt)) out.push(box(q, cls(q.ids)));
    for (const q of merge(obj)) top.push(box(q, ' obj' + cls(q.ids)));
    // the selection the new comment will go on, while typing it (the text itself has lost the focus)
    const shown = cmtSel && panelView() === 'cmt' ? cmtSel : keptSel;
    if (shown) for (const q of selRects(shown)) out.push(`<div class="cmt-sel" style="left:${(q.left - sr.left) / scale}px;top:${(q.top - sr.top) / scale}px;width:${q.width / scale}px;height:${q.height / scale}px"></div>`);
    layer.innerHTML = out.join(''); $('#cmtTop').innerHTML = top.join('');
  });
}
$('#cmtAdd').addEventListener('mousedown', e => e.preventDefault());     // keep the selection in the document
$('#cmtText').addEventListener('focus', () => { const s0 = editor.state.selection; cmtSel = s0.empty && !(s0 instanceof NodeSelection) ? null : { from: s0.from, to: s0.to, node: s0 instanceof NodeSelection }; drawComments(); });
$('#cmtText').addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== $('#cmtText')) { cmtSel = null; drawComments(); } }, 200); });
$('#cmtHide').addEventListener('click', () => setCmtHidden(!cmtHidden));
setCmtHidden(cmtHidden);
$('#cmtAdd').addEventListener('click', addComment);
$('#cmtText').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addComment(); } });
$('#cmtList').addEventListener('click', e => {
  const card = e.target.closest('.cmtcard'); if (!card) return;
  const id = card.dataset.cid, c = docComments.find(x => x.id === id); if (!c) return;
  const act = e.target.closest('[data-cact]');
  if (act && act.dataset.cact === 'del') {
    const c = docComments.find(x => x.id === id), nr = c && c.replies ? c.replies.length : 0;
    confirmBox(nr ? `Törlöd a megjegyzést és a hozzá írt ${nr} választ?` : 'Törlöd a megjegyzést?', 'Törlés').then(ok => {
      if (!ok) return;
      removeCommentAnchors(id); docComments = docComments.filter(x => x.id !== id); markDirty(); saveSoon(); renderComments();
    });
    return;
  }
  if (act && act.dataset.cact === 'done') { c.done = !c.done; markDirty(); saveSoon(); renderComments(); return; }
  if (act && act.dataset.cact === 'reply') {
    const inp = card.querySelector('.cin'), t = inp.value.trim(); if (!t) { inp.focus(); return; }
    const by = cmtAuthor(); if (!by) return;
    (c.replies = c.replies || []).push({ text: t, by, at: Date.now() }); markDirty(); saveSoon(); renderComments(); focusCard(id); return;
  }
  if (e.target.closest('input')) return;
  for (const x of $$('#cmtList .cmtcard.act')) x.classList.remove('act');
  card.classList.add('act'); showCommentPlace(id);
});
const paintAvatar = () => { const a = $('#cmtAvatar'), n = $('#cmtAuthor').value.trim(); a.innerHTML = svg('user'); a.style.setProperty('--c', n ? avatarColor(n) : 'var(--ink-2)'); };
$('#cmtAuthor').value = load('matekosdoksi.author') || ''; paintAvatar();
$('#cmtAuthor').addEventListener('input', paintAvatar);
$('#cmtAuthor').addEventListener('change', e => { const n = e.target.value.trim().slice(0, 40); e.target.value = n; store('matekosdoksi.author', n); paintAvatar(); });
$('#cmtAuthor').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#cmtText').focus(); } });
$('#cmtPrev').onclick = () => stepOpenComment(-1);
$('#cmtNext').onclick = () => stepOpenComment(1);
for (const b of $$('#cmtView [data-cflt]')) b.onclick = () => { cmtFilter = b.dataset.cflt; store('matekosdoksi.cmtfilter', cmtFilter); renderComments(); };
$('#cmtList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('cin')) { e.preventDefault(); e.target.closest('.cmtcard').querySelector('[data-cact=reply]').click(); } });
// a click on commented text / picture / cell: its comment in the panel
editor.view.dom.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-cmt]'); if (!el) return;
  const ids = []; let x = el; while (x && x !== editor.view.dom) { if (x.dataset && x.dataset.cmt) ids.push(...x.dataset.cmt.split(' ').filter(Boolean)); x = x.parentElement; }
  if (!ids.length) return;
  if (panelView() !== 'cmt') panelVisible(true, 'cmt');
  focusCard(ids[0]);
});
