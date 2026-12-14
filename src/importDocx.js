// Word (.docx) import – as the PowerPoint import of Matekos Prezi.
//  - text with its formatting (bold, italic, underline, strike, super/subscript, colour, size, highlight),
//    paragraphs (headings, alignment, indents, spacing), lists, tables, pictures, page breaks, page setup;
//  - MathType / Equation Editor 3.0 objects (OLE) -> TeX (mtef.js, the same converter as in Prezi);
//  - Word's own equations (OMML) -> TeX.
// Everything that cannot be converted is counted in the import report.
import JSZip from 'jszip';
import { oleToTeX } from './mtef.js';

const CM_PER_TWIP = 2.54 / 1440, MM_PER_TWIP = 25.4 / 1440;
const kidsOf = (el, name) => el ? [...el.children].filter(c => c.tagName === name) : [];
const kid = (el, name) => el ? [...el.children].find(c => c.tagName === name) || null : null;
const val = (el, a = 'w:val') => el ? el.getAttribute(a) : null;
const on = el => !!el && !['0', 'false', 'off', 'none'].includes(String(val(el) ?? 'true').toLowerCase());
const onM = el => !!el && !['0', 'false', 'off', 'none'].includes(String(val(el, 'm:val') ?? 'true').toLowerCase());
const parse = s => new DOMParser().parseFromString(s, 'application/xml');
const round2 = v => Math.round(v * 100) / 100;

async function readXML(zip, p) { const f = zip.file(p); return f ? parse(await f.async('string')) : null; }
async function relsOf(zip, p) {
  const x = await readXML(zip, p), map = {};
  if (x) for (const r of x.getElementsByTagName('Relationship')) map[r.getAttribute('Id')] = { target: r.getAttribute('Target'), mode: r.getAttribute('TargetMode') };
  return map;
}
const resolve = t => {
  const raw = t.startsWith('/') ? t.slice(1) : 'word/' + t.replace(/^\.\//, '');
  const parts = [];
  for (const p of raw.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return parts.join('/');
};

/* ---------- Word equations (OMML) -> TeX ---------- */
const FN = new Set(['sin', 'cos', 'tan', 'cot', 'tg', 'ctg', 'log', 'ln', 'lg', 'exp', 'lim', 'max', 'min', 'sup', 'inf', 'det', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sh', 'ch', 'th', 'arg', 'gcd', 'deg', 'dim', 'ker']);
const OM_UNI = { '−': '-', '·': '\\cdot ', '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '∓': '\\mp ', '≤': '\\le ', '≥': '\\ge ', '≠': '\\ne ', '≈': '\\approx ', '∞': '\\infty ',
  '→': '\\to ', '⇒': '\\Rightarrow ', '⇔': '\\Leftrightarrow ', '∈': '\\in ', '∉': '\\notin ', '⊂': '\\subset ', '⊆': '\\subseteq ', '∪': '\\cup ', '∩': '\\cap ', '∅': '\\emptyset ',
  '∀': '\\forall ', '∃': '\\exists ', '∂': '\\partial ', '∇': '\\nabla ', '°': '^{\\circ}', '…': '\\ldots ', '⋯': '\\cdots ', '∙': '\\cdot ', '∠': '\\angle ', '⊥': '\\perp ', '∥': '\\parallel ',
  '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', '&': '\\&', '\u00a0': '~', '\\': '\\backslash ', '$': '\\$', '_': '\\_' };
/** A text of an equation (Unicode symbols) -> TeX. */
export function uniToTeX(s) { let out = ''; for (const ch of String(s || '')) out += OM_UNI[ch] ?? ch; return out; }
const NARY = { '∑': '\\sum', '∏': '\\prod', '∐': '\\coprod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint', '⋃': '\\bigcup', '⋂': '\\bigcap' };
const ACC = { '\u0302': '\\hat', '\u0303': '\\tilde', '\u0307': '\\dot', '\u0308': '\\ddot', '\u20d7': '\\vec', '\u0305': '\\overline', '\u0304': '\\bar', '\u2192': '\\vec', '\u20d6': '\\overleftarrow', '\u0301': '\\acute', '\u0300': '\\grave', '\u030c': '\\check', '\u0306': '\\breve' };
const FENCE = c => c === '' ? '.' : ({ '{': '\\{', '}': '\\}', '⟨': '\\langle', '⟩': '\\rangle', '〈': '\\langle', '〉': '\\rangle', '‖': '\\|', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil' }[c] || c);
const prop = (el, pr, name) => val(kid(kid(el, pr), name), 'm:val');
function omText(r) {
  const ts = kidsOf(r, 'm:t');
  // Word's clipboard HTML writes the text of a run without <m:t> (directly, or in its own HTML tags)
  let s = ts.length ? ts.map(t => t.textContent).join('') : [...r.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('');
  const plain = onM(kid(kid(r, 'm:rPr'), 'm:nor')) || prop(r, 'm:rPr', 'm:sty') === 'p' && /^[A-Za-zÀ-ž]{2,}$/.test(s) && !FN.has(s);
  if (plain && /[A-Za-zÀ-ž]/.test(s)) return `\\text{${s.replace(/[{}\\]/g, '').replace(/([%#&$_])/g, '\\$1').replace(/\^/g, '\\^{}')}}`;
  let out = onM(kid(kid(r, 'm:rPr'), 'm:aln')) ? '\u0001' : '';          // an alignment point of an equation system (see m:eqArr)
  for (const ch of s) out += OM_UNI[ch] ?? ch;
  return out.replace(/\b(sin|cos|tan|tg|ctg|cot|log|ln|lg|exp|lim)\b/g, '\\$1 ');
}
function om(el) {
  if (!el) return '';
  const all = () => [...el.children].map(om).join('');
  const sub = n => om(kid(el, n));
  switch (el.tagName) {
    case 'm:r': return omText(el);
    case 'm:f': {
      const ty = prop(el, 'm:fPr', 'm:type');
      if (ty === 'lin') return `{${sub('m:num')}}/{${sub('m:den')}}`;
      if (ty === 'noBar') return `\\genfrac{}{}{0pt}{}{${sub('m:num')}}{${sub('m:den')}}`;
      return `\\frac{${sub('m:num')}}{${sub('m:den')}}`;
    }
    case 'm:sSup': return `{${sub('m:e')}}^{${sub('m:sup')}}`;
    case 'm:sSub': return `{${sub('m:e')}}_{${sub('m:sub')}}`;
    case 'm:sSubSup': return `{${sub('m:e')}}_{${sub('m:sub')}}^{${sub('m:sup')}}`;
    case 'm:sPre': return `{}_{${sub('m:sub')}}^{${sub('m:sup')}}{${sub('m:e')}}`;
    case 'm:rad': { const hide = onM(kid(kid(el, 'm:radPr'), 'm:degHide')) || !sub('m:deg').trim(); return hide ? `\\sqrt{${sub('m:e')}}` : `\\sqrt[${sub('m:deg')}]{${sub('m:e')}}`; }
    case 'm:nary': {
      const c = prop(el, 'm:naryPr', 'm:chr') || '∫', op = NARY[c] || c, lo = sub('m:sub'), up = sub('m:sup');
      return `${op}${lo.trim() ? `_{${lo}}` : ''}${up.trim() ? `^{${up}}` : ''} ${sub('m:e')}`;
    }
    case 'm:d': {
      const pr = kid(el, 'm:dPr'), b = val(kid(pr, 'm:begChr'), 'm:val'), e = val(kid(pr, 'm:endChr'), 'm:val'), sep = val(kid(pr, 'm:sepChr'), 'm:val') ?? '|';
      const es = kidsOf(el, 'm:e');
      // Word represents binomial coefficients as parenthesized noBar fractions
      if ((b == null || b === '(') && (e == null || e === ')') && es.length === 1) {
        const ch = [...es[0].children].filter(x => !x.tagName.endsWith('Pr'));
        if (ch.length === 1 && ch[0].tagName === 'm:f' && prop(ch[0], 'm:fPr', 'm:type') === 'noBar') {
          return `\\binom{${om(kid(ch[0], 'm:num'))}}{${om(kid(ch[0], 'm:den'))}}`;
        }
      }
      const items = es.map(om);
      return `\\left${FENCE(b ?? '(')} ${items.join(sep === '|' ? ' \\middle| ' : ` ${sep} `)} \\right${FENCE(e ?? ')')}`;
    }
    case 'm:func': {
      const n = om(kid(el, 'm:fName')).replace(/\\text\{(\w+)\}/, '$1').trim();
      const op = FN.has(n) ? `\\${n} ` : (/^\{?\\/.test(n) || /[_^]/.test(n)) ? n + ' ' : `\\operatorname{${n}}`;
      return op + sub('m:e');
    }
    case 'm:acc': { const c = prop(el, 'm:accPr', 'm:chr') || '\u0302'; return `${ACC[c] || '\\hat'}{${sub('m:e')}}`; }
    case 'm:bar': return prop(el, 'm:barPr', 'm:pos') === 'top' ? `\\overline{${sub('m:e')}}` : `\\underline{${sub('m:e')}}`;
    case 'm:groupChr': { const c = prop(el, 'm:groupChrPr', 'm:chr') || '⏟', top = prop(el, 'm:groupChrPr', 'm:pos') === 'top'; return c === '⏞' || top ? `\\overbrace{${sub('m:e')}}` : `\\underbrace{${sub('m:e')}}`; }
    case 'm:limLow': { const e = sub('m:e').trim(); return /^\\?lim$/.test(e.replace(/\\text\{|\}/g, '')) ? `\\lim_{${sub('m:lim')}}` : `\\underset{${sub('m:lim')}}{${e}}`; }
    case 'm:limUpp': return `\\overset{${sub('m:lim')}}{${sub('m:e')}}`;
    case 'm:m': return `\\begin{matrix}${kidsOf(el, 'm:mr').map(r => kidsOf(r, 'm:e').map(om).join(' & ')).join(' \\\\ ')}\\end{matrix}`;
    case 'm:eqArr': {
      // an equation system: Word's alignment marks (& in the rows, usually before "=") become TeX alignment points;
      // without any, the rows stay centred under each other, as in Word
      const rows = kidsOf(el, 'm:e').map(om).map(x => x.replace(/\\&|\u0001/g, '&'));
      return rows.some(r => r.includes('&')) ? `\\begin{aligned}${rows.join(' \\\\ ')}\\end{aligned}` : `\\begin{gathered}${rows.join(' \\\\ ')}\\end{gathered}`;
    }
    case 'm:borderBox': return `\\boxed{${sub('m:e')}}`;
    case 'm:box': case 'm:e': case 'm:num': case 'm:den': case 'm:sub': case 'm:sup': case 'm:deg': case 'm:lim': case 'm:fName':
    case 'm:oMath': case 'm:oMathPara': return all();
    default: return el.tagName.endsWith('Pr') ? '' : all();
  }
}
/** A degree sign is written as ^{\circ}: when it already stands in a superscript, that superscript is enough
 *  (60^{^{\circ}} -> 60^{\circ}). */
export const oneDegree = t => t.replace(/\^\{\s*(?:\{\})?\^\{\\circ\}\s*\}/g, '^{\\circ}');
const tidy = t => oneDegree(t).replace(/\u0001/g, '').replace(/(\d),(?=\d)/g, '$1{,}').replace(/\s{2,}/g, ' ').replace(/\{\s+/g, '{').replace(/\s+\}/g, '}').trim();
/** A Word equation (an m:oMath / m:oMathPara element) -> TeX – for .docx files and for equations pasted from Word. */
export function ommlToTeX(el) { return tidy(om(el)); }

/* ---------- numbering (lists) ---------- */
const NUMFMT = { decimal: 'decimal', lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' };
function bulletOf(text) {
  const c = (text || '').trim();
  if (!c || c === '\uf0b7' || c === '·' || c === '') return '•';
  if (c === 'o') return '◦';
  if (c === '\uf0a7' || c === '§') return '▪';
  if (c === '\uf0d8' || c === 'Ø') return '➤';
  if (c === '\uf0fc' || c === 'ü') return '✓';
  if (c === '-' || c === '–') return '–';
  return c.codePointAt(0) >= 0xf000 ? '•' : c;
}
function readNumbering(x) {
  const abs = {}, nums = {};
  if (!x) return { level: () => null };
  for (const a of x.getElementsByTagName('w:abstractNum')) {
    const lv = {};
    for (const l of kidsOf(a, 'w:lvl')) {
      lv[l.getAttribute('w:ilvl')] = { fmt: val(kid(l, 'w:numFmt')) || 'decimal', text: val(kid(l, 'w:lvlText')) || '', start: +(val(kid(l, 'w:start')) ?? 1) };
    }
    abs[a.getAttribute('w:abstractNumId')] = lv;
  }
  for (const n of x.getElementsByTagName('w:num')) {
    const over = {};
    for (const o of kidsOf(n, 'w:lvlOverride')) { const s = kid(o, 'w:startOverride'); if (s) over[o.getAttribute('w:ilvl')] = +val(s); }
    nums[n.getAttribute('w:numId')] = { abs: val(kid(n, 'w:abstractNumId')), over };
  }
  return {
    level(numId, ilvl) {
      const n = nums[numId]; if (!n) return null;
      const l = (abs[n.abs] || {})[ilvl]; if (!l) return null;
      return { ...l, start: n.over[ilvl] ?? l.start };
    }
  };
}

/* ---------- styles ---------- */
function readStyles(x) {
  const st = {}, def = { size: null, font: null };
  if (!x) return { st, def };
  const dd = x.getElementsByTagName('w:docDefaults')[0];
  if (dd) {
    const rp = dd.getElementsByTagName('w:rPr')[0];
    if (rp) { const sz = kid(rp, 'w:sz'); if (sz) def.size = +val(sz) / 2; const f = kid(rp, 'w:rFonts'); if (f) def.font = f.getAttribute('w:ascii') || f.getAttribute('w:hAnsi'); }
  }
  for (const s of x.getElementsByTagName('w:style')) {
    const id = s.getAttribute('w:styleId'), name = (val(kid(s, 'w:name')) || '').toLowerCase(), pPr = kid(s, 'w:pPr'), rPr = kid(s, 'w:rPr');
    let level = null;
    const m = /^(heading|címsor)\s*(\d)$/.exec(name); if (m) level = +m[2];
    const ol = kid(pPr, 'w:outlineLvl'); if (level == null && ol && +val(ol) < 3) level = +val(ol) + 1;
    if (name === 'title' || name === 'cím') level = 1;
    const snp = kid(pPr, 'w:numPr');
    st[id] = { level, basedOn: val(kid(s, 'w:basedOn')), name, type: s.getAttribute('w:type'), isDefault: s.getAttribute('w:default') === '1',
      jc: val(kid(pPr, 'w:jc')), numId: snp ? val(kid(snp, 'w:numId')) : null, ilvl: snp && kid(snp, 'w:ilvl') ? +val(kid(snp, 'w:ilvl')) : null,
      size: kid(rPr, 'w:sz') ? +val(kid(rPr, 'w:sz')) / 2 : null, font: kid(rPr, 'w:rFonts') ? kid(rPr, 'w:rFonts').getAttribute('w:ascii') : null };
  }
  for (const s of Object.values(st)) if (s.type === 'paragraph' && s.isDefault) { if (s.size) def.size = s.size; if (s.font) def.font = s.font; }
  return { st, def };
}
/** Word font -> a font of the app (template font set / family). */
export function mapFont(name) {
  const n = String(name || '').toLowerCase();
  if (!n) return null;
  if (/times|liberation serif|tinos/.test(n)) return { set: 'termes' };
  if (/palatino|book antiqua/.test(n)) return { set: 'pagella' };
  if (/bookman/.test(n)) return { set: 'bonum' };
  if (/century schoolbook|new century/.test(n)) return { set: 'schola' };
  if (/latin modern|computer modern|cmu/.test(n)) return { set: 'lmodern' };
  if (/cambria/.test(n)) return { family: 'caladea' };
  if (/calibri|carlito/.test(n)) return { family: 'carlito' };
  if (/arial|helvetica|liberation sans|arimo/.test(n)) return { family: 'liberationsans' };
  if (/courier|consolas|liberation mono/.test(n)) return { family: 'liberationmono' };
  if (/georgia|garamond|constantia/.test(n)) return { family: 'notoserif' };
  if (/verdana|tahoma|segoe|trebuchet/.test(n)) return { family: 'opensans' };
  return null;
}

/* ---------- characters of the Symbol font (older worksheets: π, α, ≤ typed in "Symbol") -> Unicode ---------- */
const SYMBOL = (() => {
  const m = {}, put = (from, s) => [...s].forEach((c, i) => { m[from + i] = c; });
  put(0x20, ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_');
  put(0x61, 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼');
  put(0xa0, '€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪');
  put(0xf1, '〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭');
  return m;
})();
/** A few Wingdings symbols that appear in worksheets (ticks, crosses, arrows, bullets). */
const WINGDINGS = { 0xfc: '✓', 0xfb: '✗', 0xfd: '☒', 0xfe: '☑', 0xa8: '☐', 0x6f: '☐', 0x6c: '●', 0x6e: '■', 0xa7: '▪', 0x9f: '•', 0xd8: '➢', 0xe0: '→', 0xe8: '➔', 0x4a: '☺', 0x4c: '☹' };
/** A character code in a symbol font (0x20–0xFF, or the same in the private area F020–F0FF) -> Unicode, or null. */
export function symbolChar(font, code) {
  const c = code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : code;
  const f = String(font || '').toLowerCase();
  if (/^symbol$/.test(f)) return SYMBOL[c] ?? null;
  if (/wingdings/.test(f)) return WINGDINGS[c] ?? null;
  return code >= 0xf000 && code <= 0xf0ff ? null : String.fromCodePoint(code);
}
const runFont = rPr => { const f = kid(rPr, 'w:rFonts'); return f ? (f.getAttribute('w:ascii') || f.getAttribute('w:hAnsi') || '') : ''; };

/* ---------- pictures ---------- */
const EMU_PX = 9525;                                  // 914 400 EMU = 1 inch = 96 px
const ptPx = v => parseFloat(v) * (/in$/.test(v) ? 96 : /cm$/.test(v) ? 96 / 2.54 : /mm$/.test(v) ? 96 / 25.4 : /px$/.test(v) ? 1 : 96 / 72);
/** Width (px) from a VML style ("width:120pt;height:40pt;position:absolute…"); null when not given. */
const vmlWidth = style => { const m = /(?:^|;)\s*width\s*:\s*([\d.]+[a-z]*)/i.exec(style || ''); return m ? Math.round(ptPx(m[1])) : null; };
/**
 * Where an anchored (floating) Word picture goes in the app – only when its place is tied to its paragraph, so it
 * keeps the same place relative to the paragraph:
 *   text wrapping on one side (square / tight / through), vertical position from the paragraph or line, horizontal
 *   from the margin / column  ->  a picture floating left or right ('wl' / 'wr') with the same offsets;
 *   "top and bottom" wrapping at the top of the paragraph  ->  a picture on its own line, with the same alignment.
 * Anything else (placed on the page, behind / in front of the text, centred with text on both sides) -> null.
 */
export function anchorPlacement(anchor, width, colW) {
  if (!anchor || anchor.getAttribute('behindDoc') === '1') return null;
  const posH = kid(anchor, 'wp:positionH'), posV = kid(anchor, 'wp:positionV');
  if (!posH || !posV) return null;
  const vRel = posV.getAttribute('relativeFrom'), hRel = posH.getAttribute('relativeFrom');
  if (!['paragraph', 'line'].includes(vRel) || !['margin', 'column'].includes(hRel)) return null;
  const vAlign = kid(posV, 'wp:align') && kid(posV, 'wp:align').textContent.trim(), vOffE = kid(posV, 'wp:posOffset');
  if (vAlign && vAlign !== 'top') return null;
  const dy = vOffE ? Math.round(+vOffE.textContent / EMU_PX) : 0;
  if (dy < -4) return null;                                               // above its own paragraph
  const hAlign = kid(posH, 'wp:align') && kid(posH, 'wp:align').textContent.trim(), hOffE = kid(posH, 'wp:posOffset');
  const hOff = hOffE ? +hOffE.textContent / EMU_PX : null;
  if (!hAlign && hOff == null) return null;
  const side = hAlign === 'right' || hAlign === 'outside' ? 'right' : hAlign === 'center' ? 'center'
    : hAlign ? 'left' : (hOff + width / 2 > colW / 2 + 1 ? 'right' : 'left');
  const wrap = ['wp:wrapSquare', 'wp:wrapTight', 'wp:wrapThrough', 'wp:wrapTopAndBottom', 'wp:wrapNone'].find(t => kid(anchor, t));
  if (wrap === 'wp:wrapTopAndBottom') {
    if (Math.abs(dy) > 24) return null;                                   // not at the top of its paragraph
    const align = side === 'center' || (hOff != null && Math.abs(hOff + width / 2 - colW / 2) < 8) ? 'center' : side;
    return { own: true, align, rel: vRel };
  }
  if (!wrap || wrap === 'wp:wrapNone' || side === 'center') return null;
  const dx = hAlign ? 0 : side === 'left' ? Math.max(0, Math.round(hOff)) : Math.max(0, Math.round(colW - hOff - width));
  return { wrap: side === 'left' ? 'wl' : 'wr', dx, dy: Math.max(0, dy), rel: vRel };
}

const HL = { yellow: '#fff176', green: '#c5f0a4', cyan: '#b3ecf5', magenta: '#f8bbd0', blue: '#b3d4fc', red: '#ffb3b3', darkYellow: '#ffd59e', lightGray: '#e0e0e0', darkGray: '#bdbdbd' };

/**
 * Import a .docx file. Returns { doc (TipTap JSON), page {page, pageW, pageH, margins}, font {set|family}, size, report }.
 */
export async function importDocx(buf) {
  const zip = await JSZip.loadAsync(buf);
  const docX = await readXML(zip, 'word/document.xml');
  if (!docX) throw new Error('Ez nem Word-dokumentum (.docx).');
  if (docX.getElementsByTagName('parsererror').length || !docX.getElementsByTagName('w:body')[0]) {
    throw new Error('A Word-dokumentum XML-tartalma sérült vagy nem olvasható.');
  }
  const rels = await relsOf(zip, 'word/_rels/document.xml.rels');
  const { st: styles } = readStyles(await readXML(zip, 'word/styles.xml'));
  const numbering = readNumbering(await readXML(zip, 'word/numbering.xml'));
  const report = { paragraphs: 0, mathtype: 0, mathtypeFailed: 0, omml: 0, objects: 0, tables: 0, columns: 0, images: 0,
    imagesPlaced: 0, imagesFormat: 0, shapes: 0, symbolsUnknown: 0, skipped: new Set() };
  // the width of the text column (px): a picture placed from the right edge keeps its distance from it
  const colW = (() => {
    const sp = docX.getElementsByTagName('w:body')[0] && kid(docX.getElementsByTagName('w:body')[0], 'w:sectPr');
    const sz = kid(sp, 'w:pgSz'), mar = kid(sp, 'w:pgMar');
    const w = sz ? Math.min(+sz.getAttribute('w:w'), +sz.getAttribute('w:h')) : 11906;      // (portrait)
    const l = mar ? +(mar.getAttribute('w:left') ?? mar.getAttribute('w:start') ?? 1418) : 1418, r = mar ? +(mar.getAttribute('w:right') ?? mar.getAttribute('w:end') ?? 1418) : 1418;
    return Math.max(100, (w - l - r) / 15);
  })();
  const media = {};
  const dataURL = async rid => {
    const r = rels[rid]; if (!r || r.mode === 'External') return null;
    const p = resolve(r.target), f = zip.file(p); if (!f) return null;
    const ext = p.split('.').pop().toLowerCase();
    const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' }[ext];
    if (!mime) return null;                                    // WMF / EMF cannot be shown
    if (!media[p]) media[p] = `data:${mime};base64,` + await f.async('base64');
    return media[p];
  };
  const styleLevel = id => { let s = styles[id], n = 0; while (s && n++ < 10) { if (s.level) return s.level; s = styles[s.basedOn]; } return null; };
  const styleProp = (id, k) => { let s = styles[id], n = 0; while (s && n++ < 10) { if (s[k] != null) return s[k]; s = styles[s.basedOn]; } return null; };
  const defStyle = Object.keys(styles).find(k => styles[k].isDefault && styles[k].type === 'paragraph');

  /* run formatting -> marks */
  const marksOf = (rPr, pStyleSize) => {
    const m = [];
    if (!rPr) return m;
    if (on(kid(rPr, 'w:b'))) m.push({ type: 'bold' });
    if (on(kid(rPr, 'w:i'))) m.push({ type: 'italic' });
    const u = kid(rPr, 'w:u'); if (u && val(u) && val(u) !== 'none') m.push({ type: 'underline' });
    if (on(kid(rPr, 'w:strike')) || on(kid(rPr, 'w:dstrike'))) m.push({ type: 'strike' });
    const va = val(kid(rPr, 'w:vertAlign')); if (va === 'superscript') m.push({ type: 'superscript' }); else if (va === 'subscript') m.push({ type: 'subscript' });
    const hl = val(kid(rPr, 'w:highlight')); if (hl && HL[hl]) m.push({ type: 'highlight', attrs: { color: HL[hl] } });
    const ts = {};
    const c = val(kid(rPr, 'w:color')); if (c && c !== 'auto' && c.toUpperCase() !== '000000') ts.color = '#' + c.toLowerCase();
    if (on(kid(rPr, 'w:caps'))) ts.textTransform = 'uppercase';
    if (Object.keys(ts).length) m.push({ type: 'textStyle', attrs: ts });
    return m;
  };

  /* inline content of a paragraph */
  async function inlines(p, pStyleSize) {
    const out = [];
    const text = (t, marks) => { if (!t) return; const last = out[out.length - 1]; if (last && last.type === 'text' && JSON.stringify(last.marks || []) === JSON.stringify(marks)) last.text += t; else out.push({ type: 'text', text: t, ...(marks.length ? { marks } : {}) }); };
    const walk = async el => {
      for (const c of el.children) {
        switch (c.tagName) {
          case 'w:r': {
            const rPr = kid(c, 'w:rPr'), marks = marksOf(rPr, pStyleSize), font = runFont(rPr);
            for (const x of c.children) await runChild(x, marks, font);
            break;
          }
          case 'w:hyperlink': case 'w:ins': case 'w:smartTag': case 'w:fldSimple': case 'w:sdtContent': case 'w:customXml': await walk(c); break;
          case 'w:sdt': await walk(kid(c, 'w:sdtContent') || c); break;
          case 'm:oMath': case 'm:oMathPara': {
            const list = c.tagName === 'm:oMathPara' ? kidsOf(c, 'm:oMath') : [c];
            for (const o of list) { const tex = tidy(om(o)); if (tex) { out.push({ type: 'math', attrs: { tex, display: false, wrap: true } }); report.omml++; } }
            break;
          }
          default: break;
        }
      }
    };
    // text in a symbol font (Symbol, Wingdings): its real characters
    const symText = (t, font) => {
      if (!/^symbol$|wingdings/i.test(font || '')) return t;
      let s = ''; for (const ch of t) { const u = symbolChar(font, ch.codePointAt(0)); if (u == null) report.symbolsUnknown++; s += u ?? '?'; }
      return s;
    };
    async function runChild(x, marks, font) {
      if (x.tagName === 'w:t') text(symText(x.textContent, font), marks);
      else if (x.tagName === 'w:tab') out.push({ type: 'tab' });
      else if (x.tagName === 'w:br' || x.tagName === 'w:cr') { const ty = val(x, 'w:type'); out.push({ type: ty === 'page' ? '__pagebreak' : ty === 'column' ? '__colbreak' : 'hardBreak' }); }
      else if (x.tagName === 'w:noBreakHyphen') text('-', marks);
      else if (x.tagName === 'w:sym') {
        const ch = parseInt(x.getAttribute('w:char') || '0', 16), u = symbolChar(x.getAttribute('w:font') || font, ch);
        if (u == null) report.symbolsUnknown++;
        text(u ?? '?', marks);
      }
      else if (x.tagName === 'w:object') await object(x, marks);
      else if (x.tagName === 'w:drawing') await drawing(x);
      else if (x.tagName === 'w:pict') await pict(x);
      else if (x.tagName === 'mc:AlternateContent') {       // newer content with an older fallback
        const choice = kid(x, 'mc:Choice'), fb = kid(x, 'mc:Fallback');
        const use = choice && choice.getElementsByTagName('w:drawing').length ? choice : (fb || choice);
        if (use) for (const y of use.children) await runChild(y, marks, font);
      }
    }
    const pushImage = (attrs, place) => {
      report.images++;
      const node = { type: 'image', attrs };
      if (place && place.own) out.push({ type: '__imgpara', node: { ...node, attrs: { ...attrs, wrap: 'inl' } }, align: place.align });
      else if (place && place.rel === 'paragraph') out.push({ type: '__float', node });   // goes to the start of its paragraph
      else out.push(node);
    };
    // MathType / Equation Editor object – or another embedded object, shown by its picture
    async function object(x, marks) {
      const ole = x.getElementsByTagName('o:OLEObject')[0];
      const prog = ole ? ole.getAttribute('ProgID') || '' : '';
      if (ole && (/^Equation\./i.test(prog) || /MathType/i.test(prog))) {
        const r = rels[ole.getAttribute('r:id')], f = r && zip.file(resolve(r.target));
        try {
          if (!f) throw new Error('missing');
          const tex = tidy(oleToTeX(await f.async('uint8array')));
          if (!tex) throw new Error('empty');
          out.push({ type: 'math', attrs: { tex, display: false, wrap: true }, ...(marks.length ? { marks: marks.filter(m => m.type === 'bold' || m.type === 'textStyle') } : {}) });
          report.mathtype++;
        } catch (e) {
          // not the picture Word keeps of it (that may be outdated or unreadable): a clear mark of the error
          report.mathtypeFailed++;
          out.push({ type: 'text', text: '⚠ MathType-képlet: nem sikerült beolvasni', marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#c0392b' } }, { type: 'highlight', attrs: { color: '#ffd6d6' } }] });
        }
        return;
      }
      // any other object (a drawing, a chart from another program…): its picture, where it stands in the line
      const im = x.getElementsByTagName('v:imagedata')[0], shape = x.getElementsByTagName('v:shape')[0];
      const src = im ? await dataURL(im.getAttribute('r:id')) : null;
      if (!src) { if (im) report.imagesFormat++; else report.objects++; return; }
      pushImage({ src, wrap: 'inl', width: vmlWidth(shape && shape.getAttribute('style')) });
    }
    // a picture of Word (DrawingML): in the line, or anchored to its paragraph
    async function drawing(d) {
      const inline = kid(d, 'wp:inline'), anchor = kid(d, 'wp:anchor'), box = inline || anchor;
      const blip = box && box.getElementsByTagName('a:blip')[0];
      if (!box || !blip || !box.getElementsByTagName('pic:pic').length) { report.shapes++; return; }   // text box, shape, chart, SmartArt: Word keeps no picture of them
      const src = await dataURL(blip.getAttribute('r:embed'));
      if (!src) { report.imagesFormat++; return; }
      const ext = kid(box, 'wp:extent'), width = ext ? Math.round(+ext.getAttribute('cx') / EMU_PX) : null;
      const sr = box.getElementsByTagName('a:srcRect')[0];
      const crop = sr && ['l', 't', 'r', 'b'].some(k => +sr.getAttribute(k)) ? Object.fromEntries(['l', 't', 'r', 'b'].map(k => [k, Math.max(0, +(sr.getAttribute(k) || 0)) / 100000])) : null;
      const attrs = { src, width, ...(crop ? { crop } : {}) };
      if (inline) { pushImage({ ...attrs, wrap: 'inl' }); return; }
      const place = anchorPlacement(anchor, width || 0, colW);
      if (!place) { report.imagesPlaced++; return; }
      pushImage(place.own ? attrs : { ...attrs, wrap: place.wrap, dx: place.dx, dy: place.dy }, place);
    }
    // an older Word picture (VML): only one in the line – a positioned one, or a text box, is left out
    async function pict(x) {
      const shape = x.getElementsByTagName('v:shape')[0], im = x.getElementsByTagName('v:imagedata')[0];
      const style = shape ? shape.getAttribute('style') || '' : '';
      if (!im || x.getElementsByTagName('v:textbox').length) { report.shapes++; return; }
      if (/position\s*:\s*absolute/i.test(style)) { report.imagesPlaced++; return; }
      const src = await dataURL(im.getAttribute('r:id'));
      if (!src) { report.imagesFormat++; return; }
      pushImage({ src, wrap: 'inl', width: vmlWidth(style) });
    }
    await walk(p);
    return out;
  }

  /* paragraph -> node (+ list info) */
  async function paragraph(p) {
    const pPr = kid(p, 'w:pPr'), styleId = val(kid(pPr, 'w:pStyle')), level = styleId ? styleLevel(styleId) : null;
    const sty = styleId ? styles[styleId] : null;
    const attrs = {};
    // alignment: the paragraph's own, or its style's (justified text stays justified)
    const jc = val(kid(pPr, 'w:jc')) || styleProp(styleId || defStyle, 'jc'); if (jc) attrs.textAlign = { both: 'justify', distribute: 'justify', center: 'center', right: 'right', end: 'right' }[jc] || 'left';
    // indents: the kind is kept (left indent, first-line indent, hanging indent), the size is the app's own step
    // (0.8 cm – where list text starts), so everything lines up; spacing and line height come from the template
    const ind = kid(pPr, 'w:ind');
    if (ind) {
      const STEP = 0.8, cm = v => +v * CM_PER_TWIP;
      const L = cm(ind.getAttribute('w:left') ?? ind.getAttribute('w:start') ?? 0), R = cm(ind.getAttribute('w:right') ?? ind.getAttribute('w:end') ?? 0);
      const first = cm(ind.getAttribute('w:firstLine') ?? 0), hang = cm(ind.getAttribute('w:hanging') ?? 0);
      const steps = v => Math.max(1, Math.round(v / STEP)) * STEP;
      if (hang > 0.1) {
        const baseL = Math.max(0, L - hang);
        if (baseL > 0.1) attrs.indentLeft = round2(steps(baseL));
        attrs.firstLine = -STEP;
      } else {
        if (L > 0.1) attrs.indentLeft = round2(steps(L));
        if (first > 0.1) attrs.firstLine = STEP;
      }
      if (R > 0.1) attrs.indentRight = round2(steps(R));
    }
    let content = await inlines(p, sty && sty.size);
    // pictures anchored to the paragraph: at its start (Word measures their offset from the top of the paragraph);
    // pictures with "top and bottom" wrapping at its top: their own line above the text, with the same alignment
    const imgParas = content.filter(n => n.type === '__imgpara');
    content = [...content.filter(n => n.type === '__float').map(n => n.node), ...content.filter(n => n.type !== '__float' && n.type !== '__imgpara')];
    while (content.length && content[0].type === 'hardBreak') content.shift();
    while (content.length && content[content.length - 1].type === 'hardBreak') content.pop();
    for (const n of content) if (n.type === 'text') n.text = n.text.replace(/\u00a0+$/, '');
    report.paragraphs++;
    const numPr = kid(pPr, 'w:numPr');
    let list = numPr ? { numId: val(kid(numPr, 'w:numId')) ?? styleProp(styleId, 'numId'), ilvl: +(val(kid(numPr, 'w:ilvl')) ?? styleProp(styleId, 'ilvl') ?? 0) } : null;
    if (!list && styleId && styleProp(styleId, 'numId')) list = { numId: styleProp(styleId, 'numId'), ilvl: styleProp(styleId, 'ilvl') ?? 0 };   // numbering from the style
    if (list && list.numId === '0') list.numId = null;
    // page breaks inside the paragraph split it
    const parts = [[]], kinds = [];
    for (const n of content) { if (n.type === '__pagebreak' || n.type === '__colbreak') { parts.push([]); kinds.push(n.type); } else parts[parts.length - 1].push(n); }
    const mk = c => level ? { type: 'heading', attrs: { level: Math.min(3, level), ...attrs }, ...(c.length ? { content: c } : {}) }
      : { type: 'paragraph', attrs, ...(c.length ? { content: c } : {}) };
    const nodes = imgParas.map(ip => ({ type: 'paragraph', attrs: ip.align === 'center' || ip.align === 'right' ? { textAlign: ip.align } : {}, content: [ip.node] }));
    parts.forEach((c, i) => { if (i) nodes.push({ type: kinds[i - 1] === '__colbreak' ? '__colbreak' : 'pageBreak' }); if (c.length || ((i === 0 || i === parts.length - 1) && !(imgParas.length && parts.length === 1))) nodes.push(mk(c)); });   // (a paragraph that held only a picture: no empty line after it)
    if (list && list.numId) { for (const n of nodes) if (n.attrs) { delete n.attrs.indentLeft; delete n.attrs.firstLine; } }
    return { nodes, list: list && list.numId ? list : null };
  }

  /* blocks with list grouping */
  const counters = {};                                         // numId -> [number of the last item per level] (as Word counts)
  async function blocks(parent) {
    const out = [];
    let stack = [];                                            // [{level, numId, node}]
    const closeLists = () => { stack = []; };
    for (const el of parent.children) {
      if (el.tagName === 'w:p') {
        const { nodes, list } = await paragraph(el);
        if (!list) { closeLists(); out.push(...nodes); continue; }
        const info = numbering.level(list.numId, String(list.ilvl)) || { fmt: 'bullet', text: '•', start: 1 };
        const empty = nodes.every(n => n.type === 'pageBreak' || n.type === '__colbreak' || !(n.content && n.content.length));
        if (empty) continue;                                   // an empty numbered paragraph: no empty list item
        const cnt = counters[list.numId] || (counters[list.numId] = []);
        cnt[list.ilvl] = (cnt[list.ilvl] ?? ((info.start ?? 1) - 1)) + 1;
        cnt.length = list.ilvl + 1;                            // deeper levels start again
        const ordered = info.fmt !== 'bullet' && info.fmt !== 'none';
        while (stack.length && stack[stack.length - 1].level > list.ilvl) stack.pop();
        let top = stack[stack.length - 1];
        if (top && top.level === list.ilvl && (top.numId !== list.numId || top.ordered !== ordered)) { stack.pop(); top = stack[stack.length - 1]; }
        if (!top || top.level < list.ilvl) {
          const node = ordered
            ? { type: 'orderedList', attrs: { start: cnt[list.ilvl], numStyle: NUMFMT[info.fmt] === 'decimal' && /\)\s*$/.test(info.text) ? 'decimal-paren' : (NUMFMT[info.fmt] || 'decimal') }, content: [] }
            : { type: 'bulletList', attrs: { bulletChar: bulletOf(info.text) }, content: [] };
          if (top) { const li = top.node.content[top.node.content.length - 1]; if (li) li.content.push(node); else out.push(node); }
          else out.push(node);
          stack.push({ level: list.ilvl, numId: list.numId, ordered, node });
          top = stack[stack.length - 1];
        }
        if (nodes.some(n => n.type === '__colbreak')) top.node.content.__colbreakAfter = top.node.content.length;   // the column ends after this item
        top.node.content.push({ type: 'listItem', content: nodes.filter(n => n.type !== 'pageBreak' && n.type !== '__colbreak').map(n => n.type === 'heading' ? { ...n, type: 'paragraph', attrs: { ...n.attrs, level: undefined } } : n) });
      } else if (el.tagName === 'w:tbl') { closeLists(); out.push(await table(el)); }
      else if (el.tagName === 'w:sdt') { closeLists(); out.push(...await blocks(kid(el, 'w:sdtContent') || el)); }
      else if (el.tagName === 'w:sectPr' || el.tagName === 'w:bookmarkStart' || el.tagName === 'w:bookmarkEnd') continue;
      else if (el.tagName === 'w:customXml') out.push(...await blocks(el));
    }
    // empty paragraphs used as spacing: at most one in a row, none right before / after a list
    const isEmpty = n => (n.type === 'paragraph' || n.type === 'heading') && !(n.content && n.content.length);
    const isListN = n => n && (n.type === 'orderedList' || n.type === 'bulletList');
    return out.filter((n, i) => !(isEmpty(n) && (isEmpty(out[i - 1] || {}) || isListN(out[i - 1]) || isListN(out[i + 1]))));
  }

  async function table(tbl) {
    report.tables++;
    const noBorders = (() => { const b = kid(kid(tbl, 'w:tblPr'), 'w:tblBorders'); if (!b || !b.children.length) return false; return [...b.children].every(e => ['nil', 'none'].includes(val(e))); })();
    const rows = [], origin = {};                              // origin[col] = the cell a vertical merge continues
    for (const tr of kidsOf(tbl, 'w:tr')) {
      const cells = []; let col = 0;
      for (const tc of kidsOf(tr, 'w:tc')) {
        const pr = kid(tc, 'w:tcPr'), span = +(val(kid(pr, 'w:gridSpan')) || 1), vm = kid(pr, 'w:vMerge');
        if (vm && val(vm) !== 'restart') { if (origin[col]) origin[col].attrs.rowspan++; col += span; continue; }
        let content = await blocks(tc);
        content = content.filter(n => n.type === 'paragraph' || n.type === 'heading' || /List$/.test(n.type) || n.type === 'table');
        if (!content.length) content = [{ type: 'paragraph' }];
        const fill = kid(pr, 'w:shd') && kid(pr, 'w:shd').getAttribute('w:fill');
        const cell = { type: 'tableCell', attrs: { colspan: span, rowspan: 1, ...(fill && fill !== 'auto' && fill.toUpperCase() !== 'FFFFFF' ? { background: '#' + fill.toLowerCase() } : {}), ...(noBorders ? { borderWidth: 0 } : {}) }, content };
        if (vm) origin[col] = cell; else delete origin[col];
        cells.push(cell); col += span;
      }
      if (cells.length) rows.push({ type: 'tableRow', content: cells });
    }
    return rows.length ? { type: 'table', content: rows } : { type: 'paragraph' };
  }

  const body = docX.getElementsByTagName('w:body')[0];
  // sections: a paragraph with a section break ends a section; the last one is described by the body's sectPr
  const sections = []; let cur = [];
  for (const el of body.children) {
    if (el.tagName === 'w:sectPr') continue;
    cur.push(el);
    const sp = el.tagName === 'w:p' ? kid(kid(el, 'w:pPr'), 'w:sectPr') : null;
    if (sp) { sections.push({ els: cur, sect: sp }); cur = []; }
  }
  sections.push({ els: cur, sect: kid(body, 'w:sectPr') });
  const content = [];
  for (const sec of sections) {
    const blk = await blocks({ children: sec.els });
    const cols = sec.sect ? +(kid(sec.sect, 'w:cols') && kid(sec.sect, 'w:cols').getAttribute('w:num')) || 1 : 1;
    const sz = sec.sect && kid(sec.sect, 'w:pgSz');
    const landscape = !!sz && (sz.getAttribute('w:orient') === 'landscape' || +sz.getAttribute('w:w') > +sz.getAttribute('w:h'));
    if (cols < 2 || landscape) { content.push(...blk.filter(n => n.type !== '__colbreak')); continue; }   // landscape: one after the other
    // portrait page in columns: a table with one row, one cell per column, no borders.
    // The content is cut into units (a block, or one item of a top-level list) and divided between the columns:
    // at the column breaks of the Word file, otherwise into equal amounts of text.
    const units = [];
    for (const n of blk) {
      if (n.type === '__colbreak') { units.push({ brk: true }); continue; }
      if ((n.type === 'orderedList' || n.type === 'bulletList') && n.content.length > 1) {
        n.content.forEach((it, k) => { units.push({ list: n, item: it, k }); if (n.content.__colbreakAfter === k) units.push({ brk: true }); });
      } else units.push({ node: n });
    }
    const size = u => u.brk ? 0 : JSON.stringify(u.node || u.item).length;
    let parts;
    if (units.some(u => u.brk)) { parts = [[]]; for (const u of units) { if (u.brk) parts.push([]); else parts[parts.length - 1].push(u); } }
    else {
      const total = units.reduce((a, u) => a + size(u), 0) || 1; parts = Array.from({ length: cols }, () => []); let acc = 0;
      for (const u of units) { const mid = acc + size(u) / 2; parts[Math.min(cols - 1, Math.floor(mid / total * cols))].push(u); acc += size(u); }
    }
    while (parts.length < cols) parts.push([]);
    parts = parts.slice(0, cols - 1).concat([parts.slice(cols - 1).flat()]);
    // units back into blocks; a list cut in two keeps counting in the next column
    const toBlocks = us => {
      const outB = [];
      for (const u of us) {
        if (u.node) { outB.push(u.node); continue; }
        const last = outB[outB.length - 1];
        if (last && last.__src === u.list) last.content.push(u.item);
        else { const l = { type: u.list.type, attrs: { ...u.list.attrs, ...(u.list.type === 'orderedList' ? { start: (u.list.attrs.start ?? 1) + u.k } : {}) }, content: [u.item] }; Object.defineProperty(l, '__src', { value: u.list }); outB.push(l); }
      }
      return outB;
    };
    const cells = parts.map(toBlocks);
    content.push({ type: 'table', attrs: { padV: 0, padH: 0 }, content: [{ type: 'tableRow', content: cells.map(c => ({ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, borderWidth: 0, vAlign: 'top' }, content: c.length ? c : [{ type: 'paragraph' }] })) }] });
    report.columns++;
  }
  // page setup (last section)
  const sect = [...body.children].filter(c => c.tagName === 'w:sectPr').pop() || body.getElementsByTagName('w:sectPr')[0];
  let page = null;
  if (sect) {
    const sz = kid(sect, 'w:pgSz'), mar = kid(sect, 'w:pgMar');
    const w = sz ? +sz.getAttribute('w:w') * MM_PER_TWIP : 210, h = sz ? +sz.getAttribute('w:h') * MM_PER_TWIP : 297;
    const known = [['A4', 210, 297], ['A5', 148, 210], ['A6', 105, 148], ['A3', 297, 420]].find(([, a, b]) => Math.abs(a - Math.min(w, h)) < 2 && Math.abs(b - Math.max(w, h)) < 2);
    // always upright: a landscape Word page comes in as the same paper standing (the app has no landscape pages)
    page = { page: known ? known[0] : 'custom', pageW: Math.round(Math.min(w, h)), pageH: Math.round(Math.max(w, h)) };
    if (mar) page.margins = { top: Math.round(+mar.getAttribute('w:top') * MM_PER_TWIP), bottom: Math.round(+mar.getAttribute('w:bottom') * MM_PER_TWIP), left: Math.round(+(mar.getAttribute('w:left') ?? mar.getAttribute('w:start')) * MM_PER_TWIP), right: Math.round(+(mar.getAttribute('w:right') ?? mar.getAttribute('w:end')) * MM_PER_TWIP) };
    if (kid(sect, 'w:headerReference') || kid(sect, 'w:footerReference')) report.skipped.add('élőfej / élőláb (a sablonban állítható be)');
  }
  if (!content.length) content.push({ type: 'paragraph' });
  return { doc: { type: 'doc', content }, page, report: { ...report, skipped: [...report.skipped] } };
}
