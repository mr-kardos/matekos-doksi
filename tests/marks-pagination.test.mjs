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

const { drawMarks, updateBlockMarks, firstLineBox } = await server.ssrLoadModule('/src/marks.js');
const { sheetHTML, renderSheets, sheetsCacheKey, setHfHTML, setFirstPage } = await server.ssrLoadModule('/src/pages.js');
const { drawShadeBands } = await server.ssrLoadModule('/src/shading.js');
const { DEFAULT_TPL, normalizeTpl, geometry, MM } = await server.ssrLoadModule('/src/template.js');
const { restartPos, measure, firstMisplaced, pgKey, Pagination } = await server.ssrLoadModule('/src/editor/pagination.js');
const { Decoration, DecorationSet } = await server.ssrLoadModule('@tiptap/pm/view');
const { computeWrapShift } = await server.ssrLoadModule('/src/editor/pictures.js');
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

test('pagination bottom-line boundary is consistent across zoom scales, descender overhang, and zero-width rects', () => {
  const tpl = normalizeTpl(DEFAULT_TPL);
  const g = geometry(tpl);
  const contentH = g.H - g.mt - g.mb;
  const LH = 20;

  // Helper: place a 3-line paragraph whose 3rd line ends at `endOffsetFromBottom` (<=0 fits, >1 overflows)
  const runCase = (scale, endOffsetFromBottom, glyphH = 16, includeZeroWidth = false) => {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Elso sor masodik sor harmadik sor' }] }] },
      extensions: [StarterKit.configure({ trailingNode: false }), X.ParaFormat]
    });
    const view = ed.view;
    const line3Bot = contentH + endOffsetFromBottom;
    const pTop = line3Bot - 3 * LH;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW * scale, g.P * scale);
    const pDom = view.nodeDOM(0);
    pDom.getBoundingClientRect = () => rect(0, pTop * scale, g.colW * scale, 3 * LH * scale);
    pDom.style.fontSize = '16px';
    pDom.style.lineHeight = LH + 'px';
    const pad = (LH - glyphH) / 2;
    const origGetClientRects = Range.prototype.getClientRects;
    const rects = [
      rect(0, (pTop + pad) * scale, 200 * scale, glyphH * scale),
      rect(0, (pTop + LH + pad) * scale, 200 * scale, glyphH * scale),
      rect(0, (pTop + 2 * LH + pad) * scale, 200 * scale, glyphH * scale)
    ];
    if (includeZeroWidth) rects.push(rect(200 * scale, (pTop + 3 * LH) * scale, 0, glyphH * scale));
    Range.prototype.getClientRects = () => rects;
    view.posAtCoords = () => ({ pos: 12 });
    const res = measure(view, tpl, scale, 0);
    Range.prototype.getClientRects = origGetClientRects;
    ed.destroy();
    return res;
  };

  // 1. A line ending right at contentBottom (0px over) MUST stay on page 1 at EVERY zoom level
  for (const sc of [0.5, 0.75, 0.85, 1, 1.25, 1.5]) {
    const res = runCase(sc, 0, 16);
    assert.equal(res.pages, 1, `fits on page 1 at scale=${sc}`);
  }
  // 2. A line overflowing by 3px MUST consistently move to page 2 at EVERY zoom level
  for (const sc of [0.5, 0.75, 1, 1.25, 1.5]) {
    const res = runCase(sc, 3, 16);
    assert.equal(res.pages, 2, `overflows to page 2 at scale=${sc}`);
  }
  // 3. Minor font ascender/descender overhang (glyphH = 22px > LH = 20px) must not push a fitting bottom line to page 2
  assert.equal(runCase(0.8, 0, 22).pages, 1, 'descender overhang does not spuriously push fitting bottom line');
  // 4. Zero-width trailing space rects must not create a phantom 4th line overflowing to page 2
  assert.equal(runCase(1, 0, 16, true).pages, 1, 'zero-width rect ignored');
});

test('computeWrapShift preserves relative left, first-line, hanging, list, and right indents without overlapping image', () => {
  // Left-pinned image ending at imgBound = 200
  const imgBoundL = 200;
  // Normal (cbL=0), left-indented (cbL=40), first-line indented (cbL=0, ti=+20), hanging-indented (cbL=40, ti=-20)
  const mixed = [
    { cbL: 0, cbR: 600, ti: 0, firstLine: true, markLeft: 0 },
    { cbL: 40, cbR: 600, ti: 0, firstLine: true, markLeft: 0 },
    { cbL: 0, cbR: 600, ti: 20, firstLine: true, markLeft: 0 },
    { cbL: 40, cbR: 600, ti: -20, firstLine: true, markLeft: 0 }
  ];
  const sMixed = computeWrapShift(mixed, imgBoundL, false);
  assert.equal(sMixed, 200);
  // Check resulting visual positions: none < 200, and relative offsets are exact
  assert.equal(mixed[0].cbL + sMixed, 200);
  assert.equal(mixed[1].cbL + sMixed, 240);
  assert.equal(mixed[2].cbL + sMixed + mixed[2].ti, 220);
  assert.equal(mixed[3].cbL + sMixed + mixed[3].ti, 220); // hanging line 1
  assert.equal(mixed[3].cbL + sMixed, 240);                // hanging lines 2+

  // Hanging-indented paragraph alone beside left image (cbL=40, ti=-20 -> line 1 at 20)
  const hangOnly = [{ cbL: 40, cbR: 600, ti: -20, firstLine: true, markLeft: 0 }];
  const sHang = computeWrapShift(hangOnly, imgBoundL, false);
  assert.equal(sHang, 180);
  assert.equal(hangOnly[0].cbL + sHang + hangOnly[0].ti, 200, 'hanging first line clears image edge exactly');
  assert.equal(hangOnly[0].cbL + sHang, 220, 'hanging continuation lines keep 20px indent');

  // Nested list items with data-hang: level 1 (cbL=50, markLeft=50 -> marker at 0) and level 2 (cbL=80, markLeft=30 -> marker at 50)
  const listItems = [
    { cbL: 50, cbR: 600, ti: 0, firstLine: true, markLeft: 50 },
    { cbL: 80, cbR: 600, ti: 0, firstLine: true, markLeft: 30 }
  ];
  const sList = computeWrapShift(listItems, imgBoundL, false);
  assert.equal(sList, 200);
  assert.equal(listItems[0].cbL + sList - listItems[0].markLeft, 200, 'level 1 marker starts at image edge');
  assert.equal(listItems[1].cbL + sList - listItems[1].markLeft, 250, 'level 2 marker aligns with level 1 text');

  // Right-pinned image starting at imgBoundR = 400: normal (cbR=600) + right-indented (cbR=560)
  const rightBlocks = [
    { cbL: 0, cbR: 600, ti: 0, firstLine: true, markLeft: 0 },
    { cbL: 0, cbR: 560, ti: 0, firstLine: true, markLeft: 0 }
  ];
  const sRight = computeWrapShift(rightBlocks, 400, true);
  assert.equal(sRight, 200);
  assert.equal(rightBlocks[0].cbR - sRight, 400, 'normal right edge meets image edge');
  assert.equal(rightBlocks[1].cbR - sRight, 360, 'right-indented paragraph preserves 40px relative right indent');
});

test('marks.js renders hanging indent label-only on 1 line, line-2 dashed on multiline, and left-indent on line 1 when both set', () => {
  const stack = document.getElementById('stack');
  const layer = document.getElementById('layer');
  const runHang = ({ ml = 0, hangPx = 38, lineRects }) => {
    const edDom = document.createElement('div');
    const p = document.createElement('p');
    p.textContent = 'Teszt szöveg';
    if (ml) p.style.marginLeft = ml + 'px';
    p.style.paddingLeft = hangPx + 'px';
    p.style.textIndent = -hangPx + 'px';
    p.style.lineHeight = '20px';
    edDom.appendChild(p);
    document.body.appendChild(edDom);
    stack.getBoundingClientRect = () => rect(0, 0, 800, 1100);
    edDom.getBoundingClientRect = () => rect(100, 50, 600, 900);
    p.getBoundingClientRect = () => rect(100 + ml, 50, 600 - ml, lineRects.length * 20);
    const orig = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => lineRects;
    drawMarks(layer, edDom, stack, 1, null, f => f, true, { text: false, para: true, math: false });
    Range.prototype.getClientRects = orig;
    edDom.remove();
    return [...layer.querySelectorAll('.mk-ind')].map(el => ({
      cls: el.className,
      left: parseFloat(el.style.left),
      top: parseFloat(el.style.top),
      width: parseFloat(el.style.width),
      label: el.querySelector('i')?.textContent || ''
    }));
  };

  // 1-line hanging paragraph with leftIndent = 0 -> label only (.noline), width 0, no dashed line
  const oneLine = runHang({ ml: 0, hangPx: 38, lineRects: [rect(100, 50, 120, 20)] });
  assert.equal(oneLine.length, 1);
  assert.ok(oneLine[0].cls.includes('noline'), '1-line hanging has .noline class');
  assert.equal(oneLine[0].width, 0, '1-line hanging has 0px dashed width');
  assert.match(oneLine[0].label, /^függő /);

  // Multiline hanging paragraph with leftIndent = 0 -> label + dashed line on line 2 ONLY (top = 80)
  const multi = runHang({ ml: 0, hangPx: 38, lineRects: [rect(100, 50, 500, 20), rect(138, 70, 400, 20), rect(138, 90, 200, 20)] });
  assert.equal(multi.length, 1, 'multiline hanging draws only on line 2, not line 1 or 3');
  assert.ok(!multi[0].cls.includes('noline'), 'multiline hanging draws dashed line');
  assert.equal(multi[0].left, 100);
  assert.equal(multi[0].top, 80, 'positioned at line 2 midpoint');
  assert.equal(multi[0].width, 38);
  assert.match(multi[0].label, /^függő /);

  // Multiline hanging paragraph with leftIndent > 0 -> left indent on line 1 (top = 60), hanging on line 2 (top = 80)
  const both = runHang({ ml: 40, hangPx: 38, lineRects: [rect(140, 50, 460, 20), rect(178, 70, 360, 20)] });
  assert.equal(both.length, 2);
  const leftInd = both.find(x => x.label.startsWith('behúzás'));
  const hangInd = both.find(x => x.label.startsWith('függő'));
  assert.ok(leftInd && hangInd);
  assert.equal(leftInd.top, 60, 'left indent on line 1');
  assert.equal(leftInd.left, 100);
  assert.equal(leftInd.width, 40);
  assert.equal(hangInd.top, 80, 'hanging indent on line 2');
  assert.equal(hangInd.left, 140);
  assert.equal(hangInd.width, 38);
});

test('marks.js applies selected fill (.sel), orange diff (.diff) for non-0.8cm indents, and ignores pinned image anchors', () => {
  const stack = document.getElementById('stack');
  const layer = document.getElementById('layer');
  const edDom = document.createElement('div');
  const CM = 96 / 2.54;
  const p1 = document.createElement('p');
  p1.style.marginLeft = (0.8 * CM).toFixed(2) + 'px';   // 0.8 cm -> green (no .diff)
  p1.style.lineHeight = '20px';
  const pinnedImg = document.createElement('span');
  pinnedImg.className = 'imgw pinned';
  p1.appendChild(pinnedImg);
  const t1 = document.createTextNode('Első bekezdés');
  p1.appendChild(t1);

  const p2 = document.createElement('p');
  p2.style.marginLeft = (1.2 * CM).toFixed(2) + 'px';   // 1.2 cm != 0.8 cm -> orange (.diff)
  p2.style.lineHeight = '20px';
  p2.setAttribute('data-lh', '1.5');                    // differs from template 1.25 -> .mk-dev
  p2.textContent = 'Második bekezdés';

  edDom.append(p1, p2);
  document.body.appendChild(edDom);
  stack.getBoundingClientRect = () => rect(0, 0, 800, 1100);
  edDom.getBoundingClientRect = () => rect(100, 50, 600, 900);
  p1.getBoundingClientRect = () => rect(130, 50, 570, 20);
  p2.getBoundingClientRect = () => rect(145, 200, 555, 20);
  const origSelect = Range.prototype.selectNode;
  const origRects = Range.prototype.getClientRects;
  let lastNode = null;
  Range.prototype.selectNode = function (n) { lastNode = n; };
  Range.prototype.getClientRects = () => {
    if (lastNode === pinnedImg) return [rect(300, 400, 100, 100)]; // pinned far below p1!
    if (lastNode === t1) return [rect(130, 50, 200, 20)];
    return [rect(145, 200, 200, 20)];
  };

  drawMarks(
    layer, edDom, stack, 1,
    { p: { size: 12, line: 1.25, letter: 0, spaceBefore: 0, spaceAfter: 0, indentLeft: 0, indentRight: 0, firstLine: 0 } },
    f => f, false, { text: true, para: true, math: false },
    new Set([p2])
  );
  Range.prototype.selectNode = origSelect;
  Range.prototype.getClientRects = origRects;
  edDom.remove();

  const inds = [...layer.querySelectorAll('.mk-ind')];
  assert.equal(inds.length, 2);
  // p1: pinned image at y=400 must NOT pull p1's indent label away from y=60
  assert.equal(parseFloat(inds[0].style.top), 60, 'pinned image anchor does not shift indent label to wrong paragraph');
  assert.ok(!inds[0].classList.contains('diff'), '0.8 cm left indent is not marked orange (.diff)');
  assert.ok(!inds[0].classList.contains('mk-sel'), 'unselected paragraph label does not have .mk-sel');
  // p2: 1.2 cm left indent is marked .diff (orange) and .mk-sel (filled)
  assert.equal(parseFloat(inds[1].style.top), 210);
  assert.ok(inds[1].classList.contains('diff'), 'non-0.8 cm left indent is marked orange (.diff)');
  assert.ok(inds[1].classList.contains('mk-sel'), 'selected paragraph label has .mk-sel');
  const devs = layer.querySelector('.mk-devs');
  assert.ok(devs && devs.classList.contains('mk-sel'), 'selected paragraph deviation badge has .mk-sel');
});

test('pages.js renderSheets uses lightweight structural cache key without serializing full base64 images', () => {
  const bigPrefix = 'data:image/png;base64,' + 'A'.repeat(200000);
  const imgA = bigPrefix + 'X' + 'B'.repeat(200000);
  const imgB = bigPrefix + 'Y' + 'B'.repeat(200000); // exact same length & prefix/suffix, different middle!
  const tpl1 = normalizeTpl({ ...DEFAULT_TPL, wm: { ...DEFAULT_TPL.wm, type: 'image', img: imgA } });
  const tpl2 = normalizeTpl({ ...DEFAULT_TPL, wm: { ...DEFAULT_TPL.wm, type: 'image', img: imgB } });

  const key1 = sheetsCacheKey(2, tpl1, 'Teszt');
  const key2 = sheetsCacheKey(2, tpl2, 'Teszt');
  assert.ok(key1.length < 2000, `cache key must stay compact (got ${key1.length} chars for 400KB image)`);
  assert.notEqual(key1, key2, 'distinct images of equal length & prefix produce distinct cache keys');

  const container = document.createElement('div');
  setFirstPage(1);
  setHfHTML({});
  renderSheets(container, 2, tpl1, 'Teszt');
  const firstPageEl = container.firstElementChild;
  assert.ok(firstPageEl, 'sheets rendered');
  // Re-calling with identical inputs skips DOM replacement
  renderSheets(container, 2, tpl1, 'Teszt');
  assert.strictEqual(container.firstElementChild, firstPageEl, 'cache hit preserves existing DOM nodes');
  // Changing watermark image invalidates cache and re-renders
  renderSheets(container, 2, tpl2, 'Teszt');
  assert.notStrictEqual(container.firstElementChild, firstPageEl, 'image change invalidates cache');
  // Changing first page invalidates cache
  const beforePage0 = container.firstElementChild;
  setFirstPage(5);
  renderSheets(container, 2, tpl2, 'Teszt');
  assert.notStrictEqual(container.firstElementChild, beforePage0, 'firstPage change invalidates cache');
  setFirstPage(1);
});

test('pagination fixes: posAtCoords line-0 guard, tall bordered row, keepRun before splittable table, near-bottom pageBreak, firstMisplaced r-spacers, and listener cleanup', () => {
  const tpl = normalizeTpl(DEFAULT_TPL);
  const g = geometry(tpl);
  const contentH = g.H - g.mt - g.mb;

  // 1. posAtCoords returning line-0 start (pos + 1) on line kb > 0 must NOT insert spacer at pos + 1; falls back to end of line kb - 1
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First line Second line' }] }] },
      extensions: [StarterKit.configure({ trailingNode: false }), X.ParaFormat]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, contentH * 1.4);
    const pDom = view.nodeDOM(0);
    pDom.getBoundingClientRect = () => rect(0, 0, g.colW, contentH * 1.3);
    pDom.style.fontSize = '16px';
    pDom.style.lineHeight = '20px';
    const orig = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => [
      rect(0, 0, 200, contentH * 0.65),
      rect(0, contentH * 0.65, 200, contentH * 0.65)
    ];
    // Simulate Chrome caretRangeFromPoint bug on inline atom at start of line 1:
    // left edge of line 1 returns pos + 1 (1), while right edge of line 0 returns 12
    view.posAtCoords = ({ left, top }) => {
      if (top < contentH * 0.65) return left > 150 ? { pos: 12 } : { pos: 1 };
      return { pos: 1 }; // buggy line-0 start returned for line 1 left edge!
    };
    const res = measure(view, tpl, 1, 0);
    Range.prototype.getClientRects = orig;
    const inlineSpacers = res.decos.filter(d => d.spec && d.spec.key && d.spec.key.startsWith('i'));
    assert.equal(inlineSpacers.length, 1, 'inline spacer inserted via line 0 right-edge fallback');
    assert.equal(inlineSpacers[0].from, 12, 'inline spacer placed at line 1 start (12), NOT line 0 start (1)');
    ed.destroy();
  }

  // 2. Tall bordered/shaded row (> contentH) starting partway down page 0 is pushed cleanly to page 1 without splitRow
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [{
          type: 'table',
          content: [{
            type: 'tableRow',
            content: [{
              type: 'tableCell',
              attrs: { borderWidth: 1, background: '#eef5f7' },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tall bordered cell' }] }]
            }]
          }]
        }]
      },
      extensions: [StarterKit.configure({ trailingNode: false }), X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 3);
    const wrap = view.nodeDOM(0);
    const trDom = view.nodeDOM(1);
    const rowH = contentH + 80;
    wrap.getBoundingClientRect = () => rect(0, 120, g.colW, rowH);
    trDom.getBoundingClientRect = () => rect(0, 120, g.colW, rowH);
    const res = measure(view, tpl, 1, 0);
    const blockSpacers = res.decos.filter(d => d.spec && d.spec.key && d.spec.key.startsWith('b'));
    assert.equal(blockSpacers.length, 1, 'one blockSpacer pushes the table to page 1');
    assert.equal(blockSpacers[0].from, 0, 'spacer is before the table (pos 0), NOT inside the bordered cell');
    ed.destroy();
  }

  // 3. keepRun heading before a splittable 2-column table moves together with the table when row 0 has no room on page 0
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '1. Feladat' }] },
          {
            type: 'table',
            content: [{
              type: 'tableRow',
              content: [
                { type: 'tableCell', attrs: { borderWidth: 0 }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bal' }] }] },
                { type: 'tableCell', attrs: { borderWidth: 0 }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Jobb' }] }] }
              ]
            }]
          }
        ]
      },
      extensions: [StarterKit.configure({ trailingNode: false }), X.ParaFormat, X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 2);
    const h2Pos = 0;
    const tblPos = ed.state.doc.child(0).nodeSize;
    const trPos = tblPos + 1;
    const td1Pos = trPos + 1;
    const p1Pos = td1Pos + 1;
    const td2Pos = td1Pos + ed.state.doc.child(1).firstChild.child(0).nodeSize;
    const p2Pos = td2Pos + 1;
    const h2Top = contentH - 34;
    const tblTop = contentH - 10; // only 10px left on page 0: cells' 24px paragraphs cannot fit
    view.nodeDOM(h2Pos).getBoundingClientRect = () => rect(0, h2Top, g.colW, 24);
    view.nodeDOM(h2Pos).style.lineHeight = '24px';
    view.nodeDOM(tblPos).getBoundingClientRect = () => rect(0, tblTop, g.colW, 60);
    view.nodeDOM(trPos).getBoundingClientRect = () => rect(0, tblTop, g.colW, 60);
    view.nodeDOM(td1Pos).getBoundingClientRect = () => rect(0, tblTop, g.colW / 2, 60);
    view.nodeDOM(td2Pos).getBoundingClientRect = () => rect(g.colW / 2, tblTop, g.colW / 2, 60);
    view.nodeDOM(p1Pos).getBoundingClientRect = () => rect(0, tblTop, g.colW / 2, 24);
    view.nodeDOM(p1Pos).style.lineHeight = '24px';
    view.nodeDOM(p2Pos).getBoundingClientRect = () => rect(g.colW / 2, tblTop, g.colW / 2, 24);
    view.nodeDOM(p2Pos).style.lineHeight = '24px';
    const orig = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => [];
    const res = measure(view, tpl, 1, 0);
    Range.prototype.getClientRects = orig;
    const blockSpacers = res.decos.filter(d => d.spec && d.spec.key && d.spec.key.startsWith('b'));
    assert.equal(blockSpacers.length, 1, 'single blockSpacer moves heading + splittable table together');
    assert.equal(blockSpacers[0].from, h2Pos, 'spacer placed before heading (pos 0), keeping keepRun intact');
    ed.destroy();
  }

  // 4. Near-bottom pageBreak spilling past g.P must NOT create an empty blank page
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Oldal 1 vége' }] },
          { type: 'pageBreak' },
          { type: 'paragraph', content: [{ type: 'text', text: 'Oldal 2 eleje' }] }
        ]
      },
      extensions: [StarterKit.configure({ trailingNode: false }), X.PageBreak, X.ParaFormat]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 3);
    const p1Pos = 0;
    const pbPos = ed.state.doc.child(0).nodeSize;
    const p2Pos = pbPos + ed.state.doc.child(1).nodeSize;
    // Paragraph 1 ends near bottom of page 0; pageBreak's bottom spills slightly past g.P into page 1's top margin
    view.nodeDOM(p1Pos).getBoundingClientRect = () => rect(0, contentH - 22, g.colW, 20);
    view.nodeDOM(p1Pos).style.lineHeight = '20px';
    const pbTop = contentH - 2;
    const pbBot = g.P - g.mt + 10; // Y(pbBot) = g.P + 10 (inside page 1's header zone!)
    view.nodeDOM(pbPos).getBoundingClientRect = () => rect(0, pbTop, g.colW, pbBot - pbTop);
    view.nodeDOM(p2Pos).getBoundingClientRect = () => rect(0, pbBot, g.colW, 20);
    view.nodeDOM(p2Pos).style.lineHeight = '20px';
    const orig = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () => [];
    const res = measure(view, tpl, 1, 0);
    Range.prototype.getClientRects = orig;
    assert.equal(res.pages, 2, 'near-bottom pageBreak yields 2 pages, NOT 3 with a blank page');
    ed.destroy();
  }

  // 5. firstMisplaced detects drifted 'r' table row spacers
  {
    const ed = new Editor({
      element: document.getElementById('host'),
      content: {
        type: 'doc',
        content: [{
          type: 'table',
          content: [
            { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'R1' }] }] }] },
            { type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'R2' }] }] }] }
          ]
        }]
      },
      extensions: [
        StarterKit.configure({ trailingNode: false }),
        X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell,
        Pagination.configure({ getTpl: null, getScale: () => 1 })
      ]
    });
    const view = ed.view;
    view.dom.getBoundingClientRect = () => rect(0, 0, g.colW, g.P * 2);
    const r1Pos = 1 + ed.state.doc.firstChild.child(0).nodeSize;
    const deco = Decoration.widget(r1Pos, () => document.createElement('tr'), { side: -1, key: 'r' + r1Pos + ':100.0', ignoreSelection: true });
    view.dispatch(view.state.tr.setMeta(pgKey, DecorationSet.create(view.state.doc, [deco])));
    // Misplaced: row 1 sits 25px below contentTop(1)
    view.nodeDOM(r1Pos).getBoundingClientRect = () => rect(0, g.P + 25, g.colW, 30);
    assert.equal(firstMisplaced(view, tpl, 1), r1Pos, 'firstMisplaced detects misplaced r-spacer');
    // Aligned: row 1 sits right at contentTop(1) (Y = g.P + g.mt -> clientTop = g.P)
    view.nodeDOM(r1Pos).getBoundingClientRect = () => rect(0, g.P, g.colW, 30);
    assert.equal(firstMisplaced(view, tpl, 1), null, 'firstMisplaced returns null when r-spacer is aligned');
    ed.destroy();
  }

  // 6. Pagination.destroy() removes the kv-relayout event listener from view.dom
  {
    let added = null, removed = null;
    const origAdd = HTMLElement.prototype.addEventListener;
    const origRem = HTMLElement.prototype.removeEventListener;
    HTMLElement.prototype.addEventListener = function (type, fn, opts) {
      if (type === 'kv-relayout') added = fn;
      return origAdd.call(this, type, fn, opts);
    };
    HTMLElement.prototype.removeEventListener = function (type, fn, opts) {
      if (type === 'kv-relayout') removed = fn;
      return origRem.call(this, type, fn, opts);
    };
    const ed = new Editor({
      element: document.getElementById('host'),
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Test' }] }] },
      extensions: [StarterKit.configure({ trailingNode: false }), Pagination.configure({ getTpl: null, getScale: () => 1 })]
    });
    assert.ok(typeof added === 'function', 'kv-relayout listener registered');
    ed.destroy();
    HTMLElement.prototype.addEventListener = origAdd;
    HTMLElement.prototype.removeEventListener = origRem;
    assert.strictEqual(removed, added, 'destroy() removes the exact kv-relayout listener');
  }
});

test('marks.js aligns .mk-devs to first line, pushes right/left labels inward beside wrapped images, and supports incremental updateBlockMarks', () => {
  const stack = document.getElementById('stack');
  const layer = document.getElementById('layer');
  const edDom = document.createElement('div');

  // Paragraph 1: spaceBefore (paddingTop=24px) + right-side pin-sp (width=160px overlapping line 1)
  const p1 = document.createElement('p');
  p1.style.paddingTop = '24px';
  p1.style.lineHeight = '20px';
  p1.style.marginRight = '30px';
  p1.setAttribute('data-lh', '1.5');
  const pinR = document.createElement('span');
  pinR.className = 'pin-sp';
  pinR.style.cssText = 'float:right;width:160px;height:60px;';
  const t1 = document.createTextNode('Első sor szöveg');
  p1.append(pinR, t1);

  // Paragraph 2: normal paragraph with left-side pin-sp (width=120px) and left indent 40px
  const p2 = document.createElement('p');
  p2.style.marginLeft = '40px';
  p2.style.lineHeight = '20px';
  const pinL = document.createElement('span');
  pinL.className = 'pin-sp';
  pinL.style.cssText = 'float:left;width:120px;height:60px;';
  const t2 = document.createTextNode('Második sor');
  p2.append(pinL, t2);

  edDom.append(p1, p2);
  document.body.appendChild(edDom);

  stack.getBoundingClientRect = () => rect(0, 0, 800, 1100);
  edDom.getBoundingClientRect = () => rect(100, 50, 600, 900);
  // p1 box starts at y=50 (paddingTop=24 -> first line at y=74..94, midpoint=84); right edge = 670 (marginRight=30)
  p1.getBoundingClientRect = () => rect(100, 50, 570, 64);
  pinR.getBoundingClientRect = () => rect(510, 74, 160, 60); // 670 - 510 = 160px right wrap
  // p2 box starts at y=160, left=140 (marginLeft=40), pinL at 140..260 (120px left wrap)
  p2.getBoundingClientRect = () => rect(140, 160, 560, 20);
  pinL.getBoundingClientRect = () => rect(140, 160, 120, 60);

  const origSelect = Range.prototype.selectNode;
  const origRects = Range.prototype.getClientRects;
  const origSetStart = Range.prototype.setStart;
  const origSetEnd = Range.prototype.setEnd;
  const origBCR = Range.prototype.getBoundingClientRect;
  let lastNode = null;
  Range.prototype.selectNode = function (n) { lastNode = n; };
  Range.prototype.getClientRects = () => {
    if (lastNode === t1) return [rect(100, 74, 240, 20)];
    if (lastNode === t2) return [rect(260, 160, 180, 20)];
    return [];
  };
  Range.prototype.setStart = function (n, o) { lastNode = n; this._off = o; };
  Range.prototype.setEnd = function () {};
  Range.prototype.getBoundingClientRect = function () {
    if (lastNode === t1) return rect(140 + (this._off || 0) * 6, 74, 5, 20);
    if (lastNode === t2) return rect(280 + (this._off || 0) * 6, 160, 5, 20);
    return rect(0, 0, 0, 0);
  };

  try {
    // firstLineBox skips .pin-sp and returns t1's actual first line rect (y=74, h=20)
    const fl1 = firstLineBox(p1);
    assert.equal(fl1.top, 74, 'firstLineBox measures first content line below paddingTop and skips .pin-sp');

    const styles = { p: { size: 12, line: 1.25, letter: 0, spaceBefore: 0, spaceAfter: 0, indentLeft: 0, indentRight: 0, firstLine: 0 } };
    drawMarks(layer, edDom, stack, 1, styles, f => f, false, { text: true, para: true, math: false }, new Set([p1]));

    // 1. .mk-devs vertically aligned to first line midpoint (74 + 10 = 84), NOT br.top + 1 (51)!
    const devs = layer.querySelector('.mk-devs');
    assert.ok(devs, '.mk-devs rendered');
    assert.equal(parseFloat(devs.style.top), 84, '.mk-devs top aligned to first-line midpoint (84), not br.top (50)');
    // 2. .mk-devs pushed inward by right wrap (br.right=670 - wrapR=160 + 22 = 532)
    assert.equal(parseFloat(devs.style.left), 532, '.mk-devs pushed inward by 160px right wrap');

    // 3. .mk-ind.rgt also pushed inward by right wrap (670 - 160 = 510)
    const rgt = layer.querySelector('.mk-ind.rgt');
    assert.ok(rgt, '.mk-ind.rgt rendered');
    assert.equal(parseFloat(rgt.style.left), 510, '.mk-ind.rgt pushed inward by 160px right wrap');
    assert.equal(parseFloat(rgt.style.top), 84, '.mk-ind.rgt aligned to first line midpoint');

    // 4. .mk-ind.lft pushed inward by left wrap (br.left=140 - ml=40 + wrapL=120 = 220)
    const lft = layer.querySelector('.mk-ind.lft');
    assert.ok(lft, '.mk-ind.lft rendered');
    assert.equal(parseFloat(lft.style.left), 220, '.mk-ind.lft pushed inward by 120px left wrap');

    // 5. Incremental updateBlockMarks updates only p1 when p1 text changes without height shift
    const beforeSp = layer.querySelectorAll('.mk-sp').length; // 2 in p1 + 1 in p2 = 3
    assert.equal(beforeSp, 3);
    t1.data = 'Első sor új szöveg'; // now 3 spaces in p1
    const res1 = updateBlockMarks(layer, p1, edDom, stack, 1, styles, f => f, false, { text: true, para: true, math: false }, true);
    assert.deepEqual(res1, { updated: true, layoutShifted: false }, 'in-line edit updates incrementally with layoutShifted=false');
    assert.equal(layer.querySelectorAll('.mk-sp').length, 4, 'new space dot rendered immediately in p1 while keeping p2 intact');

    // 6. When p1 height changes, updateBlockMarks still updates p1 immediately and reports layoutShifted=true
    p1.getBoundingClientRect = () => rect(100, 50, 570, 84);
    const res2 = updateBlockMarks(layer, p1, edDom, stack, 1, styles, f => f, false, { text: true, para: true, math: false }, true);
    assert.deepEqual(res2, { updated: true, layoutShifted: true }, 'height change reports layoutShifted=true for deferred full sync');
  } finally {
    Range.prototype.selectNode = origSelect;
    Range.prototype.getClientRects = origRects;
    Range.prototype.setStart = origSetStart;
    Range.prototype.setEnd = origSetEnd;
    Range.prototype.getBoundingClientRect = origBCR;
    edDom.remove();
  }
});
