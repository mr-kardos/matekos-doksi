// LaTeX export (src/latex.js): special characters, Unicode signs, the app's Hungarian notation, lists, tables,
// pictures as files. (Compiling the result needs a TeX installation; it was checked with pdfLaTeX and XeLaTeX.)
import test from 'node:test';
import assert from 'node:assert/strict';
const { exportLatex, escTeX } = await import('../src/latex.js');

const tx = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) });
const m = tex => ({ type: 'math', attrs: { tex, display: false, wrap: true } });
const p = (...c) => ({ type: 'paragraph', content: c });
const li = t => ({ type: 'listItem', content: [p(tx(t))] });
const body = r => r.tex.split('\\begin{document}')[1].split('\\end{document}')[0].trim();

test('special characters and Unicode signs are written so that every engine takes them', () => {
  assert.equal(escTeX('100% & $5 # a_b x^2 ~ \\ {}'), '100\\% \\& \\$5 \\# a\\_b x\\textasciicircum{}2 \\textasciitilde{} \\textbackslash{} \\{\\}');
  assert.equal(escTeX('α ≤ β, ő ű „x”'), '\\ensuremath{\\alpha} \\ensuremath{\\le} \\ensuremath{\\beta}, ő ű „x”');
  const r = exportLatex({ type: 'doc', content: [p(tx('furcsa: \u{1F600}'))] }, 't');
  assert.equal(r.report.unknownChars, 1);
  assert.match(body(r), /furcsa: \?/);
});

test('formulas: the same Hungarian notation as on the page', () => {
  const r = exportLatex({ type: 'doc', content: [p(m('\\tan x=3,14'), tx(' és '), m('α\\le 2'))] }, 't', { displayInline: true });
  assert.equal(body(r), '$\\displaystyle \\tg x=3{,}14$ és $\\displaystyle \\alpha \\le 2$');
  const r2 = exportLatex({ type: 'doc', content: [p(m('\\tan x=3,14'))] }, 't', { displayInline: false, hunTrig: false, decComma: false });
  assert.equal(body(r2), '$\\tan x=3,14$');
});

test('lists keep their numbering style, start numbers and continued numbering', () => {
  const r = exportLatex({ type: 'doc', content: [
    { type: 'orderedList', attrs: { numStyle: 'lower-alpha' }, content: [li('a'), li('b')] }, p(tx('köz')),
    { type: 'orderedList', attrs: { numStyle: 'lower-alpha', cont: true }, content: [li('c')] },
    { type: 'bulletList', attrs: { bulletChar: '➤' }, content: [li('x')] }] }, 't');
  const b = body(r);
  assert.match(b, /\\begin\{enumerate\}\[label=\\alph\*\)\]\n\\item a\n\\item b/);
  assert.match(b, /\\begin\{enumerate\}\[label=\\alph\*\), start=3\]\n\\item c/);
  assert.match(b, /\\begin\{itemize\}\[label=\{\\ensuremath\{\\blacktriangleright\}\}\]/);
});

test('headings, page breaks, table of contents; tables with merged cells; pictures as files', () => {
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const r = exportLatex({ type: 'doc', content: [
    { type: 'paragraph', attrs: { toc: true }, content: [tx('Tartalom')] },
    { type: 'heading', attrs: { level: 2 }, content: [tx('Cím')] }, { type: 'pageBreak' },
    { type: 'table', content: [
      { type: 'tableRow', content: [{ type: 'tableCell', attrs: { colspan: 2 }, content: [p(tx('A'))] }] },
      { type: 'tableRow', content: [{ type: 'tableCell', attrs: { rowspan: 2 }, content: [p(tx('B'))] }, { type: 'tableCell', content: [p(tx('C'))] }] },
      { type: 'tableRow', content: [{ type: 'tableCell', content: [p(tx('D'))] }] }] },
    p({ type: 'image', attrs: { src: 'data:image/png;base64,' + PNG, wrap: 'inl', width: 96 } })] }, 't', { page: 'A5', margins: { top: 10, bottom: 10, left: 15, right: 15 } });
  const b = body(r);
  assert.match(b, /^\\tableofcontents/);
  assert.match(b, /\\subsection\*\{Cím\}\n\\addcontentsline\{toc\}\{subsection\}\{Cím\}/);
  assert.match(b, /\\newpage/);
  assert.match(b, /\\multicolumn\{2\}/); assert.match(b, /\\multirow\{2\}\{=\}\{B\} & C \\\\ \\cline\{2-2\}\n & D/);
  assert.match(b, /\\includegraphics\[width=2\.54cm,keepaspectratio\]\{images\/kep-1\.png\}/);
  assert.deepEqual(r.files.map(f => f.name), ['images/kep-1.png']);
  assert.match(r.tex, /\\usepackage\[a5paper,top=10mm,bottom=10mm,left=15mm,right=15mm\]\{geometry\}/);
  assert.match(r.tex, /\\usepackage\{multirow\}/);
});
