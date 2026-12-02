async function makePdf() {
  const sel = editor.state.selection;
  hideSpell(editor.view); clearFind();          // red underlines and find highlights are not part of the document
  editor.commands.blur();
  editor.commands.setTextSelection(0 < editor.state.doc.content.size ? 1 : 0);
  await ready();
  try {
    return await buildPDF({ editorDom: editor.view.dom, pagesEl, stackEl: stack, scale, tpl, pages: pageCount, title: docTitle() });
  } finally {
    try { editor.view.dispatch(editor.state.tr.setSelection(sel.map(editor.state.doc, editor.state.tr.mapping))); } catch (e) { /* ignore */ }
    showSpell(editor.view);
  }
}
async function doSave(saveAs) {
  closePops();
  if (isMathEditorOpen()) applyMathEditor();
  const seq = editSeq;                  // changes made while the save dialog is open are not in this save
  try {
    const msg = await saveDocument(docData(), saveAs);
    if (msg === 'Mentve') { titleFromFile(); dirty = editSeq !== seq; saveSoon(); setStatus(); }
    else flash(msg);
  } catch (e) { alertBox('A mentés nem sikerült: ' + errText(e)); setStatus(); }
}
/** Formulas with a TeX error are left out of the PDF: say so first (Mégse: the first one is shown). */
async function brokenFormulasOk() {
  await mathSettled();
  const bad = $$('.math .merr', editor.view.dom);
  if (!bad.length) return true;
  const ok = await confirmBox(bad.length === 1 ? 'Egy képlet hibás (pirossal látszik) – kimarad a PDF-ből. Folytatod?' : `${bad.length} képlet hibás (pirossal látszanak) – kimaradnak a PDF-ből. Folytatod?`, 'Folytatás');
  if (!ok) {
    try {
      const pos = editor.view.posAtDOM(bad[0].closest('.math'), 0);
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos)).scrollIntoView()); editor.view.focus();
    } catch (e) { bad[0].scrollIntoView({ block: 'center' }); }
  }
  return ok;
}
async function doPdf() {
  closePops();
  if (!await brokenFormulasOk()) return;
  busy('PDF készítése…');
  try { await updateTOC(false); const blob = await makePdf(); busy(''); flash(await savePdfBlob(blob, docTitle())); }
  catch (e) { busy(''); flash('A PDF elkészítése nem sikerült: ' + errText(e)); }
}
async function doPrint() {
  closePops();
  if (!await brokenFormulasOk()) return;
  // the exact PDF opens in the system PDF viewer, which prints it at true paper size
  busy('Nyomtatás előkészítése…');
  try { await updateTOC(false); const blob = await makePdf(); busy(''); flash(await printPdfBlob(blob, docTitle())); }
  catch (e) { busy(''); flash('A nyomtatás nem sikerült: ' + errText(e)); }
}
function openedDocument(r) {
  if (!r) return false;
  const refuse = e => { alertBox(e instanceof DocumentError ? e.message : 'Ez a fájl nem Matekos Doksi dokumentum.'); return false; };
  if (r.error) return refuse(r.error);
  try { checkDocument(r.data); } catch (e) { return refuse(e); }        // before anything of the open document changes
  setCurrentPath(r.path && /\.mdoksi$/i.test(r.path) ? r.path : null);
  loadData(r.data);
  $('#docTitle').value = titleOfFile(r.name) || r.data.title || 'Névtelen dokumentum';   // the file's own name
  dirty = false; editedNow = false; sessionOpen = true; saveSoon(); setStatus();
  toast('Megnyitva: ' + r.name);
  showHome(false);
  return true;
}
async function doOpen() {
  closePops();
  if (dirty && editedNow && !await confirmBox('A nem mentett módosítások elvesznek. Megnyitsz egy másik dokumentumot?', 'Megnyitás')) return false;
  try {
    const r = await openDocumentFile(); if (!r) return false;
    if (!r.error && dirty && !editedNow && await shelveDraft(autoValue())) toast('Az előző, nem mentett dokumentum megmaradt – a kezdőképernyőn állítható vissza.');   // only once a file was really chosen
    return openedDocument(r);
  }
  catch (e) { toast('A fájl nem nyitható meg: ' + errText(e)); return false; }
}
async function openPath(p) {
  // a Matekos Doksi Sablon (.mdsab) opened from the system: a new document with that template
  if (/\.mdsab$/i.test(p)) {
    try {
      const { readTextFile } = await import('@tauri-apps/plugin-fs');
      const data = JSON.parse(await readTextFile(p));
      if (!data || data.app !== 'matekos-doksi-sablon' || !data.tpl) throw new Error('Ez nem Matekos Doksi Sablon.');
      if (!await newDocument()) return false;
      const name = p.split(/[\\/]/).pop().replace(/\.mdsab$/i, '');
      customTpl = { name, tpl: data.tpl, path: p }; tpl = normalizeTpl(JSON.parse(JSON.stringify(data.tpl))); tpl.preset = 'custom';
      fillPanel(); applyTpl(true); resetTplHistory(); markDirty(); saveSoon(); toast('Új dokumentum a sablonnal: ' + name);
      return true;
    } catch (e) { toast('A sablon nem nyitható meg: ' + errText(e)); return false; }
  }
  if (!await okToReplace('A nem mentett módosítások elvesznek. Megnyitod a másik dokumentumot?', 'Megnyitás')) return false;
  try { return openedDocument(await openPathFile(p)); }
  catch (e) { toast('A fájl nem nyitható meg: ' + errText(e)); showHome(true); return false; }
}
async function newDocument() {
  closePops();
  if (!await okToReplace('Új dokumentumot kezdesz. A mostani nem mentett módosításai elvesznek. Folytatod?', 'Új dokumentum')) return false;
  tpl = startTpl(); customTpl = null; docComments = []; docToc = null; $('#docTitle').value = 'Névtelen dokumentum'; setCurrentPath(null);
  editor.commands.setContent('<p></p>'); fillPanel(); applyTpl(true); resetTplHistory();
  dirty = false; editedNow = false; sessionOpen = true; setStatus(); saveSoon();
  showHome(false); editor.commands.focus();
  return true;
}
/** Word (.docx) import: a new, unsaved document; MathType and Word equations become TeX formulas. */
async function doImportDocx() {
  closePops();
  if (dirty && editedNow && !await confirmBox('A nem mentett módosítások elvesznek. Importálsz egy Word-dokumentumot?', 'Importálás')) return;
  let picked;
  try { picked = await pickDocx(); } catch (e) { toast('A fájl nem nyitható meg: ' + errText(e)); return; }
  if (!picked) return;
  if (dirty && !editedNow && await shelveDraft(autoValue())) toast('Az előző, nem mentett dokumentum megmaradt – a kezdőképernyőn állítható vissza.');
  busy('Word-dokumentum importálása…');
  try {
    const r = await importDocx(picked.buf);
    // the document gets the selected template (fonts, sizes, paragraph styles) – with the Word file's paper size
    // (always upright) and margins, so the lines and pages break as in Word
    setCurrentPath(null);
    $('#docTitle').value = picked.name.replace(/\.docx$/i, '');
    editor.commands.setContent(r.doc, { emitUpdate: false });
    if (r.page) {
      const clampM = v => Math.max(5, Math.min(60, Math.round(+v || 25)));
      tpl.page = r.page.page; tpl.pageW = r.page.pageW; tpl.pageH = r.page.pageH;
      if (r.page.margins) {
        const m = r.page.margins; tpl.margins = { top: clampM(m.top), bottom: clampM(m.bottom), left: clampM(m.left), right: clampM(m.right) };
        tpl.hfLeft = tpl.margins.left + (+tpl.gutter || 0); tpl.hfRight = tpl.margins.right;      // the header lines up with the text
      }
    }
    fillPanel(); applyTpl(true); resetTplHistory();
    dirty = true; editedNow = true; sessionOpen = true; setStatus(); saveSoon(); showHome(false);
    busy('');
    const rp = r.report, lines = [`${rp.paragraphs} bekezdés`];
    if (rp.mathtype) lines.push(`${rp.mathtype} MathType-képlet TeX-ként`);
    if (rp.omml) lines.push(`${rp.omml} Word-képlet TeX-ként`);
    if (rp.images) lines.push(`${rp.images} kép`);
    if (rp.tables) lines.push(`${rp.tables} táblázat`);
    if (rp.columns) lines.push(`${rp.columns} hasábos rész (keret nélküli táblázatként)`);
    let msg = 'Importálva: ' + lines.join(', ') + '.';
    if (rp.mathtypeFailed) msg += ` ${rp.mathtypeFailed} MathType-képletet nem sikerült beolvasni – a helyükön piros „⚠ MathType-képlet” jelzés áll.`;
    if (rp.imagesPlaced) msg += ` ${rp.imagesPlaced} kép kimaradt, mert az oldalon szabadon volt elhelyezve (nem egy bekezdéshez kötve), így a helye nem lenne ugyanaz.`;
    if (rp.imagesFormat) msg += ` ${rp.imagesFormat} kép kimaradt, mert a formátuma (pl. EMF/WMF) nem jeleníthető meg.`;
    if (rp.shapes) msg += ` ${rp.shapes} szövegdoboz, alakzat vagy diagram kimaradt (a Word nem tárol róluk képet).`;
    if (rp.objects) msg += ` ${rp.objects} egyéb objektum kimaradt.`;
    if (rp.symbolsUnknown) msg += ` ${rp.symbolsUnknown} ismeretlen szimbólum helyén „?” áll.`;
    if (rp.skipped.length) msg += ' Kimaradt: ' + rp.skipped.join(', ') + '.';
    await alertBox(msg + ' A dokumentum még nincs elmentve.');
  } catch (e) { busy(''); toast('Az importálás nem sikerült: ' + errText(e)); }
}
