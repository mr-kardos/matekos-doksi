/* template editor (right panel) */
const getPath = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
const setPath = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };
let hfVariant = 'odd';
function hfTabs() {
  const tabs = [['odd', tpl.oddEven ? 'Páratlan oldalak' : 'Minden oldal']];
  if (tpl.oddEven) tabs.push(['even', 'Páros oldalak']);
  if (tpl.firstDiff) tabs.push(['first', 'Első oldal']);
  if (!tabs.find(t => t[0] === hfVariant)) hfVariant = 'odd';
  $('#hfTabs').innerHTML = tabs.map(([k, l]) => `<button data-v="${k}" class="${k === hfVariant ? 'on' : ''}">${l}</button>`).join('');
  const block = kind => {
    const sl = tpl[kind][hfVariant], base = `${kind}.${hfVariant}`;
    const col = (pos, label) => {
      const pic = sl.img[pos];
      return `<div class="hfpcol"><span class="hfpl">${label}</span><div class="hfthumb">${pic.src ? `<img src="${esc(pic.src)}" alt="">` : '<i>nincs kép</i>'}</div>
        <button class="btn mini" data-pickimg="${base}.img.${pos}.src">${pic.src ? 'Csere…' : 'Kép…'}</button>
        ${pic.src ? `<button class="btn mini" data-clearimg="${base}.img.${pos}.src">Eltávolítás</button><label class="mini-l">Magasság<span class="unitin"><input type="number" min="3" max="80" step="1" data-k="${base}.img.${pos}.h"><i>mm</i></span></label>` : ''}</div>`;
    };
    return `<h4>${kind === 'header' ? 'Élőfej képei' : 'Élőláb képei'}</h4><div class="hfpics">${col('l', 'Bal')}${col('c', 'Közép')}${col('r', 'Jobb')}</div>`;
  };
  $('#hfEditor').innerHTML = block('header') + block('footer');
}
const STYLE_ROWS = [['p', 'Normál', 'a dokumentum alapszövege'], ['h1', 'Főcím', ''], ['h2', 'Cím', ''], ['h3', 'Alcím', '']];
let openStyle = 'p';
const ALIGNS = [['left', 'alignL', 'Balra'], ['center', 'alignC', 'Középre'], ['right', 'alignR', 'Jobbra'], ['justify', 'alignJ', 'Sorkizárt']];
function styleRows() {
  const fams = allFamilies();
  const famOpts = sel => `<option value="">Alap betűtípus</option><optgroup label="Képletbarát betűtípusok">${fams.math.map(([f, l]) => `<option value="${f}"${f === sel ? ' selected' : ''}>${l}</option>`).join('')}</optgroup><optgroup label="Egyéb betűtípusok">${fams.other.map(([f, l]) => `<option value="${f}"${f === sel ? ' selected' : ''}>${l}</option>`).join('')}</optgroup>`;
  $('#styleRows').innerHTML = STYLE_ROWS.map(([k, label, hint]) => {
    const st = tpl.styles[k], b = `styles.${k}`, open = openStyle === k;
    const num = (key, lab, step, min, max, unit) => `<label class="fld">${lab}<span class="unitin"><input type="number" step="${step}"${min != null ? ` min="${min}"` : ''}${max != null ? ` max="${max}"` : ''} data-k="${b}.${key}">${unit ? `<i>${unit}</i>` : ''}</span></label>`;
    return `<div class="strow stcard${open ? ' open' : ''}" data-style="${k}">
      <button class="sthead sttoggle" data-sttoggle="${k}"><span class="chev">${svg('chev')}</span><b>${label}</b>${hint ? `<span class="phint">${hint}</span>` : ''}<span class="stprev" style="font-weight:${st.bold ? 700 : 400};font-style:${st.italic ? 'italic' : 'normal'};color:${esc(st.color)}">Aa</span></button>
      <div class="stbody">
        <label class="fld full">Betűtípus<select data-k="${b}.font">${famOpts(st.font)}</select></label>
        <div class="stctl"><input type="number" class="stsize" min="5" max="96" step="0.5" data-k="${b}.size" title="Betűméret (pt)"><span class="unit">pt</span>
          <label class="colbtn btn" title="Betűszín"><input type="color" class="hidecolor" data-k="${b}.color"><i class="dot fill" style="--c:${esc(st.color)}"></i>Szín</label>
          ${['bold', 'italic', 'underline'].map(t => `<button class="tb${st[t] ? ' on' : ''}" data-stt="${t}" data-st="${k}" title="${{ bold: 'Félkövér', italic: 'Dőlt', underline: 'Aláhúzott' }[t]}">${{ bold: '<b>B</b>', italic: '<i>I</i>', underline: '<u>U</u>' }[t]}</button>`).join('')}</div>
        <div class="stctl" style="margin-top:6px">${ALIGNS.map(([v, ic, t]) => `<button class="tb${(st.align || 'left') === v ? ' on' : ''}" data-stalign="${v}" data-st="${k}" title="${t}">${svg(ic)}</button>`).join('')}
          <label class="colbtn btn" title="Sorárnyék (a bekezdés sorai mögött)" data-none="Nincs sorárnyék"><input type="color" class="hidecolor" data-k="${b}.shade"><i class="dot fill${st.shade ? '' : ' none'}" style="--c:${esc(st.shade || 'transparent')}"></i>Sorárnyék</label></div>
        <div class="fgrid" style="margin-top:8px">
          ${num('line', 'Sorköz', 0.05, 0.8, 4, '')}${num('letter', 'Betűköz', 0.1, -3, 10, 'pt')}
          ${num('spaceBefore', 'Térköz előtte', 1, 0, 72, 'pt')}${num('spaceAfter', 'Térköz utána', 1, 0, 72, 'pt')}
          ${num('indentLeft', 'Bal behúzás', 0.25, 0, 10, 'cm')}${num('indentRight', 'Jobb behúzás', 0.25, 0, 10, 'cm')}
          <label class="fld">Első sor<select data-flkind="${k}"><option value="none"${!+st.firstLine ? ' selected' : ''}>Nincs</option><option value="first"${+st.firstLine > 0 ? ' selected' : ''}>Első sor beljebb</option><option value="hang"${+st.firstLine < 0 ? ' selected' : ''}>Függő</option></select></label>
          <label class="fld">Mértéke<span class="unitin"><input type="number" step="0.25" min="0" max="5" data-flval="${k}" value="${Math.abs(+st.firstLine || 0) || ''}"><i>cm</i></span></label>
        </div>
        <div class="sttabs"><span class="sttl">Tabulátorok</span>${(st.tabs || []).map((t, ti) => `<span class="stt">${String(t.pos).replace('.', ',')} cm ${{ left: 'balra', center: 'középre', right: 'jobbra' }[t.align] || 'balra'}${t.leader ? (t.leader === 'dot' ? ', pontozott' : ', vonallal') : ''}<button class="tb mini" data-sttabdel="${k}:${ti}" title="Törlés">✕</button></span>`).join('') || '<span class="phint" style="display:inline">nincs (1,25 cm-enként)</span>'}
          <span class="sttadd"><input type="number" step="0.25" min="0.25" placeholder="cm" data-sttabpos="${k}"><select data-sttabal="${k}"><option value="left">balra</option><option value="center">középre</option><option value="right">jobbra</option></select><select data-sttablead="${k}"><option value="">üres</option><option value="dot">pontozott</option><option value="line">vonal</option></select><button class="btn mini" data-sttabadd="${k}">Hozzáadás</button></span></div>
        <label class="chk" style="margin-top:8px"><input type="checkbox" data-k="${b}.keepNext"> Együtt a következő bekezdéssel</label>
        <label class="chk" style="margin-top:4px"><input type="checkbox" data-k="${b}.contextual"> Nincs térköz az azonos stílusú bekezdések között</label>
        ${k === 'p' ? `<label class="chk" style="margin-top:4px"><input type="checkbox" data-k="lists.contextual"> Nincs térköz a listaelemek között</label>
        <label class="chk" style="margin-top:4px" title="A sorok végén a hosszú szavak a magyar elválasztási szabályok szerint megtörhetnek. A szöveg nem változik, csak a tördelése."><input type="checkbox" data-k="hyphenate"> Automatikus elválasztás</label>` : ''}
        ${k === 'p' ? `<div class="fgrid" style="margin-top:8px">
          <label class="fld">Felsorolásjel<select data-k="lists.bullet">${['•', '◦', '▪', '–', '➤', '➔', '✓', '★', '◆', '❖', '☐', '→'].map(c => `<option>${c}</option>`).join('')}<option value="matekos">∞ Matekos végtelen</option></select></label>
          <label class="fld">Számozás<select data-k="lists.num"><option value="decimal">1. 2. 3.</option><option value="decimal-paren">1) 2) 3)</option><option value="lower-alpha">a) b) c)</option><option value="upper-alpha">A. B. C.</option><option value="lower-roman">i. ii. iii.</option><option value="upper-roman">I. II. III.</option></select></label>
        </div><div class="phint">Az új listák ezzel a jellel / számozással indulnak.</div>` : ''}
      </div></div>`;
  }).join('') + capCard(famOpts);
}
/** The style card of the picture captions (as the paragraph styles, with what a caption can have). */
function capCard(famOpts) {
  const c = tpl.cap || (tpl.cap = {}), open = openStyle === 'cap';
  return `<div class="strow stcard${open ? ' open' : ''}" data-style="cap">
    <button class="sthead sttoggle" data-sttoggle="cap"><span class="chev">${svg('chev')}</span><b>Képfelirat</b><span class="phint">a képek fölötti és alatti szöveg</span><span class="stprev" style="font-weight:${c.bold ? 700 : 400};font-style:${c.italic ? 'italic' : 'normal'};text-decoration:${c.underline ? 'underline' : 'none'};color:${esc(c.color || '#59616b')}">Aa</span></button>
    <div class="stbody">
      <label class="fld full">Betűtípus<select data-k="cap.font">${famOpts(c.font)}</select></label>
      <div class="stctl"><input type="number" class="stsize" min="5" max="30" step="0.5" data-k="cap.size" title="Betűméret (pt)"><span class="unit">pt</span>
        <label class="colbtn btn" title="Betűszín"><input type="color" class="hidecolor" data-k="cap.color"><i class="dot fill" style="--c:${esc(c.color || '#59616b')}"></i>Szín</label>
        ${['bold', 'italic', 'underline'].map(t => `<button class="tb${c[t] ? ' on' : ''}" data-capt="${t}" title="${{ bold: 'Félkövér', italic: 'Dőlt', underline: 'Aláhúzott' }[t]}">${{ bold: '<b>B</b>', italic: '<i>I</i>', underline: '<u>U</u>' }[t]}</button>`).join('')}</div>
      <div class="phint" style="margin-top:6px">A felirat a kép szélességében, középre igazítva áll, és a képpel együtt mozog.</div>
    </div></div>`;
}
{ const fams = allFamilies(), o = list => list.map(([f, l]) => `<option value="${f}">${l}</option>`).join('');
  for (const sel of $$('.hffont')) sel.innerHTML = `<option value="">Alap betűtípus</option><optgroup label="Képletbarát betűtípusok">${o(fams.math)}</optgroup><optgroup label="Egyéb betűtípusok">${o(fams.other)}</optgroup>`; }
$('#tplFont').innerHTML = Object.entries(FONT_SETS).map(([k, f]) => `<option value="${k}">${f.label} – ${f.note}</option>`).join('');
/* header texts for page ranges */
function renderHfRanges() {
  const box = $('#hfRangeList'); if (!box) return;
  const rs = tpl.hfRanges || (tpl.hfRanges = []);
  box.innerHTML = rs.map((r, k) => `<div class="hfr" data-r="${k}"><input type="number" min="1" data-f="from" value="${+r.from || 1}" title="Első oldal"><span>–</span><input type="number" min="1" data-f="to" value="${+r.to || ''}" title="Utolsó oldal"><input type="text" data-f="l" value="${esc(r.l || '')}" placeholder="bal"><input type="text" data-f="c" value="${esc(r.c || '')}" placeholder="közép"><input type="text" data-f="r" value="${esc(r.r || '')}" placeholder="jobb"><button class="tb mini" data-del title="Törlés">✕</button><select data-f="par" class="hfrpar" title="Mely oldalakra vonatkozik a tartományon belül"><option value="both"${!r.par || r.par === 'both' ? ' selected' : ''}>minden oldalra</option><option value="odd"${r.par === 'odd' ? ' selected' : ''}>csak a páratlan oldalakra</option><option value="even"${r.par === 'even' ? ' selected' : ''}>csak a páros oldalakra</option></select></div>`).join('');
}
document.addEventListener('change', e => {
  const row = e.target.closest && e.target.closest('#hfRangeList .hfr'); if (!row) return;
  const r = tpl.hfRanges[+row.dataset.r], f = e.target.dataset.f; if (!r || !f) return;
  r[f] = f === 'from' || f === 'to' ? (+e.target.value || null) : e.target.value;
  if (f === 'par' && r.par === 'both') delete r.par;
  tplChanged();
});
document.addEventListener('click', e => {
  if (e.target.closest && e.target.closest('#hfRangeAdd')) {
    const sp = Math.max(1, Math.round(+tpl.startPage || 1));
    (tpl.hfRanges = tpl.hfRanges || []).push({ from: sp, to: sp + Math.max(1, pageCount) - 1, l: '', c: '', r: '', ...(tpl.oddEven && (hfVariant === 'odd' || hfVariant === 'even') ? { par: hfVariant } : {}) });
    renderHfRanges(); tplChanged(); return;
  }
  const d = e.target.closest && e.target.closest('#hfRangeList [data-del]'); if (!d) return;
  tpl.hfRanges.splice(+d.closest('.hfr').dataset.r, 1); renderHfRanges(); tplChanged();
});
/* every slider of the template panel has a number box (with arrows) beside it, one slider per row */
function sliderValues() {
  for (const r of $$('#props input[type=range]')) {
    if (!r.parentElement.classList.contains('rvrow')) {
      const lab = r.closest('label'); if (lab) lab.classList.add('full');
      const row = document.createElement('span'); row.className = 'rvrow';
      r.replaceWith(row); row.appendChild(r);
      const pct = /opacity/.test(r.dataset.k || '');
      const n = document.createElement('input'); n.type = 'number'; n.className = 'rvnum';
      n.min = pct ? Math.round(+r.min * 100) : r.min; n.max = pct ? Math.round(+r.max * 100) : r.max; n.step = pct ? 1 : r.step;
      const u = document.createElement('span'); u.className = 'rvu';
      u.textContent = pct ? '%' : /angle|Angle/.test(r.dataset.k) ? '°' : /imgWidth/.test(r.dataset.k) ? '%' : /size/.test(r.dataset.k) ? 'pt' : '';
      row.append(n, u);
      r.addEventListener('input', () => showRv(r));
      n.addEventListener('change', () => {
        let v = +String(n.value).replace(',', '.'); if (!Number.isFinite(v)) return;
        if (pct) v = v / 100;
        r.value = Math.min(+r.max, Math.max(+r.min, v));
        r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
    showRv(r);
  }
}
function showRv(r) {
  const n = r.parentElement.querySelector('.rvnum'); if (!n || document.activeElement === n) return;
  n.value = /opacity/.test(r.dataset.k || '') ? Math.round(+r.value * 100) : r.value;
}
function fillPanel() {
  renderHfRanges();
  queueMicrotask(sliderValues);
  hfTabs(); styleRows(); presetName();
  for (const el of $$('#props [data-k]')) {
    const v = getPath(tpl, el.dataset.k);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'radio') el.checked = el.value === v;
    else el.value = v ?? '';
  }
  $('#hcDot').style.setProperty('--c', tpl.headerColor); $('#fcDot').style.setProperty('--c', tpl.footerColor);
  for (const b of $$('[data-edithf]')) { const on = !!hfOpen && hfOpen.kind === b.dataset.edithf; b.classList.toggle('primary', on); b.textContent = on ? 'Kész' : (b.dataset.edithf === 'header' ? 'Élőfej szerkesztése' : 'Élőláb szerkesztése'); }
  $('#wmThumb').src = tpl.wm.img || ''; $('#wmThumb').hidden = !tpl.wm.img;
  $('#wmText').hidden = tpl.wm.type !== 'text';
  $('#wmImage').hidden = tpl.wm.type !== 'image';
  $('#wmOpacity').hidden = tpl.wm.type === 'none';
  for (const el of $$('#props [data-custom]')) el.hidden = tpl.page !== 'custom';
  $$('[data-mirror-label]').forEach(s => { s.textContent = tpl.mirror ? (s.dataset.mirrorLabel === 'left' ? 'Belső margó (mm)' : 'Külső margó (mm)') : (s.dataset.mirrorLabel === 'left' ? 'Bal margó (mm)' : 'Jobb margó (mm)'); });
}
function tplChanged() { markDirty(); applyTpl(); saveSoon(); noteTplChange(); }
// Deduplicate large base64 images (watermarks, header/footer logos) inside template undo snapshots so tplUndo stays lightweight
const TPL_MEDIA_REF = '__tplmedia__:';
let tplMediaToId = new Map(), tplIdToMedia = new Map(), tplMediaSeq = 0;
function tplState() {
  return JSON.stringify({ tpl, customTpl }, (k, v) => {
    if (typeof v === 'string' && v.length >= 2000 && v.startsWith('data:')) {
      let id = tplMediaToId.get(v);
      if (!id) { id = String(++tplMediaSeq); tplMediaToId.set(v, id); tplIdToMedia.set(id, v); }
      return TPL_MEDIA_REF + id;
    }
    return v;
  });
}
function parseTplState(state) {
  return JSON.parse(state, (k, v) => (typeof v === 'string' && v.startsWith(TPL_MEDIA_REF)) ? (tplIdToMedia.get(v.slice(TPL_MEDIA_REF.length)) ?? '') : v);
}
// Track exact text undo/redo steps on top of template history entries so unifiedUndo/Redo keep working past ProseMirror's 100-step depth cap
queueMicrotask(() => {
  const histHead = st => {
    const hp = st.plugins.find(p => p.key && p.key.startsWith('history$'));
    const hs = hp && hp.getState(st);
    const items = hs && hs.done && hs.done.items;
    return items && items.values ? items.values[items.values.length - 1] : null;
  };
  editor.registerPlugin(new Plugin({
    state: {
      init: () => null,
      apply(tr, _prev, oldState, newState) {
        if (!tr.docChanged || tr.getMeta('addToHistory') === false) return null;
        const hm = tr.getMeta('history$');
        if (hm) {
          if (hm.redo) {
            if (tplUndo.length) tplUndo[tplUndo.length - 1].editsAfter++;
            if (tplRedo.length && tplRedo[tplRedo.length - 1].redosAfter > 0) tplRedo[tplRedo.length - 1].redosAfter--;
          } else {
            if (tplUndo.length && tplUndo[tplUndo.length - 1].editsAfter > 0) tplUndo[tplUndo.length - 1].editsAfter--;
            if (tplRedo.length) tplRedo[tplRedo.length - 1].redosAfter++;
          }
          return null;
        }
        const top = tplUndo[tplUndo.length - 1];
        if (top) {
          const d0 = undoDepth(oldState), d1 = undoDepth(newState);
          if (top.closed || d1 > d0 || (d0 >= 100 && histHead(newState) !== histHead(oldState))) {
            top.editsAfter++;
            top.closed = false;
          }
        }
        return null;
      }
    }
  }));
});
/** A new document (opened, new, imported): the template history starts again. */
function resetTplHistory() {
  tplMediaToId = new Map(); tplIdToMedia = new Map();
  tplSaved = tplState(); tplUndo = []; tplRedo = [];
}
/** The template was changed: one undo step (a dragged slider or quick typing in a box counts as one). */
function noteTplChange() {
  if (tplRestoring) return;
  const now = tplState(); if (now === tplSaved) return;
  const last = tplUndo[tplUndo.length - 1], t = Date.now();
  if (last && t - last.at < 800 && last.editsAfter === 0) last.at = t;
  else {
    tplUndo.push({ before: tplSaved, editsAfter: 0, closed: true, at: t }); if (tplUndo.length > 100) tplUndo.shift();
    try { editor.view.dispatch(closeHistory(editor.state.tr)); } catch (e) { /* text typed after this is a step of its own */ }
  }
  tplSaved = now; tplRedo = [];
  updateToolbar();
}
function restoreTpl(state) {
  tplRestoring = true;
  try {
    if (hfOpen) closeHF();
    const st = parseTplState(state);
    tpl = normalizeTpl(st.tpl); customTpl = st.customTpl || null;
    fillPanel(); applyTpl(true); markDirty(); saveSoon();
  } finally { tplRestoring = false; }
  tplSaved = tplState(); updateToolbar();
}
function unifiedUndo() {
  const top = tplUndo[tplUndo.length - 1];
  if (top && (top.editsAfter <= 0 || undoDepth(editor.state) === 0)) {
    tplUndo.pop(); tplRedo.push({ after: tplSaved, redosAfter: 0 });
    restoreTpl(top.before); toast('Sablonmódosítás visszavonva'); return true;
  }
  return editor.chain().focus(null, { scrollIntoView: false }).undo().run();
}
function unifiedRedo() {
  const top = tplRedo[tplRedo.length - 1];
  if (top && (top.redosAfter <= 0 || redoDepth(editor.state) === 0)) {
    tplRedo.pop(); tplUndo.push({ before: tplSaved, editsAfter: 0, closed: true, at: 0 });
    restoreTpl(top.after); toast('Sablonmódosítás újra'); return true;
  }
  return editor.chain().focus(null, { scrollIntoView: false }).redo().run();
}
function onPanelInput(e) {
  const el = e.target;
  if (el.dataset && (el.dataset.flkind || el.dataset.flval)) {          // style: first line indent / hanging indent
    const key = el.dataset.flkind || el.dataset.flval, st = tpl.styles[key], card = el.closest('.stcard');
    const kind = card.querySelector('[data-flkind]').value, v = Math.min(5, Math.max(0, parseFloat(String(card.querySelector('[data-flval]').value).replace(',', '.')) || 0));
    const oldHang = +st.firstLine < 0 ? -st.firstLine : 0, base = Math.max(0, (+st.indentLeft || 0) - oldHang);
    if (kind === 'none' || !v) { st.firstLine = 0; st.indentLeft = base; }
    else if (kind === 'first') { st.firstLine = v; st.indentLeft = base; }
    else { st.firstLine = -v; st.indentLeft = base + v; }
    const il = card.querySelector(`[data-k="styles.${key}.indentLeft"]`); if (il) il.value = st.indentLeft;
    tplChanged(); return;
  }
  const k = el.dataset && el.dataset.k; if (!k) return;
  if (el.tagName === 'TEXTAREA') { setPath(tpl, k, el.value); tplChanged(); return; }
  let v = el.type === 'checkbox' ? el.checked : (el.type === 'number' || el.type === 'range') ? parseFloat(el.value) : el.value;
  if (typeof v === 'number' && !Number.isFinite(v)) return;
  if (el.type === 'radio' && !el.checked) return;
  if (typeof v === 'number') {
    const min = el.min !== '' ? parseFloat(el.min) : -Infinity;
    const max = el.max !== '' ? parseFloat(el.max) : Infinity;
    // On final change (or for style size/line that must never hit 0), enforce bounds so layout cannot collapse
    if (e.type === 'change' || el.type === 'range' || /^styles\.\w+\.(size|line)$/.test(k)) {
      const clamped = Math.max(min, Math.min(max, v));
      if (clamped !== v) { v = clamped; if (e.type === 'change') el.value = String(clamped); }
    } else if (v < min || v > max) {
      return;  // still typing a multi-digit number: wait for valid range or change event
    }
  }
  setPath(tpl, k, v);
  if (/^(margins\.|gutter$|pageW$|pageH$)/.test(k) && e.type === 'change') {
    tpl = normalizeTpl(tpl);
    fillPanel();
  }
  if (el.type === 'color') { const dot = el.parentElement.querySelector('.dot'); if (dot) dot.style.setProperty('--c', v); }
  if (k === 'oddEven' || k === 'firstDiff' || k === 'mirror' || k === 'wm.type' || k === 'page') fillPanel();
  if ((/^styles\.\w+\.font$/.test(k) || /^(header|footer)Font$/.test(k) || k === 'cap.font') && v) loadTextFamily(v).then(() => relayout(30));
  if (k === 'oddEven' || k === 'firstDiff') { if (hfOpen) closeHF(); }
  tplChanged();
}
props.addEventListener('input', onPanelInput);
props.addEventListener('change', onPanelInput);
props.addEventListener('click', e => {
  // tab stops of a paragraph style
  const ta = e.target.closest('[data-sttabadd]'), td = e.target.closest('[data-sttabdel]');
  if (ta) {
    const k = ta.dataset.sttabadd, card = ta.closest('.stcard'), v = parseFloat(String(card.querySelector('[data-sttabpos]').value).replace(',', '.'));
    if (!(v > 0 && v < 60)) return;
    const st = tpl.styles[k]; st.tabs = [...(st.tabs || []).filter(t => t.pos !== v), { pos: v, align: card.querySelector('[data-sttabal]').value, ...(card.querySelector('[data-sttablead]').value ? { leader: card.querySelector('[data-sttablead]').value } : {}) }].sort((a, b) => a.pos - b.pos);
    fillPanel(); tplChanged(); relayout(0); return;
  }
  if (td) { const [k, i] = td.dataset.sttabdel.split(':'); tpl.styles[k].tabs.splice(+i, 1); fillPanel(); tplChanged(); relayout(0); return; }
  const tg = e.target.closest('[data-sttoggle]');
  if (tg) { openStyle = openStyle === tg.dataset.sttoggle ? '' : tg.dataset.sttoggle; for (const c of $$('#styleRows .stcard')) c.classList.toggle('open', c.dataset.style === openStyle); return; }
  const al = e.target.closest('[data-stalign]');
  if (al) { tpl.styles[al.dataset.st].align = al.dataset.stalign; for (const x of al.parentElement.querySelectorAll('[data-stalign]')) x.classList.toggle('on', x === al); tplChanged(); return; }
  const cb = e.target.closest('[data-capt]');
  if (cb) { const c = tpl.cap; c[cb.dataset.capt] = !c[cb.dataset.capt]; cb.classList.toggle('on', c[cb.dataset.capt]); tplChanged(); return; }
  const b = e.target.closest('[data-stt]'); if (!b) return;
  const st = tpl.styles[b.dataset.st]; st[b.dataset.stt] = !st[b.dataset.stt]; b.classList.toggle('on', st[b.dataset.stt]); tplChanged();
});
$('#hfTabs').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { const was = hfOpen && hfOpen.kind; hfVariant = b.dataset.v; if (hfOpen) closeHF(); fillPanel(); if (was) editHF(was, hfVariant); } });
$('#hfEditor').addEventListener('click', e => {
  const p = e.target.closest('[data-pickimg]'), c = e.target.closest('[data-clearimg]');
  if (p) pickImage(1600, url => { setPath(tpl, p.dataset.pickimg, url); fillPanel(); tplChanged(); });
  if (c) { setPath(tpl, c.dataset.clearimg, ''); fillPanel(); tplChanged(); }
});
$('#wmPick').addEventListener('click', () => pickImage(2400, url => { tpl.wm.img = url; tpl.wm.type = 'image'; fillPanel(); tplChanged(); }));
$('#wmClear').addEventListener('click', () => { tpl.wm.img = ''; fillPanel(); tplChanged(); });
const startTpl = () => normalizeTpl(DEFAULT_TPL);

/* ready-made templates: red box at the top of the template panel (like Matekos Prezi); the locked ones come later.
   Below them: save the current settings into a template file (.mdsab) and use one (at most one per document). */
const PRESETS = [['ures', 'Sima', false, '#ffffff', '#da291c'], ['feladatsor', 'Feladatsor', false, '#f4f6f8', '#1f5f74'], ['kiadvany', 'Kiadvány', true, '#fdf3d7', '#b7950b'], ['pre', 'Pré', true, '#ece6f5', '#7d3c98']];
let customTpl = null;               // {name, tpl}: the template file used in this document
const presetLabel = () => tpl.preset === 'custom' && customTpl ? customTpl.name : (PRESETS.find(p => p[0] === tpl.preset) || PRESETS[0])[1];
function presetName() {
  $('#tplName').textContent = presetLabel();
  const cards = PRESETS.map(([k, l, locked, a, b]) => `<button class="pbcard${tpl.preset === k ? ' on' : ''}${locked ? ' locked' : ''}" data-preset="${k}" title="${locked ? 'Hamarosan' : l}"><i style="--a:${a};--b:${b}"></i><span>${locked ? svg('lock') : ''}${l}</span>${locked ? '<small>hamarosan</small>' : ''}</button>`);
  if (customTpl) cards.push(`<button class="pbcard custom${tpl.preset === 'custom' ? ' on' : ''}" data-preset="custom" title="Sablonfájlból: ${esc(customTpl.name)}"><i style="--a:#ffffff;--b:#2e4a9e"></i><span>${esc(customTpl.name)}</span><small>sablonfájlból</small></button>`);
  $('#presetBox').innerHTML = `<div class="pbhead"><b>Sablonok</b></div><div class="pbgrid">${cards.join('')}</div>
    <div class="pbfile">${tpl.preset === 'custom' && customTpl ? `<button class="btn primary" id="tplUpdate" title="A sablonfájl felülírása a mostani beállításokkal (különben a változások csak ebbe a dokumentumba kerülnek)">Sablonfájl frissítése</button>` : ''}<button class="btn" id="tplToFile" title="A jobb oldali panel minden beállítása – az élőfejjel és az élőlábbal együtt – egy Matekos Doksi Sablon fájlba">Sablon létrehozása</button><button class="btn" id="tplFromFile" title="Egy Matekos Doksi Sablon fájl használata ebben a dokumentumban">Sablonfájl importálása…</button></div>`;
}
$('#presetBox').addEventListener('click', async e => {
  if (e.target.closest('#tplUpdate')) {
    if (!customTpl) return;
    safeFlushHF();
    try {
      const t = JSON.parse(JSON.stringify(tpl)); delete t.preset;
      let n = null;
      if (customTpl.path) {
        try { n = await updateTemplateFile(customTpl.path, { name: customTpl.name, tpl: t }); }
        catch (err) {
          // Path from another machine or outside scope: fall back to a Save As dialog for the template
          n = await saveTemplateFile({ name: customTpl.name, tpl: t }, customTpl.name);
          if (n) customTpl.path = templateFilePath();
        }
      } else {
        n = await saveTemplateFile({ name: customTpl.name, tpl: t }, customTpl.name);
        if (n) customTpl.path = templateFilePath();
      }
      if (n) { customTpl.tpl = t; markDirty(); saveSoon(); toast('Sablonfájl frissítve: ' + n); }
    } catch (err) { toast('A sablonfájl frissítése nem sikerült: ' + errText(err)); }
    return;
  }
  if (e.target.closest('#tplToFile')) {
    safeFlushHF();
    try {
      const t = JSON.parse(JSON.stringify(tpl)); delete t.preset;
      const n = await saveTemplateFile({ name: customTpl && tpl.preset === 'custom' ? customTpl.name : docTitle() + ' sablon', tpl: t }, (customTpl && tpl.preset === 'custom' ? customTpl.name : docTitle() + ' sablon'));
      if (n) {
        if (customTpl && tpl.preset !== 'custom' && !await confirmBox(`A dokumentumban már van egy sablonfájl („${customTpl.name}”). Egyszerre csak egy lehet – ez lép a helyére: „${n.replace(/\.mdsab$/i, '')}”?`, 'Csere')) { toast('Sablon elmentve: ' + n); return; }
        customTpl = { name: n.replace(/\.mdsab$/i, ''), tpl: t, path: templateFilePath() }; tpl.preset = 'custom'; presetName(); markDirty(); saveSoon(); noteTplChange();
        toast('Sablon elmentve és használatban: ' + n);
      }
    } catch (err) { toast('A sablon mentése nem sikerült: ' + errText(err)); }
    return;
  }
  if (e.target.closest('#tplFromFile')) {
    let r;
    try { r = await openTemplateFile(); } catch (err) { toast(errText(err)); return; }
    if (!r) return;
    if (customTpl && !await confirmBox(`A dokumentumban már van egy sablonfájl („${customTpl.name}”). Egyszerre csak egy lehet – lecseréled erre: „${r.name.replace(/\.mdsab$/i, '')}”?`, 'Csere')) return;
    if (hfOpen) closeHF();
    customTpl = { name: r.name.replace(/\.mdsab$/i, ''), tpl: r.data.tpl, path: templateFilePath() };
    tpl = normalizeTpl(JSON.parse(JSON.stringify(customTpl.tpl))); tpl.preset = 'custom';
    fillPanel(); markDirty(); applyTpl(true); saveSoon(); noteTplChange();
    if (tpl.headerFont) loadTextFamily(tpl.headerFont).then(() => relayout(30));
    if (tpl.footerFont && tpl.footerFont !== tpl.headerFont) loadTextFamily(tpl.footerFont).then(() => relayout(30));
    toast('Sablonfájl használatban: ' + customTpl.name);
    return;
  }
  const b = e.target.closest('[data-preset]'); if (!b) return;
  if (b.classList.contains('locked')) { toast('Ez a sablon hamarosan érkezik.'); return; }
  if (b.dataset.preset === tpl.preset) return;
  const label = b.dataset.preset === 'custom' ? customTpl.name : (PRESETS.find(p => p[0] === b.dataset.preset) || [])[1];
  if (!await confirmBox(`A(z) „${label}” sablon lép a mostani helyére (oldal, élőfej és élőláb, vízjel, szövegstílusok)${b.dataset.preset === 'ures' ? ' – a dokumentum formázása az alapbeállításra áll vissza' : ''}. A dokumentum szövege megmarad. Folytatod?`, 'Sablon alkalmazása')) return;
  if (hfOpen) closeHF();
  let src = DEFAULT_TPL;
  if (b.dataset.preset === 'custom') src = JSON.parse(JSON.stringify(customTpl.tpl));
  else if (b.dataset.preset !== 'ures') {                    // a ready-made template of the app (public/presets)
    try {
      let r = await fetch(`./presets/${b.dataset.preset}.mdsab`);
      if (!r.ok) r = await fetch(`/presets/${b.dataset.preset}.mdsab`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const parsed = await r.json();
      if (!parsed || !parsed.tpl) throw new Error('Érvénytelen sablonfájl');
      src = parsed.tpl;
    } catch (err) {
      toast('A sablon nem tölthető be: ' + errText(err));
      return;
    }
  }
  tpl = normalizeTpl(src); tpl.preset = b.dataset.preset;
  fillPanel(); markDirty(); applyTpl(true); saveSoon(); noteTplChange();
  if (tpl.headerFont) loadTextFamily(tpl.headerFont).then(() => relayout(30));
  if (tpl.footerFont && tpl.footerFont !== tpl.headerFont) loadTextFamily(tpl.footerFont).then(() => relayout(30));
  toast('Sablon: ' + presetLabel());
});

