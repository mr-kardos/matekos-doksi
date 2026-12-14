// Saving and opening (as in Matekos Prezi) with the desktop app's native dialogs.
export const isTauri = () => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;
const DESKTOP_ONLY = 'Ez a funkció csak az asztali (Windows / macOS) alkalmazásban érhető el.';
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
export const safeName = t => {
  let s = String(t || 'dokumentum').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').trim().slice(0, 120).replace(/[. ]+$/, '').trim();
  if (!s) return 'dokumentum';
  const dot = s.indexOf('.');
  const stem = (dot >= 0 ? s.slice(0, dot) : s).trim();
  if (WIN_RESERVED.test(stem)) s = dot >= 0 ? stem + '_' + s.slice(dot) : s + '_';
  return s;
};
const baseName = p => String(p).split(/[\\/]/).pop();
const DOC_EXT = /\.(mdoksi|kiadvany|html?|json)$/i;

let currentPath = null;      // desktop app: path of the document file
export const getCurrentPath = () => currentPath;
export const setCurrentPath = p => { currentPath = p || null; };
/** Name of the file the document is saved to (or null). */
export const currentFileName = () => currentPath ? baseName(currentPath) : null;
/** The document's title as shown in the title box: the file name without its extension. */
export const titleOfFile = name => String(name || '').replace(DOC_EXT, '');

/** Desktop: write a file so that a crash or a full disk in the middle of saving cannot ruin the previous version –
 *  the new content goes into a temporary file next to it, which then takes the place of the old file in one step. */
async function writeTextSafely(path, text) {
  // the desktop app's own command (src-tauri/src/lib.rs): temporary file, flushed to the disk, swapped in – and only
  // for a file the user chose; it never falls back to overwriting the file directly
  const { invoke } = await import('@tauri-apps/api/core');
  try { await invoke('save_text_file', { path, text }); }
  catch (e) { throw new Error(typeof e === 'string' ? e : (e && e.message) || String(e)); }
}

/* ---------- recently used documents (shown on the home screen) ---------- */
const RECENT = 'matekosdoksi.recent';
export function recentFiles() {
  try { const l = JSON.parse(localStorage.getItem(RECENT) || '[]'); return Array.isArray(l) ? l.filter(r => r && typeof r.path === 'string') : []; } catch (e) { return []; }
}
const setRecent = l => { try { localStorage.setItem(RECENT, JSON.stringify(l.slice(0, 8))); } catch (e) { /* ignore */ } };
export function noteRecent(path) { if (path) setRecent([{ path, at: Date.now() }, ...recentFiles().filter(r => r.path !== path)]); }
export function forgetRecent(path) { setRecent(recentFiles().filter(r => r.path !== path)); }

/** The version of the .mdoksi format this app writes (and the newest it can read). */
export const DOC_VERSION = 2;
export function documentJSON(data) { return JSON.stringify({ app: 'matekos-doksi', v: DOC_VERSION, ...data }); }
/** A file this app must not open: from a newer version, or not a Matekos Doksi document at all. */
export class DocumentError extends Error {}
/** Reads .mdoksi (JSON) – and .html files saved by earlier browser test versions. */
export function parseDocumentFile(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  const validate = d => {
    if (!d || typeof d !== 'object' || (d.app && d.app !== 'matekos-doksi')) throw new DocumentError('Ez a fájl nem Matekos Doksi dokumentum.');
    if (+d.v > DOC_VERSION) throw new DocumentError('Ezt a dokumentumot a Matekos Doksi egy újabb változata készítette. Frissítsd a programot, hogy megnyithasd.');
    return d;
  };
  if (/^\s*\{/.test(clean)) {
    let d;
    try { d = JSON.parse(clean); } catch (e) { throw new DocumentError('A fájl sérült (nem olvasható Matekos Doksi dokumentum).'); }
    return validate(d);
  }
  const d = new DOMParser().parseFromString(clean, 'text/html');
  const s = d.getElementById('mdoksi-data') || d.getElementById('kiadvany-data');
  if (!s) throw new Error('nem Matekos Doksi dokumentum');
  let parsed;
  try { parsed = JSON.parse(s.textContent); } catch (e) { throw new DocumentError('A fájl sérült (nem olvasható Matekos Doksi dokumentum).'); }
  return validate(parsed);
}

/** Save the editable document: its own file (asks only the first time), or a new file (saveAs). */
export async function saveDocument(data, saveAs) {
  if (!isTauri()) throw new Error(DESKTOP_ONLY);
  const json = documentJSON(data);
  const { save } = await import('@tauri-apps/plugin-dialog');
  let path = !saveAs && currentPath && /\.mdoksi$/i.test(currentPath) ? currentPath : null;
  const ask = async () => save({ defaultPath: path || safeName(data.title) + '.mdoksi', filters: [{ name: 'Matekos Doksi dokumentum', extensions: ['mdoksi'] }] });
  if (!path) {
    path = await ask();
    if (!path) return 'Mentés megszakítva';
  }
  try { await writeTextSafely(path, json); }
  catch (e) {
    // the document's own file, but the app may no longer write it (e.g. restored from autosave after an update):
    // the save dialog, already at that file, gives the access back with one click
    const noAccess = /nincs hozzáférése|forbidden path|not allowed on the scope/i.test(String(e && e.message || e));
    if (saveAs || path !== currentPath || (!noAccess && await fileState(path) !== null)) throw e;
    path = await ask();
    if (!path) return 'Mentés megszakítva';
    await writeTextSafely(path, json);
  }
  currentPath = path; noteRecent(path);
  return 'Mentve';
}

/** Rename the document's own file (title box). Returns the new file name, or null when not possible. */
export async function renameCurrentFile(newTitle) {
  if (!isTauri()) throw new Error(DESKTOP_ONLY);
  const name = safeName(newTitle) + '.mdoksi';
  if (currentPath) {
    if (baseName(currentPath) === name) return name;
    const { invoke } = await import('@tauri-apps/api/core');
    const target = currentPath.slice(0, currentPath.length - baseName(currentPath).length) + name;
    // (the desktop app checks that the new name stays in the same folder and is not taken)
    try { await invoke('rename_document', { from: currentPath, to: target }); }
    catch (e) { throw new Error(typeof e === 'string' ? e : (e && e.message) || String(e)); }
    forgetRecent(currentPath); currentPath = target; noteRecent(target); return name;
  }
  return null;
}
/** Does the document's file still exist where it was (it may have been renamed or moved outside the app)? */
export async function currentFileExists() {
  if (!currentPath) return true;
  const st = await fileState(currentPath); return st !== false;      // (no access: it is there; saving then asks for the place)
}

/** Pick a document path via the native dialog without reading it yet. Returns path string or null. */
export async function pickDocumentPath() {
  if (!isTauri()) throw new Error(DESKTOP_ONLY);
  const { open } = await import('@tauri-apps/plugin-dialog');
  const path = await open({ multiple: false, filters: [{ name: 'Matekos Doksi dokumentum', extensions: ['mdoksi', 'kiadvany', 'html', 'htm', 'json'] }] });
  return path || null;
}
/** Pick a document. Returns {data, path, name} or null (or {error}). */
export async function openDocumentFile() {
  const path = await pickDocumentPath();
  if (!path) return null;
  return openPathFile(path);
}
/** Desktop: read a document from a path (e.g. a double-clicked .mdoksi file or a Home screen recent item). */
export async function openPathFile(path) {
  if (!isTauri()) throw new Error(DESKTOP_ONLY);
  const { invoke } = await import('@tauri-apps/api/core');
  let text;
  try { text = await invoke('read_document_file', { path }); }
  catch (e) { throw new Error(typeof e === 'string' ? e : (e && e.message) || String(e)); }
  try { const data = parseDocumentFile(text); if (/\.mdoksi$/i.test(path)) noteRecent(path); return { data, path, name: baseName(path) }; }
  catch (e) { return { error: e }; }
}
/** Is the file still there? true / false, or null when the app may not look at it (no access granted any more). */
export async function fileState(path) {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke('document_file_exists', { path });
  } catch (e) {
    try { const { exists } = await import('@tauri-apps/plugin-fs'); return await exists(path); } catch (e2) { return null; }
  }
}
/** A file the app may no longer reach (e.g. from before an update): the user points at it again in the open
 *  dialog, which gives the app access to it again. Returns the chosen path or null. */
export async function reopenWithDialog(path) {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const p = await open({ multiple: false, defaultPath: path, filters: [{ name: 'Matekos Doksi dokumentum', extensions: ['mdoksi'] }] });
  return p || null;
}
/** Desktop: files the operating system asked us to open (double-click), plus later requests. */
export async function watchOpenedFiles(onFile) {
  const { invoke } = await import('@tauri-apps/api/core');
  const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  await getCurrentWebviewWindow().listen('open-files', async e => {
    const paths = Array.isArray(e.payload) ? e.payload.filter(Boolean) : (e.payload ? [e.payload] : []);
    if (!paths.length) return;
    await onFile(paths[0]);
    for (const extra of paths.slice(1)) {
      try { await openNewWindow({ path: extra }); } catch (err) { /* ignore */ }
    }
  });
  const first = await invoke('take_opened_files');
  const list = Array.isArray(first) ? first.filter(Boolean) : [];
  for (const extra of list.slice(1)) {
    try { await openNewWindow({ path: extra }); } catch (err) { /* ignore */ }
  }
  return list.length ? list[0] : null;
}

/** Save an exported file (text or bytes) to a place the user chooses. Returns the file name, or null if cancelled. */
export async function saveFileAs(data, defaultName, filterName, ext, mime = 'application/octet-stream') {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile, writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: defaultName, filters: [{ name: filterName, extensions: [ext] }] });
    if (!path) return null;
    if (typeof data === 'string') await writeTextFile(path, data); else await writeFile(path, data);
    return baseName(path);
  }
  const url = URL.createObjectURL(new Blob([data], { type: mime })), a = document.createElement('a');
  a.href = url; a.download = defaultName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  return defaultName;
}
/** PDF export. */
export async function savePdfBlob(blob, title) {
  if (!isTauri()) throw new Error(DESKTOP_ONLY);
  const { save } = await import('@tauri-apps/plugin-dialog');
  const { writeFile } = await import('@tauri-apps/plugin-fs');
  const path = await save({ defaultPath: safeName(title) + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (!path) return 'Mentés megszakítva';
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return 'PDF elmentve: ' + baseName(path);
}
/** Desktop printing: the exact PDF is opened in the system PDF viewer, which prints it at true size. */
export async function printPdfBlob(blob, title) {
  if (!isTauri()) throw new Error(DESKTOP_ONLY);
  const { tempDir, join } = await import('@tauri-apps/api/path');
  const { writeFile } = await import('@tauri-apps/plugin-fs');
  const { openPath } = await import('@tauri-apps/plugin-opener');
  const path = await join(await tempDir(), 'matekos-doksi-print-' + Date.now() + '-' + safeName(title) + '.pdf');
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  await openPath(path);
  return 'Megnyitva a PDF-nézőben – nyomtasd „Tényleges méret” (100%) beállítással';
}
/** Desktop: remove stale print PDFs left in the OS temp folder by previous sessions. */
export async function cleanupOldPrintPdfs(maxAgeMs = 3600000) {
  if (!isTauri()) return 0;
  try {
    const { tempDir, join } = await import('@tauri-apps/api/path');
    const { readDir, remove } = await import('@tauri-apps/plugin-fs');
    const dir = await tempDir(), now = Date.now();
    const entries = await readDir(dir);
    let removed = 0;
    for (const ent of entries) {
      const m = /^matekos-doksi-print-(\d+)-.+\.pdf$/i.exec(ent.name || '');
      if (!m || now - Number(m[1]) < maxAgeMs) continue;
      try { await remove(await join(dir, ent.name)); removed++; } catch (e) { /* locked by viewer */ }
    }
    return removed;
  } catch (e) { return 0; }
}
/** Desktop: open a second independent application window (optionally starting a blank document or opening a file path). */
export async function openNewWindow(opts = null) {
  if (!isTauri()) throw new Error('Új ablak megnyitása csak az asztali (Windows / macOS) alkalmazásban érhető el.');
  const { invoke } = await import('@tauri-apps/api/core');
  let query = '';
  if (opts && opts.path) query = '?open=' + encodeURIComponent(opts.path);
  else if (opts && opts.mode === 'new') query = '?action=new';
  await invoke('open_new_window', { query: query || null });
}

/* ---------- autosave: the last state survives a crash or a closed window ----------
   Every window has its own slot, so two open windows never overwrite each other's draft:
     'doc:<slot>'          the document, {title, tpl, doc, colors, comments, customTpl, path, dirty, at} – with every
                           picture (a data: URL anywhere in it) replaced by a short reference
     'media:<slot>:<id>'   one picture each – written once, not again with every change
   A slot belongs to a running window while that window holds its lock. At start-up the newest slot without an owner
   is continued (as before: the last state comes back); other ownerless slots with unsaved changes stay available
   as "recoverable drafts" (home screen), the rest is removed. */
const DB = 'matekos-doksi', STORE = 'autosave';
const SLOT_KEY = 'md.slot', ALIVE = 'matekosdoksi.alive.', LOCK = 'matekos-doksi-slot-', REF = 'mdoksi-media:', MEDIA_MIN = 2000;
let slot = null, wrote = new Set(), saveChain = Promise.resolve(), drafts = [], mediaIds = new Map(), mediaSeq = 0;
const newSlot = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function idb() {
  return new Promise((ok, err) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error);
  });
}
const req = r => new Promise((ok, err) => { r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error); });
const txDone = t => new Promise((ok, err) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => err(t.error); });
const mediaRange = id => IDBKeyRange.bound(`media:${id}:`, `media:${id}:\uffff`);
const hasLocks = () => typeof navigator !== 'undefined' && !!navigator.locks?.request && !!navigator.locks?.query;

/** A copy of `value` whose pictures (data: URLs) are replaced by references; `used` gets id -> data URL. */
function withoutMedia(value, used, ids) {
  const walk = v => {
    if (typeof v === 'string') {
      if (v.length < MEDIA_MIN || !v.startsWith('data:')) return v;
      let id = ids.get(v); if (!id) { id = newSlot() + (mediaSeq++).toString(36); ids.set(v, id); }
      used.set(id, v); return REF + id;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = walk(v[k]); return o; }
    return v;
  };
  return walk(value);
}
function withMedia(value, media) {
  const walk = v => {
    if (typeof v === 'string') return v.startsWith(REF) ? (media[v.slice(REF.length)] ?? '') : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = walk(v[k]); return o; }
    return v;
  };
  return walk(value);
}
/** Slots whose window is running right now. */
async function liveSlots() {
  const live = new Set();
  if (hasLocks()) {
    try { for (const l of (await navigator.locks.query()).held || []) if (l.name.startsWith(LOCK)) live.add(l.name.slice(LOCK.length)); return live; }
    catch (e) { /* fall through to the heartbeat */ }
  }
  try {
    const now = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i); if (!k || !k.startsWith(ALIVE)) continue;
      if (now - (+localStorage.getItem(k) || 0) < 10000) live.add(k.slice(ALIVE.length)); else localStorage.removeItem(k);
    }
  } catch (e) { /* ignore */ }
  return live;
}
function claimHeartbeat(id) {
  const beat = () => { try { localStorage.setItem(ALIVE + id, String(Date.now())); } catch (e) { /* ignore */ } };
  beat(); const t = setInterval(beat, 3000);
  const stop = () => { clearInterval(t); try { removeEventListener('pagehide', stop); } catch (e) { /* ignore */ } try { localStorage.removeItem(ALIVE + id); } catch (e) { /* ignore */ } };
  addEventListener('pagehide', stop);
  return stop;
}
/** Take a slot for this window. Resolves to a release function, or to null when another window owns the slot.
 *  wait = true: this window's own slot after a reload – wait until the old page has let it go (optional AbortSignal). */
function claim(id, wait = false, signal = null) {
  if (hasLocks()) return new Promise(res => {
    const lockOpts = wait ? (signal ? { signal } : {}) : { ifAvailable: true };
    navigator.locks.request(LOCK + id, lockOpts, lock => {
      if (!lock) { res(null); return undefined; }
      return new Promise(release => res(() => release()));
    }).catch(err => {
      if (signal?.aborted || (err && err.name === 'AbortError')) { res(null); return; }
      res(claimHeartbeat(id));
    });
  });
  // older systems without the Locks API: a heartbeat
  return Promise.resolve(claimHeartbeat(id));
}
async function readSlot(db, id) {
  const s = db.transaction(STORE).objectStore(STORE), rg = mediaRange(id);
  const [v, keys, vals] = await Promise.all([req(s.get('doc:' + id)), req(s.getAllKeys(rg)), req(s.getAll(rg))]);
  if (!v) return null;
  const media = {}, pre = `media:${id}:`.length;
  keys.forEach((k, i) => { media[k.slice(pre)] = vals[i]; });
  return { value: withMedia(v, media), media };
}
/** Write a slot; `known`: ids of the pictures it already holds. Returns the ids it holds now. */
async function writeSlot(db, id, value, known, ids) {
  const used = new Map(), lean = withoutMedia(value, used, ids);
  const t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
  s.put({ ...lean, at: Date.now() }, 'doc:' + id);
  for (const [k, v] of used) if (!known.has(k)) s.put(v, `media:${id}:${k}`);
  for (const k of known) if (!used.has(k)) s.delete(`media:${id}:${k}`);
  await txDone(t);
  return new Set(used.keys());
}
async function removeSlot(db, id) {
  const t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
  s.delete('doc:' + id); s.delete(mediaRange(id));
  await txDone(t);
}
const draftInfo = (id, v) => ({ id, title: v.title || 'Névtelen dokumentum', at: v.at || 0, path: v.path || null });

/** Save this window's state (one save at a time; pictures that are already stored are not written again). */
export function autosave(value) {
  const run = async () => {
    if (!slot) return false;
    const db = await idb();
    try {
      wrote = await writeSlot(db, slot, value, wrote, mediaIds);
      for (const [url, id] of mediaIds) if (!wrote.has(id)) mediaIds.delete(url);       // pictures no longer in the document
      return true;
    } finally { db.close(); }
  };
  saveChain = saveChain.then(run, run).catch(() => false);
  return saveChain;
}
/** Start-up: the state this window continues with ({title, tpl, doc, …, path, dirty} or null).
 *  fresh = true: always claim a brand-new slot (used when opening a new blank document or a specific file in a new window,
 *  so autosave works without stealing another closed window's draft). */
export async function loadAutosave(fresh = false) {
  let db = null;
  try {
    db = await idb();
    const store = mode => db.transaction(STORE, mode).objectStore(STORE);
    // versions up to 0.10.1 kept a single state for every window
    const old = await req(store('readonly').get('last'));
    if (old) { await writeSlot(db, newSlot(), old, new Set(), new Map()); await req(store('readwrite').delete('last')); }

    let own = null; try { own = fresh ? null : sessionStorage.getItem(SLOT_KEY); } catch (e) { own = null; }
    drafts = [];
    const ids = (await req(store('readonly').getAllKeys())).filter(k => typeof k === 'string' && k.startsWith('doc:')).map(k => k.slice(4));
    if (fresh) {
      slot = newSlot();
      await claim(slot, true);
      try { sessionStorage.setItem(SLOT_KEY, slot); } catch (e) { /* ignore */ }
      const live = await liveSlots(), free = [];
      for (const id of ids) if (id !== slot && !live.has(id)) { const v = await req(store('readonly').get('doc:' + id)); if (v) free.push({ id, v }); }
      free.sort((a, b) => (b.v.at || 0) - (a.v.at || 0));
      for (const { id, v } of free) { if (v.dirty && (v.doc || v.html)) drafts.push(draftInfo(id, v)); }
      wrote = new Set(); mediaIds = new Map();
      return null;
    }
    if (own) {
      slot = own;
      // await lock on reload (bounded with AbortController so a duplicated tab never hijacks another tab's slot/media)
      let rel = await claim(slot, false);
      if (!rel) {
        let timedOut = false;
        const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timer = 0;
        const waitP = claim(slot, true, ac?.signal).then(r => {
          if (r && timedOut) { r(); return null; }
          return r;
        });
        const timeoutP = new Promise(r => { timer = setTimeout(() => { timedOut = true; ac?.abort(); r(null); }, 150); });
        rel = await Promise.race([waitP, timeoutP]);
        clearTimeout(timer);
        if (!rel) {
          slot = newSlot();
          await claim(slot, true);
          try { sessionStorage.setItem(SLOT_KEY, slot); } catch (e) { /* ignore */ }
        }
      }
      const live = await liveSlots(), free = [];
      for (const id of ids) if (id !== slot && !live.has(id)) { const v = await req(store('readonly').get('doc:' + id)); if (v) free.push({ id, v }); }
      free.sort((a, b) => (b.v.at || 0) - (a.v.at || 0));
      for (const { id, v } of free) { if (v.dirty && (v.doc || v.html)) drafts.push(draftInfo(id, v)); }
    } else {
      const live = await liveSlots(), free = [];
      for (const id of ids) if (!live.has(id)) { const v = await req(store('readonly').get('doc:' + id)); if (v) free.push({ id, v }); }
      free.sort((a, b) => (b.v.at || 0) - (a.v.at || 0));
      for (const { id, v } of free) {
        if (!slot) { if (await claim(id)) slot = id; continue; }
        if (v.dirty && (v.doc || v.html)) { drafts.push(draftInfo(id, v)); continue; }
        const release = await claim(id);                        // nothing unsaved in it: no longer needed
        if (release) { try { await removeSlot(db, id); } finally { release(); } }
      }
      if (!slot) { slot = newSlot(); await claim(slot, true); }
      try { sessionStorage.setItem(SLOT_KEY, slot); } catch (e) { /* ignore */ }
    }
    const r = await readSlot(db, slot);
    wrote = new Set(Object.keys(r?.media || {}));
    mediaIds = new Map(Object.entries(r?.media || {}).map(([id, url]) => [url, id]));
    return r ? r.value : null;
  } catch (e) {
    if (!slot) { slot = newSlot(); await claim(slot, true).catch(() => {}); try { sessionStorage.setItem(SLOT_KEY, slot); } catch (e2) { /* ignore */ } }
    return null;
  } finally { db?.close(); }
}
/** Unsaved documents of windows that are no longer running: [{id, title, at, path}], newest first. */
export const recoverableDrafts = () => drafts;
/** Refresh the recoverable drafts list from IndexedDB (e.g. when reopening the home screen). */
export async function refreshDrafts() {
  let db = null;
  try {
    db = await idb();
    const store = () => db.transaction(STORE, 'readonly').objectStore(STORE);
    const ids = (await req(store().getAllKeys())).filter(k => typeof k === 'string' && k.startsWith('doc:')).map(k => k.slice(4));
    const live = await liveSlots(), free = [];
    const want = ids.filter(id => id !== slot && !live.has(id));
    if (want.length) {
      const s = store();
      const vals = await Promise.all(want.map(id => req(s.get('doc:' + id))));
      want.forEach((id, i) => { const v = vals[i]; if (v && v.dirty && (v.doc || v.html)) free.push({ id, v }); });
    }
    free.sort((a, b) => (b.v.at || 0) - (a.v.at || 0));
    drafts = free.map(({ id, v }) => draftInfo(id, v));
    return drafts;
  } catch (e) { return drafts; } finally { db?.close(); }
}
/** Read a recoverable draft WITHOUT deleting it (so the caller can validate/load before deleting). */
export async function peekDraft(id) {
  let db = null;
  try {
    const release = await claim(id); if (!release) return null;
    try {
      db = await idb();
      const r = await readSlot(db, id);
      return r ? r.value : null;
    } finally { release(); }
  } catch (e) { return null; } finally { db?.close(); }
}
/** Delete a recoverable draft slot after it has been safely loaded or discarded. */
export async function deleteDraft(id) {
  let db = null;
  try {
    const release = await claim(id); if (!release) return false;
    try {
      db = await idb();
      await removeSlot(db, id);
      drafts = drafts.filter(d => d.id !== id);
      return true;
    } finally { release(); }
  } catch (e) { return false; } finally { db?.close(); }
}
/** Take a recoverable draft out of the store (persisting it to this window's slot BEFORE deleting the old draft).
 *  Returns null when it is gone, open elsewhere, or could not be persisted safely. */
export async function takeDraft(id) {
  if (!id || id === slot) return null;
  let db = null;
  try {
    const release = await claim(id); if (!release) return null;
    try {
      db = await idb();
      const r = await readSlot(db, id);
      if (!r) return null;
      if (slot) {
        const ok = await autosave(r.value);
        if (!ok) return null;
      }
      await removeSlot(db, id);
      drafts = drafts.filter(d => d.id !== id);
      return r.value;
    } finally { release(); }
  } catch (e) { return null; } finally { db?.close(); }
}
export async function dropDraft(id) { await deleteDraft(id); drafts = drafts.filter(d => d.id !== id); }
/** Put a state aside as a recoverable draft (before this window continues with another document). */
export async function shelveDraft(value) {
  let db = null;
  try {
    db = await idb();
    const id = newSlot(); await writeSlot(db, id, { ...value, dirty: true }, new Set(), new Map());
    drafts = [draftInfo(id, { ...value, at: Date.now() }), ...drafts];
    return true;
  } catch (e) { return false; } finally { db?.close(); }
}

/** Pick a Word document; returns {buf, name} or null. */
export async function pickDocx() {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readFile } = await import('@tauri-apps/plugin-fs');
    const path = await open({ multiple: false, filters: [{ name: 'Word-dokumentum', extensions: ['docx'] }] });
    if (!path) return null;
    return { buf: await readFile(path), name: baseName(path) };
  }
  return new Promise(resolve => {
    const inp = document.getElementById('docxIn');
    let settled = false;
    const finish = v => { if (settled) return; settled = true; inp.onchange = null; inp.removeEventListener('cancel', onCancel); resolve(v); };
    const onCancel = () => finish(null);
    inp.onchange = async () => { const f = inp.files[0]; inp.value = ''; finish(f ? { buf: new Uint8Array(await f.arrayBuffer()), name: f.name } : null); };
    inp.addEventListener('cancel', onCancel, { once: true });
    inp.click();
  });
}

/* ---------- template files (.mdsab = Matekos Doksi SABlon) ---------- */
let lastTplPath = null;                 // the path of the template file last saved / opened (desktop app)
export const templateFilePath = () => lastTplPath;
/** Overwrite a template file (desktop app: the given path; otherwise a download). */
export async function updateTemplateFile(path, data) {
  const json = JSON.stringify({ app: 'matekos-doksi-sablon', v: 1, ...data });
  if (isTauri() && path) { await writeTextSafely(path, json); return baseName(path); }
  return saveTemplateFile(data, data.name || 'sablon');
}
export async function saveTemplateFile(data, suggested) {
  const json = JSON.stringify({ app: 'matekos-doksi-sablon', v: 1, ...data });
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: safeName(suggested) + '.mdsab', filters: [{ name: 'Matekos Doksi Sablon', extensions: ['mdsab'] }] });
    if (!path) return null;
    await writeTextSafely(path, json);
    lastTplPath = path;
    return baseName(path);
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = safeName(suggested) + '.mdsab'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  return a.download;
}
/** Pick a template file: {data, name} or null. */
export async function openTemplateFile() {
  let text, name;
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await open({ multiple: false, filters: [{ name: 'Matekos Doksi Sablon', extensions: ['mdsab'] }] });
    if (!path) return null;
    text = await readTextFile(path); name = baseName(path); lastTplPath = path;
  } else {
    const f = await new Promise(res => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.mdsab';
      let done = false; const fin = v => { if (!done) { done = true; res(v); } };
      inp.onchange = () => fin(inp.files[0] || null);
      inp.addEventListener('cancel', () => fin(null), { once: true });
      inp.click();
    });
    if (!f) return null;
    text = await f.text(); name = f.name;
  }
  const data = JSON.parse(text);
  if (!data || data.app !== 'matekos-doksi-sablon' || !data.tpl) throw new Error('Ez nem Matekos Doksi sablonfájl (.mdsab).');
  return { data, name };
}

/* ---------- Markdown ---------- */
export async function pickMarkdown() {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await open({ multiple: false, filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }] });
    if (!path) return null;
    return { text: await readTextFile(path), name: baseName(path) };
  }
  const f = await new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.md,.markdown,.txt';
    let done = false; const fin = v => { if (!done) { done = true; res(v); } };
    inp.onchange = () => fin(inp.files[0] || null);
    inp.addEventListener('cancel', () => fin(null), { once: true });
    inp.click();
  });
  return f ? { text: await f.text(), name: f.name } : null;
}
export async function saveMarkdown(text, title) {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: safeName(title) + '.md', filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (!path) return 'Mentés megszakítva';
    await writeTextFile(path, text);
    return 'Markdown elmentve: ' + baseName(path);
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), a = document.createElement('a');
  a.href = url; a.download = safeName(title) + '.md'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'Markdown elmentve';
}
