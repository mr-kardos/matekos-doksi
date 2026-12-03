/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
(async function init() {
  $('#homeVer').textContent = 'v' + APP_VERSION;
  $('.home-logo-img').src = APP_ICON;
  if (lsGet(LSK.panel) === '0') { mainEl.classList.add('noprops'); document.body.classList.add('noprops-on'); } else $('#bTpl').classList.add('primary');
  if (lsGet('matekosdoksi.pages') === '0') { mainEl.classList.add('nopages'); document.body.classList.add('nopages-on'); }
  // closing the window asks about unsaved work – set up first, so it also holds while the rest is still starting
  if (isTauri()) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window'), win = getCurrentWindow();
      win.onCloseRequested(async ev => {
        if (!dirty) return;
        ev.preventDefault();
        const r = await quitBox();
        if (r === 'stay') return;
        if (r === 'save') { await doSave(false); if (dirty) return; }
        // quit without saving: the changes are really thrown away – next time the document comes back from its
        // file as it is on the disk (a document never saved starts afresh)
        clearTimeout(autoT);
        const p = getCurrentPath();
        await autosave(p ? { reopen: p, title: docTitle(), dirty: false } : { title: docTitle(), dirty: false, discarded: true });
        await win.destroy();
      });
    } catch (e) { /* not available */ }
  }
  let d = await loadAutosave();
  // the last session ended with "quit without saving": the document is opened again from its file
  if (d && d.reopen && !(d.doc || d.html)) {
    let r = null; try { r = await openPathFile(d.reopen); } catch (e) { r = null; }
    d = r && !r.error ? { ...r.data, path: r.path, dirty: false } : null;
  }
  if (!d) {    // earlier versions kept the autosave in localStorage
    try { d = JSON.parse(load(LS_DOC) || load(OLD_DOC) || 'null'); } catch (e) { d = null; }
    if (!load(LS_TPL) && load(OLD_TPL)) store(LS_TPL, load(OLD_TPL));
    if (!d) { try { const v1 = JSON.parse(load('kiadvany.doc.v1') || 'null'); if (v1 && v1.html) d = v1; } catch (e) { /* none */ } }
  }
  if (d && (d.doc || d.html)) {
    try { checkDocument(d); } catch (e) {                // unreadable: kept aside (home screen), the sample opens instead
      await shelveDraft(d); d = null;
    }
  }
  if (d && (d.doc || d.html)) {
    loadData(d);
    if (d.path) {
      setCurrentPath(d.path);
      // renamed or moved outside the app since the last session: the old place is no longer used
      if (!await currentFileExists()) { toast(`A(z) „${d.path.split(/[\\/]/).pop()}” fájl már nincs a korábbi helyén – mentéskor új helyet kérdez.`); setCurrentPath(null); }
      else titleFromFile();
    }
    dirty = !!d.dirty;
    resumeLabel = 'legutóbb megnyitva';
  } else {
    tpl = startTpl(); $('#docTitle').value = 'Trigonometria'; editor.commands.setContent(SAMPLE_HTML, { emitUpdate: false }); fillPanel(); applyTpl(true); resetTplHistory();
    resumeLabel = 'mintadokumentum';
  }
  setStatus();
  loadFonts().then(() => relayout(0));
  document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { invalidateListGaps(); relayout(30); if (tpl.hyphenate) { hyDone = new WeakMap(); hyphenSoon(400); } });
  mathReady.then(() => { relayout(100); if (tpl.hyphenate) { hyDone = new WeakMap(); hyphenSoon(600); } });
  // the app starts on the home screen – unless it was opened by double-clicking a document
  showHome(true);
  if (isTauri()) {
    try { const p = await watchOpenedFiles(openPath); if (p) await openPath(p); }
    catch (e) { /* not available */ }
  }
})();

// Hooks for automated layout/print tests
window.mdoksi = { runUpdateCheck, editor, openText: (text, name = 'teszt.mdoksi') => openedDocument({ data: parseDocumentFile(text), name }), editHF, closeHF, importDocx, importMarkdown, exportMarkdown, makePdf, get tpl() { return tpl; }, set tpl(t) { tpl = normalizeTpl(t); applyTpl(true); }, get pages() { return pageCount; }, ready, setZoom: z => { zoomMode = z; applyZoom(); }, setZoomAt: setZoom, renderThumbs };
