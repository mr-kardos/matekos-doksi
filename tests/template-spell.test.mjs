import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { DEFAULT_TPL, merge, normalizeTpl, geometry } from '../src/template.js';
import { isMathProseToken, checkWord, getUserWords, addUserWord, removeUserWord, ignoreWord, resetIgnored, loadSpell, onSpellError } from '../src/spell.js';
import { SAMPLE_HTML } from '../src/sample.js';
import { layoutTabs } from '../src/tabs.js';

globalThis.__APP_VERSION__ = '1.3.4';
const { newer } = await import('../src/updates.js');

test('template.merge blocks prototype pollution via __proto__, constructor, prototype', () => {
  const payload = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}},"font":"pagella"}');
  const out = merge({ font: 'bonum' }, payload);
  assert.equal(out.font, 'pagella');
  assert.equal(({}).polluted, undefined);
  assert.equal(({}).polluted2, undefined);
  assert.equal(Object.prototype.polluted, undefined);
});

test('normalizeTpl clamps extreme dimensions and sanitizes CSS-facing values', () => {
  const nasty = JSON.parse(JSON.stringify({
    page: 'custom',
    pageW: 210,
    pageH: 297,
    margins: { top: 200, bottom: 200, left: 150, right: 150 },
    gutter: 20,
    headerColor: 'red; background:url(javascript:alert(1))',
    footerFont: "evil'; } body { display:none } /*",
    font: 'bad font; {}',
    wm: { type: 'image', img: 'javascript:alert(1)', color: 'rgb(1,2,3);x', opacity: 99 },
    styles: {
      p: { size: 0, line: 0, color: '#111; } * { color:red', shade: 'expression(1)', align: 'evil', font: 'bad;font' },
      h1: { size: -10, line: 0.1 }
    },
    lists: { num: 'invalid-style' }
  }));
  const t = normalizeTpl(nasty);
  assert.ok(t.margins.top + t.margins.bottom <= 297 - 30, 'vertical margins clamped to leave >=30mm');
  assert.ok(t.margins.left + t.margins.right + t.gutter <= 210 - 30, 'horizontal margins clamped');
  assert.equal(t.headerColor, '#59616b');
  assert.equal(t.footerFont, '');
  assert.equal(t.font, 'bonum');
  assert.equal(t.wm.img, '');
  assert.equal(t.wm.opacity, 1);
  assert.equal(t.styles.p.size, 5);
  assert.equal(t.styles.p.line, 0.8);
  assert.equal(t.styles.p.color, DEFAULT_TPL.styles.p.color);
  assert.equal(t.styles.p.shade, '');
  assert.equal(t.styles.p.align, 'left');
  assert.equal(t.styles.p.font, '');
  assert.equal(t.styles.h1.size, 5);
  assert.equal(t.styles.h1.line, 0.8);
  assert.equal(t.lists.num, 'decimal');

  // geometry() also protects against direct mutations producing negative printable height
  const mutated = normalizeTpl({});
  mutated.margins.top = 250;
  mutated.margins.bottom = 250;
  const g = geometry(mutated);
  assert.ok(g.contentBottom(0) - g.contentTop(0) > 50, 'printable height stays positive');
});

test('normalizeTpl sanitizes styles.*.tabs against XSS, out-of-range positions, and invalid align/leader', () => {
  const t = normalizeTpl({
    styles: {
      p: {
        tabs: [
          null,
          'bad',
          { pos: '<img src=x onerror=alert(1)>', align: 'left' },
          { pos: 0, align: 'left' },
          { pos: -2, align: 'right' },
          { pos: 60, align: 'center' },
          { pos: Infinity, align: 'left' },
          { pos: '4.5', align: 'right', leader: 'dot' },
          { pos: 8.1234, align: 'decimal', leader: 'dash' },
          { pos: 12, align: 'evil', leader: 'none' },
          { pos: 15, align: 'center', leader: 'javascript:alert(1)' },
          { pos: 16, align: 'left', leader: 'line' }
        ]
      },
      h1: { tabs: 'not-an-array' }
    }
  });
  assert.deepEqual(t.styles.p.tabs, [
    { pos: 4.5, align: 'right', leader: 'dot' },
    { pos: 8.12, align: 'decimal', leader: 'dash' },
    { pos: 12, align: 'left' },
    { pos: 15, align: 'center' },
    { pos: 16, align: 'left', leader: 'line' }
  ]);
  assert.deepEqual(t.styles.h1.tabs, []);
});

test('feladatsor.mdsab preset normalizes cleanly without stripping images, fonts, or margins', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../public/presets/feladatsor.mdsab', import.meta.url), 'utf8'));
  assert.equal(raw.app, 'matekos-doksi-sablon');
  assert.ok(raw.tpl && typeof raw.tpl === 'object');
  const t = normalizeTpl(raw.tpl);
  assert.deepEqual(t.margins, { top: 33, bottom: 19, left: 20, right: 20 });
  assert.equal(t.headerFont, 'montserrat');
  assert.equal(t.footerFont, 'montserrat');
  assert.equal(t.font, 'bonum');
  assert.equal(t.lists.num, 'decimal-paren');
  assert.equal(t.wm.type, 'image');
  assert.ok(t.wm.img.startsWith('data:image/png;base64,'), 'watermark image data URL preserved');
  assert.ok(t.header.odd.img.l.src.startsWith('data:image/png;base64,'), 'header left logo preserved');
  assert.ok(t.header.odd.img.r.src.startsWith('data:image/png;base64,'), 'header right logo preserved');
  const g = geometry(t);
  assert.ok(g.colW > 400 && g.contentBottom(0) - g.contentTop(0) > 600, 'valid printable page geometry');
});

test('sample.js embeds a natively pinned paragraph-relative image so startup stays clean', () => {
  assert.match(SAMPLE_HTML, /<img[^>]+data-pin="1"/);
  assert.match(SAMPLE_HTML, /<img[^>]+data-rel="1"/);
});

test('spell.js math prose heuristics recognize Hungarian variable suffixes and math terms', () => {
  for (const okToken of ['x-szel', 'a-val', 'n-edik', 'k-adik', 'AB-vel', 'α-val', 'koordinátarendszer', 'koordinátarendszerben', 'egyenletrendszert', 'Pitagorasz-tétel', 'GeoGebrában', 'lnko', 'ctg']) {
    assert.equal(isMathProseToken(okToken), true, `expected math prose token: ${okToken}`);
  }
  // Attached suffixes after number / closing paren / formula placeholder
  assert.equal(isMathProseToken('től', '-', '5'), true);
  assert.equal(isMathProseToken('es', '-', '0'), true);
  assert.equal(isMathProseToken('szel', '-', ')'), true);
  assert.equal(isMathProseToken('val', '-', '\ufffc'), true);
  // Real typos are NOT falsely accepted by math heuristics
  for (const badToken of ['koordinátarndszer', 'egyenletredszer', 'valamihibasszo', 'től']) {
    assert.equal(isMathProseToken(badToken), false, `should not match as math prose: ${badToken}`);
  }
});

test('spell.js user dictionary CRUD and resetIgnored work cleanly', () => {
  const w = 'SajátMatematikaSzóTeszt';
  removeUserWord(w);
  assert.equal(getUserWords().includes(w), false);
  assert.equal(addUserWord(w), true);
  assert.equal(getUserWords().includes(w), true);
  assert.equal(checkWord(w), true);
  assert.equal(removeUserWord(w), true);
  assert.equal(getUserWords().includes(w), false);

  ignoreWord('IdeiglenesSzó');
  assert.equal(checkWord('IdeiglenesSzó'), true);
  resetIgnored();
  // Still returns true without loaded Hunspell instance, and does not throw
  assert.equal(typeof checkWord('IdeiglenesSzó'), 'boolean');
});

test('spell.js loadSpell checks HTTP status and surfaces error callback', async () => {
  const origFetch = globalThis.fetch;
  let notified = null;
  onSpellError(e => { notified = e; });
  globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => 'Not Found' });
  try {
    await assert.rejects(() => loadSpell(), /HTTP 404/);
    assert.ok(notified instanceof Error);
  } finally {
    globalThis.fetch = origFetch;
    onSpellError(null);
  }
});

test('updates.newer compares SemVer including pre-releases correctly', () => {
  assert.equal(newer('1.3.4-beta.1', '1.3.4'), false);
  assert.equal(newer('1.3.4', '1.3.4-beta.1'), true);
  assert.equal(newer('1.3.4-rc.1', '1.3.4-beta.2'), true);
  assert.equal(newer('1.3.4-beta.10', '1.3.4-beta.2'), true);
  assert.equal(newer('1.3.4-beta.2', '1.3.4-beta.10'), false);
  assert.equal(newer('1.3.5', '1.3.4'), true);
  assert.equal(newer('1.3.4', '1.3.4'), false);
  assert.equal(newer('1.3.4+build.5', '1.3.4'), false);
  assert.equal(newer('v2.0.0', '1.9.9'), true);
});

test('tabs.layoutTabs measures tab stops relative to enclosing table cell', () => {
  const dom = new JSDOM(`<!doctype html><div id="root"><table><tr><td id="c1"></td><td id="c2"><p data-tabs='[{"pos":2,"align":"left"}]'>a<span class="tab"></span>b</p></td></tr></table></div>`);
  const prevWin = globalThis.window, prevDoc = globalThis.document, prevGCS = globalThis.getComputedStyle;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.getComputedStyle = el => ({ paddingLeft: el.id === 'c2' ? '4px' : '0px', paddingRight: '4px', borderLeftWidth: '0px', borderRightWidth: '0px' });
  try {
    const root = dom.window.document.getElementById('root');
    const c2 = dom.window.document.getElementById('c2');
    const tab = c2.querySelector('span.tab');
    root.getBoundingClientRect = () => ({ left: 100, right: 700, top: 0, bottom: 200, width: 600, height: 200 });
    c2.getBoundingClientRect = () => ({ left: 400, right: 700, top: 0, bottom: 100, width: 300, height: 100 });
    tab.getBoundingClientRect = () => ({ left: 420, right: 420, top: 10, bottom: 24, width: 0, height: 14 });
    layoutTabs(root, 1);
    const CM = 96 / 2.54;
    // Expected width from cell content left (400 + 4 = 404) to stop at 2cm (404 + 2*CM), starting from tab left 420 -> 2*CM - 16
    const expected = 2 * CM - 16;
    const actual = parseFloat(tab.style.width);
    assert.ok(Math.abs(actual - expected) < 0.5, `expected ~${expected.toFixed(1)}px, got ${actual}px`);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.getComputedStyle = prevGCS;
  }
});
