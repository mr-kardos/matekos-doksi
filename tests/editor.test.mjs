// The text editor's own extensions (src/editor/extensions.js), run without a browser window:
// typing corrections, which characters start a list, and the look of the list symbols.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>', { pretendToBeVisual: true });
for (const k of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'DOMParser', 'NodeFilter', 'requestAnimationFrame', 'cancelAnimationFrame', 'InputEvent', 'KeyboardEvent', 'ClipboardEvent', 'Range', 'Selection', 'CSS', 'Event', 'CustomEvent']) { if (dom.window[k]) globalThis[k] = dom.window[k]; }
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
after(() => server.close());
const X = await server.ssrLoadModule('/src/editor/extensions.js');
const { Editor } = await server.ssrLoadModule('@tiptap/core');
const { default: StarterKit } = await server.ssrLoadModule('@tiptap/starter-kit');
const { ListItem } = await server.ssrLoadModule('@tiptap/extension-list');
const { TextStyle, Color, FontSize } = await server.ssrLoadModule('@tiptap/extension-text-style');
const { default: TextAlign } = await server.ssrLoadModule('@tiptap/extension-text-align');
const { TextSelection } = await server.ssrLoadModule('@tiptap/pm/state');

const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };
const ed = new Editor({
  element: document.getElementById('host'), content: EMPTY,
  extensions: [StarterKit.configure({ bulletList: false, orderedList: false, listItem: false, link: false, trailingNode: false }),
    ListItem, X.KvBulletList, X.KvOrderedList, X.ListMarkers, X.ListItemAttrs, X.ListJoin, X.HunTyping, X.KvImage, X.Hyphens, X.ParaFormat, X.PageBreak, X.KvTable, X.KvTableRow, X.KvTableHeader, X.KvTableCell, X.TabNode, TextStyle, Color, FontSize, TextAlign.configure({ types: ['paragraph', 'heading'] })]
});
/** Type text the way the keyboard does (so the typing rules run). */
const type = t => { for (const ch of t) { const { from, to } = ed.state.selection; if (!ed.view.someProp('handleTextInput', f => f(ed.view, from, to, ch))) ed.view.dispatch(ed.state.tr.insertText(ch, from, to)); } };
const fresh = () => ed.commands.setContent(EMPTY);
const first = () => ed.getJSON().content[0];
const textOf = n => (n.content || []).map(c => c.type === 'text' ? c.text : textOf(c)).join('');

test('typing: Hungarian quotation marks and dash, but never inside a formula being typed', () => {
  fresh(); type('Azt mondta: "szia" -- és ("így") $f"(x)');
  assert.equal(textOf(first()), 'Azt mondta: „szia” – és („így”) $f"(x)');
});

test('typing "- " starts a list; "+ ", "* " and "1. " do not', () => {
  fresh(); type('- elem'); assert.equal(first().type, 'bulletList'); assert.equal(textOf(first()), 'elem');
  for (const t of ['+ 2x', '* y', '1. z']) { fresh(); type(t); assert.equal(first().type, 'paragraph', t); assert.equal(textOf(first()), t); }
});

test('a list symbol takes the size and colour its item starts with', () => {
  const item = marks => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'szöveg', ...(marks ? { marks } : {}) }] }] });
  ed.commands.setContent({ type: 'doc', content: [{ type: 'bulletList', content: [item([{ type: 'textStyle', attrs: { color: '#ff0000', fontSize: '40pt' } }]), item(null)] }] });
  const look = [...document.getElementById('host').querySelectorAll('.lm')].map(m => [m.style.color, m.style.fontSize]);
  assert.deepEqual(look, [['rgb(255, 0, 0)', '40pt'], ['', '']]);
});

test('picture captions: drawn above / below the picture, kept in the document, the picture in its own clipping box', () => {
  const PIC = 'data:image/png;base64,iVBORw0KGgo=';
  ed.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'image', attrs: { src: PIC, width: 200, wrap: 'ctr', capTop: 'A kör', capBot: 'Forrás: saját ábra' } }, { type: 'image', attrs: { src: PIC, width: 100, wrap: 'inl' } }] }] });
  const [a, b] = document.getElementById('host').querySelectorAll('.imgw');
  assert.equal(a.querySelector('.icap.top').textContent, 'A kör'); assert.equal(a.querySelector('.icap.top').hidden, false);
  assert.equal(a.querySelector('.icap.bot').textContent, 'Forrás: saját ábra');
  assert.ok(a.querySelector(':scope > .imgclip > img'), 'the picture is inside the clipping box');
  assert.equal(b.querySelector('.icap.top').hidden, true); assert.equal(b.querySelector('.icap.bot').hidden, true);
  // saved and read back
  const html = ed.getHTML();
  assert.match(html, /data-cap-top="A kör"/); assert.match(html, /data-cap-bot="Forrás: saját ábra"/);
  ed.commands.setContent(html);
  const img = ed.getJSON().content[0].content[0];
  assert.equal(img.attrs.capTop, 'A kör'); assert.equal(img.attrs.capBot, 'Forrás: saját ábra');
  assert.equal(ed.getJSON().content[0].content[1].attrs.capTop, '');
});

test('hyphenation points: shown without changing the text, they follow the text, an edited word loses its own', async () => {
  ed.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Az egyenlőtlenség megoldása' }] }] });
  const points = () => X.hyphenKey.getState(ed.state).find().map(d => d.from);
  const shown = () => document.getElementById('host').querySelectorAll('.shy').length;
  // "egyenlőtlenség" starts at position 4 (1 + "Az ".length); "megoldása" at 19
  ed.view.dispatch(ed.state.tr.setMeta(X.hyphenKey, { add: [4 + 5, 4 + 8, 19 + 3] }).setMeta('addToHistory', false));
  assert.deepEqual(points(), [9, 12, 22]); assert.equal(shown(), 3);
  assert.equal(textOf(first()), 'Az egyenlőtlenség megoldása', 'the text itself is unchanged');
  // typing at the very start moves the points along
  ed.commands.insertContentAt(1, 'Íme: ');
  assert.deepEqual(points(), [14, 17, 27]);
  // typing inside "megoldása" removes that word's points only
  ed.commands.insertContentAt(27, 'x');
  assert.deepEqual(points(), [14, 17]);
  ed.view.dispatch(ed.state.tr.setMeta(X.hyphenKey, { clear: true }));
  assert.deepEqual(points(), []); assert.equal(shown(), 0);
  // the Hungarian rules the app uses
  const { createRequire } = await import('node:module');
  const { hyphenateSync } = createRequire(import.meta.url)('hyphen/hu');
  const cut = w => hyphenateSync(w, { hyphenChar: '|' });
  assert.equal(cut('vasút'), 'vas|út'); assert.equal(cut('megírni'), 'meg|ír|ni'); assert.equal(cut('háromszög'), 'há|rom|szög'); assert.equal(cut('függvény'), 'függ|vény');
});

test('a line of the table of contents keeps its mark when saved and read back', () => {
  ed.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', attrs: { toc: 2, indentLeft: 0.6 }, content: [{ type: 'text', text: 'Cím' }] }] });
  const html = ed.getHTML(); assert.match(html, /data-toc="2"/);
  ed.commands.setContent(html);
  assert.equal(first().attrs.toc, 2);
});

test('HunTyping ignores escaped dollar signs (\\$)', () => {
  fresh(); type('Az ár 5 \\$ és "szöveg" -- kész');
  assert.equal(textOf(first()), 'Az ár 5 \\$ és „szöveg” – kész');
});

test('PageBreak is disallowed inside table cells and allowed at top level', () => {
  ed.commands.setContent({
    type: 'doc',
    content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }] }] }] }]
  });
  ed.commands.setTextSelection(4);
  assert.equal(ed.commands.setPageBreak(), false, 'refused inside table');
  assert.equal(ed.getJSON().content[0].content[0].content[0].content.some(n => n.type === 'pageBreak'), false);

  fresh();
  assert.equal(ed.commands.setPageBreak(), true, 'allowed at top level');
  assert.ok(ed.getJSON().content.some(n => n.type === 'pageBreak'));
});

test('ghost listItem un-ghosts on text input and skips empty ghost paragraph on cursor navigation', () => {
  ed.commands.setContent({
    type: 'doc',
    content: [{
      type: 'orderedList',
      content: [{
        type: 'listItem', attrs: { ghost: true },
        content: [
          { type: 'paragraph' },
          { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Első' }] }] }] }
        ]
      }]
    }]
  });
  // Trying to put cursor inside the empty ghost paragraph (pos 3) skips out into 'Első'
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 3)));
  assert.ok(ed.state.selection.from > 4, 'cursor skipped past empty ghost paragraph');
  // Inserting text directly into the ghost paragraph automatically clears ghost: false
  ed.view.dispatch(ed.state.tr.insertText('Látható', 3));
  assert.equal(ed.getJSON().content[0].content[0].attrs.ghost, false);
});

test('deleteEmptyListItem ignores ghost items when restoring cursor position', () => {
  ed.commands.setContent({
    type: 'doc',
    content: [{
      type: 'orderedList',
      content: [{
        type: 'listItem', attrs: { ghost: true },
        content: [
          { type: 'paragraph' },
          {
            type: 'orderedList',
            content: [
              { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Első' }] }] },
              { type: 'listItem', content: [{ type: 'paragraph' }] }
            ]
          }
        ]
      }]
    }]
  });
  // Place cursor in the empty second inner item
  let emptyPos = null;
  ed.state.doc.descendants((n, pos) => { if (n.type.name === 'paragraph' && !n.content.size && pos > 4) emptyPos = pos + 1; });
  assert.ok(emptyPos != null);
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, emptyPos)));
  assert.equal(X.deleteEmptyListItem(ed.view), true);
  // Cursor must land in 'Első', NOT in the ghost paragraph (pos 3)
  assert.equal(ed.state.selection.$from.parent.textContent, 'Első');
});

test('ListJoin respects gap/bulletSize and merges default decimal numStyle', () => {
  // Different gap -> must stay two separate bullet lists
  ed.commands.setContent({
    type: 'doc',
    content: [
      { type: 'bulletList', attrs: { gap: 1.5 }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }] }] },
      { type: 'bulletList', attrs: { gap: null }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B' }] }] }] }
    ]
  });
  ed.view.dispatch(ed.state.tr.insertText('x', 4));
  assert.equal(ed.getJSON().content.length, 2, 'different gaps do not merge');

  // numStyle: null + explicit decimal -> should merge when decimal is default
  ed.commands.setContent({
    type: 'doc',
    content: [
      { type: 'orderedList', attrs: { numStyle: null }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '1' }] }] }] },
      { type: 'orderedList', attrs: { numStyle: 'decimal' }, content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: '2' }] }] }] }
    ]
  });
  ed.view.dispatch(ed.state.tr.insertText('a', 4));
  assert.equal(ed.getJSON().content.length, 1, 'null and default decimal ordered lists merge');
});

test('pinned/wrapped picture gets .pic-in-sel when spanned by a text selection and clears when deselected', () => {
  const PIC = 'data:image/png;base64,iVBORw0KGgo=';
  ed.commands.setContent({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'image', attrs: { src: PIC, width: 120, wrap: 'wl', pin: true, rel: true, pg: 0, px: 0, py: 0 } },
          { type: 'text', text: 'Körbefuttatott bekezdés' }
        ]
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'Második bekezdés' }] }
    ]
  });
  const imgWrap = () => document.getElementById('host').querySelector('.imgw');
  // Collapsed cursor inside the paragraph: not in range selection
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 3)));
  assert.equal(imgWrap().classList.contains('pic-in-sel'), false, 'collapsed cursor does not mark picture as range-selected');
  // Selecting across the whole anchor paragraph (includes image at pos 1)
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1, 10)));
  assert.equal(imgWrap().classList.contains('pic-in-sel'), true, 'range selection spanning picture adds .pic-in-sel');
  // Selecting only text after the image (pos 2..10) does not include the image at pos 1
  ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 2, 10)));
  assert.equal(imgWrap().classList.contains('pic-in-sel'), false, 'range selection excluding image clears .pic-in-sel');
});

test('ParaFormat hanging indent sets --pl and negative text-indent without modifying indentLeft', () => {
  ed.commands.setContent({
    type: 'doc',
    content: [{ type: 'paragraph', attrs: { firstLine: -1.5 }, content: [{ type: 'text', text: 'Függő bekezdés' }] }]
  });
  const html = ed.getHTML();
  assert.match(html, /data-fl="-1\.5"/);
  assert.match(html, /text-indent:\s*-1\.5cm/);
  assert.match(html, /--pl:\s*1\.5cm/);
  assert.doesNotMatch(html, /data-il=/, 'indentLeft is not added automatically');
  ed.commands.setContent(html);
  assert.equal(first().attrs.firstLine, -1.5);
  assert.equal(first().attrs.indentLeft, null);
});

test('KvImage setWrap("ctr") puts image in its own paragraph without blank rows and supports alignment & spacing', () => {
  const PIC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  ed.commands.setContent({
    type: 'doc',
    content: [{
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Előtte ' },
        { type: 'image', attrs: { src: PIC, width: 120, wrap: 'wl' } },
        { type: 'text', text: ' utána' }
      ]
    }]
  });
  let imgPos = -1;
  ed.state.doc.descendants((n, pos) => { if (n.type.name === 'image') imgPos = pos; });
  assert.ok(imgPos >= 0);
  const imgDom = ed.view.nodeDOM(imgPos);
  imgDom._kv.setWrap('ctr');
  const json = ed.getJSON();
  assert.equal(json.content.length, 3, 'splits cleanly into 3 paragraphs with no blank rows');
  assert.equal(json.content[0].content[0].text, 'Előtte ');
  assert.equal(json.content[1].attrs.textAlign, 'center');
  assert.equal(json.content[1].content.length, 1);
  assert.equal(json.content[1].content[0].type, 'image');
  assert.equal(json.content[1].content[0].attrs.wrap, 'ctr');
  assert.equal(json.content[2].content[0].text, ' utána');
  ed.commands.setTextAlign('right');
  ed.commands.setParaAttrs({ spaceBefore: 12, spaceAfter: 18 });
  const after = ed.getJSON();
  assert.equal(after.content[1].attrs.textAlign, 'right');
  assert.equal(after.content[1].attrs.spaceBefore, 12);
  assert.equal(after.content[1].attrs.spaceAfter, 18);
  assert.equal(after.content[0].attrs.textAlign, null);
});
