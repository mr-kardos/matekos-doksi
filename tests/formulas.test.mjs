// Formulas coming in and going out, and the logic behind the 1.3 fixes, run without a browser window:
// Hungarian TeX error messages, pasted TeX environments / MathML / Word equations, numbering started again,
// and where a partial page layout starts.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>', { pretendToBeVisual: true });
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'DOMParser', 'NodeFilter', 'requestAnimationFrame', 'cancelAnimationFrame', 'InputEvent', 'KeyboardEvent', 'ClipboardEvent', 'Range', 'Selection', 'CSS', 'Event', 'CustomEvent']) { if (dom.window[k]) globalThis[k] = dom.window[k]; }
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const { hunTexError, autoFences, adjustTallSvgs, balanceOperatorBreaks, freezeBreakSpaces, primesTeX, boldCells, hun, nextRowTeX, topLevelEq } = await server.ssrLoadModule('/src/math.js');
const { cleanPastedHTML, joinPastedTeX, mathmlToTeX, wordEquationToTeX } = await server.ssrLoadModule('/src/paste.js');
const X = await server.ssrLoadModule('/src/editor/extensions.js');
const { restartPos } = await server.ssrLoadModule('/src/editor/pagination.js');
const { Editor } = await server.ssrLoadModule('@tiptap/core');
const { default: StarterKit } = await server.ssrLoadModule('@tiptap/starter-kit');
const { ListItem } = await server.ssrLoadModule('@tiptap/extension-list');

const B = '\\';

test('TeX errors are explained in Hungarian (and an unknown one keeps its own words)', () => {
  assert.equal(hunTexError('Missing close brace'), 'Hibás képlet: hiányzik egy záró kapcsos zárójel: }');
  assert.equal(hunTexError(`Undefined control sequence ${B}frak`), `Hibás képlet: ismeretlen parancs: ${B}frak`);
  assert.equal(hunTexError(`Missing ${B}end{cases}`), `Hibás képlet: hiányzik a lezárás: ${B}end{cases}`);
  assert.equal(hunTexError('Double exponent: use braces to clarify'), 'Hibás képlet: két kitevő egymás után – tedd kapcsos zárójelbe: x^{a^b}');
  assert.equal(hunTexError('Something new'), 'Hibás képlet: Something new');
  assert.equal(hunTexError(''), 'Hibás képlet');
});

test('pasted plain text: an environment or $$…$$ over several lines stays one formula', () => {
  assert.equal(joinPastedTeX(`Rendszer:\n${B}begin{align}\nx+y&=5${B}${B}\nx-y&=1\n${B}end{align}\nvége`), `Rendszer:\n${B}begin{align} x+y&=5${B}${B} x-y&=1 ${B}end{align}\nvége`);
  assert.equal(joinPastedTeX('$$a+\nb$$ és\n\n$$c$$'), '$$a+ b$$ és\n\n$$c$$');
  assert.equal(joinPastedTeX('ár: 5$\n\nés 10$'), 'ár: 5$\n\nés 10$');            // never across an empty line
});

test('LaTeX document environments become formulas of their own (no numbers, no labels)', () => {
  assert.equal(X.envToTeX('align', `x&=1 ${B}label{a}${B}${B} y&=2${B}nonumber`), `${B}begin{aligned}x&=1 ${B}${B} y&=2${B}end{aligned}`);
  assert.equal(X.envToTeX('align*', 'x&=1'), `${B}begin{aligned}x&=1${B}end{aligned}`);
  assert.equal(X.envToTeX('gather', `a${B}${B}b`), `${B}begin{gathered}a${B}${B}b${B}end{gathered}`);
  assert.equal(X.envToTeX('equation', `E=mc^2 ${B}tag{1}`), 'E=mc^2');
  assert.equal(X.envToTeX('cases', `1 & x>0${B}${B} 0`), `${B}begin{cases}1 & x>0${B}${B} 0${B}end{cases}`);
});

test('MathML from web pages: its TeX annotation, or converted', () => {
  const d = new DOMParser().parseFromString(`<math><semantics><mrow><msup><mi>a</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">{${B}displaystyle a^{2}}</annotation></semantics></math>`, 'text/html');
  assert.equal(mathmlToTeX(d.querySelector('math')), 'a^{2}');
  const d2 = new DOMParser().parseFromString('<math><mfrac><mn>1</mn><msqrt><mi>x</mi></msqrt></mfrac><mo>≤</mo><msub><mi>x</mi><mn>0</mn></msub></math>', 'text/html');
  assert.equal(mathmlToTeX(d2.querySelector('math')), `${B}frac{1}{${B}sqrt{x}}${B}le {x}_{0}`);
});

test('equations pasted from Word (OMML in the clipboard HTML) become formulas; their pictures are dropped', () => {
  const eq = `<m:oMath><i><span style='font-family:"Cambria Math"'><m:r>x</m:r></span></i><m:sSup><m:sSupPr><span><m:ctrlPr></m:ctrlPr></span></m:sSupPr><m:e><m:r>y</m:r></m:e><m:sup><m:r>2</m:r></m:sup></m:sSup><m:f><m:fPr><m:type m:val=lin /></m:fPr><m:num><m:r>a</m:r></m:num><m:den><m:r>b</m:r></m:den></m:f></m:oMath>`;
  assert.equal(wordEquationToTeX(eq), 'x{y}^{2}{a}/{b}');
  const html = `<p class=MsoNormal>Word: <!--[if gte msEquation 12]>${eq}<![endif]--><![if !msEquation]><span><img src="file:///C:/x.png"></span><![endif]> vége</p>`;
  assert.equal(cleanPastedHTML(html), '<p>Word: <span data-tex="x{y}^{2}{a}/{b}" data-display="0" data-wrap="1"></span> vége</p>');
});

test('a formula copied out of the app carries its TeX as text (Word, e-mail…)', () => {
  const ed = new Editor({ element: document.getElementById('host'), extensions: [StarterKit, X.MathNode], content: '<p>a <span data-tex="x^2"></span> b</p>' });
  const html = ed.getHTML();
  assert.match(html, /<span class="math[^"]*" data-tex="x\^2"[^>]*>\$x\^2\$<\/span>/);
  ed.commands.setContent(html);                                      // and read back as the same formula
  const m = ed.getJSON().content[0].content[1];
  assert.deepEqual({ type: m.type, attrs: { ...m.attrs } }, { type: 'math', attrs: { tex: 'x^2', display: false, wrap: false } });
  ed.destroy();
});

test('numbering started again stays apart from the list before it', () => {
  const ed = new Editor({ element: document.getElementById('host'), extensions: [StarterKit.configure({ orderedList: false, listItem: false, trailingNode: false }), ListItem, X.KvOrderedList, X.ListJoin] });
  const li = t => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
  ed.commands.setContent({ type: 'doc', content: [{ type: 'orderedList', content: [li('a'), li('b')] }, { type: 'paragraph' }] });
  // a list put right after it: joined (numbering goes on) – unless it was started again on purpose
  const at = ed.state.doc.firstChild.nodeSize;
  ed.view.dispatch(ed.state.tr.replaceWith(at, at + 2, ed.schema.nodes.orderedList.create({ start: 1, restart: true }, [ed.schema.nodeFromJSON(li('c'))])));
  assert.deepEqual(ed.getJSON().content.map(n => n.type), ['orderedList', 'orderedList']);
  ed.view.dispatch(ed.state.tr.setNodeMarkup(at, undefined, { ...ed.state.doc.child(1).attrs, restart: false }));
  assert.deepEqual(ed.getJSON().content.map(n => n.type), ['orderedList']);
  ed.destroy();
});

test('a partial page layout starts at the changed block – or at the headings kept with it', () => {
  const ed = new Editor({ element: document.getElementById('host'), extensions: [StarterKit], content: '<p>a</p><h2>Cím</h2><h3>Alcím</h3><p>szöveg</p><p>vége</p>' });
  const doc = ed.state.doc, pos = []; doc.forEach((n, off) => pos.push(off));
  const tpl = { styles: { p: {}, h1: { keepNext: true }, h2: { keepNext: true }, h3: { keepNext: true } } };
  assert.equal(restartPos(doc, pos[4] + 1, tpl), pos[4]);        // "vége": its own block
  assert.equal(restartPos(doc, pos[3] + 2, tpl), pos[1]);        // "szöveg": back to the Cím (Cím + Alcím move with it)
  assert.equal(restartPos(doc, 1, tpl), 0);
  ed.destroy();
});

test('autoFences keeps Hungarian reversed interval unions and optional [...] TeX arguments intact', () => {
  const L = `${B}mathopen{}${B}left`, R = `${B}mathclose{}`;
  assert.equal(autoFences(`[0; ${B}frac{${B}pi}{2}[ ${B}cup ]${B}frac{3${B}pi}{2}; 2${B}pi]`),
    `[0; ${B}frac{${B}pi}{2}[ ${B}cup ]${B}frac{3${B}pi}{2}; 2${B}pi]`);
  assert.equal(autoFences(`]a; b[ ${B}cup ]c; d[`), `]a; b[ ${B}cup ]c; d[`);
  assert.equal(autoFences(`${B}{ x ${B}in ${B}mathbb{R} ${B}mid x ${B}in ]0; 1[ ${B}}`),
    `${L}${B}{ x ${B}in ${B}mathbb{R} ${B}mid x ${B}in ]0; 1[ ${B}right${B}}${R}`);
  assert.equal(autoFences(`${B}xrightarrow[x ${B}to 0]{f}`), `${B}xrightarrow[x ${B}to 0]{f}`);
  assert.equal(autoFences(`${B}begin{aligned}[t] x &= (a+b) ${B}end{aligned}`),
    `${B}begin{aligned}[t] x &= ${L}(a+b${B}right)${R} ${B}end{aligned}`);
});

test('primesTeX, boldCells, and hun handle 90^\\degree, \\\\[6pt], \\hline, and \\\\int safely', () => {
  assert.equal(primesTeX(`90^${B}degree + 45^{${B}degree}`), `90${B}degree + 45${B}degree`);
  assert.equal(boldCells(`${B}begin{aligned}[t] x &= 1 ${B}${B}[6pt] y &= 2 ${B}end{aligned}`),
    `${B}begin{aligned}[t]${B}boldsymbol{ x }&${B}boldsymbol{= 1 }${B}${B}[6pt]${B}boldsymbol{ y }&${B}boldsymbol{= 2 }${B}end{aligned}`);
  const arr = boldCells(`${B}begin{array}{c}${B}hline a ${B}${B} ${B}hline b ${B}end{array}`);
  assert.ok(!arr.includes(`${B}boldsymbol{${B}hline`), '\\hline is kept outside \\boldsymbol');
  const h = hun(`x &= 1 ${B}${B}int = 2`, false, false);
  assert.ok(!h.includes(`${B}${B}int${B}limits`), '\\\\int after row break does not receive \\limits');
});

test('formula editor Shift+Enter (nextRowTeX) ignores = inside braces and nested matrices', () => {
  const sum = `${B}sum_{i=1}^{n} a_i = 10`;
  assert.equal(topLevelEq(sum), sum.lastIndexOf('='));
  const r1 = nextRowTeX(sum);
  assert.equal(r1.tex, `${B}begin{aligned}${B}sum_{i=1}^{n} a_i &= 10${B}${B}${B}placeholder{}&=${B}placeholder{}${B}end{aligned}`);
  const r2 = nextRowTeX(`A = ${B}begin{pmatrix}1&2${B}${B}3&4${B}end{pmatrix}`);
  assert.equal(r2.wrapped, false);
  assert.ok(r2.tex.startsWith(`${B}begin{aligned}A &= ${B}begin{pmatrix}1&2${B}${B}3&4${B}end{pmatrix}${B}${B}`));
  const r3 = nextRowTeX(`${B}begin{aligned}A &= ${B}begin{pmatrix}1&2${B}${B}3&4${B}end{pmatrix}${B}end{aligned}`);
  assert.equal(r3.wrapped, true);
  assert.equal(r3.boxes, 2);
});

test('envToTeX strips starred \\tag* and pasted "$5 és $10" stays plain text', () => {
  assert.equal(X.envToTeX('equation', `x=1 ${B}tag*{(*)}`), 'x=1');
  const ed = new Editor({ element: document.getElementById('host'), extensions: [StarterKit, X.MathNode], content: '<p></p>' });
  const tr = ed.state.tr.insertText('Ár: $5 és $10 Ft', 1).setMeta('paste', true);
  ed.view.dispatch(tr);
  const nodes = ed.getJSON().content[0].content;
  assert.equal(nodes.some(n => n.type === 'math'), false, 'currency $5 és $10 must not become math');
  ed.destroy();
});

test('adjustTallSvgs compensates vertical-align for tall wrapping inline SVGs (Bug #3)', () => {
  const mk = (h, va) => {
    const box = document.createElement('mjx-container');
    const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sv.setAttribute('height', h);
    if (va != null) sv.style.verticalAlign = va;
    box.appendChild(sv);
    return { box, sv };
  };
  const a = mk('3.5ex', '-1.452ex');
  adjustTallSvgs(a.box, true, false);
  assert.equal(a.sv.getAttribute('data-tall'), '1');
  assert.match(a.sv.style.verticalAlign, /^calc\(.*- ?1\.452ex.*- ?0\.154em.*\)$|^calc\(.*- ?0\.154em.*- ?1\.452ex.*\)$/);

  const b = mk('3.1ex', '0ex');
  adjustTallSvgs(b.box, true, false);
  assert.equal(b.sv.getAttribute('data-tall'), '1');
  assert.equal(b.sv.style.verticalAlign, '-0.154em');

  const c = mk('3.5ex', '-1.452ex');
  adjustTallSvgs(c.box, false, false);
  assert.equal(c.sv.getAttribute('data-tall'), '1');
  assert.equal(c.sv.style.verticalAlign, '-1.452ex');

  const d = mk('2.1ex', '-0.5ex');
  adjustTallSvgs(d.box, true, false);
  assert.equal(d.sv.getAttribute('data-tall'), null);
  assert.equal(d.sv.style.verticalAlign, '-0.5ex');
});

test('autoFences sizes paired absolute-value and norm bars without breaking separators or array specs (Bug #5)', () => {
  const L = `${B}mathopen{}${B}left`, R = `${B}mathclose{}`;
  // tall fraction and exact Screenshot 1 equation
  assert.equal(autoFences(`|${B}frac{5}{-15}|`), `${L}|${B}frac{5}{-15}${B}right|${R}`);
  assert.equal(
    autoFences(`|1 - ${B}log_{${B}frac{1}{5}} x| + 2 = |3 - ${B}log_{${B}frac{1}{5}} x|`),
    `${L}|1 - ${B}log_{${B}frac{1}{5}} x${B}right|${R} + 2 = ${L}|3 - ${B}log_{${B}frac{1}{5}} x${B}right|${R}`
  );
  // separate pairs and products
  assert.equal(autoFences('|a| + |b|'), `${L}|a${B}right|${R} + ${L}|b${B}right|${R}`);
  assert.equal(autoFences('|a||b|'), `${L}|a${B}right|${R}${L}|b${B}right|${R}`);
  // nested absolute values
  assert.equal(autoFences('|1 - |x||'), `${L}|1 - ${L}|x${B}right|${R}${B}right|${R}`);
  assert.equal(autoFences('||x| - |y||'), `${L}|${L}|x${B}right|${R} - ${L}|y${B}right|${R}${B}right|${R}`);
  assert.equal(autoFences('| |x| - 1 |'), `${L}| ${L}|x${B}right|${R} - 1 ${B}right|${R}`);
  // norm bars and explicit \lvert/\rvert, \lVert/\rVert
  assert.equal(autoFences(`${B}|a${B}| + ${B}|b${B}|`), `${L}${B}|a${B}right${B}|${R} + ${L}${B}|b${B}right${B}|${R}`);
  assert.equal(autoFences(`${B}|${B}frac{v}{${B}|v${B}|}${B}|`), `${L}${B}|${B}frac{v}{${L}${B}|v${B}right${B}|${R}}${B}right${B}|${R}`);
  assert.equal(autoFences(`${B}lvert ${B}frac{a}{b} ${B}rvert`), `${L}${B}lvert ${B}frac{a}{b} ${B}right${B}rvert${R}`);
  assert.equal(autoFences(`${B}lVert v ${B}rVert`), `${L}${B}lVert v ${B}right${B}rVert${R}`);
  // already-sized delimiters stay untouched
  assert.equal(autoFences(`${B}left|x${B}right|`), `${B}left|x${B}right|`);
  // separators (set-builder, conditional probability, divisibility, evaluation bar) stay untouched
  assert.equal(autoFences(`${B}{x ${B}in ${B}mathbb{R} ${B}mid x > 0${B}}`), `${L}${B}{x ${B}in ${B}mathbb{R} ${B}mid x > 0${B}right${B}}${R}`);
  assert.equal(autoFences(`${B}{x | x > 0${B}}`), `${L}${B}{x | x > 0${B}right${B}}${R}`);
  assert.equal(autoFences(`${B}{x | |x| < 1${B}}`), `${L}${B}{x | ${L}|x${B}right|${R} < 1${B}right${B}}${R}`);
  assert.equal(autoFences('P(A | B)'), `P${L}(A | B${B}right)${R}`);
  assert.equal(autoFences('P(A | B) + P(C | D)'), `P${L}(A | B${B}right)${R} + P${L}(C | D${B}right)${R}`);
  assert.equal(autoFences('a | b'), 'a | b');
  assert.equal(autoFences('f(x)|_{x=0}'), `f${L}(x${B}right)${R}|_{x=0}`);
  // array column specification and postfix/text inside abs
  assert.equal(autoFences(`${B}begin{array}{|c|c|} a & b ${B}end{array}`), `${B}begin{array}{|c|c|} a & b ${B}end{array}`);
  assert.equal(autoFences(`|${B}text{foo}|`), `${L}|${B}text{foo}${B}right|${R}`);
  assert.equal(autoFences('|x|^2 + |n!|'), `${L}|x${B}right|${R}^2 + ${L}|n!${B}right|${R}`);
});

test('balanceOperatorBreaks splits leading infix operators so justified spacing stretches evenly on both sides', () => {
  const host = document.createElement('mjx-container');
  host.innerHTML =
    '<svg width="1.2ex" height="1.5ex" viewBox="0 -700 600 900"><g transform="scale(1,-1)"><g data-mml-node="mi"></g></g></svg>' +
    '<mjx-break size="3"> </mjx-break>' +
    '<svg width="3ex" height="1.5ex" viewBox="0 -700 1500 900"><g transform="scale(1,-1)"><g data-mml-node="mo" data-latex="+"></g><g data-mml-node="mi" transform="translate(1000, 0)"></g></g></svg>' +
    '<mjx-break size="4"> </mjx-break>' +
    '<svg width="3.2ex" height="1.5ex" viewBox="0 -700 1600 900"><g transform="scale(1,-1)"><g data-mml-node="mstyle"><g data-mml-node="mo" data-latex="="></g><g data-mml-node="mi" transform="translate(1056, 0)"></g></g></g></svg>' +
    '<mjx-break size="0"> </mjx-break>' +
    '<svg width="2ex" height="1.5ex" viewBox="0 -700 1000 900"><g transform="scale(1,-1)"><g data-mml-node="mo" data-latex=","></g><g data-mml-node="mi" transform="translate(500, 0)"></g></g></svg>';

  balanceOperatorBreaks(host);

  const tags = [...host.children].map(el => el.tagName.toLowerCase() + (el.getAttribute('size') != null ? ':' + el.getAttribute('size') : ''));
  assert.deepEqual(tags, [
    'svg',
    'mjx-break:3', 'svg', 'mjx-break:3', 'svg',
    'mjx-break:4', 'svg', 'mjx-break:4', 'svg',
    'mjx-break:0', 'svg'
  ], 'infix + and = get matching mjx-break on both sides; size=0 comma stays unsplit');

  // + chunk (1500 units, x1=1000, spU=222.2 -> opW=777.8, restW=500)
  assert.equal(host.children[2].getAttribute('viewBox'), '0 -700 777.8 900');
  assert.equal(host.children[4].getAttribute('viewBox'), '0 -700 500 900');
  assert.equal(host.children[4].querySelector('[data-mml-node="mi"]').getAttribute('transform'), 'translate(0, 0)');

  // = chunk inside bold mstyle wrapper (1600 units, x1=1056, spU=277.8 -> opW=778.2, restW=544)
  assert.equal(host.children[6].getAttribute('viewBox'), '0 -700 778.2 900');
  assert.equal(host.children[8].getAttribute('viewBox'), '0 -700 544 900');
  assert.equal(host.children[8].querySelector('[data-mml-node="mi"]').getAttribute('transform'), 'translate(0, 0)');

  // freezeBreakSpaces replaces justifiable ASCII spaces with non-justifiable ZWSP + fixed padding
  const host2 = document.createElement('mjx-container');
  host2.innerHTML = '<svg></svg><mjx-break size="3"> </mjx-break><svg></svg><mjx-break newline="true"> </mjx-break><svg></svg>';
  freezeBreakSpaces(host2);
  const brks = host2.querySelectorAll('mjx-break');
  assert.equal(brks[0].textContent, '\u200B');
  assert.ok((brks[0].getAttribute('style') || '').includes('padding-left:0.2222em'));
  assert.equal(brks[1].textContent, ' ', 'forced newline break is untouched');
});
