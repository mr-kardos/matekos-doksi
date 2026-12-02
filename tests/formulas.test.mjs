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
const { hunTexError } = await server.ssrLoadModule('/src/math.js');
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
