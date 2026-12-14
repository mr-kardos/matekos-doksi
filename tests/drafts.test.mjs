// Automatic drafts (src/files.js): one slot per window, pictures stored once, recovery after a crash, recent files.
import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
globalThis.localStorage = mem();
// the Web Locks of every "window" of the test (supports AbortSignal and per-slot release)
const held = new Map();
const heldRelease = new Map();
const locks = {
  query: async () => ({ held: [...held.keys()].map(name => ({ name })) }),
  request: async (name, opt, cb) => {
    if (typeof opt === 'function') { cb = opt; opt = {}; }
    if (held.has(name)) {
      if (opt.ifAvailable) return cb(null);
      if (opt.signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      await new Promise((resolve, reject) => {
        const onAbort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        opt.signal?.addEventListener('abort', onAbort, { once: true });
        held.get(name).then(() => { opt.signal?.removeEventListener('abort', onAbort); resolve(); });
      });
    }
    let rel; const p = new Promise(r => { rel = r; }); held.set(name, p);
    const finish = () => { if (held.get(name) === p) { held.delete(name); heldRelease.delete(name); rel(); } };
    heldRelease.set(name, finish);
    try { return await cb({ name }); } finally { finish(); }
  }
};
Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
let n = 0;
/** A new window: its own sessionStorage and its own copy of the module. */
async function win(session = mem()) { globalThis.sessionStorage = session; return { m: await import('../src/files.js?window=' + (++n)), session }; }
const releaseSlot = id => { const fn = heldRelease.get('matekos-doksi-slot-' + id); if (fn) fn(); };
const crashAll = () => { for (const fn of [...heldRelease.values()]) fn(); held.clear(); heldRelease.clear(); };
const store = () => new Promise(res => { const r = indexedDB.open('matekos-doksi', 1); r.onsuccess = () => { const s = r.result.transaction('autosave').objectStore('autosave'), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => { r.result.close(); res(Object.fromEntries(k.result.map((key, i) => [key, v.result[i]]))); }; }; });

const PIC = id => 'data:image/png;base64,' + id.repeat(3000);          // a "picture": long enough to be stored on its own
const img = src => ({ type: 'image', attrs: { src } });
const docOf = (...content) => ({ type: 'doc', content: [{ type: 'paragraph', content }] });
const text = t => ({ type: 'text', text: t });

test('drafts: every window has its own, pictures are stored once, nothing unsaved is lost', async () => {
  // a draft written by version 0.10.1 (one slot for every window, pictures inside the document)
  await new Promise(res => { const r = indexedDB.open('matekos-doksi', 1); r.onupgradeneeded = () => r.result.createObjectStore('autosave'); r.onsuccess = () => { const t = r.result.transaction('autosave', 'readwrite'); t.objectStore('autosave').put({ title: 'old', doc: docOf(text('a'), img(PIC('A'))), tpl: { watermark: PIC('W') }, dirty: true }, 'last'); t.oncomplete = () => { r.result.close(); res(); }; }; });
  const A = await win(); let v = await A.m.loadAutosave();
  assert.equal(v.title, 'old'); assert.equal(v.dirty, true);
  assert.equal(v.doc.content[0].content[1].attrs.src, PIC('A'), 'pictures come back whole');
  assert.equal(v.tpl.watermark, PIC('W'));

  await A.m.autosave({ title: 'A', doc: docOf(text('a'), img(PIC('A')), img(PIC('B'))), tpl: { watermark: PIC('W') }, dirty: true });
  let st = await store();
  const docKey = Object.keys(st).find(k => k.startsWith('doc:'));
  assert.ok(!JSON.stringify(st[docKey]).includes('base64'), 'the stored document holds references, not pictures');
  assert.equal(Object.keys(st).filter(k => k.startsWith('media:')).length, 3);

  const B = await win(); v = await B.m.loadAutosave();
  assert.equal(v, null, 'a second window does not take the draft of the running one');
  await B.m.autosave({ title: 'B', doc: docOf(text('b'), img(PIC('X'))), dirty: true });
  await A.m.autosave({ title: 'A2', doc: docOf(text('a2'), img(PIC('B'))), tpl: {}, dirty: true });
  st = await store();
  assert.equal(Object.keys(st).filter(k => k.startsWith('media:')).length, 2, 'pictures that left the document are removed (B of the first window, X of the second)');

  // Reload: old page B unloads (releasing its lock shortly) while B2 starts with B's sessionStorage
  setTimeout(() => releaseSlot(B.session.getItem('md.slot')), 20);
  const B2 = await win(B.session); v = await B2.m.loadAutosave();          // reload
  assert.equal(v.title, 'B'); assert.equal(v.doc.content[0].content[1].attrs.src, PIC('X'));

  crashAll();
  const C = await win(); v = await C.m.loadAutosave();
  assert.equal(v.title, 'A2', 'the newest draft is continued');
  assert.equal(v.doc.content[0].content[1].attrs.src, PIC('B'));
  assert.deepEqual(C.m.recoverableDrafts().map(d => d.title), ['B'], 'the other unsaved draft can be recovered');

  await C.m.shelveDraft({ title: 'A2', doc: docOf(text('a2'), img(PIC('B'))), dirty: true });
  assert.equal(C.m.recoverableDrafts().length, 2);
  const t = await C.m.takeDraft(C.m.recoverableDrafts().find(d => d.title === 'B').id);
  assert.equal(t.title, 'B'); assert.equal(t.doc.content[0].content[1].attrs.src, PIC('X')); assert.equal(C.m.recoverableDrafts().length, 1);
  await C.m.autosave({ title: 'clean', doc: docOf(text('c')), dirty: false });

  crashAll();
  const D = await win(); v = await D.m.loadAutosave();
  assert.equal(v.title, 'clean');
  assert.deepEqual(D.m.recoverableDrafts().map(d => d.title), ['A2'], 'a draft put aside survives a restart');
  await D.m.dropDraft(D.m.recoverableDrafts()[0].id);
  st = await store();
  assert.deepEqual(Object.keys(st).map(k => k.split(':')[0]), ['doc']);
});

test('recently used files: newest first, no duplicates, at most 8', async () => {
  const { m } = await win();
  for (let i = 1; i <= 10; i++) m.noteRecent(`C:\\doksi\\${i}.mdoksi`);
  m.noteRecent('C:\\doksi\\5.mdoksi');
  const list = m.recentFiles().map(r => r.path);
  assert.equal(list.length, 8); assert.equal(list[0], 'C:\\doksi\\5.mdoksi'); assert.equal(list.filter(p => p.endsWith('\\5.mdoksi')).length, 1);
  m.forgetRecent('C:\\doksi\\5.mdoksi');
  assert.ok(!m.recentFiles().some(r => r.path.endsWith('\\5.mdoksi')));
});

test('peekDraft validates without deleting, deleteDraft removes it, and reload preserves recoverable drafts', async () => {
  crashAll();
  const W1 = await win(); await W1.m.loadAutosave();
  await W1.m.shelveDraft({ title: 'Mentendő', doc: docOf(text('fontos')), dirty: true });
  const id = W1.m.recoverableDrafts().find(d => d.title === 'Mentendő').id;
  const peeked = await W1.m.peekDraft(id);
  assert.equal(peeked.title, 'Mentendő');
  assert.ok(W1.m.recoverableDrafts().some(d => d.id === id), 'peekDraft does not delete the draft');

  // Reload in W1's session: release W1's lock and verify recoverable drafts from other slots remain visible
  releaseSlot(W1.session.getItem('md.slot'));
  const W1Reload = await win(W1.session);
  await W1Reload.m.loadAutosave();
  assert.ok(W1Reload.m.recoverableDrafts().some(d => d.id === id), 'reload preserves recoverable drafts');

  assert.equal(await W1Reload.m.deleteDraft(id), true);
  assert.equal(await W1Reload.m.peekDraft(id), null);
});

test('safeName guards Windows reserved names, parseDocumentFile handles UTF-8 BOM, and desktop-only functions fail cleanly in browser', async () => {
  const { m } = await win();
  assert.equal(m.safeName('CON'), 'CON_');
  assert.equal(m.safeName('CON.1'), 'CON_.1');
  assert.equal(m.safeName('nul. '), 'nul_');
  assert.equal(m.safeName('COM1'), 'COM1_');
  assert.equal(m.safeName('lpt9'), 'lpt9_');
  assert.equal(m.safeName('Dolgozat 1.'), 'Dolgozat 1');
  assert.equal(m.safeName('a'.repeat(119) + ' .extra'), 'a'.repeat(119));

  const parsed = m.parseDocumentFile('\uFEFF' + m.documentJSON({ title: 'BOM teszt', doc: docOf(text('ok')) }));
  assert.equal(parsed.title, 'BOM teszt');
  assert.throws(() => m.parseDocumentFile('\uFEFF{"app":"matekos-doksi","v":999}'), /újabb változata/);

  await assert.rejects(() => m.saveDocument({ title: 'x' }, false), /asztali/);
  await assert.rejects(() => m.savePdfBlob(new Blob([]), 'x'), /asztali/);
  await assert.rejects(() => m.openNewWindow(), /asztali/);
});

test('loadAutosave(true) claims a fresh slot so autosave succeeds in new windows without stealing existing drafts', async () => {
  crashAll();
  const W1 = await win(); await W1.m.loadAutosave();
  await W1.m.autosave({ title: 'Régi piszkozat', doc: docOf(text('megmarad')), dirty: true });
  crashAll();

  const W2 = await win();
  const prev = await W2.m.loadAutosave(true);
  assert.equal(prev, null, 'fresh window does not load previous session doc');
  assert.equal(await W2.m.autosave({ title: 'Megnyitott fájl', doc: docOf(text('új ablak')), dirty: false }), true, 'autosave succeeds in fresh window');
  assert.ok(W2.m.recoverableDrafts().some(d => d.title === 'Régi piszkozat'), 'existing dirty draft stays recoverable');
});

test('refreshDrafts opens a fresh IDB transaction after liveSlots and discovers newly crashed window drafts', async () => {
  crashAll();
  const W1 = await win(); await W1.m.loadAutosave();
  await W1.m.autosave({ title: 'Ablak 1', doc: docOf(text('1')), dirty: true });
  const W2 = await win(); await W2.m.loadAutosave();
  await W2.m.autosave({ title: 'Ablak 2 elveszett', doc: docOf(text('2')), dirty: true });

  // While W2 is still running, W1 sees no draft for W2
  let list = await W1.m.refreshDrafts();
  assert.equal(list.some(d => d.title === 'Ablak 2 elveszett'), false);

  // W2 crashes (lock released): refreshDrafts() must find W2's unsaved draft even with async liveSlots()
  releaseSlot(W2.session.getItem('md.slot'));
  list = await W1.m.refreshDrafts();
  assert.equal(list.some(d => d.title === 'Ablak 2 elveszett'), true, 'refreshDrafts discovers crashed window draft');
});

test('duplicated tab aborts lock wait, allocates a fresh slot, and never wipes the original tab images', async () => {
  crashAll();
  const Orig = await win(); await Orig.m.loadAutosave();
  const origSlot = Orig.session.getItem('md.slot');
  await Orig.m.autosave({ title: 'Eredeti', doc: docOf(text('eredeti'), img(PIC('Z'))), dirty: true });

  // Simulate duplicated tab: copied sessionStorage with same slot while Orig STILL holds its lock
  const dupSession = mem();
  dupSession.setItem('md.slot', origSlot);
  const Dup = await win(dupSession);
  const dupLoaded = await Dup.m.loadAutosave();
  const dupSlot = dupSession.getItem('md.slot');

  assert.equal(dupLoaded, null, 'duplicated tab does not hijack original tab draft');
  assert.notEqual(dupSlot, origSlot, 'duplicated tab allocates and stores a fresh slot');

  // Saving an imageless doc in the duplicated tab must NOT overwrite Orig or prune Orig media
  await Dup.m.autosave({ title: 'Duplikált', doc: docOf(text('másik')), dirty: true });
  releaseSlot(origSlot);
  const OrigReload = await win(Orig.session);
  const reloaded = await OrigReload.m.loadAutosave();
  assert.equal(reloaded.title, 'Eredeti');
  assert.equal(reloaded.doc.content[0].content[1].attrs.src, PIC('Z'), 'original tab image stays intact');
});

test('takeDraft persists recovered draft into the active slot before deleting the source draft', async () => {
  crashAll();
  const W1 = await win(); await W1.m.loadAutosave();
  await W1.m.shelveDraft({ title: 'Visszaállítandó', doc: docOf(text('értékes'), img(PIC('K'))), dirty: true });
  const id = W1.m.recoverableDrafts().find(d => d.title === 'Visszaállítandó').id;

  const taken = await W1.m.takeDraft(id);
  assert.equal(taken.title, 'Visszaállítandó');
  assert.equal(await W1.m.peekDraft(id), null, 'source draft deleted only after persist');

  // Even if the window crashes immediately after takeDraft without another autosave, the draft is already in W1 slot
  releaseSlot(W1.session.getItem('md.slot'));
  const W1After = await win(W1.session);
  const recovered = await W1After.m.loadAutosave();
  assert.equal(recovered.title, 'Visszaállítandó');
  assert.equal(recovered.doc.content[0].content[1].attrs.src, PIC('K'));
});
