// Template = everything about the page that isn't the text itself.
export const MM = 96 / 25.4;          // CSS px per mm
export const PT = 0.75;               // PDF pt per CSS px
export const GAP = 28;                // gap between pages on screen (px)
export const SIZES = { A4: [210, 297], A5: [148, 210], A6: [105, 148], A3: [297, 420] };
/** Paper size in mm (A4, A5, A6, A3 or the custom size of the template). */
export const paperOf = tpl => tpl.page === 'custom' ? [Math.max(30, +tpl.pageW || 210), Math.max(30, +tpl.pageH || 297)] : (SIZES[tpl.page] || SIZES.A4);

const pic = () => ({ src: '', h: 10 });
/** One cell of a header/footer (left, centre or right column): a small document. */
export const cellDoc = (text = '', align = 'left', marks, rule) => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: align, ...(rule || {}) },
  content: Array.isArray(text) ? (text.length ? text : undefined) : text ? [{ type: 'text', text, ...(marks ? { marks } : {}) }] : undefined }] });
const ALIGN = { l: 'left', c: 'center', r: 'right' };
const slot = (l = '', c = '', r = '') => ({ l: cellDoc(l, 'left'), c: cellDoc(c, 'center'), r: cellDoc(r, 'right'), img: { l: pic(), c: pic(), r: pic() } });
/** A paragraph style (Normál, Főcím, Cím, Alcím). */
const style = (o = {}) => ({ font: '', size: 12, color: '#111111', bold: false, italic: false, underline: false, shade: '', align: 'left',
  line: 1.25, letter: 0, indentLeft: 0, indentRight: 0, firstLine: 0, spaceBefore: 0, spaceAfter: 0, keepNext: false, contextual: false, tabs: [], ...o });
export const DEFAULT_TPL = {
  preset: 'ures', startPage: 1, hfRanges: [],
  page: 'A4', pageW: 210, pageH: 297,
  margins: { top: 25, bottom: 25, left: 25, right: 25 },
  gutter: 0, mirror: false,
  oddEven: false, firstDiff: false,
  header: { odd: slot('{title}', '', '{date}'), even: slot('{date}', '', '{title}'), first: slot() },
  footer: { odd: slot('', '– {page} –'), even: slot('', '– {page} –'), first: slot('', '– {page} –') },
  headerDist: 12, footerDist: 12, hfMid: 50, headerFont: '', footerFont: '', headerLine: true, footerLine: false,
  hfLeft: 25, hfRight: 25,
  headerSize: 9, headerColor: '#59616b', footerSize: 9, footerColor: '#59616b',
  wm: { type: 'none', text: 'MINTA', size: 120, opacity: 0.07, angle: -40, color: '#1f5f74', img: '', imgWidth: 60, imgAngle: 0 },
  font: 'bonum',
  imgGap: 4,
  hyphenate: false,                    // automatic (Hungarian) hyphenation
  cap: { font: '', size: 9, color: '#59616b', italic: true, bold: false, underline: false },      // picture captions
  styles: {
    p: style(),
    h1: style({ size: 21, bold: true, line: 1.2, spaceAfter: 7, keepNext: true }),
    h2: style({ size: 16, bold: true, line: 1.25, spaceBefore: 8, spaceAfter: 5, keepNext: true }),
    h3: style({ size: 13.5, bold: true, line: 1.3, spaceBefore: 6, spaceAfter: 4, keepNext: true })
  },
  lists: { bullet: '•', num: 'decimal', contextual: true },
  hunTrig: true, decComma: true, displayInline: true, mathWrap: true, mathJustify: true
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\)|[a-z]{3,20})$/i;
const SAFE_FONT = /^[a-z0-9_-]{0,40}$/i;
const SAFE_ALIGN = new Set(['left', 'center', 'right', 'justify']);
const SAFE_TAB_ALIGN = new Set(['left', 'center', 'right', 'decimal']);
const SAFE_TAB_LEADER = new Set(['dot', 'dash', 'line']);
const SAFE_NUM = new Set(['decimal', 'decimal-paren', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman']);
const SAFE_WM = new Set(['none', 'text', 'image']);
const SAFE_IMG_SRC = /^(data:image\/[a-z0-9.+-]+;|blob:|$)/i;
const clampNum = (v, min, max, fallback) => { const n = +v; return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; };
const safeColor = (v, fallback) => (typeof v === 'string' && SAFE_COLOR.test(v.trim())) ? v.trim() : fallback;
const safeFont = (v, fallback = '') => (typeof v === 'string' && SAFE_FONT.test(v.trim())) ? v.trim() : fallback;
const safeImgSrc = v => (typeof v === 'string' && SAFE_IMG_SRC.test(v.trim())) ? v.trim() : '';

export const clone = o => JSON.parse(JSON.stringify(o));
export function merge(base, o) {
  if (!o || typeof o !== 'object') return base;
  for (const k of Object.keys(o)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    const val = o[k];
    if (val && typeof val === 'object' && !Array.isArray(val) && Object.prototype.hasOwnProperty.call(base, k) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      merge(base[k], val);
    } else {
      base[k] = val;
    }
  }
  return base;
}
export function normalizeTpl(t) {
  // copies only: a template that is changed in a document never changes the built-in defaults (or another document)
  const out = merge(clone(DEFAULT_TPL), t ? clone(t) : {});
  // before 0.6: the normal text style lived in size/color/line/after
  if (t && !(t.styles && t.styles.p)) {
    const p = out.styles.p;
    if (t.size) p.size = +t.size; if (t.color) p.color = t.color; if (t.line) p.line = +t.line; if (t.after != null) p.spaceAfter = +t.after;
  }
  for (const k of ['size', 'color', 'line', 'after']) delete out[k];
  if (!SIZES[out.page] && out.page !== 'custom') out.page = 'A4';
  out.pageW = clampNum(out.pageW, 30, 1000, 210);
  out.pageH = clampNum(out.pageH, 30, 1000, 297);
  out.startPage = Math.max(1, Math.round(clampNum(out.startPage, 1, 99999, 1)));
  out.mathWrap = out.mathWrap !== false;
  out.mathJustify = out.mathJustify !== false;
  // older templates: header/footer used to start at the text margins
  if (t && t.margins && t.hfLeft == null) { out.hfLeft = (+t.margins.left || 25) + (+t.gutter || 0); out.hfRight = +t.margins.right || 25; }
  // v1 templates had a single header/footer and wm.on
  if (t && t.header && 'l' in t.header) { out.header = { odd: { ...slot(), ...clone(t.header) }, even: { ...slot(), ...clone(t.header) }, first: { ...slot(), ...clone(t.header) } }; }
  if (t && t.footer && 'l' in t.footer) { out.footer = { odd: { ...slot(), ...clone(t.footer) }, even: { ...slot(), ...clone(t.footer) }, first: { ...slot(), ...clone(t.footer) } }; }
  if (t && t.wm && 'on' in t.wm && !('type' in t.wm)) out.wm.type = t.wm.on ? 'text' : 'none';
  for (const k of ['header', 'footer']) for (const v of ['odd', 'even', 'first']) {
    const old = out[k][v] || {};
    const fresh = slot();
    const n = { ...fresh, ...old, img: fresh.img };
    for (const p of ['l', 'c', 'r']) if (typeof old[p] === 'string') n[p] = cellDoc(old[p], ALIGN[p]);   // texts of 0.5
    if (old.doc && old.doc.content) {                                                          // 0.6: one line with tabs
      const para = old.doc.content[0] || {}, parts = [[], [], []]; let idx = 0;
      for (const node of para.content || []) { if (node.type === 'tab') idx = Math.min(2, idx + 1); else parts[idx].push(node); }
      if (parts[1].length && !parts[2].length && (para.content || []).filter(x => x.type === 'tab').length >= 2) { parts[2] = parts[1]; parts[1] = []; }
      ['l', 'c', 'r'].forEach((p, i) => { n[p] = cellDoc(parts[i], ALIGN[p]); });
    }
    delete n.doc;
    // 0.6.1 kept the header line as a line of the left column: it is the box's line again
    const lineKey = k === 'header' ? 'headerLine' : 'footerLine', ra = k === 'header' ? 'ruleBottom' : 'ruleTop';
    const p0 = n.l && n.l.content && n.l.content[0];
    if (t && !(lineKey in t) && p0 && p0.attrs && p0.attrs[ra] === '0.75 #000000') { out[lineKey] = true; p0.attrs = { ...p0.attrs, [ra]: null }; }
    if (typeof old.img === 'string') { if (old.img) n.img[old.imgPos || 'l'] = { src: safeImgSrc(old.img), h: clampNum(old.imgH, 3, 80, 10) }; }
    else if (old.img && typeof old.img === 'object') for (const p of ['l', 'c', 'r']) {
      const src = old.img[p] && old.img[p].src;
      n.img[p] = { src: safeImgSrc(src), h: clampNum(old.img[p] && old.img[p].h, 3, 80, 10) };
    }
    delete n.imgPos; delete n.imgH;
    out[k][v] = n;
  }
  if (t && t.hfMid == null) out.hfMid = 50;
  // Clamp geometry and sanitize CSS-facing fields so malformed/untrusted files cannot break layout or inject CSS
  const [pw, ph] = paperOf(out);
  out.gutter = clampNum(out.gutter, 0, Math.max(0, pw - 30), 0);
  const m = out.margins || (out.margins = { top: 25, bottom: 25, left: 25, right: 25 });
  m.top = clampNum(m.top, 0, Math.max(0, ph - 30), 25);
  m.bottom = clampNum(m.bottom, 0, Math.max(0, ph - 30 - m.top), 25);
  m.left = clampNum(m.left, 0, Math.max(0, pw - 30 - out.gutter), 25);
  m.right = clampNum(m.right, 0, Math.max(0, pw - 30 - out.gutter - m.left), 25);
  out.headerDist = clampNum(out.headerDist, 0, ph / 2, 12);
  out.footerDist = clampNum(out.footerDist, 0, ph / 2, 12);
  out.hfMid = clampNum(out.hfMid, 10, 80, 50);
  out.hfLeft = clampNum(out.hfLeft, 0, pw / 2, 25);
  out.hfRight = clampNum(out.hfRight, 0, pw / 2, 25);
  out.headerSize = clampNum(out.headerSize, 5, 30, 9);
  out.footerSize = clampNum(out.footerSize, 5, 30, 9);
  out.headerColor = safeColor(out.headerColor, '#59616b');
  out.footerColor = safeColor(out.footerColor, '#59616b');
  out.headerFont = safeFont(out.headerFont, '');
  out.footerFont = safeFont(out.footerFont, '');
  out.font = safeFont(out.font, 'bonum') || 'bonum';
  out.imgGap = clampNum(out.imgGap, 0, 30, 4);
  if (!out.wm || typeof out.wm !== 'object') out.wm = clone(DEFAULT_TPL.wm);
  out.wm.type = SAFE_WM.has(out.wm.type) ? out.wm.type : 'none';
  out.wm.text = typeof out.wm.text === 'string' ? out.wm.text.slice(0, 200) : 'MINTA';
  out.wm.size = clampNum(out.wm.size, 10, 300, 120);
  out.wm.opacity = clampNum(out.wm.opacity, 0.01, 1, 0.07);
  out.wm.angle = clampNum(out.wm.angle, -180, 180, -40);
  out.wm.color = safeColor(out.wm.color, '#1f5f74');
  out.wm.img = safeImgSrc(out.wm.img);
  out.wm.imgWidth = clampNum(out.wm.imgWidth, 5, 100, 60);
  out.wm.imgAngle = clampNum(out.wm.imgAngle, -180, 180, 0);
  if (!out.cap || typeof out.cap !== 'object') out.cap = clone(DEFAULT_TPL.cap);
  out.cap.font = safeFont(out.cap.font, '');
  out.cap.size = clampNum(out.cap.size, 5, 30, 9);
  out.cap.color = safeColor(out.cap.color, '#59616b');
  for (const k of ['p', 'h1', 'h2', 'h3']) {
    const def = DEFAULT_TPL.styles[k], s = out.styles[k] || (out.styles[k] = clone(def));
    s.font = safeFont(s.font, '');
    s.size = clampNum(s.size, 5, 96, def.size);
    s.color = safeColor(s.color, def.color);
    s.shade = s.shade ? safeColor(s.shade, '') : '';
    s.align = SAFE_ALIGN.has(s.align) ? s.align : 'left';
    s.line = clampNum(s.line, 0.8, 4, def.line);
    s.letter = clampNum(s.letter, -3, 10, 0);
    s.indentLeft = clampNum(s.indentLeft, 0, 10, 0);
    s.indentRight = clampNum(s.indentRight, 0, 10, 0);
    s.firstLine = clampNum(s.firstLine, -5, 5, 0);
    s.spaceBefore = clampNum(s.spaceBefore, 0, 72, def.spaceBefore);
    s.spaceAfter = clampNum(s.spaceAfter, 0, 72, def.spaceAfter);
    s.tabs = Array.isArray(s.tabs)
      ? s.tabs
        .filter(tb => tb && typeof tb === 'object')
        .map(tb => {
          const pos = +tb.pos;
          if (!Number.isFinite(pos) || pos <= 0 || pos >= 60) return null;
          const tab = {
            pos: Math.round(pos * 100) / 100,
            align: SAFE_TAB_ALIGN.has(tb.align) ? tb.align : 'left'
          };
          if (SAFE_TAB_LEADER.has(tb.leader)) tab.leader = tb.leader;
          return tab;
        })
        .filter(Boolean)
      : [];
  }
  if (!out.lists || typeof out.lists !== 'object') out.lists = clone(DEFAULT_TPL.lists);
  if (!SAFE_NUM.has(out.lists.num)) out.lists.num = 'decimal';
  out.hfRanges = Array.isArray(out.hfRanges) ? out.hfRanges.filter(r => r && typeof r === 'object') : [];
  return out;
}

/** Page geometry in CSS px. The text column has the same width on every page;
 *  gutter / mirror margins only move it horizontally relative to the sheet. */
export function geometry(tpl) {
  const s = paperOf(tpl), m = tpl.margins || { top: 25, bottom: 25, left: 25, right: 25 };
  const W = s[0] * MM, H = s[1] * MM;
  const g = Math.max(0, +tpl.gutter || 0) * MM;
  const minContentH = Math.min(H * 0.5, 30 * MM);
  let mt = Math.max(0, +m.top || 0) * MM, mb = Math.max(0, +m.bottom || 0) * MM;
  if (mt + mb > H - minContentH) {
    const lim = Math.max(0, H - minContentH), sum = mt + mb || 1;
    mt = mt / sum * lim; mb = mb / sum * lim;
  }
  const off = Math.max(1, Math.round(+tpl.startPage || 1)) - 1;   // the first page's number may be other than 1
  const leftOf = i => {           // i = 0-based page index; page number = i + startPage
    if (tpl.mirror) return ((i + off) % 2 === 0) ? Math.max(0, +m.left || 0) * MM + g : Math.max(0, +m.right || 0) * MM;   // odd page: inside on left
    return Math.max(0, +m.left || 0) * MM + g;
  };
  const rightOf = i => {
    if (tpl.mirror) return ((i + off) % 2 === 0) ? Math.max(0, +m.right || 0) * MM : Math.max(0, +m.left || 0) * MM + g;
    return Math.max(0, +m.right || 0) * MM;
  };
  const colW = Math.max(60, W - leftOf(0) - rightOf(0));
  const maxL = Math.max(leftOf(0), leftOf(1));
  return {
    W, H, P: H + GAP, mt, mb, colW, maxL, leftOf, rightOf,
    contentTop: i => i * (H + GAP) + mt,
    contentBottom: i => i * (H + GAP) + H - mb,
    sheetX: i => maxL - leftOf(i)        // x of sheet i in stack coordinates (text column starts at maxL)
  };
}

export function variantFor(tpl, i) {
  if (tpl.firstDiff && i === 0) return 'first';
  const off = Math.max(1, Math.round(+tpl.startPage || 1)) - 1;
  if (tpl.oddEven && (i + off) % 2 === 1) return 'even';
  return 'odd';
}
