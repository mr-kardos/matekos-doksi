/* top bar menus */
$('#bSave').addEventListener('click', () => doSave(false));
$('#fSaveAs').addEventListener('click', () => doSave(true));
$('#fNew').addEventListener('click', async () => {
  closePops();
  if (isTauri()) { try { await openNewWindow({ mode: 'new' }); return; } catch (e) { toast(errText(e)); } }
  newDocument();
});
/* Open document submenu: hover or click on "Megnyitás" opens recent files + Browse in file explorer;
   both open the chosen document in a new window on desktop. */
const openSub = $('#popOpenSub');
let openSubT = 0;
function hideOpenSub() {
  clearTimeout(openSubT);
  if (openSub) openSub.hidden = true;
  const fo = $('#fOpen'); if (fo) { fo.classList.remove('sub-on'); fo.setAttribute('aria-expanded', 'false'); }
}
function showOpenSub() {
  clearTimeout(openSubT);
  if (!openSub || $('#popFile').hidden) return;
  const rc = isTauri() ? recentFiles().slice(0, 8) : [];
  openSub.innerHTML = `<button class="pitem mitem" data-open="browse"><span class="cico">${svg('folderOpen')}</span><span class="clbl">Tallózás a fájlböngészőből…</span></button>`
    + (rc.length ? `<div class="psep"></div><div class="ptitle">Legutóbbi dokumentumok</div>`
      + rc.map(r => {
        const n = r.path.split(/[\\/]/).pop();
        return `<button class="pitem mitem" data-open-path="${esc(r.path)}" title="${esc(r.path)}"><span class="clbl">${esc(titleOfFile(n))}</span><span class="phint">${esc(homeDate(r.at))}</span></button>`;
      }).join('') : '');
  const fr = $('#fOpen').getBoundingClientRect();
  openSub.hidden = false;
  let left = fr.right + 4;
  if (left + openSub.offsetWidth > innerWidth - 8) left = Math.max(8, fr.left - openSub.offsetWidth - 4);
  const top = Math.min(Math.max(8, fr.top - 4), Math.max(8, innerHeight - openSub.offsetHeight - 8));
  openSub.style.left = left + 'px';
  openSub.style.top = top + 'px';
  $('#fOpen').classList.add('sub-on');
  $('#fOpen').setAttribute('aria-expanded', 'true');
}
$('#fOpen').addEventListener('pointerenter', showOpenSub);
$('#fOpen').addEventListener('click', e => { e.stopPropagation(); showOpenSub(); });
$('#popFile').addEventListener('pointerover', e => {
  const it = e.target.closest('.pitem');
  if (it && it.id !== 'fOpen') { clearTimeout(openSubT); openSubT = setTimeout(hideOpenSub, 120); }
});
openSub.addEventListener('pointerenter', () => clearTimeout(openSubT));
openSub.addEventListener('click', async e => {
  const b = e.target.closest('[data-open], [data-open-path]'); if (!b) return;
  closePops();
  if (b.dataset.open === 'browse') {
    if (isTauri()) {
      try {
        const p = await pickDocumentPath();
        if (p) await openNewWindow({ path: p });
      } catch (err) { toast('A fájl nem nyitható meg: ' + errText(err)); }
    } else doOpen();
    return;
  }
  const path = b.dataset.openPath;
  if (!path) return;
  if (isTauri()) {
    try { await openNewWindow({ path }); }
    catch (err) { toast('A fájl nem nyitható meg: ' + errText(err)); }
  } else openRecent(path);
});
$('#fImport').addEventListener('click', doImportDocx);
/* Markdown: import (a new, unsaved document in the selected template) and export – without pictures */
$('#fImportMd').addEventListener('click', async () => {
  closePops();
  if (dirty && editedNow && !await confirmBox('A nem mentett módosítások elvesznek. Importálsz egy Markdown-fájlt?', 'Importálás')) return;
  let picked; try { picked = await pickMarkdown(); } catch (e) { toast('A fájl nem nyitható meg: ' + errText(e)); return; }
  if (!picked) return;
  try {
    const r = importMarkdown(picked.text);
    if (dirty && !editedNow && await shelveDraft(autoValue())) toast('Az előző, nem mentett dokumentum megmaradt – a kezdőképernyőn állítható vissza.');
    resetDocumentUiState();
    setCurrentPath(null); customTpl = null; docComments = []; docToc = null; docColors = []; refreshPickers();
    $('#docTitle').value = picked.name.replace(/\.(md|markdown|txt)$/i, '');
    editor.commands.setContent(r.doc, { emitUpdate: false });
    fillPanel(); applyTpl(true); resetTplHistory(); dirty = true; editedNow = true; sessionOpen = true; setStatus(); saveSoon(); showHome(false);
    await alertBox(`Importálva: ${r.report.formulas} képlet, ${r.report.tables} táblázat.${r.report.images ? ` ${r.report.images} kép kimaradt.` : ''} A dokumentum még nincs elmentve.`);
  } catch (e) { toast('Az importálás nem sikerült: ' + errText(e)); }
});
$('#expMd').addEventListener('click', async () => {
  closePops();
  flushFormulaEditorIfOpen();
  safeFlushHF();
  try {
    const r = exportMarkdown(editor.getJSON(), docTitle(), tpl.lists.num);
    toast(await saveMarkdown(r.md, docTitle()) + (r.report.images ? ` (${r.report.images} kép kimaradt)` : ''));
  } catch (e) { toast('A Markdown-export nem sikerült: ' + errText(e)); }
});
/* LaTeX: a .tex file – or, with pictures, a .zip with the .tex and an images folder (as Overleaf takes it) */
$('#expTex').addEventListener('click', async () => {
  closePops();
  flushFormulaEditorIfOpen();
  safeFlushHF();
  try {
    const r = exportLatex(editor.getJSON(), docTitle(), tpl), base = safeName(docTitle());
    let name;
    if (r.files.length) {
      const { default: JSZip } = await import('jszip');
      const z = new JSZip(); z.file(base + '.tex', r.tex);
      for (const f of r.files) z.file(f.name, f.base64, { base64: true });
      name = await saveFileAs(await z.generateAsync({ type: 'uint8array' }), base + '.zip', 'LaTeX (képekkel, ZIP)', 'zip', 'application/zip');
    } else name = await saveFileAs(r.tex, base + '.tex', 'LaTeX', 'tex', 'application/x-tex');
    if (!name) return;
    toast('LaTeX elmentve: ' + name + (r.report.imagesSkipped ? ` (${r.report.imagesSkipped} kép formátuma miatt kimaradt)` : ''));
  } catch (e) { toast('A LaTeX-export nem sikerült: ' + errText(e)); }
});
/* one formula as a picture: SVG (sharp at any size – Word, PowerPoint, Inkscape), PNG (anything), or copied as PNG */
function formulaSVG(mathEl) {
  const svgs = mathEl ? [...mathEl.querySelectorAll('svg')].filter(s => !s.parentElement.closest('svg')) : [];
  if (!svgs.length) return null;
  const k = 1 / (scale || 1);
  const col = getComputedStyle(mathEl).color || '#000';
  const prep = sv => {
    const cl = sv.cloneNode(true);
    cl.removeAttribute('style');
    for (const e of [cl, ...cl.querySelectorAll('*')]) {
      if (e.getAttribute('fill') === 'currentColor') e.setAttribute('fill', col);
      const sk = e.getAttribute('stroke');
      if (sk === 'currentColor') {
        if (e.getAttribute('stroke-width') === '0') { e.setAttribute('stroke', 'none'); e.removeAttribute('stroke-width'); }
        else e.setAttribute('stroke', col);
      }
    }
    if (!cl.getAttribute('fill')) cl.setAttribute('fill', col);
    return cl;
  };
  if (svgs.length === 1) {
    const r = svgs[0].getBoundingClientRect(), wPx = r.width * k, hPx = r.height * k;
    if (wPx <= 0 || hPx <= 0) return null;
    const cl = prep(svgs[0]);
    cl.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); cl.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    cl.setAttribute('width', (wPx * 0.75).toFixed(2) + 'pt'); cl.setAttribute('height', (hPx * 0.75).toFixed(2) + 'pt');
    return { svg: new XMLSerializer().serializeToString(cl), wPx, hPx };
  }
  // wrapped multi-line formula: combine every line's SVG vertically into one composite SVG
  const parts = svgs.map(sv => { const r = sv.getBoundingClientRect(); return { sv, w: r.width * k, h: r.height * k }; }).filter(p => p.w > 0 && p.h > 0);
  if (!parts.length) return null;
  const gap = 4, wPx = Math.max(...parts.map(p => p.w));
  let y = 0;
  const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  root.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  for (const p of parts) {
    const cl = prep(p.sv);
    cl.setAttribute('x', '0'); cl.setAttribute('y', y.toFixed(2));
    cl.setAttribute('width', p.w.toFixed(2)); cl.setAttribute('height', p.h.toFixed(2));
    root.appendChild(cl);
    y += p.h + gap;
  }
  const hPx = Math.max(1, y - gap);
  root.setAttribute('viewBox', `0 0 ${wPx.toFixed(2)} ${hPx.toFixed(2)}`);
  root.setAttribute('width', (wPx * 0.75).toFixed(2) + 'pt');
  root.setAttribute('height', (hPx * 0.75).toFixed(2) + 'pt');
  return { svg: new XMLSerializer().serializeToString(root), wPx, hPx };
}
async function formulaPNG(mathEl, zoom = 4) {
  const f = formulaSVG(mathEl); if (!f || f.wPx <= 0 || f.hPx <= 0) return null;
  const url = URL.createObjectURL(new Blob([f.svg], { type: 'image/svg+xml' }));
  try {
    const im = new Image(); im.decoding = 'sync';
    await new Promise((ok, err) => { im.onload = ok; im.onerror = err; im.src = url; });
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(f.wPx * zoom)); c.height = Math.max(1, Math.ceil(f.hPx * zoom));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(res, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
async function saveFormulaImage(mathEl, kind) {
  try {
    let name;
    if (kind === 'svg') { const f = formulaSVG(mathEl); if (!f) return; name = await saveFileAs(f.svg, 'keplet.svg', 'SVG-kép', 'svg', 'image/svg+xml'); }
    else { const b = await formulaPNG(mathEl); if (!b) return; name = await saveFileAs(new Uint8Array(await b.arrayBuffer()), 'keplet.png', 'PNG-kép', 'png', 'image/png'); }
    if (name) toast('A képlet elmentve képként: ' + name);
  } catch (e) { toast('A képlet nem menthető képként: ' + errText(e)); }
}
async function copyFormulaImage(mathEl) {
  try {
    const b = await formulaPNG(mathEl);
    if (!b) throw new Error('A képlet nem alakítható képpé.');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]);
    toast('A képlet képként a vágólapon – beilleszthető pl. Wordbe vagy PowerPointba');
  } catch (e) { toast('A képlet nem másolható képként (' + errText(e) + '). Mentsd el PNG-ként.'); }
}
/* light / dark mode (Fájl menu); dark is the default */
/* help: the keyboard shortcuts and a few tips (F1, Ctrl/⌘+/, File menu) – the ⌘ key's name on a Mac */
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
function showShortcuts() {
  const box = $('#helpBox');
  if (!box.hidden) return;
  closePops();
  const M = IS_MAC ? '⌘' : 'Ctrl', S = IS_MAC ? '⇧' : 'Shift';
  const groups = [
    ['Fájl', [[`${M}+N`, 'Új dokumentum'], [`${M}+O`, 'Megnyitás'], [`${M}+S`, 'Mentés'], [`${M}+${S}+S`, 'Mentés másként'], [`${M}+P`, 'Nyomtatás (pontos PDF a PDF-nézőben)']]],
    ['Szerkesztés', [[`${M}+Z`, 'Visszavonás'], [`${M}+${S}+Z / ${M}+Y`, 'Mégis'], [`${M}+F`, 'Keresés és csere'], [`${M}+K`, 'Hivatkozás'], [`${M}+${S}+Szóköz`, 'Nem törő szóköz'], [`${M}+Enter`, 'Oldaltörés'], ['Tab / ' + S + '+Tab', 'Listában: szint beljebb / kijjebb']]],
    ['Formázás', [[`${M}+B`, 'Félkövér (képletekre is)'], [`${M}+I`, 'Dőlt'], [`${M}+U`, 'Aláhúzott'], [IS_MAC ? `⌘+${S}+H` : 'Ctrl+H', 'Felső index'], [`${M}+L`, 'Alsó index']]],
    ['Képletek', [['$ … $', 'Írd a képletet két $ jel közé – a második $ után képlet lesz'], [`${M}+M`, 'Képletszerkesztő'], ['Enter', 'A képletszerkesztőben: kész'], [`${S}+Enter`, 'A képletszerkesztőben: új sor (az = jelek egymás alá kerülnek)'], [IS_MAC ? `⌘+${S}+H / ⌘+L` : 'Ctrl+H / Ctrl+L', 'A képletszerkesztőben: kitevő / alsó index'], ['Dupla kattintás', 'Képlet szerkesztése'], ['Jobb kattintás', 'Képlet: TeX-kód vagy kép másolása, mentés SVG / PNG képként']]],
    ['Nézet', [[`${M}+ +`, 'Nagyítás'], [`${M}+ −`, 'Kicsinyítés'], [`${M}+0`, 'Illesztés az ablakhoz'], [`${M}+görgetés`, 'Nagyítás az egérrel'], ['F1', 'Ez a súgó'], ['Esc', 'Menü, ablak bezárása']]]
  ];
  const tips = [
    'A jobb felső sarokban található Sablon panelben kész sablonok (pl. Sima, Feladatsor, Színes) közül választhatsz, vagy sajátot is szerkeszthetsz.',
    'Másolt TeX-szöveg ($…$, $$…$$, \\(…\\), \\[…\\], \\begin{align}…) beillesztéskor magától képletté alakul; a Wordből és weboldalakról másolt képletek is.',
    'A Word-dokumentumok a Fájl menüből importálhatók: a szöveg, a képletek (MathType és Word), a táblázatok és a bekezdéshez kötött képek átkerülnek.',
    'A hibás képlet pirosan látszik; ha fölé viszed az egeret, magyarul kiírja, mi a hiba. A PDF előtt a program szól, ha van ilyen.',
    'Az Exportálás menüben PDF, Markdown és LaTeX (Overleafhez) is választható.'
  ];
  const e = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  $('#helpBody').innerHTML = groups.map(([t, rows]) => `<section><h3>${e(t)}</h3><table>${rows.map(([k, d]) => `<tr><td><kbd>${e(k)}</kbd></td><td>${e(d)}</td></tr>`).join('')}</table></section>`).join('')
    + `<section class="help-tips"><h3>Tippek</h3><ul>${tips.map(t => `<li>${e(t)}</li>`).join('')}</ul></section>`;
  const back = document.activeElement;
  box.hidden = false; $('#helpClose').focus();
  const close = () => { box.hidden = true; removeEventListener('keydown', key, true); try { back && back.focus && back.focus({ preventScroll: true }); } catch (err) { /* gone */ } };
  const key = ev => { if (ev.key === 'Escape' || ev.key === 'F1') { ev.preventDefault(); ev.stopPropagation(); close(); } else if (ev.key === 'Tab') { ev.preventDefault(); $('#helpClose').focus(); } };
  addEventListener('keydown', key, true);
  $('#helpClose').onclick = close; box.onclick = ev => { if (ev.target === box) close(); };
}
$('#fHelp').addEventListener('click', showShortcuts);
function themeLabel() { const dark = document.documentElement.dataset.theme !== 'light'; $('#fTheme').innerHTML = `<span class="cico">${svg(dark ? 'sun' : 'moon')}</span><span class="clbl">${dark ? 'Világos mód' : 'Sötét mód'}</span>`; }
$('#fTheme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t; lsSet('matekosdoksi.theme', t); themeLabel(); windowTheme(); closePops();
});
/** The window's own title bar follows the mode too (desktop app). */
async function windowTheme() {
  if (!isTauri()) return;
  try { const { getCurrentWindow } = await import('@tauri-apps/api/window'); await getCurrentWindow().setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'); } catch (e) { /* not available */ }
}
themeLabel(); windowTheme();
if ($('#fVer')) $('#fVer').textContent = 'v' + APP_VERSION;
$('#fHome')?.addEventListener('click', () => {
  closePops();
  flushFormulaEditorIfOpen();
  safeFlushHF();
  sessionOpen = true;
  clearTimeout(autoT);
  saveLocal();
  showHome(true);
});
$('#fUpdates')?.addEventListener('click', () => { closePops(); openLink('https://github.com/mr-kardos/matekos-doksi/releases'); });
$('#expPdf').addEventListener('click', doPdf);
$('#expPrint').addEventListener('click', doPrint);
$('#bZoom').addEventListener('click', e => showPop('popZoom', e.currentTarget));
$('#popZoom').onopen = () => { for (const b of $$('#popZoom [data-zoom]')) b.classList.toggle('on', b.dataset.zoom === String(zoomMode)); };
/** Set the zoom ('auto' = fit, or a percentage). `at` (screen point): that point of the page stays under the pointer. */
function setZoom(z, at) {
  const r0 = outer.getBoundingClientRect(), k0 = scale;
  zoomMode = z === 'auto' ? 'auto' : String(Math.max(25, Math.min(400, Math.round(z))));
  zoomButton(); applyZoom();
  if (at && zoomMode !== 'auto') { const r = outer.getBoundingClientRect(); ws.scrollLeft += r.left + (at.x - r0.left) / k0 * scale - at.x; ws.scrollTop += r.top + (at.y - r0.top) / k0 * scale - at.y; }
  marksSoon(); drawComments();
}
$('#popZoom').addEventListener('click', e => {
  const b = e.target.closest('[data-zoom]'); if (!b) return; closePops();
  setZoom(b.dataset.zoom === 'auto' ? 'auto' : +b.dataset.zoom);
});
