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

test('LaTeX fixes ghost list items, cell line breaks, 2D merged cells, symbols, and adds intlimits/shading/bold math', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [tx('Fejezet', [{ type: 'underline' }, { type: 'bold' }])] },
      p(
        tx('f ∘ g, 30°, 5‴, a ∤ b '),
        tx('kiemelt', [{ type: 'highlight', attrs: { color: '#fff176' } }]),
        { type: 'math', attrs: { tex: '90\\degree + \\int_0^1 x\\,dx' }, marks: [{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#c0392b' } }] }
      ),
      { type: 'orderedList', content: [
        { type: 'listItem', attrs: { ghost: true }, content: [{ type: 'orderedList', content: [li('alpont')] }] }
      ] },
      { type: 'table', content: [
        { type: 'tableRow', content: [
          { type: 'tableCell', attrs: { colspan: 2, rowspan: 2, background: '#e3f2fd' }, content: [p(tx('sor1'), { type: 'hardBreak' }, tx('sor2'))] },
          { type: 'tableCell', content: [p(tx('R1C3'))] }
        ] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p(tx('R2C3'))] }] }
      ] }
    ]
  };
  const r = exportLatex(doc, 'Cím\nInjekció');
  const b = body(r);
  assert.match(r.tex, /^% Cím Injekció –/);
  assert.match(r.tex, /\\usepackage\[intlimits\]\{amsmath\}/);
  assert.match(b, /\\addcontentsline\{toc\}\{section\}\{Fejezet\}/, 'fragile marks stripped from TOC line');
  assert.ok(b.includes('\\ensuremath{\\circ}') && b.includes('\\ensuremath{{}^{\\circ}}') && b.includes('\\ensuremath{{}^{\\prime\\prime\\prime}}') && b.includes('\\ensuremath{\\nmid}'));
  assert.equal(r.report.unknownChars, 0);
  assert.ok(b.includes('\\colorbox[HTML]{FFF176}{kiemelt}'));
  assert.ok(b.includes('\\textcolor[HTML]{C0392B}{$\\displaystyle \\boldsymbol{90{}^{\\circ} + \\int_0^1 x\\,dx}$}'));
  assert.match(b, /\\item\[\] \\begin\{enumerate\}/, 'ghost item emits \\item[]');
  assert.ok(b.includes('sor1\\newline sor2') && !b.includes('sor1\\\\'), 'cell hardBreak emits \\newline');
  assert.ok(b.includes('\\cellcolor[HTML]{E3F2FD}'), 'table cell shading exported');
  assert.ok(b.includes('\\cellcolor[HTML]{E3F2FD}\\multirow{-2}{=}{sor1\\newline sor2}') && b.includes('} & R2C3'), '2D shaded merged cell paints cellcolor on both rows and places negative multirow on bottom row');
});

test('LaTeX exports paragraph hanging indent with and without left indent', () => {
  const r = exportLatex({
    type: 'doc',
    content: [
      { type: 'paragraph', attrs: { firstLine: -1.5 }, content: [tx('Csak függő')] },
      { type: 'paragraph', attrs: { indentLeft: 1, firstLine: -1.5 }, content: [tx('Bal és függő')] }
    ]
  }, 't');
  const b = body(r);
  assert.ok(b.includes('{\\hangindent=1.5cm \\hangafter=1 Csak függő\\par}'), 'hanging without leftIndent');
  assert.ok(b.includes('{\\leftskip=1cm \\hangindent=1.5cm \\hangafter=1 Bal és függő\\par}'), 'hanging with leftIndent');
});

test('LaTeX fixes bold environments, subscript index commas, hardBreak before [, empty lists, mathtools, 0mm margins, and keeps display math inline', () => {
  const doc = {
    type: 'doc',
    content: [
      p({ type: 'math', attrs: { tex: '\\begin{cases} x & \\text{ha } x \\ge 0 \\\\ -x & \\text{ha } x < 0 \\end{cases}', display: true }, marks: [{ type: 'bold' }] }),
      p(m('x_{1,2} = 3,14 + \\int_{0,5}^{1,5} a_{1,2,3}\\,dx')),
      p(m('A \\xleftrightarrow{f} B')),
      p(tx('Tartomány:'), { type: 'hardBreak' }, tx('[0; 1]'), { type: 'hardBreak' }),
      { type: 'orderedList', content: [] },
      { type: 'bulletList', content: [{ type: 'listItem', attrs: { ghost: true }, content: [] }] },
      { type: 'table', content: [
        { type: 'tableRow', content: [
          { type: 'tableCell', attrs: { colspan: 2, rowspan: 2 }, content: [p(tx('AB'))] },
          { type: 'tableCell', content: [p(tx('C'))] }
        ] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [p(tx('D'))] }] }
      ] }
    ]
  };
  const r = exportLatex(doc, 't', { margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  const b = body(r);

  // Bold environment: no outer \boldsymbol{\begin{...}}, cells bolded, \text -> \textbf
  assert.ok(!b.includes('\\boldsymbol{\\begin{'), 'must not wrap environment in outer \\boldsymbol');
  assert.ok(b.includes('\\textbf{ha }'), 'bolds \\text inside bold formula');
  assert.ok(b.includes('\\boldsymbol{ x }'), 'bolds inner cells');
  // User requirement: standalone display:true math remains inline (not centered \[...\])
  assert.ok(!b.includes('\\['), 'keeps display:true formulas inline as designed');

  // Subscript index lists keep plain commas while real decimals (including integral limits) use {,}
  assert.ok(b.includes('x_{1,2} = 3{,}14 + \\int_{0{,}5}^{1{,}5} a_{1,2,3}\\,dx'));

  // mathtools loaded for \xleftrightarrow
  assert.ok(r.tex.includes('\\usepackage{mathtools}'), 'loads mathtools for \\xleftrightarrow');

  // hardBreak before [ emits \\{} and trailing hardBreak is trimmed
  assert.ok(b.includes('Tartomány:\\\\{}\n[0; 1]'), 'escapes [ after line break with {}');
  assert.ok(!b.includes('[0; 1]\\\\'), 'trims trailing hardBreak');

  // Empty lists skipped
  assert.ok(!b.includes('\\begin{enumerate}') && !b.includes('\\begin{itemize}'), 'skips empty lists');

  // 0mm margins preserved
  assert.ok(r.tex.includes('top=0mm,bottom=0mm,left=0mm,right=0mm'), 'preserves 0mm margins');

  // Unshaded 2D merged cell keeps plain \multicolumn on covered row
  assert.ok(b.includes('\\multicolumn{2}{|c|}{} & D'));
});
