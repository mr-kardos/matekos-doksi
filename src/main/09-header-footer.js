/* ------------------------------------------------------------------ */
/* Header and footer: three columns (left, centre, right – the side    */
/* columns are equally wide), edited on the page, opened from the      */
/* template panel; the ribbon formats the column being edited          */
/* ------------------------------------------------------------------ */
const HF_EXT = () => [
  StarterKit.configure({ heading: false, code: false, codeBlock: false, blockquote: false, horizontalRule: false, link: false,
    bulletList: false, orderedList: false, listItem: false, listKeymap: false, dropcursor: false, gapcursor: false, trailingNode: false }),
  TextStyle, Color, FontSize, FontFamily, LetterSpacing, TextCase, FontOverrides,
  Highlight.configure({ multicolor: true }), TextAlign.configure({ types: ['paragraph'] }), Subscript, Superscript, ParaFormat
];
let hfExtCache = null;
const hfExtensions = () => hfExtCache || (hfExtCache = HF_EXT());
function hfRenderCache() {
  const map = { header: {}, footer: {} };
  for (const k of ['header', 'footer']) for (const v of ['odd', 'even', 'first']) {
    map[k][v] = {};
    for (const p of ['l', 'c', 'r']) {
      const d = tpl[k][v][p];
      try { map[k][v][p] = d ? generateHTML(d, hfExtensions()) : ''; } catch (e) { map[k][v][p] = ''; }
    }
  }
  setHfHTML(map);
}
let hfOpen = null;        // {kind, v, i, box, eds}
let hfFocusPending = false;   // the header / footer just opened gets the focus in the next frame
const hfEds = [];         // the three cell editors while open
/** Check if the currently open header/footer overflows the page margin and show/clear a subtle badge. */
function hfRules() {
  if (!hfOpen || !hfOpen.box || !hfOpen.box.isConnected) return;
  const box = hfOpen.box, pageEl = box.closest('.page'); if (!pageEl) return;
  const g = geometry(tpl), pr = pageEl.getBoundingClientRect(), br = box.getBoundingClientRect();
  if (!pr.height || !br.height) return;
  let over = 0;
  if (hfOpen.kind === 'header') over = (br.bottom - pr.top) / scale - g.mt;
  else over = (pr.bottom - br.top) / scale - g.mb;
  const meta = box.querySelector('.hf-meta') || box;
  let badge = meta.querySelector('.hf-warn');
  if (over > 1) {
    const mm = Math.ceil(over / MM);
    if (!badge) { badge = document.createElement('div'); badge.className = 'hf-warn'; meta.appendChild(badge); }
    badge.textContent = `Figyelem: kb. ${mm} mm-rel belóg a margóba – növeld a ${hfOpen.kind === 'header' ? 'felső' : 'alsó'} margót!`;
  } else if (badge) badge.remove();
}
/** Write active header/footer editors back into tpl without closing (used before Save / PDF / Print / Quit). */
function flushHF() {
  if (!hfOpen) return;
  const { kind, v } = hfOpen;
  for (const ed of hfEds) if (!ed.isDestroyed) tpl[kind][v][ed._cell] = ed.getJSON();
  hfRenderCache();
}
/** Close any open header/footer editor WITHOUT writing back to tpl (used before loading a new document / import). */
function discardHF() {
  if (!hfOpen) return;
  for (const ed of hfEds) if (!ed.isDestroyed) ed.destroy();
  hfEds.length = 0; hfOpen = null; hfEd = null; hfFocusPending = false;
  stack.classList.remove('hfmode');
}
/** Open the header / footer of the given variant on the first page that uses it. */
function editHF(kind, v, keep) {
  if (hfOpen) closeHF();
  if (typeof cancelPainter === 'function') cancelPainter();
  let i = 0;
  if (keep && Number.isInteger(keep.pageIndex) && keep.pageIndex >= 0 && keep.pageIndex < pageCount && variantFor(tpl, keep.pageIndex) === v) {
    i = keep.pageIndex;
  } else {
    for (let k = 0; k < pageCount; k++) if (variantFor(tpl, k) === v) { i = k; break; }
  }
  if (variantFor(tpl, i) !== v) { toast(v === 'even' ? 'A dokumentumnak még nincs páros oldala.' : 'Ez az oldaltípus nem szerepel a dokumentumban.'); return; }
  const box = pagesEl.querySelector(`.hf[data-hf="${kind}"][data-i="${i}"]`); if (!box) return;
  if ((!keep || keep.fromUser) && kind === 'header' && box.querySelector('.hf-text[data-range="1"]')) {
    toast('Figyelem: erre az oldalra oldaltartomány-élőfej van beállítva – a módosítás a többi oldalon látszik.');
  }
  // show that page
  const g = geometry(tpl), pageTop = outer.offsetTop + i * g.P * scale;
  if (!keep) ws.scrollTo({ top: kind === 'header' ? pageTop - 40 : pageTop + g.H * scale - ws.clientHeight + 60 });
  box.classList.add('editing');
  stack.classList.add('hfmode');
  const meta = document.createElement('div');
  meta.className = 'hf-meta';
  const label = document.createElement('div');
  label.className = 'hf-label';
  label.textContent = `${kind === 'header' ? 'Élőfej' : 'Élőláb'} – ${{ odd: tpl.oddEven ? 'páratlan oldalak' : 'minden oldal', even: 'páros oldalak', first: 'első oldal' }[v]} · befejezés: „Kész” a jobb oldali panelen`;
  meta.appendChild(label);
  box.appendChild(meta);
  for (const cellEl of box.querySelectorAll('.hf-text')) {
    const p = cellEl.dataset.cell;
    cellEl.innerHTML = '';
    const ed = new Editor({
      element: cellEl, extensions: hfExtensions(), content: tpl[kind][v][p],
      editorProps: { attributes: { class: 'hf-editor', spellcheck: 'false', lang: 'hu' },
        handleKeyDown: (view, e) => {
          if (e.key === 'Escape') {
            if (openPop) return false;
            e.preventDefault(); closeHF(); editor.view.focus(); return true;
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            const k = hfEds.indexOf(ed), n = hfEds[(k + (e.shiftKey ? 2 : 1)) % 3];
            if (n) { hfEd = n; n.commands.setTextSelection(n.state.doc.content.size); n.view.focus(); }
            return true;
          }   // next column
          if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
            const kk = e.key.toLowerCase();
            if (kk === 'b' || kk === 'i' || kk === 'u') { e.preventDefault(); COMMANDS[kk === 'b' ? 'bold' : kk === 'i' ? 'italic' : 'underline'](); return true; }
          }
          return false;
        } },
      onUpdate: () => { markDirty(); saveSoon(); },
      onFocus: () => { hfEd = ed; updateToolbar(); },
      onTransaction: () => { if (hfEd === ed) updateToolbar(); requestAnimationFrame(() => hfRules()); },
      onSelectionUpdate: () => { if (hfEd === ed) updateToolbar(); }
    });
    ed._cell = p;
    hfEds.push(ed);
  }
  hfOpen = { kind, v, i, box };
  const fc = keep && keep.cell ? hfEds.find(e => e._cell === keep.cell) : hfEds[0];
  hfEd = fc || hfEds[0];
  // Focus synchronously so immediate typing (and header<->footer switches) never drops keystrokes,
  // and keep hfFocusPending through the next frame so a pending main-editor rAF focus cannot steal it back.
  if (!keep || keep.focus) {
    hfFocusPending = true;
    const target = hfEd, opened = hfOpen;
    try { target.commands.setTextSelection(target.state.doc.content.size); target.view.focus(); } catch (e) { /* retry in rAF */ }
    requestAnimationFrame(() => {
      setTimeout(() => {
        hfFocusPending = false;
        if (hfOpen !== opened || !target || target.isDestroyed) return;
        hfEd = target;
        if (!target.view.hasFocus()) { target.commands.setTextSelection(target.state.doc.content.size); target.view.focus(); }
      }, 0);
    });
  }
  updateToolbar(); fillPanel();
}
function closeHF() {
  if (!hfOpen) return;
  const { kind, v } = hfOpen;
  for (const ed of hfEds) { tpl[kind][v][ed._cell] = ed.getJSON(); ed.destroy(); }
  hfEds.length = 0; hfOpen = null; hfEd = null; hfFocusPending = false;
  stack.classList.remove('hfmode');
  markDirty(); applyTpl(); renderSheets(pagesEl, pageCount, tpl, docTitle(), true); hfRules(); saveSoon(); updateToolbar(); fillPanel();
  noteTplChange();
}
$('#editorHost').addEventListener('pointerdown', () => {
  if (hfOpen) closeHF();
}, true);
pagesEl.addEventListener('dblclick', e => {
  const box = e.target.closest && e.target.closest('.page .hf[data-hf]');
  if (!box || box.classList.contains('editing')) return;
  const kind = box.dataset.hf, v = box.dataset.v || variantFor(tpl, +box.dataset.i || 0);
  if (kind !== 'header' && kind !== 'footer') return;
  const cellEl = e.target.closest && e.target.closest('.hf-text[data-cell]');
  hfVariant = v;
  editHF(kind, v, { cell: cellEl ? cellEl.dataset.cell : 'l', focus: true, pageIndex: +box.dataset.i, fromUser: true });
});
$('#props').addEventListener('mousedown', e => {
  if (e.target.closest('[data-field], [data-edithf]')) e.preventDefault();
});
$('#props').addEventListener('click', e => {
  const ed = e.target.closest('[data-edithf]');
  if (ed) { if (hfOpen && hfOpen.kind === ed.dataset.edithf) closeHF(); else editHF(ed.dataset.edithf, hfVariant); return; }
  const b = e.target.closest('[data-field]'); if (!b) return;
  if (!hfEd) { toast('Előbb nyisd meg szerkesztésre az élőfejet vagy az élőlábat.'); return; }
  const target = hfEd;
  target.commands.insertContent(b.dataset.field);
  target.view.focus();
});

