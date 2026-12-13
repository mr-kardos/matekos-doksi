/* left panel: collapse / open */
function pagesVisible(v) { mainEl.classList.toggle('nopages', !v); document.body.classList.toggle('nopages-on', !v); lsSet('matekosdoksi.pages', v ? '1' : '0'); applyZoom(); if (v) thumbsSoon(true); }
$('#pagesX').addEventListener('click', () => pagesVisible(false));
$('#pagesOpen').addEventListener('click', () => pagesVisible(true));
let secState = {}; try { secState = JSON.parse(lsGet(LSK.sections) || '{}'); } catch (e) { secState = {}; }
for (const sec of $$('#props .psec')) sec.classList.toggle('closed', !!secState[sec.dataset.sec]);
props.addEventListener('click', e => {
  const t = e.target.closest('[data-sec-toggle]'); if (!t) return;
  const k = t.dataset.secToggle; secState[k] = !secState[k]; lsSet(LSK.sections, JSON.stringify(secState));
  t.closest('.psec').classList.toggle('closed', !!secState[k]);
});

/* page list: a live miniature of every page; click = go to the page */
let thumbT = 0, curPage = 0;
function thumbsSoon(now) { clearTimeout(thumbT); thumbT = setTimeout(() => { renderThumbs(); renderHeads(); }, now ? 0 : 1200); }
/* the left panel's other view: the headings of the document (Főcím, Cím, Alcím) with their page – a click goes there */
let navMode = load('matekosdoksi.nav') === 'heads' ? 'heads' : 'pages';
function setNav(m) {
  navMode = m; store('matekosdoksi.nav', m);
  $('#navLabel').textContent = m === 'heads' ? 'Címsorok' : 'Oldalak';
  plist.hidden = m !== 'pages'; $('#hlist').hidden = m !== 'heads';
  if (m === 'heads') renderHeads(); else thumbsSoon(true);
}
function renderHeads() {
  const box = $('#hlist'); if (box.hidden || !$('#home').hidden || mainEl.classList.contains('nopages')) return;
  const g = geometry(tpl), dom = editor.view.dom, top0 = dom.getBoundingClientRect().top, out = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name !== 'heading') return;
    let text = ''; n.forEach(c => { text += c.isText ? c.text : c.type.name === 'math' ? ' … ' : c.type.name === 'tab' ? ' ' : ''; });
    text = text.replace(/\s+/g, ' ').trim(); if (!text) return false;
    let pg = 0; try { pg = Math.max(0, Math.floor(((editor.view.coordsAtPos(pos + 1).top - top0) / scale + g.mt) / g.P)); } catch (e) { /* not laid out yet */ }
    out.push(`<button class="hl l${n.attrs.level}" data-hpos="${pos}" title="${esc(text)}"><span>${esc(text)}</span><i>${pg + (+tpl.startPage || 1)}</i></button>`);
    return false;
  });
  box.innerHTML = out.join('') || '<div class="phint" style="padding:8px 12px">Nincs címsor a dokumentumban. A Főcím, Cím és Alcím stílusú bekezdések jelennek meg itt.</div>';
}
queueMicrotask(() => {
  $('#navToggle').onclick = () => setNav(navMode === 'heads' ? 'pages' : 'heads');
  $('#hlist').addEventListener('click', e => {
    const b = e.target.closest('[data-hpos]'); if (!b) return;
    const pos = Math.min(+b.dataset.hpos + 1, editor.state.doc.content.size);
    try {
      const c = editor.view.coordsAtPos(pos), wr = ws.getBoundingClientRect();
      glideTo(ws, ws.scrollTop + (c.top - wr.top) - 40);
      editor.chain().setTextSelection(pos).focus(null, { scrollIntoView: false }).run();
    } catch (err) { /* the document changed meanwhile */ }
  });
  setNav(navMode);
});
/* Which blocks of the document changed since their miniature was drawn: every top-level block has a number that
   grows with each change inside it (text, formatting, page-break spacers, a picture's size…). */
const blockVer = new WeakMap(), blockId = new WeakMap(); let verSeq = 0, idSeq = 0;
const verOf = el => { let id = blockId.get(el); if (!id) blockId.set(el, id = ++idSeq); return id + '.' + (blockVer.get(el) || 0); };
queueMicrotask(() => {
  const dom = editor.view.dom;
  new MutationObserver(list => {
    for (const m of list) { let n = m.target; while (n && n.parentNode !== dom) n = n.parentNode; if (n) blockVer.set(n, ++verSeq); }
  }).observe(dom, { subtree: true, childList: true, attributes: true, characterData: true });
});
let thumbCache = [];                 // per page: {sig, node} – a page whose content did not change keeps its miniature
/* A page as a picture (the page miniatures, the two-page view): its sheet, the line shading, the blocks that reach
   into it (copies, exactly as laid out in the editor) and its free pictures / tables. */
/** What every page picture needs, measured once. */
function pageEnv() {
  const g = geometry(tpl), dom = editor.view.dom;
  const kids = Array.from(dom.children).map(c => ({ el: c, top: g.mt + c.offsetTop, bottom: g.mt + c.offsetTop + c.offsetHeight }));
  const sr0 = stack.getBoundingClientRect(), edr = dom.getBoundingClientRect();
  const pins = [...dom.querySelectorAll('.pinned')].map(el => {
    const er0 = el.getBoundingClientRect(), pg = Math.max(0, Math.min(pageCount - 1, Math.floor((er0.top - sr0.top) / scale / g.P)));
    const tx = (er0.left - edr.left) / scale, ty = (er0.top - sr0.top) / scale - (pg * g.P + g.mt);
    let top = el; while (top && top.parentNode !== dom) top = top.parentNode;
    return { el, pg, tx, ty, sig: (top ? verOf(top) : '') + '@' + Math.round(tx) + ',' + Math.round(ty) + ',' + Math.round(er0.width) };
  });
  const shade = [...$('#shadeLayer').children].map(d => ({ html: d.outerHTML, top: parseFloat(d.style.top), h: parseFloat(d.style.height) }));
  return { g, dom, kids, style: dom.getAttribute('style') || '', pins, shade, title: $('#docTitle').value };
}
/** The parts of page i, and a signature that changes when the page does. */
function pageParts(i, E) {
  const g = E.g, top = i * g.P, bot = top + g.H;
  const parts = E.kids.filter(c => c.bottom > top - 2 && c.top < bot + 2);
  const sheet = sheetHTML(i, pageCount, tpl, E.title, g, 0, 0);
  const bandsHTML = E.shade.filter(d => !(d.top + d.h < top - 2 || d.top > top + g.P + 2)).map(d => d.html).join('');   // bands without a place are kept on every page
  const myPins = E.pins.filter(x => x.pg === i);
  const sig = [g.W, g.H, g.sheetX(i), g.leftOf(i), i + (+tpl.startPage || 1), E.style, sheet, bandsHTML, parts.map(p => verOf(p.el) + '@' + Math.round(p.top)).join(','), myPins.map(x => x.sig).join(',')].join('|');
  return { parts, sheet, bandsHTML, myPins, sig };
}
/** The picture of page i: a .tpage element at the page's own size (scaled by its holder). */
function pagePicture(i, E, P) {
  const g = E.g, top = i * g.P;
  const tp = document.createElement('div');
  tp.className = 'tpage'; tp.style.width = g.W + 'px'; tp.style.height = g.H + 'px';
  tp.setAttribute('aria-hidden', 'true');
  tp.inert = true;
  tp.innerHTML = P.sheet;
  // line shading of this page
  const bands = document.createElement('div');
  bands.style.cssText = `position:absolute;left:${-g.sheetX(i)}px;top:${-i * g.P}px`;
  bands.innerHTML = P.bandsHTML;
  for (const d of bands.children) d.style.position = 'absolute';
  tp.appendChild(bands);
  // the blocks that reach into this page (exactly as laid out in the editor)
  if (P.parts.length) {
    const c = document.createElement('div');
    c.className = 'ProseMirror docbody'; c.setAttribute('style', E.style);
    c.style.position = 'absolute'; c.style.left = g.leftOf(i) + 'px'; c.style.top = (P.parts[0].top - top) + 'px'; c.style.minHeight = '0';
    for (const p of P.parts) c.appendChild(p.el.cloneNode(true));
    // free pictures / tables are placed on their page below; working marks and duplicate IDs are not part of the miniature
    for (const x of c.querySelectorAll('.pinned')) x.style.visibility = 'hidden';
    for (const x of c.querySelectorAll('[id]')) x.removeAttribute('id');
    for (const x of c.querySelectorAll('.spell-err,.find-hit,.tbl-active,.ProseMirror-selectednode')) x.classList.remove('spell-err', 'find-hit', 'cur', 'tbl-active', 'ProseMirror-selectednode');
    tp.appendChild(c);
  }
  // the free pictures / tables of this page, where they are on the page
  for (const { el, tx, ty } of P.myPins) {
    const cl = el.cloneNode(true);
    cl.removeAttribute('id');
    for (const x of cl.querySelectorAll('[id]')) x.removeAttribute('id');
    cl.classList.remove('ProseMirror-selectednode', 'tbl-active');
    const holder = document.createElement('div');
    holder.className = 'ProseMirror docbody'; holder.setAttribute('style', E.style);
    holder.style.position = 'absolute'; holder.style.left = g.leftOf(i) + 'px'; holder.style.top = g.mt + 'px'; holder.style.minHeight = '0'; holder.style.height = '0';
    cl.style.left = tx + 'px'; cl.style.top = ty + 'px'; cl.style.visibility = '';
    holder.appendChild(cl); tp.appendChild(holder);
  }
  return tp;
}
function renderThumbs() {
  if (!$('#home').hidden || plist.hidden || mainEl.classList.contains('nopages')) return;             // not shown (home screen, headings list, or collapsed left panel)
  const E = pageEnv(), g = E.g, dom = E.dom;
  plist.style.setProperty('--pw', g.W); plist.style.setProperty('--ph', g.H);
  const nodes = [];
  // open comments per page (where each comment's first highlighted part is); not shown while the comments are hidden
  const cmtN = {};
  if (cmtShown()) {
    const open = new Set(docComments.filter(c => !c.done).map(c => c.id)), seen = new Set(), st = stack.getBoundingClientRect();
    for (const el of dom.querySelectorAll('[data-cmt]')) for (const id of el.dataset.cmt.split(' ')) {
      if (!id || seen.has(id) || !open.has(id)) continue;
      const r = el.getBoundingClientRect(); if (!r.width && !r.height) continue;
      seen.add(id);
      const pg = Math.max(0, Math.min(pageCount - 1, Math.floor((r.top - st.top) / scale / g.P)));
      cmtN[pg] = (cmtN[pg] || 0) + 1;
    }
    const at = commentPlaces(), top0 = dom.getBoundingClientRect().top;          // anchors that are not drawn as an element
    for (const id of open) if (!seen.has(id) && at[id] != null) {
      try { const pg = Math.max(0, Math.min(pageCount - 1, Math.floor(((editor.view.coordsAtPos(at[id]).top - top0) / scale + g.mt) / g.P))); cmtN[pg] = (cmtN[pg] || 0) + 1; } catch (e) { /* skipped */ }
    }
  }
  const firstFrame = plist.querySelector('.frame');
  const knownK = firstFrame && firstFrame.clientWidth > 0 ? firstFrame.clientWidth / (g.W || 794) : 0;
  const cache = [];
  for (let i = 0; i < pageCount; i++) {
    const P = pageParts(i, E), sig = P.sig + '|' + (cmtN[i] || 0);
    const old = thumbCache[i];
    if (old && old.sig === sig) { old.node.classList.toggle('cur', i === curPage); nodes.push(old.node); cache[i] = old; continue; }
    const tp = pagePicture(i, E, P);
    if (knownK > 0) { tp._k = knownK; tp.style.transform = `scale(${knownK})`; }
    // Reuse the existing .thumb element in place so updating a page never shifts or jumps the left panel
    const t = old && old.node ? old.node : document.createElement('div');
    t.className = 'thumb' + (i === curPage ? ' cur' : ''); t.dataset.i = i;
    let no = t.querySelector(':scope > .no'), fr = t.querySelector(':scope > .frame');
    if (!no || !fr) {
      t.innerHTML = `<div class="no"></div><div class="frame"></div>`;
      no = t.querySelector(':scope > .no'); fr = t.querySelector(':scope > .frame');
    }
    no.textContent = String(i + (+tpl.startPage || 1));
    fr.replaceChildren(tp);
    if (cmtN[i]) fr.insertAdjacentHTML('beforeend', `<span class="cmtmark" title="${cmtN[i]} nyitott megjegyzés ezen az oldalon">${svg('comment')}${cmtN[i]}</span>`);
    nodes.push(t); cache[i] = { sig, node: t };
  }
  thumbCache = cache;
  nodes.forEach((n, i) => { const at = plist.children[i]; if (at !== n) { if (at) plist.insertBefore(n, at); else plist.appendChild(n); } });
  while (plist.children.length > nodes.length) plist.lastElementChild.remove();
  if (!knownK) fitThumbs();
  if (spreadOn) spreadSoon();
}
/** Miniature size follows the panel width at once (only a scale on each page picture – no re-render while dragging;
 *  a scale in a CSS variable on the list made the browser restyle everything inside every miniature). */
function fitThumbs() {
  const f = plist.querySelector('.frame'); if (!f) return;
  const k = f.clientWidth / (+plist.style.getPropertyValue('--pw') || 794);
  for (const tp of plist.querySelectorAll('.thumb .tpage')) if (tp._k !== k) { tp._k = k; tp.style.transform = `scale(${k})`; }
}
new ResizeObserver(fitThumbs).observe(plist);
plist.addEventListener('click', e => {
  const t = e.target.closest('.thumb'); if (!t) return;
  const g = geometry(tpl), i = +t.dataset.i;
  pickedAt = Date.now();
  const sp = spreadOn && spreadBox.querySelector(`.spage[data-i="${i}"]`);
  glideTo(ws, sp ? sp.offsetTop - 16 : outer.offsetTop + i * g.P * scale - 12);
  setCurPage(i);
});
function setCurPage(i) {
  if (i === curPage) return;
  curPage = i;
  for (const t of plist.children) t.classList.toggle('cur', +t.dataset.i === i);
  const el = plist.children[i]; if (el && !plist.hidden) keepVisible(plist, el);
}
let pickedAt = 0;
ws.addEventListener('scroll', () => {
  if (Date.now() - pickedAt < 900) return;                 // just clicked a page in the list
  if (spreadOn) {                                          // two pages in a row: the page nearest to the upper third
    const y = ws.scrollTop + ws.clientHeight * 0.35; let best = 0;
    for (const sp of spreadBox.children) if (sp.dataset.i && sp.offsetTop <= y) best = +sp.dataset.i;
    return setCurPage(best);
  }
  const g = geometry(tpl);
  if (ws.scrollTop + ws.clientHeight >= ws.scrollHeight - 2) return setCurPage(pageCount - 1);
  const y = (ws.scrollTop + ws.clientHeight * 0.35 - outer.offsetTop) / scale;
  setCurPage(Math.max(0, Math.min(pageCount - 1, Math.floor(y / g.P))));
}, { passive: true });

