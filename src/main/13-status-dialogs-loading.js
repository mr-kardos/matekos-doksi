/* ------------------------------------------------------------------ */
/* Documents (Matekos Prezi behaviour): own file, Save as, renaming,   */
/* status, autosave, home screen, confirmations                        */
/* ------------------------------------------------------------------ */
let dirty = false, sessionOpen = false, autoT = 0;
let editedNow = false;               // was the document changed in this session? (a draft that only came back is not)
let autoFailed = false;               // the last automatic save did not succeed: shown until one does
function setStatus(t) {
  const f = currentFileName(), st = $('#status');
  if (!t && autoFailed) {
    st.className = 'status warn'; st.textContent = 'Az automatikus mentés nem sikerült';
    st.title = 'A munkád most nincs biztonsági mentésben. Mentsd el a dokumentumot (Ctrl/⌘+S), vagy szabadíts fel helyet a lemezen.';
    return;
  }
  st.className = 'status ' + (t ? 'msg' : dirty || !f ? 'unsaved' : 'saved');
  st.textContent = t || (dirty ? 'Nem mentett' : f ? 'Mentve' : 'Még nincs mentve');
  st.title = f ? 'A dokumentum fájlja: ' + f : 'A dokumentum még nincs fájlba mentve';
}
function flash(t) { setStatus(t); toast(t); clearTimeout(flash._t); flash._t = setTimeout(() => setStatus(), 2600); }
let editSeq = 0;                      // counts the changes (a save knows whether something changed while it ran)
function markDirty() { editedNow = true; editSeq++; if (!dirty) { dirty = true; setStatus(); } }
/** May this window's document be replaced by another one? Unsaved work made in this session asks first; a draft that
 *  only came back from the last session (and was not touched) is put aside as a recoverable draft instead. */
async function okToReplace(msg, yes) {
  if (!dirty) return true;
  if (editedNow) return confirmBox(msg, yes);
  if (await shelveDraft(autoValue())) { toast('Az előző, nem mentett dokumentum megmaradt – a kezdőképernyőn állítható vissza.'); return true; }
  return confirmBox(msg, yes);
}
/* a message at the bottom: long enough on screen to be read (longer messages stay longer); a click closes it */
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('on'), Math.min(10000, Math.max(3200, String(t).length * 65)));
}
$('#toast').addEventListener('click', () => { const el = $('#toast'); clearTimeout(el._t); el.classList.remove('on'); });
/* the error messages of the system, the file plugin or the ZIP library (often English) -> short Hungarian ones */
const ERR_HU = [
  [/forbidden path|not allowed on the scope|permission denied|access is denied|os error 5\b|EACCES|EPERM/i, 'a programnak nincs hozzáférése ehhez a fájlhoz vagy mappához'],
  [/no such file|cannot find the (file|path)|os error [23]\b|ENOENT|not found/i, 'a fájl nem található (lehet, hogy áthelyezték vagy törölték)'],
  [/disk (is )?full|no space|os error (39|112)\b|ENOSPC|quota/i, 'megtelt a lemez'],
  [/being used by another process|os error 32\b|EBUSY|locked/i, 'a fájlt egy másik program használja (zárd be ott)'],
  [/read-only|os error 19\b|EROFS/i, 'a hely csak olvasható'],
  [/end of data|corrupted zip|can't find end of central directory|is this a zip file|invalid signature/i, 'a fájl sérült, vagy nem a várt formátumú'],
  [/unexpected token|json|unexpected end of/i, 'a fájl tartalma nem olvasható (sérült vagy más formátumú)'],
  [/network|failed to fetch|timed? ?out/i, 'hálózati hiba']
];
function errText(e) {
  const m = String(e && e.message || e || '').trim();
  if (!m) return 'ismeretlen hiba';
  if (!/[a-z]{3}/i.test(m) || /[áéíóöőúüű]/i.test(m)) return m;          // already Hungarian (our own messages)
  const hit = ERR_HU.find(([re]) => re.test(m));
  return hit ? hit[1] : m;
}
/* The app's own questions (one box, #cfm). Enter presses the button that has the focus (as everywhere in Windows
   and macOS) – it starts on the safe choice, so a quick Enter never throws work away; Esc is the safe choice too.
   Tab stays inside the box. A question asked while another one is open waits for it (they never share the box). */
let dialogChain = Promise.resolve();
function dialogBox(msg, buttons, focusValue, escValue) {
  const run = () => new Promise(res => {
    const box = $('#cfm'), row = box.querySelector('.cfm-btns'), keep = [...row.children];
    keep.forEach(b => { b.hidden = true; });
    const made = buttons.map(b => { const el = document.createElement('button'); el.className = 'btn' + (b.cls ? ' ' + b.cls : ''); el.textContent = b.label; el.onclick = () => done(b.value); row.appendChild(el); return el; });
    $('#cfmMsg').textContent = msg; box.hidden = false;
    const back = document.activeElement;
    (made[buttons.findIndex(b => b.value === focusValue)] || made[0]).focus();
    function done(v) {
      box.hidden = true; removeEventListener('keydown', key, true); made.forEach(b => b.remove()); keep.forEach(b => { b.hidden = false; });
      try { back && back.focus && back.focus({ preventScroll: true }); } catch (e) { /* gone */ }
      res(v);
    }
    function key(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(escValue); return; }
      if (e.key === 'Tab') {                                           // focus stays in the box
        e.preventDefault(); e.stopPropagation();
        const i = made.indexOf(document.activeElement), n = made.length;
        made[((i < 0 ? 0 : i) + (e.shiftKey ? n - 1 : 1)) % n].focus(); return;
      }
      if (e.key === 'Enter') {                                         // the focused button
        e.preventDefault(); e.stopPropagation();
        const f = made.indexOf(document.activeElement);
        done(f >= 0 ? buttons[f].value : focusValue); return;
      }
      // Block all other shortcuts and typing from reaching the editor or global keydown behind the modal
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    }
    addEventListener('keydown', key, true);
  });
  const p = dialogChain.then(run, run); dialogChain = p.catch(() => {});
  return p;
}
function confirmBox(msg, yes = 'Igen') {
  return dialogBox(msg, [{ label: 'Mégse', value: false }, { label: yes, value: true, cls: 'danger' }], false, false);
}
function alertBox(msg) { return dialogBox(msg, [{ label: 'Rendben', value: true, cls: 'primary' }], true, true); }
function safeDiscardHF() {
  if (typeof discardHF === 'function') { discardHF(); return; } // eslint-disable-line no-undef
  if (!hfOpen) return;
  for (const ed of hfEds) ed.destroy();
  hfEds.length = 0; hfOpen = null; hfEd = null;
  stack.classList.remove('hfmode');
}
function safeFlushHF() {
  if (typeof flushHF === 'function') { flushHF(); return; } // eslint-disable-line no-undef
  if (!hfOpen) return;
  const { kind, v } = hfOpen;
  for (const ed of hfEds) tpl[kind][v][ed._cell] = ed.getJSON();
  hfRenderCache();
}
const docTitle = () => $('#docTitle').value.trim() || 'Névtelen dokumentum';
function docData() {
  // Never serialize customTpl.path into saved .mdoksi documents (avoids leaking local OS paths when sharing worksheets)
  const safeCustomTpl = customTpl ? { name: customTpl.name, tpl: customTpl.tpl } : null;
  return { title: docTitle(), tpl, doc: editor.getJSON(), colors: docColors, ...(safeCustomTpl ? { customTpl: safeCustomTpl } : {}), ...(docComments.length ? { comments: docComments } : {}), ...(docToc ? { toc: docToc } : {}) };
}
const autoValue = () => ({ ...docData(), ...(customTpl && customTpl.path ? { customTplPath: customTpl.path } : {}), path: getCurrentPath(), dirty });
let lastSavePromise = Promise.resolve();
function saveSoon() { clearTimeout(autoT); autoT = setTimeout(saveLocal, 900); }
async function saveLocal() {
  autoT = 0;
  const p = autosave(autoValue());
  lastSavePromise = p;
  const ok = await p;
  if (ok) { if (autoFailed) { autoFailed = false; setStatus(); } return; }
  if (!autoFailed) toast('Az automatikus mentés nem sikerült – mentsd el a dokumentumot!');
  autoFailed = true; setStatus();
}
async function flushAutosave() {
  safeFlushHF();
  if (autoT) { clearTimeout(autoT); autoT = 0; await saveLocal(); }
  else { await lastSavePromise; }
}
/** The title box always shows the document's file name (after Save as, opening, renaming). */
function titleFromFile() { const f = currentFileName(); if (f) $('#docTitle').value = titleOfFile(f); }
let titleEnter = false;
async function renameFromTitle() {
  const t = docTitle(); $('#docTitle').value = t;
  const enter = titleEnter; titleEnter = false;
  applyLayout(pageCount); thumbsSoon();
  if (!currentFileName()) { if (t !== titleAtFocus) markDirty(); saveSoon(); if (enter) doSave(false); return; }
  try {
    const n = await renameCurrentFile(t);
    if (n) { $('#docTitle').value = titleOfFile(n); toast('Átnevezve: ' + n); }
    saveSoon(); setStatus();
  } catch (e) { toast('Az átnevezés nem sikerült: ' + errText(e)); titleFromFile(); applyLayout(pageCount); thumbsSoon(); }
}
$('#docTitle').addEventListener('change', renameFromTitle);
let titleAtFocus = '';
$('#docTitle').addEventListener('focus', e => { titleAtFocus = e.target.value; });
$('#docTitle').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const changed = e.target.value !== titleAtFocus;
  if (!currentFileName()) titleEnter = true;          // not saved yet: Enter saves it (asks for the folder)
  e.target.blur();                                      // a changed name fires "change" -> renameFromTitle
  if (!changed && titleEnter) { titleEnter = false; doSave(false); }
});
/* A document file is checked before anything of the open document is replaced: content this version does not know
   (a newer version's file, a damaged one) is refused instead of opening as an empty page that could then be saved
   over the real file. Colours and comment ids are kept only in their own simple form (they end up in the page). */
const COLOR_OK = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\)|[a-z]{3,20})$/i;
const cleanColors = l => (Array.isArray(l) ? l : []).filter(c => typeof c === 'string' && COLOR_OK.test(c.trim())).map(c => c.trim()).slice(0, 64);
const cleanComments = l => (Array.isArray(l) ? l : []).filter(c => c && typeof c === 'object' && typeof c.id === 'string' && /^[\w-]{1,64}$/.test(c.id))
  .map(c => ({ ...c, text: String(c.text ?? ''), by: c.by == null ? c.by : String(c.by), replies: Array.isArray(c.replies) ? c.replies.filter(r => r && typeof r === 'object').map(r => ({ ...r, text: String(r.text ?? ''), by: r.by == null ? r.by : String(r.by) })) : [] }));
function checkDocument(d) {
  if (!d || typeof d !== 'object') throw new DocumentError('A fájl nem tartalmaz dokumentumot.');
  if (d.doc) {
    try { editor.schema.nodeFromJSON(d.doc).check(); }
    catch (e) { throw new DocumentError('A dokumentum olyan részt tartalmaz, amit ez a programváltozat nem ismer (újabb változat készítette, vagy a fájl sérült). Frissítsd a programot.'); }
  } else if (typeof d.html !== 'string') throw new DocumentError('A fájl nem tartalmaz dokumentumot.');
}
function loadData(d) {
  checkDocument(d);                                   // throws – and then nothing has changed
  safeDiscardHF();                                    // never write previous document's open header/footer onto the new one
  activeCmt = null; cmtSel = null; keptSel = null; cmtEditing = null;
  import('./spell.js').then(m => m.resetIgnored && m.resetIgnored(editor.view)).catch(() => {});
  tpl = normalizeTpl(d.tpl || {});
  docColors = cleanColors(d.colors); refreshPickers();
  customTpl = d.customTpl && d.customTpl.tpl ? { name: d.customTpl.name, tpl: d.customTpl.tpl, ...(d.customTplPath ? { path: d.customTplPath } : {}) } : null;
  docComments = cleanComments(d.comments);
  docToc = d.toc && typeof d.toc === 'object' ? d.toc : (d.tpl && d.tpl.toc) || null;     // 1.2.0 kept it in the template
  $('#docTitle').value = d.title || 'Névtelen dokumentum';
  if (d.doc) editor.commands.setContent(d.doc, { emitUpdate: false });
  else if (typeof d.html === 'string') editor.commands.setContent(d.html, { emitUpdate: false });   // documents from the first prototype
  fillPanel(); applyTpl(true);
  resetTplHistory();
}
function busy(msg) { $('#busyMsg').textContent = msg || ''; $('#busy').hidden = !msg; }
/** Wait until every formula is drawn (a formula with a TeX error stays red: nothing to wait for). */
async function mathSettled() {
  await mathReady;
  for (let i = 0; i < 60 && $$('.math .mpending:not(.merr)', editor.view.dom).length; i++) await new Promise(r => setTimeout(r, 50));
}
async function ready() {
  await mathReady;
  await document.fonts.ready;
  // wait until every formula is drawn and layout is settled
  await mathSettled();
  editor.storage.pagination.relayoutNow();
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}
