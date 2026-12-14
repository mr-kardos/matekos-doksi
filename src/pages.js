import { MM, geometry, variantFor } from './template.js';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safeCssColor = (c, fb = '#59616b') => { const s = String(c ?? '').trim(); return /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.,%\s]+\)|[a-z]{3,20})$/i.test(s) ? s : fb; };
const safeCssFont = f => { const s = String(f ?? '').trim(); return /^[a-z0-9_-]{1,40}$/i.test(s) ? s : ''; };


/** HTML of the header/footer texts (rendered from their small documents by the app). */
let HF = {};
export function setHfHTML(map) { HF = map || {}; }
let PAGE0 = 1;                         // the number of the first page
export function setFirstPage(n) { PAGE0 = Math.max(1, Math.round(+n || 1)); }
const fill = (html, i, n, title) => String(html || '').replace(/\{page\}/g, i + PAGE0).replace(/\{pages\}/g, n + PAGE0 - 1)
  .replace(/\{date\}/g, esc(new Date().toLocaleDateString('hu-HU'))).replace(/\{title\}/g, esc(title));
function hfHTML(kind, v, slot, i, n, tpl, title, g) {
  const im = slot.img || {};
  const cells = (HF[kind] || {})[v] || {};
  const isH = kind === 'header', key = isH ? 'hdr' : 'ftr';
  // measured from the paper's edges; with mirrored margins hfLeft/hfRight swap on even pages and gutter is on the inside edge
  const gut = (+tpl.gutter || 0) * MM, insideLeft = !tpl.mirror || (i + Math.max(1, Math.round(+tpl.startPage || 1)) - 1) % 2 === 0;
  const hfL = +tpl.hfLeft || 0, hfR = +tpl.hfRight || 0;
  const L = (insideLeft ? hfL : hfR) * MM + (insideLeft ? gut : 0), R = (insideLeft ? hfR : hfL) * MM + (insideLeft ? 0 : gut);
  const size = isH ? tpl.headerSize : tpl.footerSize, color = safeCssColor(isH ? tpl.headerColor : tpl.footerColor), fam = safeCssFont(isH ? tpl.headerFont : tpl.footerFont);
  const anchor = isH ? `top:${tpl.headerDist * MM}px` : `bottom:${tpl.footerDist * MM}px`;
  const mid = Math.max(10, Math.min(80, +tpl.hfMid || 34)), side = (100 - mid) / 2;
  const pic = p => im[p] && im[p].src ? `<img class="hfimg" src="${esc(im[p].src)}" alt="" style="height:${(+im[p].h || 10) * MM}px">` : '';
  // pages with a header text of their own (page ranges in the template): that text instead of the usual one
  // a range can hold for every page, or only for the odd / even pages in it
  const pno = i + PAGE0, parOk = r => !r.par || r.par === 'both' || (r.par === 'odd') === (pno % 2 === 1);
  const rng = isH ? (tpl.hfRanges || []).find(r => pno >= (+r.from || 1) && pno <= (+r.to || 1e9) && parOk(r)) : null;
  const txt = p => rng ? (rng[p] ? fill(esc(rng[p]), i, n, title) : '') : fill(cells[p], i, n, title);
  const cell = (p, w) => `<div class="hfc hfc-${p}" style="width:${w}%">${p === 'r' ? '' : pic(p)}<div class="hf-text" data-cell="${p}"${rng ? ' data-range="1"' : ''}>${txt(p)}</div>${p === 'r' ? pic(p) : ''}</div>`;
  const line = isH ? tpl.headerLine : tpl.footerLine;
  return `<div class="hf ${key}${line ? (isH ? ' rb' : ' rt') : ''}" data-hf="${kind}" data-v="${v}" data-i="${i}" style="left:${L}px;right:${R}px;${anchor};font-size:${+size || 9}pt;color:${color}${fam ? `;font-family:'MP ${fam}', var(--doc-font)` : ''}">`
    + cell('l', side) + cell('c', mid) + cell('r', side) + '</div>';
}

function wmHTML(tpl, g) {
  const w = tpl.wm;
  if (w.type === 'text' && w.text) {
    return `<div class="wm" data-wm="text"><span style="font-size:${+w.size || 120}px;opacity:${+w.opacity || 0.07};color:${safeCssColor(w.color, '#1f5f74')};transform:rotate(${+w.angle || 0}deg)">${esc(w.text)}</span></div>`;
  }
  if (w.type === 'image' && w.img) {
    return `<div class="wm" data-wm="image"><img src="${esc(w.img)}" alt="" style="width:${(+w.imgWidth || 60) / 100 * g.W}px;opacity:${+w.opacity};transform:rotate(${+w.imgAngle || 0}deg)"></div>`;
  }
  return '';
}

/** One page sheet (white paper + header/footer/watermark). Used on screen and for printing. */
export function sheetHTML(i, n, tpl, title, g = geometry(tpl), x = g.sheetX(i), y = i * g.P) {
  const v = variantFor(tpl, i);
  return `<div class="page" data-page="${i}" style="left:${x}px;top:${y}px;width:${g.W}px;height:${g.H}px">`
    + wmHTML(tpl, g)
    + hfHTML('header', v, tpl.header[v], i, n, tpl, title, g)
    + hfHTML('footer', v, tpl.footer[v], i, n, tpl, title, g)
    + '</div>';
}

function imgSig(s) {
  if (!s) return '';
  const n = s.length;
  if (n <= 128) return s;
  let h = 2166136261 ^ n;
  const step = Math.max(1, Math.floor(n / 32));
  for (let i = 0; i < n; i += step) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    if (i + 1 < n) h = Math.imul(h ^ s.charCodeAt(i + 1), 16777619);
  }
  return `${n}:${s.slice(0, 32)}:${s.slice(n >> 1, (n >> 1) + 16)}:${s.slice(-32)}:${(h >>> 0).toString(36)}`;
}

/** Lightweight structural cache key for renderSheets (avoids JSON.stringify on multi-MB base64 images). */
export function sheetsCacheKey(n, tpl, title) {
  const m = tpl.margins || {};
  const w = tpl.wm || {};
  const slotImgs = kind => {
    const k = tpl[kind] || {};
    return ['odd', 'even', 'first'].map(v => {
      const im = (k[v] && k[v].img) || {};
      return ['l', 'c', 'r'].map(p => im[p] && im[p].src ? `${+im[p].h || 10}:${imgSig(im[p].src)}` : '').join(',');
    }).join('|');
  };
  const hfSig = ['header', 'footer'].map(kind => {
    const k = HF[kind] || {};
    return ['odd', 'even', 'first'].map(v => {
      const c = k[v] || {};
      return ['l', 'c', 'r'].map(p => c[p] || '').join('\x1f');
    }).join('\x1e');
  }).join('\x1d');
  const rangesSig = (tpl.hfRanges || []).map(r => r ? `${r.from ?? ''}|${r.to ?? ''}|${r.par ?? ''}|${r.l ?? ''}|${r.c ?? ''}|${r.r ?? ''}` : '').join('\x1e');
  return [
    n, PAGE0, title ?? '',
    tpl.page, tpl.pageW, tpl.pageH,
    m.top, m.bottom, m.left, m.right,
    tpl.gutter, tpl.mirror ? 1 : 0, tpl.startPage,
    tpl.oddEven ? 1 : 0, tpl.firstDiff ? 1 : 0,
    tpl.hfLeft, tpl.hfRight, tpl.hfMid,
    tpl.headerDist, tpl.footerDist,
    tpl.headerSize, tpl.footerSize,
    tpl.headerColor, tpl.footerColor,
    tpl.headerFont, tpl.footerFont,
    tpl.headerLine ? 1 : 0, tpl.footerLine ? 1 : 0,
    w.type, w.text, w.size, w.opacity, w.angle, w.color, w.imgWidth, w.imgAngle, imgSig(w.img),
    slotImgs('header'), slotImgs('footer'),
    rangesSig, hfSig
  ].join('\x1c');
}

let lastKey = '';
let lastContainer = null;
export function renderSheets(container, n, tpl, title, force) {
  const key = sheetsCacheKey(n, tpl, title);
  if (!force && container === lastContainer && key === lastKey) return;
  lastContainer = container;
  lastKey = key;
  const g = geometry(tpl);
  let out = '';
  for (let i = 0; i < n; i++) out += sheetHTML(i, n, tpl, title, g);
  container.innerHTML = out;
}
