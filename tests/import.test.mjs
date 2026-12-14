// Word import (src/importDocx.js) of small .docx files built here: pictures only where their place relative to the
// paragraph stays the same, text boxes / page-placed pictures left out (and reported), Symbol characters, a MathType
// object that cannot be read (an error mark, not its picture), equation systems, and the page (always upright).
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import JSZip from 'jszip';
const { window } = new JSDOM('');
globalThis.DOMParser = window.DOMParser;
const { importDocx, symbolChar } = await import('../src/importDocx.js');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const pic = rid => `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/><a:srcRect l="10000" r="20000"/></pic:blipFill></pic:pic></a:graphicData></a:graphic>`;
const EMU = 9525;
const inline = (rid, w) => `<w:r><w:drawing><wp:inline><wp:extent cx="${w * EMU}" cy="${w * EMU}"/>${pic(rid)}</wp:inline></w:drawing></w:r>`;
const anchor = (rid, w, { v = 'paragraph', h = 'column', hAlign = null, hOff = 0, vOff = 0, wrap = '<wp:wrapSquare wrapText="bothSides"/>', behind = '0' } = {}) =>
  `<w:r><w:drawing><wp:anchor behindDoc="${behind}"><wp:positionH relativeFrom="${h}">${hAlign ? `<wp:align>${hAlign}</wp:align>` : `<wp:posOffset>${hOff * EMU}</wp:posOffset>`}</wp:positionH><wp:positionV relativeFrom="${v}"><wp:posOffset>${vOff * EMU}</wp:posOffset></wp:positionV><wp:extent cx="${w * EMU}" cy="${w * EMU}"/>${wrap}${pic(rid)}</wp:anchor></w:drawing></w:r>`;
const t = s => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
const p = (...runs) => `<w:p>${runs.join('')}</w:p>`;

async function docx(body, { rels = '', media = {}, sect = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:bottom="1418" w:left="1418" w:right="1418"/></w:sectPr>' } = {}) {
  const z = new JSZip();
  z.file('word/document.xml', `<?xml version="1.0"?><w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`);
  z.file('word/_rels/document.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`);
  for (const [name, data] of Object.entries(media)) z.file('word/' + name, data, { base64: typeof data === 'string' });
  return z.generateAsync({ type: 'uint8array' });
}
const rel = (id, target) => `<Relationship Id="${id}" Type="x" Target="${target}"/>`;
const flat = doc => { const out = []; const walk = n => { out.push(n); (n.content || []).forEach(walk); }; walk(doc); return out; };

test('pictures: in the line, or tied to their paragraph – others are left out and reported', async () => {
  const body = [
    p(t('Előtte '), inline('rIdP', 100), t(' utána')),                                                   // in the line
    p(t('Körbefuttatott kép a bekezdésben, '), t('még több szöveg.'), anchor('rIdP', 120, { hOff: 30, vOff: 10 })),   // left, offsets
    p(t('Jobbra igazított.'), anchor('rIdP', 80, { hAlign: 'right' })),
    p(t('Oldalhoz kötött.'), anchor('rIdP', 80, { v: 'page' })),                                           // not tied to the paragraph
    p(t('Szöveg mögött.'), anchor('rIdP', 80, { behind: '1', wrap: '<wp:wrapNone/>' })),
    p(t('Középre, fölötte-alatta.'), anchor('rIdP', 200, { hAlign: 'center', wrap: '<wp:wrapTopAndBottom/>' })),
    p(t('Szövegdoboz: '), `<w:r><w:drawing><wp:anchor><wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="1" cy="1"/><a:graphic><a:graphicData uri="x"><wps:wsp><wps:txbx/></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>`),
    p(t('EMF: '), inline('rIdE', 50))
  ].join('');
  const r = await importDocx(await docx(body, { rels: rel('rIdP', 'media/a.png') + rel('rIdE', 'media/b.emf'), media: { 'media/a.png': PNG, 'media/b.emf': 'AAAA' } }));
  const paras = r.doc.content;
  const imgs = flat(r.doc).filter(n => n.type === 'image');
  assert.equal(imgs.length, 4);
  // 1: in the line, at its place, cropped as in Word
  assert.deepEqual(paras[0].content.map(n => n.type), ['text', 'image', 'text']);
  assert.equal(paras[0].content[1].attrs.wrap, 'inl'); assert.equal(paras[0].content[1].attrs.width, 100);
  assert.deepEqual(paras[0].content[1].attrs.crop, { l: 0.1, t: 0, r: 0.2, b: 0 });
  // 2: floating left at the start of its paragraph, with Word's offsets from the margin and the paragraph top
  assert.equal(paras[1].content[0].type, 'image');
  assert.deepEqual([paras[1].content[0].attrs.wrap, paras[1].content[0].attrs.dx, paras[1].content[0].attrs.dy], ['wl', 30, 10]);
  // 3: right
  assert.equal(paras[2].content[0].attrs.wrap, 'wr');
  // page-placed and behind-text pictures: left out; the text stays
  assert.deepEqual(paras[3].content.map(n => n.type), ['text']);
  assert.deepEqual(paras[4].content.map(n => n.type), ['text']);
  // top and bottom, centred: its own centred line above the text
  assert.equal(paras[5].attrs.textAlign, 'center'); assert.equal(paras[5].content[0].attrs.wrap, 'inl');
  assert.equal(paras[6].content[0].text, 'Középre, fölötte-alatta.');
  assert.equal(r.report.images, 4); assert.equal(r.report.imagesPlaced, 2); assert.equal(r.report.shapes, 1); assert.equal(r.report.imagesFormat, 1);
});

test('Symbol-font characters become the real Greek letters and math signs', async () => {
  assert.equal(symbolChar('Symbol', 0xf070), 'π'); assert.equal(symbolChar('Symbol', 0x61), 'α'); assert.equal(symbolChar('Symbol', 0xa3), '≤');
  assert.equal(symbolChar('Wingdings', 0xf0fc), '✓'); assert.equal(symbolChar('Wingdings', 0xf0ff), null);
  const body = p(t('Kerület: 2'), '<w:r><w:sym w:font="Symbol" w:char="F070"/></w:r>', t('r, '), '<w:r><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr><w:t>a£b</w:t></w:r>');
  const r = await importDocx(await docx(body));
  assert.equal(r.doc.content[0].content.map(n => n.text).join(''), 'Kerület: 2πr, α≤β');
});

test('a MathType object that cannot be read shows an error mark (not its picture)', async () => {
  const obj = '<w:r><w:object><v:shape style="width:40pt;height:12pt"><v:imagedata r:id="rIdPrev"/></v:shape><o:OLEObject ProgID="Equation.DSMT4" r:id="rIdOle"/></w:object></w:r>';
  const r = await importDocx(await docx(p(t('Megoldás: '), obj), { rels: rel('rIdOle', 'embeddings/oleObject1.bin') + rel('rIdPrev', 'media/prev.png'), media: { 'embeddings/oleObject1.bin': 'AAAAAAAA', 'media/prev.png': PNG } }));
  const nodes = r.doc.content[0].content;
  assert.equal(nodes.some(n => n.type === 'image'), false);
  assert.match(nodes[1].text, /MathType-képlet: nem sikerült beolvasni/);
  assert.equal(r.report.mathtypeFailed, 1);
});

test('equation systems keep their alignment', async () => {
  const run = s => `<m:r><m:t>${s}</m:t></m:r>`;
  const eq = `<m:oMath><m:eqArr><m:e>${run('x+y')}${run('&amp;=5')}</m:e><m:e>${run('x-y')}${run('&amp;=1')}</m:e></m:eqArr></m:oMath>`;
  const eq2 = `<m:oMath><m:eqArr><m:e>${run('a')}</m:e><m:e>${run('bb')}</m:e></m:eqArr></m:oMath>`;
  const r = await importDocx(await docx(`<w:p>${eq}</w:p><w:p>${eq2}</w:p>`));
  assert.equal(r.doc.content[0].content[0].attrs.tex, '\\begin{aligned}x+y&=5 \\\\ x-y&=1\\end{aligned}');
  assert.equal(r.doc.content[1].content[0].attrs.tex, '\\begin{gathered}a \\\\ bb\\end{gathered}');
});

test('the page: paper and margins from Word, always upright', async () => {
  const r = await importDocx(await docx(p(t('x')), { sect: '<w:sectPr><w:pgSz w:w="11906" w:h="8391" w:orient="landscape"/><w:pgMar w:top="1134" w:bottom="1134" w:left="851" w:right="851"/></w:sectPr>' }));
  assert.deepEqual(r.page, { page: 'A5', pageW: 148, pageH: 210, margins: { top: 20, bottom: 20, left: 15, right: 15 } });
});

test('OMML handles subscripted functions (log_2), binomials (noBar), and escaped % in text runs', async () => {
  const log2 = '<m:oMath><m:func><m:fName><m:sSub><m:e><m:r><m:t>log</m:t></m:r></m:e><m:sub><m:r><m:t>2</m:t></m:r></m:sub></m:sSub></m:fName><m:e><m:r><m:t>x</m:t></m:r></m:e></m:func></m:oMath>';
  const binom = '<m:oMath><m:d><m:e><m:f><m:fPr><m:type m:val="noBar"/></m:fPr><m:num><m:r><m:t>n</m:t></m:r></m:num><m:den><m:r><m:t>k</m:t></m:r></m:den></m:f></m:e></m:d></m:oMath>';
  const pct = '<m:oMath><m:r><m:rPr><m:nor/></m:rPr><m:t>ha 50%</m:t></m:r></m:oMath>';
  const r = await importDocx(await docx(`<w:p>${log2}</w:p><w:p>${binom}</w:p><w:p>${pct}</w:p>`));
  assert.equal(r.doc.content[0].content[0].attrs.tex, '{\\log}_{2} x');
  assert.equal(r.doc.content[1].content[0].attrs.tex, '\\binom{n}{k}');
  assert.equal(r.doc.content[2].content[0].attrs.tex, '\\text{ha 50\\%}');
});

test('DOCX resolves ../ relative paths, keeps borders on empty tblBorders, and rejects malformed XML cleanly', async () => {
  const z = new JSZip();
  const tbl = '<w:tbl><w:tblPr><w:tblBorders/></w:tblPr><w:tr><w:tc><w:p><w:r><w:t>cella</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
  z.file('word/document.xml', `<?xml version="1.0"?><w:document ${NS}><w:body>${p(inline('rIdRel', 60))}${tbl}</w:body></w:document>`);
  z.file('word/_rels/document.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('rIdRel', '../media/a.png')}</Relationships>`);
  z.file('media/a.png', PNG, { base64: true });
  const r = await importDocx(await z.generateAsync({ type: 'uint8array' }));
  assert.equal(r.report.images, 1, 'resolves ../media/a.png outside word/');
  const cell = flat(r.doc).find(n => n.type === 'tableCell');
  assert.notEqual(cell.attrs.borderWidth, 0, 'empty <w:tblBorders/> keeps default borders');

  const badZ = new JSZip();
  badZ.file('word/document.xml', '<w:document><unclosed>');
  const badBuf = await badZ.generateAsync({ type: 'uint8array' });
  await assert.rejects(() => importDocx(badBuf), /XML-tartalma sérült/);
});

test('OMML reads m:val on m:degHide and m:nor so nth roots keep their index and m:nor=0 stays math', async () => {
  const cbrt = '<m:oMath><m:rad><m:radPr><m:degHide m:val="0"/></m:radPr><m:deg><m:r><m:t>3</m:t></m:r></m:deg><m:e><m:r><m:t>x</m:t></m:r></m:e></m:rad></m:oMath>';
  const nth = '<m:oMath><m:rad><m:radPr><m:degHide m:val="off"/></m:radPr><m:deg><m:r><m:t>n</m:t></m:r></m:deg><m:e><m:r><m:t>a+b</m:t></m:r></m:e></m:rad></m:oMath>';
  const sqrtHidden = '<m:oMath><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg><m:r><m:t>2</m:t></m:r></m:deg><m:e><m:r><m:t>x</m:t></m:r></m:e></m:rad></m:oMath>';
  const sqrtDefault = '<m:oMath><m:rad><m:radPr><m:degHide/></m:radPr><m:deg><m:r><m:t>2</m:t></m:r></m:deg><m:e><m:r><m:t>y</m:t></m:r></m:e></m:rad></m:oMath>';
  const norOff = '<m:oMath><m:r><m:rPr><m:nor m:val="0"/></m:rPr><m:t>xy</m:t></m:r></m:oMath>';
  const norOn = '<m:oMath><m:r><m:rPr><m:nor m:val="1"/></m:rPr><m:t>ha</m:t></m:r></m:oMath>';
  const r = await importDocx(await docx(`<w:p>${cbrt}</w:p><w:p>${nth}</w:p><w:p>${sqrtHidden}</w:p><w:p>${sqrtDefault}</w:p><w:p>${norOff}</w:p><w:p>${norOn}</w:p>`));
  assert.equal(r.doc.content[0].content[0].attrs.tex, '\\sqrt[3]{x}');
  assert.equal(r.doc.content[1].content[0].attrs.tex, '\\sqrt[n]{a+b}');
  assert.equal(r.doc.content[2].content[0].attrs.tex, '\\sqrt{x}');
  assert.equal(r.doc.content[3].content[0].attrs.tex, '\\sqrt{y}');
  assert.equal(r.doc.content[4].content[0].attrs.tex, 'xy');
  assert.equal(r.doc.content[5].content[0].attrs.tex, '\\text{ha}');
});
