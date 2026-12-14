/* ------------------------------------------------------------------ */
/* The app's own right-click menu (the web view's menu is switched off) */
/* ------------------------------------------------------------------ */
/** The icon in front of a menu item (by its text). */
const CTX_ICONS = [[/^Mentés képként/, 'image'], [/^Hivatkozás/, 'link'], [/^Nem törő/, 'para'], [/^Kivágás/, 'cut'], [/^Beillesztés/, 'paste'], [/^Mindent/, 'selAll'], [/^TeX-kód/, 'copy'], [/^Másolás/, 'copy'],
  [/^Megjegyzés/, 'comment'], [/^Bekezdés/, 'para'], [/^Tabulátor/, 'tabstop'], [/^Formátummásoló/, 'painter'], [/^Formázás törlése/, 'clear'],
  [/^Szint beljebb/, 'indent'], [/^Szint kijjebb/, 'outdent'], [/Számozás|Kezdő szám/, 'num'], [/beszúrása/, 'tblAdd'], [/^(Sor|Oszlop) törlése/, 'tblDel'],
  [/egyesítése/, 'merge'], [/^Cella kitöltése/, 'fill'], [/^Kép cseréje/, 'image'], [/^Felirat/, 'comment'], [/^A szöveg sorában/, 'inline'], [/^Külön sorban/, 'center'],
  [/^Körbefuttatás/, 'wrapL'], [/^Szöveg fölött/, 'front'], [/^Szöveg mögött/, 'back'], [/törlése$|^Törlés/, 'trash'], [/^Szerkesztés/, 'sigma'], [/Sortörés|Egy sorban/, 'wrapL']];
const ctxIcon = label => (CTX_ICONS.find(([re]) => re.test(label)) || [0, 'para'])[1];
function ctxItems(e) {
  const t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
  const st = editor.state, sel = st.selection, items = [];
  const add = (label, fn, hint = '', on = true) => items.push({ label, fn, hint, on });
  const sep = title => items.push({ sep: true, title });
  // where was it clicked: formula, picture, table, list item
  const mathEl = t.closest('.math'), imgEl = t.closest('.imgw') || (sel.node && sel.node.type.name === 'image' ? editor.view.nodeDOM(sel.from) : null);
  const inTable = !!tableContext(st), inList = editor.isActive('listItem');
  const nodePos = el => { let at = null; st.doc.descendants((n, p) => { if (at == null && editor.view.nodeDOM(p) === el) at = p; }); return at; };
  if (mathEl) {
    const p = nodePos(mathEl), n = p != null ? st.doc.nodeAt(p) : null;
    sep('Képlet');
    add('Szerkesztés…', () => mathEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 'dupla kattintás');
    add('TeX-kód másolása', () => n && navigator.clipboard.writeText(n.attrs.tex).then(() => toast('TeX-kód a vágólapon')));
    add('Másolás képként', () => copyFormulaImage(mathEl), 'Wordbe, PowerPointba');
    add('Mentés képként (SVG)…', () => saveFormulaImage(mathEl, 'svg'), 'éles minden méretben');
    add('Mentés képként (PNG)…', () => saveFormulaImage(mathEl, 'png'));
    add(n && n.attrs.wrap ? 'Egy sorban maradjon' : 'Sortörés a sor végén', () => { if (p != null) editor.view.dispatch(editor.state.tr.setNodeMarkup(p, undefined, { ...n.attrs, wrap: !n.attrs.wrap })); });
    add('Képlet törlése', () => { if (p != null) editor.view.dispatch(editor.state.tr.delete(p, p + n.nodeSize)); });
  } else if (imgEl && imgEl._kv) {
    const k = imgEl._kv, w = k.node().attrs.wrap;
    sep('Kép');
    add('Körbefuttatás', () => k.setWrap('wl'), w === 'wl' || w === 'wr' ? '✓' : '');
    add('Szöveg fölött', () => k.setWrap('over'), w === 'over' ? '✓' : '');
    add('Szöveg mögött', () => k.setWrap('under'), w === 'under' ? '✓' : '');
    add('Külön sorban', () => k.setWrap('ctr'), w === 'ctr' ? '✓' : '');
    add('A szöveg sorában', () => k.setWrap('inl'), w === 'inl' ? '✓' : '');
    add('Megjegyzés hozzáadása', () => { const p = nodePos(imgEl); if (p != null) editor.commands.setNodeSelection(p); openCommentBox(); });
    add('Kép cseréje…', () => pickImage(1600, url => k.replace(url)));
    add('Kép törlése', () => k.remove());
  } else {
    const hasSel = !sel.empty;
    add('Kivágás', () => { editor.view.focus(); document.execCommand('cut'); }, 'Ctrl/⌘+X', hasSel);
    add('Másolás', () => { editor.view.focus(); document.execCommand('copy'); }, 'Ctrl/⌘+C', hasSel);
    add('Beillesztés', async () => {
      editor.view.focus();
      try {
        const items2 = await navigator.clipboard.read();
        for (const it of items2) if (it.types.includes('text/html')) { const h = await (await it.getType('text/html')).text(); if (hasMathType(h) && !/data-pm-slice/.test(h)) pasteMathType(editor.view, h, ''); else editor.view.pasteHTML(h); return; }
        for (const it of items2) {
          const imgType = it.types.find(tp => tp.startsWith('image/'));
          if (imgType) { const blob = await it.getType(imgType); await insertImageFile(new File([blob], 'paste.png', { type: imgType })); return; }
        }
        const tx = await navigator.clipboard.readText(); editor.view.pasteText(tx);
      } catch (err) { try { editor.view.pasteText(await navigator.clipboard.readText()); } catch (e2) { toast('A beillesztéshez használd a Ctrl/⌘+V-t.'); } }
    }, 'Ctrl/⌘+V');
    add('Beillesztés formázás nélkül', async () => { editor.view.focus(); try { editor.view.pasteText(await navigator.clipboard.readText()); } catch (err) { toast('A beillesztéshez használd a Ctrl/⌘+Shift+V-t.'); } });
    add('Mindent kijelöl', () => { editor.view.focus(); editor.commands.selectAll(); }, 'Ctrl/⌘+A');
    add('Nem törő szóköz', () => { AE().chain().focus().insertContent('\u00a0').run(); }, 'Ctrl/⌘+Shift+Szóköz');
    if (editor.isActive('link')) add('Hivatkozás megnyitása', () => openLink(editor.getAttributes('link').href));
    add(editor.isActive('link') ? 'Hivatkozás szerkesztése…' : 'Hivatkozás…', () => showPop('popLink', $('[data-pop="popMore"]')), 'Ctrl/⌘+K');
    sep();
    add('Megjegyzés hozzáadása', () => openCommentBox(), '', hasSel);
    add('Bekezdés beállításai…', () => showPop('popPara', $('[data-pop="popPara"]')));
    add('Formázás törlése', () => COMMANDS.clearFormat ? COMMANDS.clearFormat() : ch().unsetAllMarks().run());
    add('Formátummásoló', () => COMMANDS.painter());
    if (inList) {
      sep('Lista');
      add('Szint beljebb', () => changeListLevel(editor.view, 1), 'Tab');
      add('Szint kijjebb', () => changeListLevel(editor.view, -1), 'Shift+Tab');
      if (editor.isActive('orderedList')) {
        add('Számozás újrakezdése', () => applyListAttrs('orderedList', { start: 1 }));
        add('Kezdő szám…', () => showPop('popNum', $('[data-pop="popNum"]')));
      }
    }
    if (inTable) {
      const c = tableContext(st);
      sep('Táblázat');
      add('Sor beszúrása fölé', () => tableCmd('addRowBefore'));
      add('Sor beszúrása alá', () => tableCmd('addRowAfter'));
      add('Oszlop beszúrása balra', () => tableCmd('addColumnBefore'));
      add('Oszlop beszúrása jobbra', () => tableCmd('addColumnAfter'));
      add('Sor törlése', () => tableCmd('deleteRow'));
      add('Oszlop törlése', () => tableCmd('deleteColumn'));
      add('Cellák egyesítése / felosztása', () => tableCmd('mergeOrSplit'));
      add(c && c.table.attrs.pin ? 'Vissza a szövegbe' : 'Szabad elhelyezés', () => { toggleTablePin(); updateToolbar(); });
      add('Cella kitöltése…', () => showPop('popCell', $('[data-pop="popCell"]')));
      add('Táblázat törlése', () => tableCmd('deleteTable'));
    }
  }
  return items;
}
function openCommentBox() { if (panelView() !== 'cmt') panelVisible(true, 'cmt'); setTimeout(() => $('#cmtText').focus(), 50); }
let ctxActions = [];
document.addEventListener('contextmenu', e => {
  const t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
  if (t && t.closest('input, textarea, select')) return;                    // text boxes keep the system's copy / paste menu
  e.preventDefault();                                                       // never the web view's own (browser) menu
  const inHf = !!(hfEd && t && t.closest('.hf.editing'));
  if (!t || (!t.closest('#editorHost') && !inHf)) return;                   // panels, top bar: no menu
  if (!inHf && t.closest('.spell-err')) return;                             // misspelled word: the spelling popup
  let items;
  if (inHf) {
    const ed = hfEd, hasSel = !ed.state.selection.empty;
    items = [
      { label: 'Kivágás', fn: () => { ed.view.focus(); document.execCommand('cut'); }, hint: 'Ctrl/⌘+X', on: hasSel },
      { label: 'Másolás', fn: () => { ed.view.focus(); document.execCommand('copy'); }, hint: 'Ctrl/⌘+C', on: hasSel },
      { label: 'Beillesztés', fn: async () => { ed.view.focus(); try { ed.view.pasteText(await navigator.clipboard.readText()); } catch (err) { toast('A beillesztéshez használd a Ctrl/⌘+V-t.'); } }, hint: 'Ctrl/⌘+V', on: true },
      { label: 'Mindent kijelöl', fn: () => { ed.view.focus(); ed.commands.selectAll(); }, hint: 'Ctrl/⌘+A', on: true },
      { label: 'Nem törő szóköz', fn: () => ed.chain().focus().insertContent('\u00a0').run(), hint: 'Ctrl/⌘+Shift+Szóköz', on: true },
      { sep: true },
      { label: 'Formázás törlése', fn: () => COMMANDS.clearFormat(), hint: '', on: true }
    ];
  } else {
    // a right-click outside the selection moves the cursor there first
    const hit = editor.view.posAtCoords({ left: e.clientX, top: e.clientY }), sel = editor.state.selection;
    if (hit && !t.closest('.imgw,.math') && (sel.empty || hit.pos < sel.from || hit.pos > sel.to)) editor.commands.setTextSelection(hit.pos);
    items = ctxItems(e);
  }
  ctxActions = items;
  const m = $('#ctxMenu');
  m.innerHTML = items.map((it, i) => it.sep ? (it.title ? `<div class="psep"></div><div class="ctitle">${it.title}</div>` : '<div class="psep"></div>') : `<button class="pitem" role="menuitem" data-ci="${i}"${it.on ? '' : ' disabled'}><span class="cico">${svg(ctxIcon(it.label))}</span><span class="clbl">${it.label}</span><span class="phint">${it.hint || ''}</span></button>`).join('').replace(/^<div class="psep"><\/div>/, '');
  closePops();
  m.hidden = false;
  const W = m.offsetWidth, H = m.offsetHeight;
  m.style.left = Math.max(6, Math.min(e.clientX, innerWidth - W - 6)) + 'px';
  m.style.top = Math.max(6, Math.min(e.clientY, innerHeight - H - 6)) + 'px';
  openPop = m; openAnchor = null;
}, true);
$('#ctxMenu').addEventListener('mousedown', e => e.preventDefault());       // the selection stays
$('#ctxMenu').addEventListener('click', e => {
  const b = e.target.closest('[data-ci]'); if (!b) return;
  const it = ctxActions[+b.dataset.ci]; closePops();
  if (it && it.fn) it.fn();
});

/* format painter: applied when the mouse is released over a selection inside the editor */
let painterDown = false;
function cancelPainter() {
  if (!painter) return;
  painter = null; painterDown = false;
  document.body.classList.remove('painting');
  hideToast();
  updateToolbar();
}
function applyPainter() {
  const ed = editor, st = ed.state, { from, to, empty } = st.selection;
  if (!painter || hfEd || empty) return;
  const tr = st.tr;
  const FORMAT = ['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript', 'highlight', 'textStyle'];
  for (const n of FORMAT) { const t = st.schema.marks[n]; if (t) tr.removeMark(from, to, t); }
  for (const m of painter.marks) tr.addMark(from, to, m);
  st.doc.nodesBetween(from, to, (n, pos) => {
    if (n.type.name === 'paragraph' || n.type.name === 'heading') {
      const $pos = st.doc.resolve(pos);
      const isListFirstPara = $pos.parent.type.name === 'listItem' && $pos.index() === 0;
      if (painter.heading && n.type.name === 'paragraph' && !isListFirstPara) tr.setNodeMarkup(pos, st.schema.nodes.heading, { ...n.attrs, ...painter.para, level: painter.heading });
      else if (!painter.heading && n.type.name === 'heading') tr.setNodeMarkup(pos, st.schema.nodes.paragraph, { ...n.attrs, ...painter.para });
      else tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...painter.para, ...(n.type.name === 'heading' ? { level: painter.heading || n.attrs.level } : {}) });
      return false;
    }
  });
  ed.view.dispatch(tr);
  if (painter.list) {                          // the list format: the selected items get it (a new list if needed)
    const L = painter.list;
    if (!ed.isActive(L.type)) ed.chain().focus()[L.type === 'bulletList' ? 'toggleBulletList' : 'toggleOrderedList']().run();
    applyListAttrs(L.type, { ...L.attrs });
  }
  cancelPainter();
}
editor.view.dom.addEventListener('pointerdown', e => {
  if (painter && e.button === 0 && !hfEd) painterDown = true;
});
document.addEventListener('mouseup', e => {
  const wasDown = painterDown;
  painterDown = false;
  if (!painter || !wasDown || hfEd) return;
  const t = e.target && (e.target.nodeType === 1 ? e.target : e.target.parentElement);
  if (!t || !editor.view.dom.contains(t)) return;
  setTimeout(applyPainter, 0);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && painter) cancelPainter(); });

