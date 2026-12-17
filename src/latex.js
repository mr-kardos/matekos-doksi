// LaTeX export: TipTap JSON -> a .tex file that compiles with pdfLaTeX / XeLaTeX / LuaLaTeX (and opens in Overleaf).
// Kept: headings, paragraphs and their alignment, bold / italic / underline / strike / super- and subscript /
// colour / links, formulas (with the app's Hungarian notation: tg, ctg, arc tg…), lists (numbering styles, start
// numbers, continued numbering), tables (merged cells, borderless layout tables), page breaks, line breaks,
// pictures (as files next to the .tex – the caller puts them into a .zip), the paper size and margins.
// Not kept (they have no plain LaTeX counterpart worth guessing): fonts, sizes, spacing, line shading, comments,
// header / footer, freely placed objects (they are put in the text where they are anchored).
import { cleanTeX, boldCells, boldText } from './math.js';

const SPECIAL = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', '^': '\\textasciicircum{}', _: '\\_', '%': '\\%', '~': '\\textasciitilde{}', '\u00a0': '~' };
/* Unicode math signs, Greek letters and symbols -> LaTeX commands (pdfLaTeX cannot take them as characters; the
   commands work with every engine). In text they are wrapped in \ensuremath. */
const UNI = (() => {
  const m = {}, greek = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi o pi rho varsigma sigma tau upsilon varphi chi psi omega'.split(' ');
  [...'\u03b1\u03b2\u03b3\u03b4\u03b5\u03b6\u03b7\u03b8\u03b9\u03ba\u03bb\u03bc\u03bd\u03be\u03bf\u03c0\u03c1\u03c2\u03c3\u03c4\u03c5\u03c6\u03c7\u03c8\u03c9'].forEach((c, i) => { m[c] = greek[i] === 'o' ? 'o' : '\\' + greek[i]; });
  Object.assign(m, { '\u03d1': '\\vartheta', '\u03d5': '\\phi', '\u03d6': '\\varpi', '\u03f5': '\\epsilon', '\u0393': '\\Gamma', '\u0394': '\\Delta', '\u0398': '\\Theta', '\u039b': '\\Lambda', '\u039e': '\\Xi', '\u03a0': '\\Pi', '\u03a3': '\\Sigma', '\u03a5': '\\Upsilon', '\u03a6': '\\Phi', '\u03a8': '\\Psi', '\u03a9': '\\Omega',
    '\u0391': 'A', '\u0392': 'B', '\u0395': 'E', '\u0396': 'Z', '\u0397': 'H', '\u0399': 'I', '\u039a': 'K', '\u039c': 'M', '\u039d': 'N', '\u039f': 'O', '\u03a1': 'P', '\u03a4': 'T', '\u03a7': 'X',
    '\u2264': '\\le', '\u2265': '\\ge', '\u2260': '\\ne', '\u2248': '\\approx', '\u2261': '\\equiv', '\u00b1': '\\pm', '\u2213': '\\mp', '\u00d7': '\\times', '\u00f7': '\\div', '\u22c5': '\\cdot', '\u221e': '\\infty', '\u2212': '-', '\u2217': '\\ast',
    '\u2192': '\\to', '\u2190': '\\leftarrow', '\u2194': '\\leftrightarrow', '\u21d2': '\\Rightarrow', '\u21d0': '\\Leftarrow', '\u21d4': '\\Leftrightarrow', '\u2191': '\\uparrow', '\u2193': '\\downarrow', '\u21a6': '\\mapsto',
    '\u2208': '\\in', '\u2209': '\\notin', '\u220b': '\\ni', '\u2282': '\\subset', '\u2286': '\\subseteq', '\u2283': '\\supset', '\u2287': '\\supseteq', '\u2284': '\\not\\subset', '\u222a': '\\cup', '\u2229': '\\cap', '\u2205': '\\emptyset', '\u2216': '\\setminus',
    '\u2200': '\\forall', '\u2203': '\\exists', '\u2204': '\\nexists', '\u2227': '\\wedge', '\u2228': '\\vee', '\u221a': '\\surd', '\u2211': '\\sum', '\u220f': '\\prod', '\u222b': '\\int', '\u2202': '\\partial', '\u2207': '\\nabla',
    '\u2220': '\\angle', '\u2221': '\\measuredangle', '\u22a5': '\\perp', '\u2225': '\\parallel', '\u25b3': '\\triangle', '\u223c': '\\sim', '\u2245': '\\cong', '\u221d': '\\propto', '\u2234': '\\therefore', '\u2295': '\\oplus', '\u2297': '\\otimes', '\u2135': '\\aleph', '\u2223': '\\mid', '\u2224': '\\nmid',
    '\u00b0': '{}^{\\circ}', '\u00b7': '\\cdot', '\u2218': '\\circ', '\u00ac': '\\neg', '\u2016': '\\|', '\u226a': '\\ll', '\u226b': '\\gg', '\u222c': '\\iint', '\u222d': '\\iiint', '\u222e': '\\oint', '\u22c3': '\\bigcup', '\u22c2': '\\bigcap',
    '\u230a': '\\lfloor', '\u230b': '\\rfloor', '\u2308': '\\lceil', '\u2309': '\\rceil',
    '\u2032': '{}^{\\prime}', '\u2033': '{}^{\\prime\\prime}', '\u2034': '{}^{\\prime\\prime\\prime}', '\u211d': '\\mathbb{R}', '\u2115': '\\mathbb{N}', '\u2124': '\\mathbb{Z}', '\u211a': '\\mathbb{Q}', '\u2102': '\\mathbb{C}', '\u22ef': '\\cdots', '\u27e8': '\\langle', '\u27e9': '\\rangle', '\u3008': '\\langle', '\u3009': '\\rangle',
    '\u27a4': '\\blacktriangleright', '\u25b6': '\\blacktriangleright', '\u25ba': '\\blacktriangleright', '\u27a2': '\\blacktriangleright', '\u2713': '\\checkmark', '\u2714': '\\checkmark', '\u2717': '\\times', '\u25a0': '\\blacksquare', '\u25aa': '\\blacksquare',
    '\u25a1': '\\square', '\u2610': '\\square', '\u2612': '\\boxtimes', '\u2611': '\\boxtimes', '\u25e6': '\\circ', '\u25cf': '\\bullet', '\u2605': '\\bigstar', '\u25ca': '\\lozenge', '\u2044': '/' });
  return m;
})();
/** Characters pdfLaTeX (T1 / utf8) prints itself: Latin letters with accents, common punctuation. */
const SAFE_CH = /[\u0000-\u024f\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/;
let unknownChars = 0;
const uniText = c => UNI[c] ? (/^[A-Za-z/-]$/.test(UNI[c]) ? UNI[c] : `\\ensuremath{${UNI[c]}}`) : (SAFE_CH.test(c) ? c : (unknownChars++, '?'));
export const escTeX = s => [...String(s ?? '')].map(c => SPECIAL[c] ?? uniText(c)).join('');
/** In a formula: Unicode signs become commands (a space after a command name keeps it apart from what follows). */
const uniMath = t => [...t].map(c => UNI[c] ? (/^\\[a-zA-Z]+$/.test(UNI[c]) ? UNI[c] + ' ' : UNI[c]) : (SAFE_CH.test(c) ? c : (unknownChars++, '?'))).join('');
const hexColor = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()) || /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(String(c || '').trim()); return !m ? null : m.length === 2 ? m[1].toUpperCase() : (m[1] + m[1] + m[2] + m[2] + m[3] + m[3]).toUpperCase(); };

function ordinalLabel(style) {
  switch (style) {
    case 'decimal-paren': return '\\arabic*)';
    case 'lower-alpha': return '\\alph*)';
    case 'upper-alpha': return '\\Alph*.';
    case 'lower-roman': return '\\roman*.';
    case 'upper-roman': return '\\Roman*.';
    default: return '\\arabic*.';
  }
}

const LIMIT_OP_RE = /\\(?:int|iint|iiint|oint|sum|prod|coprod|lim|limsup|liminf|sup|inf|max|min|bigcup|bigcap)(?:\s*\\(?:no)?limits)?\s*$/;
/** Convert decimal commas (3,14 -> 3{,}14) while preserving comma-separated subscript index lists like x_{1,2}. */
function formatDecCommas(s) {
  let out = '', i = 0;
  const n = s.length, subEnds = [];
  let braceDepth = 0;
  while (i < n) {
    const ch = s[i];
    if (ch === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
      const tok = m ? m[0] : '\\';
      out += tok; i += tok.length; continue;
    }
    if (ch === '_') {
      out += ch; i++;
      let ws = '';
      while (i < n && /\s/.test(s[i])) { ws += s[i]; i++; }
      if (i < n && s[i] === '{') {
        const isLimit = LIMIT_OP_RE.test(out.slice(0, -1));
        out += ws + '{'; braceDepth++;
        if (!isLimit) subEnds.push(braceDepth);
        i++;
      } else out += ws;
      continue;
    }
    if (ch === '{') { braceDepth++; out += ch; i++; continue; }
    if (ch === '}') {
      if (subEnds.length && subEnds[subEnds.length - 1] === braceDepth) subEnds.pop();
      braceDepth = Math.max(0, braceDepth - 1);
      out += ch; i++; continue;
    }
    if (ch === ',' && subEnds.length === 0 && i > 0 && /\d/.test(s[i - 1]) && i + 1 < n && /\d/.test(s[i + 1])) {
      out += '{,}'; i++; continue;
    }
    out += ch; i++;
  }
  return out;
}
const MATHTOOLS_RE = /\\(xleftrightarrow|xRightarrow|xLeftarrow|xLeftrightarrow|xhookleftarrow|xhookrightarrow|xmapsto|xlongequal|xleftharpoondown|xleftharpoonup|xrightharpoondown|xrightharpoonup|xrightleftharpoons|xleftrightharpoons|coloneqq|eqqcolon|vcentcolon|dblcolon|prescript|smashoperator|cramped|MoveEqLeft|shortintertext)(?![a-zA-Z])|\\begin\{(dcases|rcases|drcases|[pbBvV]?matrix\*|smallmatrix\*)\}/;

function makeWriter(opts) {
  const files = [], usedPkgs = new Set();
  let imgN = 0;
  const image = n => {
    const src = n.attrs && n.attrs.src || '', m = /^data:image\/(png|jpe?g|gif|svg\+xml|webp|bmp);base64,(.+)$/i.exec(src);
    if (!m) return '';
    const ext = { 'svg+xml': 'svg', jpeg: 'jpg' }[m[1].toLowerCase()] || m[1].toLowerCase();
    if (!['png', 'jpg', 'pdf'].includes(ext)) { opts.report.imagesSkipped++; return `\\fbox{\\footnotesize kép (${ext}) – nem került át}`; }
    const name = `images/kep-${++imgN}.${ext}`;
    files.push({ name, base64: m[2] });
    opts.report.images++;
    // the size it has on the page (never wider than the text column)
    const wcm = n.attrs.width ? Math.min(opts.textWcm, Math.round(n.attrs.width * 2.54 / 96 * 100) / 100) : null;
    const g = `\\includegraphics[${wcm ? `width=${wcm}cm` : 'width=0.5\\linewidth'},keepaspectratio]{${name}}`;
    return n.attrs.wrap === 'inl' ? g : `\n\n{\\centering ${g}\\par}\n\n`;
  };
  const HUN_TRIG = { arctan: 'arctg', arccot: 'arcctg', tan: 'tg', cot: 'ctg' };
  const math = (tex, marks) => {
    let t = cleanTeX(tex).trim(); if (!t) return '';
    // the same Hungarian notation as on the page (template settings): tg / ctg, decimal comma without a space
    if (opts.hunTrig) t = t.replace(/(\\+)(arctan|arccot|tan|cot)(?![a-zA-Z])/g, (m, bs, fn) => bs.length % 2 === 1 ? bs + HUN_TRIG[fn] : m);
    if (opts.decComma) t = formatDecCommas(t);
    t = uniMath(t).replace(/\\degree(?![a-zA-Z])/g, '{}^{\\circ}').replace(/\^\{\s*(?:\{\})?\^\{\\circ\}\s*\}/g, '^{\\circ}');
    if (MATHTOOLS_RE.test(t)) usedPkgs.add('mathtools');
    const bold = (marks || []).some(m => m.type === 'bold');
    if (bold) {
      t = boldText(t);
      t = /\\begin\{[a-zA-Z*]+\}/.test(t) ? boldCells(t) : '\\boldsymbol{' + t + '}';
    }
    // every formula of the app is written in the display size inside the line (as on the page)
    let out = opts.displayInline ? `$\\displaystyle ${t}$` : `$${t}$`;
    const ts = (marks || []).find(m => m.type === 'textStyle'), col = ts && ts.attrs && hexColor(ts.attrs.color);
    if (col && col !== '000000' && col !== '111111') out = `\\textcolor[HTML]{${col}}{${out}}`;
    return out;
  };
  function inline(nodes, para, inCell = false) {
    let out = '';
    const list = (nodes || []).slice();
    while (list.length && list[0].type === 'hardBreak') list.shift();
    while (list.length && list[list.length - 1].type === 'hardBreak') list.pop();
    const hasRightTab = para && Array.isArray(para.attrs && para.attrs.tabStops) && para.attrs.tabStops.some(s => s.align === 'right');
    const lastTab = list.map(n => n.type).lastIndexOf('tab');
    list.forEach((n, i) => {
      if (n.type === 'text') {
        let t = escTeX(n.text);
        const mk = k => (n.marks || []).find(m => m.type === k);
        if (mk('superscript')) t = `\\textsuperscript{${t}}`;
        if (mk('subscript')) t = `\\textsubscript{${t}}`;
        if (mk('underline')) t = `\\underline{${t}}`;
        if (mk('strike')) { usedPkgs.add('ulem'); t = `\\sout{${t}}`; }
        if (mk('italic')) t = `\\textit{${t}}`;
        if (mk('bold')) t = `\\textbf{${t}}`;
        const ts = mk('textStyle'), col = ts && ts.attrs && hexColor(ts.attrs.color);
        if (col && col !== '000000' && col !== '111111') t = `\\textcolor[HTML]{${col}}{${t}}`;
        const hl = mk('highlight'), hlCol = hl && hl.attrs && hexColor(hl.attrs.color);
        if (hlCol) t = `\\colorbox[HTML]{${hlCol}}{${t}}`;
        if (ts && ts.attrs && ts.attrs.textTransform === 'uppercase') t = `\\MakeUppercase{${t}}`;
        const ln = mk('link');
        if (ln && ln.attrs && /^(https?:|mailto:)/i.test(ln.attrs.href || '')) t = `\\href{${String(ln.attrs.href).replace(/[\\{}%#]/g, c => '\\' + c)}}{${t}}`;
        out += t;
      } else if (n.type === 'math') out += math(n.attrs && n.attrs.tex, n.marks);
      else if (n.type === 'hardBreak') out += inCell ? '\\newline ' : '\\\\\n';
      else if (n.type === 'tab') out += hasRightTab && i === lastTab ? ((para.attrs.tabStops.find(s => s.align === 'right') || {}).leader === 'dot' ? '\\dotfill ' : '\\hfill ') : '\\quad ';
      else if (n.type === 'image') out += image(n);
    });
    if (!inCell) {
      out = out.replace(/\\\\\n(?=\s*[\[*])/g, '\\\\{}\n').replace(/(?:\\\\(?:\{\})?\s*)+$/, '');
    } else {
      out = out.replace(/(?:\\newline\s*)+$/, '');
    }
    return out;
  }
  function paragraph(n, inCell = false) {
    const body = inline(n.content, n, inCell).trim();
    if (!body) return '\\medskip\n';
    const al = n.attrs && n.attrs.textAlign;
    if (n.type === 'heading') {
      const cmd = ['section', 'section', 'subsection', 'subsubsection'][Math.min(3, (n.attrs && n.attrs.level) || 1)];
      const plainText = (n.content || []).filter(c => c.type === 'text').map(c => escTeX(c.text)).join('').trim();
      const plain = plainText || `\\texorpdfstring{${body}}{${escTeX((n.content || []).map(c => c.type === 'math' ? (c.attrs?.tex || '') : (c.text || '')).join(' ').trim())}}`;
      return `\\${cmd}*{${body}}\n\\addcontentsline{toc}{${cmd}}{${plain}}\n`;
    }
    const il = !inCell && n.attrs && +n.attrs.indentLeft > 0 ? +n.attrs.indentLeft : 0;
    const fl = !inCell && n.attrs && +n.attrs.firstLine ? +n.attrs.firstLine : 0;
    const indPre = (il ? `\\leftskip=${il}cm ` : '') + (fl < 0 ? `\\hangindent=${-fl}cm \\hangafter=1 ` : fl > 0 ? `\\hspace*{${fl}cm}` : '');
    if (al === 'center') return `\\begin{center}\n${body}\n\\end{center}\n`;
    if (al === 'right') return `\\begin{flushright}\n${body}\n\\end{flushright}\n`;
    if (al === 'left') return `{\\raggedright ${indPre}${body}\\par}\n`;
    if (indPre) return `{${indPre}${body}\\par}\n`;
    return body + '\n';
  }
  function list(n, start, sty, inCell = false) {
    const ordered = n.type === 'orderedList', env = ordered ? 'enumerate' : 'itemize';
    const items = [];
    for (const it of n.content || []) {
      const kids = it.content || [];
      if (it.attrs && it.attrs.ghost) {
        const sub = blocks(kids.filter(c => /List$/.test(c.type)), inCell).trim();
        if (sub) items.push('\\item[] ' + sub);
        continue;
      }
      items.push('\\item ' + blocks(kids, inCell).replace(/^\\medskip\n/, '').trim());
    }
    if (!items.length) return '';
    const o = [];
    if (ordered) { o.push(`label=${ordinalLabel(sty)}`); if (start !== 1) o.push(`start=${start}`); }
    else if (n.attrs && n.attrs.bulletChar) o.push(`label={${escTeX(n.attrs.bulletChar)}}`);
    return `\\begin{${env}}${o.length ? `[${o.join(', ')}]` : ''}\n${items.join('\n')}\n\\end{${env}}\n`;
  }
  function cellText(cell) { return blocks(cell.content || [], true).trim().replace(/\n{2,}/g, '\n\n').replace(/\\medskip\n?/g, ''); }
  function table(n) {
    const rows = n.content || [];
    const cells = rows.flatMap(r => r.content || []);
    // a borderless layout table ("Két hasáb"): columns side by side, no lines
    const bare = cells.length && cells.every(c => c.attrs && c.attrs.borderWidth === 0);
    const cols = Math.max(1, ...rows.map(r => (r.content || []).reduce((a, c) => a + ((c.attrs && c.attrs.colspan) || 1), 0)));
    // column widths: equal parts of the line, less the cell padding (and the rules), so the table fits the column
    const colW = span => `\\dimexpr ${(span / cols).toFixed(4)}\\linewidth-2\\tabcolsep${bare ? '' : '-2\\arrayrulewidth'}\\relax`;
    const w = colW(1);
    const spec = bare ? Array(cols).fill(`p{${w}}`).join('') : '|' + Array(cols).fill(`p{${w}}`).join('|') + '|';
    let out = `\n\\noindent\\begin{tabular}{${spec}}\n${bare ? '' : '\\hline\n'}`;
    const mcSpec = (sp, isFirst) => `${bare ? '' : (isFirst ? '|' : '')}p{\\dimexpr ${(sp / cols).toFixed(4)}\\linewidth-2\\tabcolsep${bare ? '' : `-${2 * sp}\\arrayrulewidth`}\\relax}${bare ? '' : '|'}`;
    const covered = {};                                     // row -> Map(col -> { span, text, useP } | null for continuation cols)
    rows.forEach((r, ri) => {
      const parts = []; let col = 0;
      const skip = () => {
        while (covered[ri] && covered[ri].has(col)) {
          const info = covered[ri].get(col);
          if (!info) { col++; continue; }
          const sp = info.span;
          if (sp > 1) {
            const spSpec = info.useP ? mcSpec(sp, parts.length === 0) : `${bare ? '' : (parts.length ? '' : '|')}c${bare ? '' : '|'}`;
            parts.push(`\\multicolumn{${sp}}{${spSpec}}{${info.text}}`);
            col += sp;
          } else {
            parts.push(info.text);
            col++;
          }
        }
      };
      for (const c of r.content || []) {
        skip();
        const span = (c.attrs && c.attrs.colspan) || 1;
        const rspan = Math.min((c.attrs && c.attrs.rowspan) || 1, rows.length - ri);
        let t = cellText(c).replace(/\n\n/g, '\\par ').replace(/\n/g, ' ');
        const bg = c.attrs && hexColor(c.attrs.background);
        const cellBg = bg && bg !== 'FFFFFF' ? `\\cellcolor[HTML]{${bg}}` : '';
        if (rspan > 1) {
          usedPkgs.add('multirow');
          if (cellBg) {
            // colortbl + multirow: paint cellcolor on every spanned row and place negative \multirow on the last row
            for (let k = 1; k < rspan; k++) {
              const mp = (covered[ri + k] ||= new Map());
              const isLast = k === rspan - 1;
              mp.set(col, { span, text: isLast ? `${cellBg}\\multirow{${-rspan}}{=}{${t}}` : cellBg, useP: isLast });
              for (let s = 1; s < span; s++) mp.set(col + s, null);
            }
            t = cellBg;
          } else {
            t = `\\multirow{${rspan}}{=}{${t}}`;
            for (let k = 1; k < rspan; k++) {
              const mp = (covered[ri + k] ||= new Map());
              mp.set(col, { span, text: '', useP: false });
              for (let s = 1; s < span; s++) mp.set(col + s, null);
            }
          }
        } else {
          t = cellBg + t;
        }
        if (span > 1) t = `\\multicolumn{${span}}{${mcSpec(span, parts.length === 0)}}{${t}}`;
        parts.push(t); col += span;
      }
      skip();
      // the line under the row: not through a cell merged down into the next row (only the other columns)
      let rule = '';
      if (!bare) {
        const down = covered[ri + 1];
        if (!down || !down.size) rule = ' \\hline';
        else {
          const segs = []; let a = null;
          for (let c = 0; c <= cols; c++) { const free = c < cols && !down.has(c); if (free && a == null) a = c; if (!free && a != null) { segs.push(`\\cline{${a + 1}-${c}}`); a = null; } }
          rule = segs.length ? ' ' + segs.join('') : '';
        }
      }
      out += parts.join(' & ') + ` \\\\${rule}\n`;
    });
    return out + '\\end{tabular}\n\n';
  }
  function blocks(nodes, inCell = false) {
    const ends = {}; let out = '';
    for (const n of nodes || []) {
      if (n.type === 'orderedList') {
        const sty = (n.attrs && n.attrs.numStyle) || opts.num;
        let real = 0; for (const it of n.content || []) if (!(it.attrs && it.attrs.ghost)) real++;
        const start = n.attrs && n.attrs.cont ? (ends[sty] ?? 0) + 1 : ((n.attrs && n.attrs.start) ?? 1);
        ends[sty] = start + real - 1;
        out += list(n, start, sty, inCell);
      } else if (n.type === 'bulletList') out += list(n, 1, null, inCell);
      else if (n.type === 'paragraph' || n.type === 'heading') {
        if (n.attrs && n.attrs.toc) { if (!opts.tocDone) { opts.tocDone = true; out += '\\tableofcontents\n\n'; } continue; }
        out += paragraph(n, inCell) + '\n';
      } else if (n.type === 'table') out += table(n);
      else if (n.type === 'pageBreak') out += '\\newpage\n\n';
      else if (n.content) out += blocks(n.content, inCell);
    }
    return out;
  }
  return { blocks, files, usedPkgs };
}

const PAPER = { A4: 'a4paper', A5: 'a5paper', A6: 'a6paper', A3: 'a3paper' };
/**
 * TipTap JSON -> { tex, files: [{name, base64}], report }.
 * tpl: the document's template (paper, margins, numbering default, display size of the formulas).
 */
export function exportLatex(doc, title, tpl = {}) {
  const report = { images: 0, imagesSkipped: 0, unknownChars: 0 };
  unknownChars = 0;
  const m = tpl.margins || {};
  const marginMm = v => (v !== '' && v != null && Number.isFinite(+v) && +v >= 0) ? +v : 25;
  const mTop = marginMm(m.top), mBot = marginMm(m.bottom), mLeft = marginMm(m.left), mRight = marginMm(m.right);
  const pageWmm = PAPER[tpl.page] ? { A4: 210, A5: 148, A6: 105, A3: 297 }[tpl.page] : (+tpl.pageW || 210);
  const opts = { num: (tpl.lists && tpl.lists.num) || 'decimal', displayInline: tpl.displayInline !== false, hunTrig: tpl.hunTrig !== false, decComma: tpl.decComma !== false,
    textWcm: Math.max(2, (pageWmm - mLeft - mRight) / 10), report, tocDone: false };
  const w = makeWriter(opts);
  const body = w.blocks(doc.content || []).replace(/\n{3,}/g, '\n\n').trim();
  report.unknownChars = unknownChars;
  const paper = PAPER[tpl.page] ? PAPER[tpl.page] : `paperwidth=${+tpl.pageW || 210}mm,paperheight=${+tpl.pageH || 297}mm`;
  const geo = [paper, `top=${mTop}mm`, `bottom=${mBot}mm`, `left=${mLeft}mm`, `right=${mRight}mm`].join(',');
  const PKG_LINE = {
    mathtools: '\\usepackage{mathtools}',
    ulem: '\\usepackage[normalem]{ulem}',
    multirow: '\\usepackage{multirow}'
  };
  const pkgs = ['mathtools', 'ulem', 'multirow'].filter(p => w.usedPkgs.has(p)).map(p => PKG_LINE[p]);
  const safeTitle = String(title || 'Matekos Doksi dokumentum').replace(/[\r\n]+/g, ' ');
  const tex = `% ${safeTitle} – Matekos Doksi LaTeX-exportálás
% Fordítás: pdflatex, xelatex vagy lualatex (Overleafen is).
\\documentclass[12pt]{article}
\\usepackage{iftex}
\\ifPDFTeX
  \\usepackage[utf8]{inputenc}
  \\usepackage[T1]{fontenc}
\\else
  \\usepackage{fontspec}
\\fi
\\usepackage[magyar]{babel}
\\usepackage[${geo}]{geometry}
\\usepackage[intlimits]{amsmath}
\\usepackage{amssymb}
\\usepackage[table]{xcolor}
\\usepackage{graphicx}
\\usepackage{enumitem}
\\usepackage{array}
${pkgs.join('\n')}${pkgs.length ? '\n' : ''}\\usepackage[hidelinks]{hyperref}
% a Matekos Doksi jelölései
\\newcommand{\\mdop}[2]{\\providecommand{#1}{}\\renewcommand{#1}{\\operatorname{#2}}}
\\AtBeginDocument{%
  \\mdop{\\tg}{tg}\\mdop{\\ctg}{ctg}\\mdop{\\arctg}{arc\\,tg}\\mdop{\\arcctg}{arc\\,ctg}%
  \\mdop{\\sh}{sh}\\mdop{\\ch}{ch}\\mdop{\\th}{th}\\mdop{\\cth}{cth}%
  \\providecommand{\\R}{}\\renewcommand{\\R}{\\mathbb{R}}\\providecommand{\\N}{}\\renewcommand{\\N}{\\mathbb{N}}%
  \\providecommand{\\Z}{}\\renewcommand{\\Z}{\\mathbb{Z}}\\providecommand{\\Q}{}\\renewcommand{\\Q}{\\mathbb{Q}}%
  \\providecommand{\\imaginaryI}{\\mathrm{i}}\\providecommand{\\imaginaryJ}{\\mathrm{j}}\\providecommand{\\exponentialE}{\\mathrm{e}}%
  \\providecommand{\\differentialD}{\\mathrm{d}}\\providecommand{\\differencedelta}{\\Delta}%
  \\renewcommand{\\angle}{\\sphericalangle}\\renewcommand{\\measuredangle}{\\sphericalangle}%
}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.5em}

\\begin{document}

${body}

\\end{document}
`;
  return { tex, files: w.files, report };
}
