// LaTeX export: TipTap JSON -> a .tex file that compiles with pdfLaTeX / XeLaTeX / LuaLaTeX (and opens in Overleaf).
// Kept: headings, paragraphs and their alignment, bold / italic / underline / strike / super- and subscript /
// colour / links, formulas (with the app's Hungarian notation: tg, ctg, arc tg…), lists (numbering styles, start
// numbers, continued numbering), tables (merged cells, borderless layout tables), page breaks, line breaks,
// pictures (as files next to the .tex – the caller puts them into a .zip), the paper size and margins.
// Not kept (they have no plain LaTeX counterpart worth guessing): fonts, sizes, spacing, line shading, comments,
// header / footer, freely placed objects (they are put in the text where they are anchored).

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
    '\u2220': '\\angle', '\u22a5': '\\perp', '\u2225': '\\parallel', '\u25b3': '\\triangle', '\u223c': '\\sim', '\u2245': '\\cong', '\u221d': '\\propto', '\u2234': '\\therefore', '\u2295': '\\oplus', '\u2297': '\\otimes', '\u2135': '\\aleph', '\u2223': '\\mid',
    '\u2032': '{}^{\\prime}', '\u2033': '{}^{\\prime\\prime}', '\u211d': '\\mathbb{R}', '\u2115': '\\mathbb{N}', '\u2124': '\\mathbb{Z}', '\u211a': '\\mathbb{Q}', '\u2102': '\\mathbb{C}', '\u22ef': '\\cdots', '\u27e8': '\\langle', '\u27e9': '\\rangle', '\u3008': '\\langle', '\u3009': '\\rangle',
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
  const math = tex => {
    let t = String(tex || '').trim(); if (!t) return '';
    // the same Hungarian notation as on the page (template settings): tg / ctg, decimal comma without a space
    if (opts.hunTrig) t = t.replace(/\\arctan(?![a-zA-Z])/g, '\\arctg').replace(/\\arccot(?![a-zA-Z])/g, '\\arcctg').replace(/\\tan(?![a-zA-Z])/g, '\\tg').replace(/\\cot(?![a-zA-Z])/g, '\\ctg');
    if (opts.decComma) t = t.replace(/(\d),(?=\d)/g, '$1{,}');
    t = uniMath(t);
    // every formula of the app is written in the display size inside the line (as on the page)
    return opts.displayInline ? `$\\displaystyle ${t}$` : `$${t}$`;
  };
  function inline(nodes, para) {
    let out = '';
    const hasRightTab = para && Array.isArray(para.attrs && para.attrs.tabStops) && para.attrs.tabStops.some(s => s.align === 'right');
    const lastTab = (nodes || []).map(n => n.type).lastIndexOf('tab');
    (nodes || []).forEach((n, i) => {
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
        if (ts && ts.attrs && ts.attrs.textTransform === 'uppercase') t = `\\MakeUppercase{${t}}`;
        const ln = mk('link');
        if (ln && ln.attrs && /^(https?:|mailto:)/i.test(ln.attrs.href || '')) t = `\\href{${String(ln.attrs.href).replace(/[\\{}%#]/g, c => '\\' + c)}}{${t}}`;
        out += t;
      } else if (n.type === 'math') out += math(n.attrs && n.attrs.tex);
      else if (n.type === 'hardBreak') out += '\\\\\n';
      else if (n.type === 'tab') out += hasRightTab && i === lastTab ? ((para.attrs.tabStops.find(s => s.align === 'right') || {}).leader === 'dot' ? '\\dotfill ' : '\\hfill ') : '\\quad ';
      else if (n.type === 'image') out += image(n);
    });
    return out;
  }
  function paragraph(n) {
    const body = inline(n.content, n).trim();
    if (!body) return '\\medskip\n';
    const al = n.attrs && n.attrs.textAlign;
    if (n.type === 'heading') {
      const cmd = ['section', 'section', 'subsection', 'subsubsection'][Math.min(3, (n.attrs && n.attrs.level) || 1)];
      const plain = inline((n.content || []).filter(c => c.type === 'text'), n).trim() || body;
      return `\\${cmd}*{${body}}\n\\addcontentsline{toc}{${cmd}}{${plain}}\n`;
    }
    if (al === 'center') return `\\begin{center}\n${body}\n\\end{center}\n`;
    if (al === 'right') return `\\begin{flushright}\n${body}\n\\end{flushright}\n`;
    if (al === 'left') return `{\\raggedright ${body}\\par}\n`;
    return body + '\n';
  }
  function list(n, start, sty) {
    const ordered = n.type === 'orderedList', env = ordered ? 'enumerate' : 'itemize';
    const o = [];
    if (ordered) { o.push(`label=${ordinalLabel(sty)}`); if (start !== 1) o.push(`start=${start}`); }
    else if (n.attrs && n.attrs.bulletChar) o.push(`label={${escTeX(n.attrs.bulletChar)}}`);
    let out = `\\begin{${env}}${o.length ? `[${o.join(', ')}]` : ''}\n`;
    for (const it of n.content || []) {
      const kids = it.content || [];
      if (it.attrs && it.attrs.ghost) { out += blocks(kids.filter(c => /List$/.test(c.type))); continue; }
      out += '\\item ' + blocks(kids).replace(/^\\medskip\n/, '').trim() + '\n';
    }
    return out + `\\end{${env}}\n`;
  }
  function cellText(cell) { return blocks(cell.content || []).trim().replace(/\n{2,}/g, '\n\n').replace(/\\medskip\n?/g, ''); }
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
    const covered = {};                                     // row -> set of columns taken by a cell merged from above
    rows.forEach((r, ri) => {
      const parts = []; let col = 0;
      const skip = () => { while (covered[ri] && covered[ri].has(col)) { parts.push(''); col++; } };
      for (const c of r.content || []) {
        skip();
        const span = (c.attrs && c.attrs.colspan) || 1, rspan = (c.attrs && c.attrs.rowspan) || 1;
        let t = cellText(c).replace(/\n\n/g, '\\par ').replace(/\n/g, ' ');
        if (rspan > 1) { usedPkgs.add('multirow'); t = `\\multirow{${rspan}}{=}{${t}}`; for (let k = 1; k < rspan; k++) { (covered[ri + k] ||= new Set()); for (let s = 0; s < span; s++) covered[ri + k].add(col + s); } }
        if (span > 1) t = `\\multicolumn{${span}}{${bare ? '' : (parts.length ? '' : '|')}p{\\dimexpr ${(span / cols).toFixed(4)}\\linewidth-2\\tabcolsep${bare ? '' : `-${2 * span}\\arrayrulewidth`}\\relax}${bare ? '' : '|'}}{${t}}`;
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
  function blocks(nodes) {
    const ends = {}; let out = '';
    for (const n of nodes || []) {
      if (n.type === 'orderedList') {
        const sty = (n.attrs && n.attrs.numStyle) || opts.num;
        let real = 0; for (const it of n.content || []) if (!(it.attrs && it.attrs.ghost)) real++;
        const start = n.attrs && n.attrs.cont ? (ends[sty] ?? 0) + 1 : ((n.attrs && n.attrs.start) ?? 1);
        ends[sty] = start + real - 1;
        out += list(n, start, sty);
      } else if (n.type === 'bulletList') out += list(n, 1, null);
      else if (n.type === 'paragraph' || n.type === 'heading') {
        if (n.attrs && n.attrs.toc) { if (!opts.tocDone) { opts.tocDone = true; out += '\\tableofcontents\n\n'; } continue; }
        out += paragraph(n) + '\n';
      } else if (n.type === 'table') out += table(n);
      else if (n.type === 'pageBreak') out += '\\newpage\n\n';
      else if (n.content) out += blocks(n.content);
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
  const pageWmm = PAPER[tpl.page] ? { A4: 210, A5: 148, A6: 105, A3: 297 }[tpl.page] : (+tpl.pageW || 210);
  const opts = { num: (tpl.lists && tpl.lists.num) || 'decimal', displayInline: tpl.displayInline !== false, hunTrig: tpl.hunTrig !== false, decComma: tpl.decComma !== false,
    textWcm: Math.max(2, (pageWmm - (+m.left || 25) - (+m.right || 25)) / 10), report, tocDone: false };
  const w = makeWriter(opts);
  const body = w.blocks(doc.content || []).replace(/\n{3,}/g, '\n\n').trim();
  report.unknownChars = unknownChars;
  const paper = PAPER[tpl.page] ? PAPER[tpl.page] : `paperwidth=${+tpl.pageW || 210}mm,paperheight=${+tpl.pageH || 297}mm`;
  const geo = [paper, `top=${+m.top || 25}mm`, `bottom=${+m.bottom || 25}mm`, `left=${+m.left || 25}mm`, `right=${+m.right || 25}mm`].join(',');
  const pkgs = ['ulem', 'multirow'].filter(p => w.usedPkgs.has(p)).map(p => p === 'ulem' ? '\\usepackage[normalem]{ulem}' : '\\usepackage{multirow}');
  const tex = `% ${title || 'Matekos Doksi dokumentum'} – Matekos Doksi LaTeX-exportálás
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
\\usepackage{amsmath,amssymb}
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
}
\\setlength{\\parindent}{0pt}
\\setlength{\\parskip}{0.5em}

\\begin{document}

${body}

\\end{document}
`;
  return { tex, files: w.files, report };
}
