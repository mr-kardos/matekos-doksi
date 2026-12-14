/* ------------------------------------------------------------------ */
/* Formula editor (Matekos Prezi) and live preview                     */
/* ------------------------------------------------------------------ */
/* The dialog stays open while the document can still be edited (it is not modal): the place it was opened for is
   followed through every change, so "Frissítés" / "Törlés" always reach that formula – or nothing, if it was deleted. */
let mathTrack = null;
function trackMathPlace(from, to) {
  if (mathTrack) editor.off('transaction', mathTrack.fn);
  const t = { from, to, gone: false };
  t.fn = ({ transaction: tr }) => {
    if (t.gone || !tr.docChanged) return;
    const a = tr.mapping.mapResult(t.from, 1), b = tr.mapping.mapResult(t.to, -1);
    if (t.to > t.from && (a.deletedAfter || b.deletedBefore) && t.node) t.gone = true;    // the formula itself was deleted
    t.from = a.pos; t.to = Math.max(a.pos, b.pos);
  };
  editor.on('transaction', t.fn);
  return (mathTrack = t);
}
function untrackMathPlace(t) { editor.off('transaction', t.fn); if (mathTrack === t) mathTrack = null; }
/** The formula the dialog was opened for, if it is still there. */
function trackedMath(t) {
  if (t.gone) return null;
  const n = editor.state.doc.nodeAt(t.from);
  return n && n.type.name === 'math' ? n : null;
}
function openMath(pos, node) {
  closePops(); showPreview(null);
  const sel = editor.state.selection;
  if (pos == null && sel instanceof NodeSelection && sel.node.type.name === 'math') { pos = sel.from; node = sel.node; }
  let tex = node ? node.attrs.tex : '';
  // a selection becomes a formula: formulas inside it keep their TeX
  if (!node && !sel.empty) tex = editor.state.doc.textBetween(sel.from, sel.to, ' ', n => n.type.name === 'math' ? n.attrs.tex : '');
  const place = node ? trackMathPlace(pos, pos + node.nodeSize) : trackMathPlace(sel.from, sel.to);
  place.node = !!node;
  const finish = () => { if (!editor.view.hasFocus()) editor.view.dom.focus({ preventScroll: true }); };
  // the preview shows the formula in the font it will really have there
  let look;
  try {
    if (node) look = lookOf(node, editor.view.nodeDOM(pos));
    else { const d = editor.view.domAtPos(sel.from), el = d.node.nodeType === 1 ? d.node : d.node.parentElement; look = lookAtDom(el, marksAt(editor.state).some(m => m.type.name === 'bold')); }
  } catch (e) { look = null; }
  openMathEditor({
    tex, editing: !!node, look, top: $('#app').getBoundingClientRect().bottom + 10, wrap: node ? !!node.attrs.wrap : true,
    onApply: (t, wrap) => {
      untrackMathPlace(place);
      if (t == null) return finish();
      if (node) {
        const n = trackedMath(place);
        if (n) {
          const tr = editor.state.tr;
          if (!t) tr.delete(place.from, place.from + n.nodeSize); else tr.setNodeMarkup(place.from, undefined, { ...n.attrs, tex: t, wrap: !!wrap }, n.marks);
          editor.view.dispatch(tr);
        } else toast('A képlet időközben törlődött – a módosítás nem került be.');
        return finish();
      }
      if (t) {
        // where the dialog was opened (the selection then), even if the cursor has moved since
        const st = editor.state, from = Math.min(place.from, st.doc.content.size), to = Math.min(place.to, st.doc.content.size);
        const same = st.selection.from === from && st.selection.to === to;
        let tr = st.tr;
        if (!same) { try { tr.setSelection(TextSelection.create(st.doc, from, to)); } catch (e) { /* keep the current selection */ } }
        const marks = same ? marksAt(st) : tr.selection.$from.marks();
        tr.replaceSelectionWith(st.schema.nodes.math.create({ tex: t, display: false, wrap: !!wrap }, null, marks), false);
        editor.view.dispatch(tr.scrollIntoView()); editor.view.focus();
      }
      else finish();
    },
    onDelete: () => {
      untrackMathPlace(place);
      const n = node && trackedMath(place);
      if (n) editor.view.dispatch(editor.state.tr.delete(place.from, place.from + n.nodeSize));
      finish();
    }
  });
}

function flushFormulaEditorIfOpen() {
  if (isMathEditorOpen()) applyMathEditor();
}
function closeFormulaEditorIfOpen() {
  if (isMathEditorOpen()) {
    const btn = $('#mdCancel') || $('#mdX');
    if (btn) btn.click();
  }
  if (mathTrack) untrackMathPlace(mathTrack);
  showPreview(null);
}

const mprev = $('#mprev');
function showPreview(p) {
  if (!p) { mprev.hidden = true; return; }
  let box = mprev.querySelector('.mp-m');
  if (!box) {
    mprev.innerHTML = '<div class="mp-m"></div><div class="mp-hint">Írj $ jelet a képlet lezárásához</div>';
    box = mprev.firstChild;
  }
  mprev.hidden = false;
  const place = () => {
    mprev.style.left = Math.max(8, Math.min(p.coords.left - 12, innerWidth - mprev.offsetWidth - 8)) + 'px';
    let top = p.coords.bottom + 8;
    if (top + mprev.offsetHeight > innerHeight - 8) top = p.coords.top - mprev.offsetHeight - 8;
    mprev.style.top = top + 'px';
  };
  let look = null;
  try {
    const sel = editor.state.selection, d = editor.view.domAtPos(sel.from);
    const el = d.node.nodeType === 1 ? d.node : d.node.parentElement;
    look = lookAtDom(el, marksAt(editor.state).some(m => m.type.name === 'bold'));
  } catch (e) { look = null; }
  renderInto(box, p.tex, false, place, !!(look && look.bold), false, look && look.font);
  place();
}

