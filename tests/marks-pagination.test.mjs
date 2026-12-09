// Regression tests for pagination, Lektor mód (marks.js), header/footer sheets (pages.js), and shading rules.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<!doctype html><body><div id="stack"></div><div id="layer"></div><div id="host"></div></body>', { pretendToBeVisual: true });
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'DOMParser', 'NodeFilter', 'requestAnimationFrame', 'cancelAnimationFrame', 'InputEvent', 'KeyboardEvent', 'ClipboardEvent', 'Range', 'Selection', 'CSS', 'Event', 'CustomEvent']) {
  if (dom.window[k]) globalThis[k] = dom.window[k];
}
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());

const { drawMarks } = await server.ssrLoadModule('/src/marks.js');
const { sheetHTML } = await server.ssrLoadModule('/src/pages.js');
const { drawShadeBands } = await server.ssrLoadModule('/src/shading.js');
const { DEFAULT_TPL, normalizeTpl, geometry, MM } = await server.ssrLoadModule('/src/template.js');
const { restartPos, measure } = await server.ssrLoadModule('/src/editor/pagination.js');
const X = await server.ssrLoadModule('/src/editor/extensions.js');
const { Editor } = await server.ssrLoadModule('@tiptap/core');
const { default: StarterKit } = await server.ssrLoadModule('@tiptap/starter-kit');

const rect = (left, top, width, height) => ({
  left, top, right: left + width, bottom: top + height, width, height, x: left, y: top, toJSON() {}
});

test('marks.js escapes font-family labels to prevent DOM XSS in Lektor mód', () => {
  const stack = document.getElementById('stack');
  const layer = document.getElementById('layer');
  const edDom = document.createElement('div');
  const p = document.createElement('p');
  const sp = document.createElement('span');
  sp.style.fontFamily = 'EvilFont';
  sp.textContent = 'teszt';
  p.appendChild(sp);
  edDom.appendChild(p);
  stack.getBoundingClientRect = () => rect(0, 0, 800, 1100);
  edDom.getBoundingClientRect = () => rect(50, 50, 600, 900);
  p.getBoundingClientRect = () => rect(50, 50, 600, 24);
  sp.getClientRects = () => [rect(50, 50, 40, 20)];
  Range.prototype.getClientRects = () => [rect(50, 50, 40, 20)];
  Range.prototype.getBoundingClientRect = () => rect(50, 50, 40, 20);

  drawMarks(
    layer, edDom, stack, 1,
    { p: { size: 12, line: 1.25, letter: 0, spaceBefore: 0, spaceAfter: 0 } },
    () => '<img src=x onerror=alert(1)>',
    false,
    { text: true, para: false, math: false }
  );

  assert.equal(layer.querySelector('img'), null, 'no injected <img> element');
  assert.ok(layer.textContent.includes('<img src=x onerror=alert(1)>'), 'payload rendered harmlessly as text');
});

test('marks.js positions ¶ accurately at non-100% zoom on empty indented paragraphs and empty list items', () => {
  const stack = document.getElementById('stack');
  const layer = document.getElementById('layer');
  const edDom = document.createElement('div');
  const p = document.createElement('p');
  p.style.paddingLeft = '20px';
  p.style.textIndent = '10px';
  p.style.paddingTop = '6px';
  p.style.lineHeight = '20px';
  edDom.appendChild(p);
  document.body.appendChild(edDom);

  const scale = 0.5;
  stack.getBoundingClientRect = () => rect(0, 0, 400, 550);
  edDom.getBoundingClientRect = () => rect(50, 50, 300, 450);
  p.getBoundingClientRect = () => rect(50, 50, 300, 12);
  Range.prototype.getClientRects = () => [];

  drawMarks(layer, edDom, stack, scale, null, f => f, true, { text: true, para: false, math: false });
  edDom.remove();
  const par = layer.querySelector('.mk-par');
  assert.ok(par);
  // X(50) = 100, plus unscaled paddingLeft(20) + textIndent(10) = 130 (NOT X(50+30) = 160)
  assert.equal(parseFloat(par.style.left), 130);
  // Y(50) = 100, plus unscaled paddingTop(6) + lineHeight/2(10) = 116
  assert.equal(parseFloat(par.style.top), 116);
});

test('pages.js mirrors hfLeft and hfRight on even pages and sanitizes CSS color/font', () => {
  const tpl = normalizeTpl({
    ...DEFAULT_TPL,
    mirror: true,
    gutter: 10,
    hfLeft: 30,
    hfRight: 15,
    headerColor: '#111111;background:red',
    headerFont: 'bonum" onclick="x'
  });
  const oddHtml = sheetHTML(0, 2, tpl, 'Cím');
  const evenHtml = sheetHTML(1, 2, tpl, 'Cím');
  const expectedOddL = (30 + 10) * MM;
  const expectedOddR = 15 * MM;
  const expectedEvenL = 15 * MM;
  const expectedEvenR = (30 + 10) * MM;
  assert.ok(oddHtml.includes(`left:${expectedOddL}px;right:${expectedOddR}px`), 'odd page uses hfLeft+gutter / hfRight');
  assert.ok(evenHtml.includes(`left:${expectedEvenL}px;right:${expectedEvenR}px`), 'even page mirrors to hfRight / hfLeft+gutter');
  assert.ok(!oddHtml.includes('background:red'), 'malicious color stripped');
  assert.ok(!oddHtml.includes('onclick'), 'malicious font stripped');
});

test('shading.js clips horizontal rules to the containing table cell', () => {
  const stack = document.getElementById('stack');
  const layer = document.getElementById('layer');
  const edDom = document.createElement('div');
  const tbl = document.createElement('table');
  const tr = document.createElement('tr');
  const td = document.createElement('td');
  const p = document.createElement('p');
  p.setAttribute('data-rb', '1 #222222');
  td.appendChild(p); tr.appendChild(td); tbl.appendChild(tr); edDom.appendChild(tbl);

  stack.getBoundingClientRect = () => rect(0, 0, 800, 1100);
  edDom.getBoundingClientRect = () => rect(100, 100, 600, 900);
  td.getBoundingClientRect = () => rect(400, 120, 280, 40);
  p.getBoundingClientRect = () => rect(405, 125, 270, 20);

  drawShadeBands(layer, edDom, stack, 1, () => 0, { p: false, h1: false, h2: false, h3: false });
  const rule = layer.querySelector('.rule');
  assert.ok(rule, 'rule drawn');
  assert.equal(parseFloat(rule.style.left), 400, 'rule left matches cell left');
  assert.equal(parseFloat(rule.style.width), 280, 'rule width matches cell width');
});

test('pagination restartPos steps back over manual PageBreak so typing after it preserves the break', () => {
  const ed = new Editor({
    element: document.getElementById('host'),
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Oldal 1' }] },
        { type: 'pageBreak' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Oldal 2' }] }
      ]
    },
    extensions: [StarterKit.configure({ trailingNode: false }), X.PageBreak, X.ParaFormat]
  });
  const doc = ed.state.doc;
  const pbOff = doc.child(0).nodeSize;
  const p2Off = pbOff + doc.child(1).nodeSize;
  // Typing inside paragraph 2 (pos > p2Off) must restart at pbOff (the pageBreak), NOT p2Off
  assert.equal(restartPos(doc, p2Off + 3, DEFAULT_TPL), pbOff);
  ed.destroy();
});

test('pagination measure: no infinite loop on tall 2-line paragraph, table row 0 header zone, rowspan, and trailing pinned table', () => {
  const tpl = normalizeTpl(DEFAULT_TPL);
  const g = geometry(tpl);
  const contentH = g.H - g.mt - g.mb;

  // 1. Tall 2-line paragraph where line0 + line1 > contentH must NOT explode into 500 blank pages
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'line1 line2' }] }] },
      extensions: [StarterKit.configure({ trailingNode: false }), X.ParaFormat]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, contentH * 1.4);
    const pDom = view.nodeDOM(0);
    pDom.getBoundingClientRect = () => rect(0, 0, g.colW, contentH * 1.3);
    pDom.style.fontSize = '16px';
    pDom.style.lineHeight = '20px';
    const origGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => [
      rect(0, 0, 200, contentH * 0.65),
      rect(0, contentH * 0.65, 200, contentH * 0.65)
    ];
    view.posAtCoords = () => ({ pos: 7 });
    const res = measure(view, tpl, 1, 0);
    Range.prototype.getClientRects = origGetClientRects;
    assert.ok(res.pages <= 3, `expected <= 3 pages, got ${res.pages}`);
    ed.destroy();
  }

  // 2. Table row 0 landing in header zone of page 1 aligns to page 1 (NOT page 2)
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [{
          type: 'table',
          content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }] }] }]
        }]
      },
      extensions: [StarterKit.configure({ trailingNode: false }), X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 2);
    // Natural top in page 1's header zone: y = g.P + 10 (where contentTop(1) = g.P + g.mt)
    const yHdr = g.P + 10 - g.mt;
    const wrap = view.nodeDOM(0);
    const trDom = view.nodeDOM(1);
    wrap.getBoundingClientRect = () => rect(0, yHdr, g.colW, 40);
    trDom.getBoundingClientRect = () => rect(0, yHdr, g.colW, 40);
    const res = measure(view, tpl, 1, 0);
    assert.equal(res.pages, 2, 'table lands on page 1 (total 2 pages), not skipped to page 2 (3 pages)');
    ed.destroy();
  }

  // 3. Table with rowspan > 1 must not insert a rowSpacer inside the vertical span
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [{
          type: 'table',
          content: [
            { type: 'tableRow', content: [
              { type: 'tableCell', attrs: { rowspan: 2 }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Span' }] }] },
              { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'R1' }] }] }
            ] },
            { type: 'tableRow', content: [
              { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'R2' }] }] }
            ] }
          ]
        }]
      },
      extensions: [StarterKit.configure({ trailingNode: false }), X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 2);
    const r0Y = contentH - 30; // row 0 fits, row 1 overflows page 0
    const wrap = view.nodeDOM(0);
    const r0Pos = 1;
    const r1Pos = 1 + ed.state.doc.firstChild.child(0).nodeSize;
    wrap.getBoundingClientRect = () => rect(0, r0Y, g.colW, 80);
    view.nodeDOM(r0Pos).getBoundingClientRect = () => rect(0, r0Y, g.colW, 30);
    view.nodeDOM(r1Pos).getBoundingClientRect = () => rect(0, r0Y + 30, g.colW, 50);
    const res = measure(view, tpl, 1, 0);
    const rowSpacers = res.decos.filter(d => d.spec && d.spec.key && d.spec.key.startsWith('r'));
    assert.equal(rowSpacers.length, 0, 'no rowSpacer inserted in the middle of a rowspan');
    ed.destroy();
  }

  // 4. Partial layout starting at a trailing pinned table preserves multi-page count
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Page 2 content' }] },
          { type: 'table', attrs: { pin: true, pg: 0, px: 0, py: 0 }, content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Pinned' }] }] }] }] }
        ]
      },
      extensions: [StarterKit.configure({ trailingNode: false }), X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 2);
    const p0Dom = view.nodeDOM(0);
    p0Dom.getBoundingClientRect = () => rect(0, g.P + 50, g.colW, 40);
    const tblOff = ed.state.doc.child(0).nodeSize;
    const res = measure(view, tpl, 1, tblOff);
    assert.equal(res.pages, 2, 'editing trailing pinned table does not collapse pageCount to 1');
    ed.destroy();
  }
});
