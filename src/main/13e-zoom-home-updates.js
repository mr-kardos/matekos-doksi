/* Zoom at the pointer. Windows (WebView2) reports a touchpad pinch as a wheel event with Ctrl; the Mac as gesture events. */
let zoomRun = null;                  // exact (not rounded) zoom while a wheel / pinch sequence lasts
function zoomBy(factor, at) {
  const pct = Math.round(scale * 100);
  if (!zoomRun || zoomRun.shown !== pct) zoomRun = { v: pct };
  zoomRun.v = Math.max(25, Math.min(400, zoomRun.v * factor));
  setZoom(zoomRun.v, at); zoomRun.shown = Math.round(scale * 100);
}
const zoomable = e => {
  if (!$('#home').hidden) return false;
  const r = ws.getBoundingClientRect(), x = e.clientX, y = e.clientY;
  if (typeof x === 'number' && typeof y === 'number' && (x || y)) return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  return e.target instanceof Node && (ws.contains(e.target) || e.target === document || e.target === document.body || e.target === document.documentElement);
};
window.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey) || !zoomable(e)) return;
  e.preventDefault(); e.stopPropagation();
  let d = e.deltaY || e.deltaX; if (e.deltaMode === 1) d *= 33; else if (e.deltaMode === 2) d *= 300;
  if (!d) return;
  zoomBy(Math.abs(d) >= 50 ? (d < 0 ? 1.1 : 1 / 1.1) : Math.exp(-d * 0.01), { x: e.clientX, y: e.clientY });   // a wheel notch: 10%; a touchpad: smooth
}, { passive: false, capture: true });
let pinch = null;
const touchPts = new Map(); let touch0 = null;
ws.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touchPts.size === 2) { const [a, b] = [...touchPts.values()]; touch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), z: Math.round(scale * 100) }; } });
ws.addEventListener('pointermove', e => {
  if (!touchPts.has(e.pointerId)) return;
  touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touchPts.size !== 2 || !touch0 || !touch0.d) return;
  const [a, b] = [...touchPts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
  setZoom(touch0.z * d / touch0.d, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
});
for (const ev of ['pointerup', 'pointercancel']) ws.addEventListener(ev, e => { touchPts.delete(e.pointerId); if (touchPts.size < 2) touch0 = null; });
for (const t of [window, document]) t.addEventListener('gesturestart', e => { if (!zoomable(e)) return; e.preventDefault(); if (pinch == null) pinch = Math.round(scale * 100); }, { passive: false, capture: true });
for (const t of [window, document]) t.addEventListener('gesturechange', e => { if (pinch == null) return; e.preventDefault(); e.stopPropagation(); setZoom(pinch * (e.scale || 1), { x: e.clientX, y: e.clientY }); }, { passive: false, capture: true });
for (const t of [window, document]) t.addEventListener('gestureend', e => { if (pinch != null) e.preventDefault(); pinch = null; }, { passive: false, capture: true });

function zoomButton() {
  const fit = zoomMode === 'auto';
  $('#bZoom').classList.toggle('fit', fit);
  $('#zoomLabel').textContent = fit ? '' : zoomMode + '%';
  $('#bZoom').title = fit ? 'Nagyítás: illesztés az ablakhoz' : 'Nagyítás: ' + zoomMode + '%';
}
zoomButton();

/* home screen (as in Matekos Prezi) */
let resumeLabel = '';
function showHome(show) {
  $('#home').hidden = !show;
  if (show) {
    const f = currentFileName();
    $('#homeResumeBox').hidden = !(sessionOpen || f || resumeLabel || dirty);
    $('#homeResume b').textContent = f ? titleOfFile(f) : docTitle();
    $('#homeResume span').textContent = dirty ? (f ? 'nem mentett módosításokkal' : 'még nincs fájlba mentve') : sessionOpen ? 'megnyitva' : resumeLabel;
    $('#homeResumeBox').classList.toggle('unsaved', !!dirty);
    renderHomeLists();
    // Refresh recoverable drafts from IndexedDB so drafts from other windows that closed/crashed appear right away
    import('./files.js').then(m => typeof m.refreshDrafts === 'function' && m.refreshDrafts()).then(() => { if (!$('#home').hidden) renderHomeLists(); }).catch(() => {});
  } else {
    relayout(0); thumbsSoon(true);
    if (tpl.hyphenate) hyphenSoon(100);
  }
}
const homeDate = t => t ? new Date(t).toLocaleString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
/** Home screen lists: recoverable unsaved documents and recently used files. */
function renderHomeLists() {
  const dr = recoverableDrafts(), box = $('#homeDrafts');
  box.hidden = !dr.length;
  box.innerHTML = dr.length ? '<h2>Nem mentett munka visszaállítása</h2>' + dr.map(d => `<div class="hrow"><button class="hitem" data-draft="${esc(d.id)}" title="Megnyitás ebben az ablakban"><b>${esc(d.title)}</b><span>${esc(homeDate(d.at))}</span></button><button class="hx" data-dropdraft="${esc(d.id)}" title="Elvetés">${svg('xmark')}</button></div>`).join('') : '';
  const here = getCurrentPath(), rc = isTauri() ? recentFiles().filter(r => r.path !== here).slice(0, 6) : [], rb = $('#homeRecent');
  rb.hidden = !rc.length;
  rb.innerHTML = rc.length ? '<h2>Legutóbbi dokumentumok</h2>' + rc.map(r => { const n = r.path.split(/[\\/]/).pop(); return `<div class="hrow"><button class="hitem" data-recent="${esc(r.path)}" title="${esc(r.path)}"><b>${esc(titleOfFile(n))}</b><span>${esc(homeDate(r.at))}</span></button><button class="hx" data-droprecent="${esc(r.path)}" title="Eltávolítás a listából">${svg('xmark')}</button></div>`; }).join('') : '';
}
/** Home screen: a recently used document. */
async function openRecent(path) {
  if (dirty && editedNow && !await confirmBox('A nem mentett módosítások elvesznek. Megnyitsz egy másik dokumentumot?', 'Megnyitás')) return;
  let r = null;
  try { r = await openPathFile(path); }
  catch (e) {
    const name = path.split(/[\\/]/).pop(), st = await fileState(path);
    if (st === false) { forgetRecent(path); renderHomeLists(); toast(`A(z) „${name}” fájl már nincs a korábbi helyén.`); return; }
    if (st === null) {
      // the app may not reach it any more (e.g. a file from before an update): pointing at it once gives access again
      const p = await reopenWithDialog(path); if (!p) return;
      try { r = await openPathFile(p); } catch (e2) { toast('A fájl nem nyitható meg: ' + errText(e2)); return; }
    } else { toast(`A(z) „${name}” most nem nyitható meg (${errText(e)}). Próbáld újra később.`); return; }     // e.g. a network drive away for a moment
  }
  if (!r || r.error) { openedDocument(r); return; }
  try { checkDocument(r.data); } catch (e) { openedDocument({ error: e }); return; }
  if (dirty && !editedNow && await shelveDraft(autoValue())) toast('Az előző, nem mentett dokumentum megmaradt – a kezdőképernyőn állítható vissza.');
  openedDocument(r);
}
/** Home screen: continue an unsaved document of a window that is no longer running. */
async function openDraft(id) {
  const filesMod = await import('./files.js');
  const usePeek = typeof filesMod.peekDraft === 'function' && typeof filesMod.deleteDraft === 'function';
  let v = null;
  if (usePeek) {
    v = await filesMod.peekDraft(id);
    if (!v || !(v.doc || v.html)) { renderHomeLists(); toast('Ez a dokumentum már nem állítható vissza (lehet, hogy egy másik ablakban van nyitva).'); return; }
    try { checkDocument(v); } catch (e) { renderHomeLists(); toast('A dokumentum nem állítható vissza: ' + errText(e)); return; }
    if (!await okToReplace('A mostani dokumentum nem mentett módosításai elvesznek. Visszaállítod a másikat?', 'Visszaállítás')) return;
  } else {
    if (!await okToReplace('A mostani dokumentum nem mentett módosításai elvesznek. Visszaállítod a másikat?', 'Visszaállítás')) return;
    v = await takeDraft(id);
    if (!v || !(v.doc || v.html)) { renderHomeLists(); toast('Ez a dokumentum már nem állítható vissza (lehet, hogy egy másik ablakban van nyitva).'); return; }
  }
  const prevPath = getCurrentPath();
  try {
    let nextPath = v.path && /\.mdoksi$/i.test(v.path) ? v.path : null;
    if (nextPath && await fileState(nextPath) === false) nextPath = null;
    loadData(v);
    setCurrentPath(nextPath);
    if (usePeek) await filesMod.deleteDraft(id);
    if (getCurrentPath()) titleFromFile();
    dirty = true; editedNow = false; sessionOpen = true; setStatus(); saveSoon(); showHome(false);
    toast(getCurrentPath() ? 'Visszaállítva – a módosítások még nincsenek a fájlba mentve.' : 'Visszaállítva – még nincs fájlba mentve.');
  } catch (e) {
    setCurrentPath(prevPath);
    renderHomeLists();
    toast('A dokumentum nem állítható vissza: ' + errText(e));
  }
}
$('#home').addEventListener('click', async e => {
  const b = e.target.closest('[data-draft], [data-dropdraft], [data-recent], [data-droprecent]'); if (!b) return;
  if (b.dataset.draft) return openDraft(b.dataset.draft);
  if (b.dataset.recent) return openRecent(b.dataset.recent);
  if (b.dataset.droprecent) { forgetRecent(b.dataset.droprecent); renderHomeLists(); return; }
  if (await confirmBox('Biztosan elveted ezt a nem mentett dokumentumot? Később már nem állítható vissza.', 'Elvetés')) { await dropDraft(b.dataset.dropdraft); renderHomeLists(); }
});
/* "a new version is out": checked once at start-up (see src/updates.js and update.json) */
async function runUpdateCheck(url) {
  const u = await checkForUpdate(url); if (!u) return false;
  $('#updVer').textContent = u.version + ` (most: ${APP_VERSION})`;
  $('#updMsg').innerHTML = esc(u.message || '').replace(/\n/g, '<br>');
  $('#updBox').hidden = false;
  $('#updLater').onclick = () => { $('#updBox').hidden = true; };
  // the notice may only lead to this project's own pages (a changed update.json must not send anyone elsewhere)
  $('#updGo').onclick = () => { $('#updBox').hidden = true; openLink(/^https:\/\/github\.com\/mr-kardos\/matekos-doksi(\/|$)/.test(u.url || '') ? u.url : 'https://github.com/mr-kardos/matekos-doksi/releases'); };
  return true;
}
setTimeout(() => runUpdateCheck(), 2500);
$('#homeNew').addEventListener('click', newDocument);
$('#homeOpen').addEventListener('click', doOpen);
$('#homeDocx')?.addEventListener('click', doImportDocx);
$('#homeResume').addEventListener('click', () => { sessionOpen = true; showHome(false); });

document.addEventListener('keydown', e => {
  if (!$('#updBox').hidden) {
    if (e.key === 'Escape') { e.preventDefault(); $('#updBox').hidden = true; }
    return;
  }
  if (!$('#cfm').hidden || !$('#helpBox').hidden) return;
  if (e.key === 'F1') { e.preventDefault(); showShortcuts(); return; }
  const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
  if (!mod) return;
  const k = e.key.toLowerCase(), inDoc = $('#home').hidden;          // the home screen: no command for the hidden document
  if ((k === 'z' || k === 'y') && inDoc && !hfEd && !(e.target.closest && e.target.closest('.ProseMirror, .pop, #mathDlg, #cmtView, #docTitle'))) { e.preventDefault(); if (k === 'y' || e.shiftKey) unifiedRedo(); else unifiedUndo(); return; }
  // zoom: by the character (+ = -) or by the key's place (the keys right of 0, the number pad) – so it also works
  // on a Hungarian keyboard, where + and = need Shift
  const zIn = k === '+' || k === '=' || e.code === 'NumpadAdd' || e.code === 'Equal', zOut = k === '-' || e.code === 'NumpadSubtract' || e.code === 'Minus', z0 = k === '0' || e.code === 'Numpad0';
  if ((zIn || zOut || z0) && inDoc) { e.preventDefault(); const pct = Math.round(scale * 100); setZoom(z0 ? 'auto' : zOut ? pct / 1.25 : pct * 1.25); return; }
  // Help shortcut: Ctrl+/ (Shift+6 on HU QWERTZ), Ctrl+? (Shift+7 / Shift+,), or physical Slash when not '-'
  if (k === '/' || k === '?' || (e.shiftKey && e.code === 'Digit7') || (e.code === 'Slash' && !e.shiftKey && k !== '-')) { e.preventDefault(); showShortcuts(); return; }
  if (k === 'k' && inDoc && !hfEd) { e.preventDefault(); showPop('popLink', $('[data-pop="popMore"]')); return; }
  if (k === 'n' && !e.shiftKey) { e.preventDefault(); newDocument(); return; }
  if (k === 'o') { e.preventDefault(); doOpen(); return; }
  if (!inDoc) { if (k === 's' || k === 'f' || k === 'p') e.preventDefault(); return; }
  if (k === 's') { e.preventDefault(); doSave(e.shiftKey); }
  else if (k === 'f') { e.preventDefault(); showPop('popFind', $('[data-pop="popFind"]')); }
  else if (k === 'p') { e.preventDefault(); doPrint(); }
});
addEventListener('resize', () => { applyZoom(); closePops(); thumbsSoon(); });
ws.addEventListener('scroll', () => { if (openPop && openPop.id === 'popFind') return; closePops(); }, { passive: true });   // find stays open while it scrolls to the matches
function quitBox() {
  return dialogBox('A dokumentumban nem mentett módosítások vannak. Kilépsz mentés nélkül?', [
    { label: 'Mégse', value: 'stay' }, { label: 'Mentés és kilépés', value: 'save', cls: 'primary' }, { label: 'Kilépés mentés nélkül', value: 'quit', cls: 'danger' }
  ], 'save', 'stay');
}

