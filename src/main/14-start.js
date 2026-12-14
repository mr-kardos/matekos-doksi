/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
(async function init() {
  fontsReady = loadFonts();
  $('#homeVer').textContent = 'v' + APP_VERSION;
  $('.home-logo-img').src = APP_ICON;
  if (lsGet(LSK.panel) === '0') { mainEl.classList.add('noprops'); document.body.classList.add('noprops-on'); } else $('#bTpl').classList.add('primary');
  if (lsGet('matekosdoksi.pages') === '0') { mainEl.classList.add('nopages'); document.body.classList.add('nopages-on'); }
  // Surface spellcheck dictionary load failures instead of leaving the toggle silently lit
  onSpellError(() => {
    spellOn = false; updateToolbar();
    toast('A helyesírás-ellenőrző szótár nem tölthető be.');
  });
  // closing the window asks about unsaved work and flushes pending autosave – set up first, so it holds while starting
  if (isTauri()) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window'), win = getCurrentWindow();
      let closing = false;
      win.onCloseRequested(async ev => {
        ev.preventDefault();
        if (closing) return;
        closing = true;
        try {
          flushFormulaEditorIfOpen();
          safeFlushHF();
          if (!dirty) {
            // Flush any pending 900ms saveSoon() debounce so stale dirty drafts are never left in IndexedDB
            await flushAutosave();
            await win.destroy();
            return;
          }
          const r = await quitBox();
          if (r === 'stay') { closing = false; return; }
          if (r === 'save') { await doSave(false); if (dirty) { closing = false; return; } }
          // quit without saving: the changes are really thrown away – next time the document comes back from its
          // file as it is on the disk (a document never saved starts afresh)
          clearTimeout(autoT); autoT = 0;
          const p = getCurrentPath();
          await autosave(p ? { reopen: p, title: docTitle(), dirty: false } : { title: docTitle(), dirty: false, discarded: true });
          await win.destroy();
        } catch (err) { closing = false; }
      });
    } catch (e) { /* not available */ }
    // Prune stale temporary print PDFs left behind in $TEMP
    cleanupOldPrintPdfs().catch(() => {});
  }
  const urlParams = new URLSearchParams(location.search);
  const startAction = urlParams.get('action');
  const startOpenPath = urlParams.get('open');
  let d = await loadAutosave(startAction === 'new' || !!startOpenPath);
  // the last session ended with "quit without saving": the document is opened again from its file
  if (d && d.reopen && !(d.doc || d.html)) {
    let r = null; try { r = await openPathFile(d.reopen); } catch (e) { r = null; }
    d = r && !r.error ? { ...r.data, path: r.path, dirty: false } : null;
  }
  if (!d && startAction !== 'new' && !startOpenPath) {    // earlier versions kept the autosave in localStorage
    try { d = JSON.parse(load(LS_DOC) || load(OLD_DOC) || 'null'); } catch (e) { d = null; }
    if (!load(LS_TPL) && load(OLD_TPL)) store(LS_TPL, load(OLD_TPL));
    if (!d) { try { const v1 = JSON.parse(load('kiadvany.doc.v1') || 'null'); if (v1 && v1.html) d = v1; } catch (e) { /* none */ } }
  }
  if (d && (d.doc || d.html)) {
    try { checkDocument(d); } catch (e) {                // unreadable: kept aside (home screen), the sample opens instead
      await shelveDraft(d); d = null;
    }
  }
  if (startAction === 'new') {
    tpl = startTpl(); $('#docTitle').value = 'Névtelen dokumentum'; editor.commands.setContent('<p></p>', { emitUpdate: false }); fillPanel(); applyTpl(true); resetTplHistory();
    dirty = false; editedNow = false; sessionOpen = true;
  } else if (startOpenPath) {
    tpl = startTpl(); $('#docTitle').value = 'Névtelen dokumentum'; editor.commands.setContent('<p></p>', { emitUpdate: false }); fillPanel(); applyTpl(true); resetTplHistory();
    dirty = false; editedNow = false; sessionOpen = false;
  } else if (d && (d.doc || d.html)) {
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
  fontsReady.then(() => relayout(0));
  document.fonts && document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { invalidateListGaps(); relayout(30); if (tpl.hyphenate) { hyDone = new WeakMap(); hyphenSoon(400); } });
  mathReady.then(() => { relayout(100); if (tpl.hyphenate) { hyDone = new WeakMap(); hyphenSoon(600); } });
  // the app starts on the home screen – unless opened with ?action=new, ?open=<path>, or by double-clicking a document
  if (startAction === 'new') {
    showHome(false);
    setTimeout(() => editor.commands.focus('start'), 0);
  } else if (startOpenPath) {
    const ok = await openPath(startOpenPath);
    if (!ok) showHome(true);
  } else {
    showHome(true);
  }
  if (isTauri()) {
    let openQueue = Promise.resolve();
    const enqueueOpenPath = p => {
      if (typeof p !== 'string' || !p.trim()) return openQueue;
      openQueue = openQueue.then(() => openPath(p)).catch(() => {});
      return openQueue;
    };
    try {
      const first = await watchOpenedFiles(enqueueOpenPath);
      if (Array.isArray(first)) {
        for (const p of first) await enqueueOpenPath(p);
      } else if (first) {
        await enqueueOpenPath(first);
      }
    } catch (e) { /* not available */ }
  }
})();

// Hooks for automated layout/print tests
window.mdoksi = { runUpdateCheck, editor, openText: (text, name = 'teszt.mdoksi') => openedDocument({ data: parseDocumentFile(text), name }), showHome, editHF, closeHF, importDocx, importMarkdown, exportMarkdown, makePdf, get tpl() { return tpl; }, set tpl(t) { tpl = normalizeTpl(t); applyTpl(true); }, get pages() { return pageCount; }, ready, setZoom: z => { zoomMode = z; applyZoom(); }, setZoomAt: setZoom, renderThumbs };
