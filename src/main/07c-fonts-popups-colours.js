/* fonts (Matekos Prezi): the template's font set, or any family on the selected text */
registerAllFamilies();
{ const fams = allFamilies(), item = ([f, l]) => `<button class="pitem fitem" data-fam="${f}" style="font-family:${familyCSS(f)}">${l}</button>`;
  $('#fontMath').innerHTML = fams.math.map(item).join(''); $('#fontOther').innerHTML = fams.other.map(item).join(''); }
/** Font family at the cursor ('' = the template font). */
const currentFamily = () => { const ff = AE().getAttributes('textStyle').fontFamily; return ff ? (familyFromCSS(ff) || '') : ''; };
$('#popFont').onopen = () => { const f = currentFamily(); for (const b of $$('#popFont [data-fam]')) b.classList.toggle('on', b.dataset.fam === f); };
$('#popFont').addEventListener('click', e => {
  const b = e.target.closest('[data-fam]'); if (!b) return; closePops();
  const fam = b.dataset.fam;
  if (fam) loadTextFamily(fam).then(() => relayout(30));
  (fam ? ch().setFontFamily(familyCSS(fam)) : ch().unsetFontFamily()).run();
});
const setSize = v => { const p = parseFloat(String(v).replace(',', '.')); if (p > 0 && p < 500) ch().setFontSize(p + 'pt').run(); };
$('#sizeIn').addEventListener('change', e => setSize(e.target.value));
$('#sizeIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); setSize(e.target.value); } });
const SIZES = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 60, 72];
$('#sizeGrid').innerHTML = SIZES.map(v => `<button class="pitem" data-size="${v}">${String(v).replace('.', ',')}</button>`).join('');
$('#popSize').onopen = () => { const c = parseFloat(String($('#sizeIn').value).replace(',', '.')); for (const b of $('#sizeGrid').children) b.classList.toggle('on', +b.dataset.size === c); };
$('#sizeGrid').addEventListener('click', e => { const b = e.target.closest('[data-size]'); if (!b) return; closePops(); $('#sizeIn').value = b.textContent; setSize(b.dataset.size); });

/* popovers */
let openPop = null, openAnchor = null;
function rememberTable() { if (tblCtx) return; const c = tableContext(AE().state); tblCtx = c ? { pos: c.pos, rect: c.rect } : null; }
function showPop(id, anchor) {
  const p = $('#' + id);
  if (/^pop(Borders|Cell)$/.test(id)) rememberTable();
  if (openPop === p) return closePops();
  closePops();
  if (p.onopen) p.onopen();
  p.hidden = false;
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px';
  let top = r.bottom + 6; if (top + p.offsetHeight > innerHeight - 8) top = Math.max(8, innerHeight - p.offsetHeight - 8);
  p.style.top = top + 'px';
  openPop = p; openAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  // opened from the keyboard (the button has the focus): the first item gets it, so the arrow keys work at once
  popByKey = document.activeElement === anchor;
  if (popByKey && !p.querySelector('input:not([type=checkbox]):not([type=color]), textarea')) { const first = popItems(p)[0]; if (first) first.focus(); }
}
let popByKey = false;
function closePops() {
  const sub = $('#popOpenSub'); if (sub) sub.hidden = true;
  const fo = $('#fOpen'); if (fo) { fo.classList.remove('sub-on'); fo.setAttribute('aria-expanded', 'false'); }
  if (openPop) { const p = openPop; p.hidden = true; if (openAnchor) openAnchor.setAttribute('aria-expanded', 'false'); openPop = null; openAnchor = null; if (p.onclose) p.onclose(); }
}
/* keyboard in popups and menus: Esc closes (the focus goes back to where it was), the arrow keys / Home / End move
   between the buttons, Enter or Space presses the focused one (the browser's own behaviour of buttons) */
const popItems = p => [...p.querySelectorAll('button, [tabindex="0"]')].filter(b => !b.disabled && !b.hidden && b.offsetParent);
for (const b of $$('[data-pop]')) { b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false'); }
addEventListener('keydown', e => {
  // (a field inside a popup that uses Esc itself – e.g. a tab stop being edited – stops the event before it gets here;
  // the text editor marks Esc as handled but lets it through, so that is no reason to keep the popup open)
  if (!openPop || e.key !== 'Escape') return;
  e.preventDefault();
  // back to the button only when the popup was opened from the keyboard; after the mouse, back to the text (the
  // editor keeps its selection and does not scroll) – a later click in the text then lands where it is aimed
  const back = popByKey ? openAnchor : null; closePops();
  if (back && back.isConnected && back.offsetParent) back.focus(); else AE().view.focus();
});
addEventListener('keydown', e => {
  if (!openPop || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const a = document.activeElement, inPop = openPop.contains(a);
  if (inPop && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;          // arrows stay with the field
  if (!inPop && openPop.id !== 'ctxMenu') return;                            // a popup left open while typing in the text
  const items = popItems(openPop); if (!items.length) return;
  e.preventDefault(); e.stopPropagation();
  let i = items.indexOf(a);
  if (e.key === 'Home') i = 0; else if (e.key === 'End') i = items.length - 1;
  else if (e.key === 'ArrowDown') i = (i + 1) % items.length; else i = i <= 0 ? items.length - 1 : i - 1;
  items[i].focus();
}, true);
document.addEventListener('pointerdown', e => {
  const sub = $('#popOpenSub');
  if (openPop && !openPop.contains(e.target) && !(sub && !sub.hidden && sub.contains(e.target)) && !(openAnchor && openAnchor.contains(e.target))) closePops();
}, true);
for (const p of $$('.pop')) p.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });

/* colour pickers (Matekos Prezi): base colours, the document's own saved colours, any colour + eyedropper */
let docColors = [];                 // saved with the document
const pickers = [];
function swatches(box, colors, onPick, noneLabel, keepOpen = false) {
  box.className = 'cpicker';
  box.innerHTML = `<div class="swg">${colors.map(c => `<button class="sw" data-c="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="libwrap" hidden><div class="ptitle">A dokumentum saját színei</div><div class="swg lib"></div></div>
    <div class="ccust"><button class="tb eyed" title="Pipetta: szín felvétele a képernyőről">${svg('eyedrop')}</button>
      <label class="sw custom" title="Egyéni szín választása"><input type="color" aria-label="Egyéni szín"></label>
      <span class="chex">#000000</span><span class="sp"></span>
      <button class="btn cok" disabled>OK</button><button class="btn csave" disabled title="Hozzáadás a dokumentum saját színeihez">Mentés</button></div>
    ${noneLabel ? `<button class="sw none" data-c="none">${noneLabel}</button>` : ''}`;
  const inp = box.querySelector('input[type=color]'), hex = box.querySelector('.chex'), ok = box.querySelector('.cok'), save = box.querySelector('.csave');
  const pending = c => { inp.value = c; hex.textContent = c; ok.disabled = save.disabled = false; };
  box.addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { docColors = docColors.filter(c => c !== del.dataset.del); refreshPickers(); markDirty(); saveSoon(); e.stopPropagation(); return; }
    const b = e.target.closest('button[data-c]'); if (b) { onPick(b.dataset.c); if (!keepOpen) closePops(); }
  });
  inp.addEventListener('input', () => pending(inp.value));
  inp.addEventListener('change', () => pending(inp.value));
  ok.onclick = () => { onPick(inp.value); if (!keepOpen) closePops(); };
  save.onclick = () => { const c = inp.value.toLowerCase(); docColors = [...new Set([...docColors, c])]; refreshPickers(); markDirty(); saveSoon(); onPick(c); if (!keepOpen) closePops(); };
  box.querySelector('.eyed').onclick = async () => {
    if (!window.EyeDropper) { toast('A pipetta ezen a gépen nem érhető el.'); return; }
    const pop = openPop, anchor = openAnchor;
    try { const r = await new window.EyeDropper().open(); if (pop && anchor && pop.hidden) showPop(pop.id, anchor); pending(r.sRGBHex); } catch (e) { /* cancelled */ }
  };
  pickers.push(box); refreshPickers();
}
function refreshPickers() {
  for (const box of pickers) {
    box.querySelector('.libwrap').hidden = !docColors.length;
    box.querySelector('.lib').innerHTML = docColors.map(c => esc(c)).map(c => `<span class="libsw"><button class="sw" data-c="${c}" style="background:${c}" title="${c}"></button><button class="del" data-del="${c}" title="Törlés a dokumentum színei közül">×</button></span>`).join('');
  }
}
swatches($('#swText'), ['#111111', '#5d6875', '#ffffff', '#da291c', '#c0392b', '#d35400', '#b7950b', '#1e8449', '#117a65', '#1f5f74', '#2e4a9e', '#7d3c98'], c => ch().setColor(c).run());
swatches($('#swHi'), ['#fff176', '#c5f0a4', '#b3ecf5', '#f8bbd0', '#ffd59e', '#e1bee7', '#e0e0e0'], c => c === 'none' ? ch().unsetHighlight().run() : ch().setHighlight({ color: c }).run(), 'Nincs kiemelés');
swatches($('#swShade'), ['#d9d9d9', '#dbe9ee', '#e8eef5', '#eaf4e4', '#fdf3d7', '#f9e1e1', '#ece6f5', '#eeeeee'], c => {
  const empty = AE().state.selection.empty;
  if (c === 'none') {
    if (empty) {
      const r = currentLineRange();
      if (r) return AE().chain().focus(null, { scrollIntoView: false }).setTextSelection(r).unsetMark('lineShade').setTextSelection(AE().state.selection.from).setParaAttrs({ shade: null }).run();
    }
    return ch().extendMarkRange('lineShade').unsetMark('lineShade').setParaAttrs({ shade: null }).run();
  }
  if (empty) {                                                // cursor only: just the line the cursor is in
    const r = currentLineRange();
    if (r) AE().chain().focus(null, { scrollIntoView: false }).setTextSelection(r).setMark('lineShade', { color: c }).setTextSelection(AE().state.selection.from).run();
    else ch().setParaAttrs({ shade: c }).run();               // empty paragraph: shade its (single) line
  } else ch().setMark('lineShade', { color: c }).run();       // selection: exactly the lines it touches
}, 'Nincs sorárnyék');
/* colour settings of the template panel: the same palette as the ribbon (with the document's colours) */
let anyColorCb = null;
swatches($('#swAny'), ['#111111', '#5d6875', '#9aa3ad', '#ffffff', '#da291c', '#c0392b', '#d35400', '#b7950b', '#1e8449', '#117a65', '#1f5f74', '#2e4a9e', '#7d3c98', '#d9d9d9', '#dbe9ee', '#e8eef5', '#eaf4e4', '#fdf3d7', '#f9e1e1', '#ece6f5'], c => anyColorCb && anyColorCb(c), 'Nincs');
$('#props').addEventListener('click', e => {
  const inp = e.target.closest('input[type=color]') || (e.target.closest('.colbtn') && e.target.closest('.colbtn').querySelector('input[type=color]'));
  if (!inp) return;
  e.preventDefault();
  const host = inp.closest('.colbtn') || inp, none = host.dataset && host.dataset.none;
  $('#anyColorTitle').textContent = (host.getAttribute('title') || 'Szín').replace(/\s*\(.*$/, '');
  $('#popAnyColor').classList.toggle('nonone', !none);
  const nb = $('#swAny .sw.none'); if (nb) nb.textContent = none || 'Nincs';
  anyColorCb = c => {
    if (c === 'none') { setPath(tpl, inp.dataset.k, ''); const dot = host.querySelector && host.querySelector('.dot'); if (dot) { dot.style.setProperty('--c', 'transparent'); dot.classList.add('none'); } tplChanged(); return; }
    inp.value = c; const dot = host.querySelector && host.querySelector('.dot'); if (dot) dot.classList.remove('none');
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  };
  showPop('popAnyColor', host);
}, true);
swatches($('#swCell'), ['#da291c', '#e8eef5', '#eaf4e4', '#fdf3d7', '#f9e1e1', '#ece6f5', '#eeeeee', '#d6e4f0'], c => forCells('cells', () => ({ background: c === 'none' ? null : c })), 'Nincs kitöltés');

/* letter spacing (Prezi) */
const spR = $('#spacingR'), spN = $('#spacingIn');
function setSpacing(v, final) {
  if (!isFinite(v)) return;
  v = Math.round(v * 10) / 10;
  if (!final) return;
  (v ? AE().chain().focus().setLetterSpacing(v + 'pt') : AE().chain().focus().unsetLetterSpacing()).run();
}
spR.oninput = () => { spN.value = spR.value; };
spR.onchange = () => setSpacing(+spR.value, true);
spN.onchange = () => { const v = parseFloat(String(spN.value).replace(',', '.')); if (!isFinite(v)) return; spR.value = v; setSpacing(v, true); };
$('#popSpacing').onopen = () => { const ls = AE().getAttributes('textStyle').letterSpacing; spR.value = spN.value = ls ? parseFloat(ls) : 0; };

