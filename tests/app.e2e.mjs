// The whole app in a real (headless) Chrome: it starts without errors, every button and popup of the ribbon
// works, and a few features are tried end to end. Run with:  npm run test:app
// (it builds the app first; the first time:  npx playwright install chromium   – or set CHROME_PATH to a Chrome)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preview } from 'vite';
import { chromium } from 'playwright';

let server, context, page, url, profileDir;
const errors = [];
const launchCtx = async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdoksi-e2e-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    viewport: { width: 1440, height: 900 }
  });
  return { ctx, dir };
};
const closeCtx = async (ctx, dir) => {
  await ctx?.close?.();
  if (dir) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may briefly hold lock */ }
};
before(async () => {
  server = await preview({ preview: { port: 0, strictPort: false, open: false }, logLevel: 'silent' });
  url = server.resolvedUrls.local[0];
  ({ ctx: context, dir: profileDir } = await launchCtx());
  page = context.pages()[0] || await context.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + String(e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  page.on('response', r => { if (r.url().startsWith(url) && r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
});
after(async () => {
  await closeCtx(context, profileDir);
  server?.httpServer?.closeAllConnections?.();
  await server?.close?.();
});
const noErrors = what => assert.deepEqual(errors.splice(0), [], `errors after: ${what}`);
const click = sel => page.evaluate(s => document.querySelector(s).click(), sel);
const visible = sel => page.evaluate(s => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0; }, sel);
/** Wait until a condition holds in the page (instead of a fixed time: the app may be slower on a busy computer). */
const until = (fn, arg, timeout = 5000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const shown = sel => until(s => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0; }, sel);

test('starts without errors and opens the sample document', async () => {
  await page.goto(url, { waitUntil: 'load' }); await until(() => !!window.mdoksi); await page.waitForTimeout(500);
  noErrors('start');
  assert.ok(await visible('#homeNew'), 'home screen');
  await page.click('#homeResume'); await page.waitForTimeout(2500);
  noErrors('opening the sample');
  assert.ok(await page.evaluate(() => window.mdoksi.pages >= 1));
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('[data-icon]')].filter(b => !b.querySelector('svg')).length), 0, 'every button has its icon');
});

test('every ribbon command and popup works', async () => {
  const cmds = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ribbon [data-cmd]')].map(b => b.dataset.cmd))]);
  for (const c of cmds) {
    if (c === 'image') continue;                       // opens the system's file dialog
    await page.mouse.click(700, 420);
    await page.evaluate(c => document.querySelector(`[data-cmd="${c}"]`).click(), c); await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    noErrors('command ' + c);
  }
  assert.ok(await until(() => document.querySelector('#mathDlg').hidden), 'the formula editor closed with Esc');
  const pops = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ribbon [data-pop], .bar1 [data-pop]')].map(b => b.dataset.pop))]);
  for (const id of pops) {
    await page.evaluate(() => { window.mdoksi.editor.view.dom.focus({ preventScroll: true }); });
    await page.waitForTimeout(40);
    await page.evaluate(id => document.querySelector(`[data-pop="${id}"]`).click(), id);
    assert.ok(await shown('#' + id), 'popup ' + id);
    await page.keyboard.press('Escape');
    await until(s => { const e = document.querySelector(s); return !e || e.hidden; }, '#' + id);
    noErrors('popup ' + id);
  }
});

test('menus and the template panel', async () => {
  await click('#bFile'); await page.waitForTimeout(150);
  assert.ok(await page.evaluate(() => document.querySelectorAll('#popFile .cico svg').length >= 5), 'File menu icons');
  await page.keyboard.press('Escape'); await page.evaluate(() => document.body.click());
  // on a line of text of the document (not on a fixed place of the screen, which may be a gap between pages)
  // (a character of plain text – not a picture or a formula next to it). Scrolled there first and given time: a
  // scroll closes an open menu, and its event comes a moment later
  await page.evaluate(() => { const p = [...window.mdoksi.editor.view.dom.querySelectorAll('p')].find(x => !x.querySelector('.imgw') && x.textContent.trim().length > 20); p.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(400);
  const at = await page.evaluate(() => {
    const D = window.mdoksi.editor.view.dom, rg = document.createRange();
    for (const p of D.querySelectorAll('p')) {
      if (p.querySelector('.imgw') || p.textContent.trim().length <= 20) continue;
      const tw = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t; t = tw.nextNode()) for (let i = 0; i < t.data.length; i++) {
        if (!/\p{L}/u.test(t.data[i])) continue;
        rg.setStart(t, i); rg.setEnd(t, i + 1); const r = rg.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (r.width && document.elementFromPoint(x, y)?.closest('p') === p && !document.elementFromPoint(x, y).closest('.spell-err,.math,.imgw')) return { x, y };
      }
    }
    return null;
  });
  await page.mouse.click(at.x, at.y, { button: 'right' });
  assert.ok(await shown('#ctxMenu'), 'right-click menu');
  assert.ok(await page.evaluate(() => document.querySelectorAll('#ctxMenu .cico svg').length > 3), 'right-click menu icons');
  await page.keyboard.press('Escape'); await page.evaluate(() => document.body.click());
  assert.ok(await page.evaluate(() => !!document.querySelector('[data-style="cap"]')), 'caption style card');
  noErrors('menus');
});

test('non-breaking space, link, find in the header', async () => {
  await page.evaluate(() => { const ed = window.mdoksi.editor; ed.commands.setTextSelection(3); ed.view.focus(); });
  await page.keyboard.press('Control+Shift+Space');
  assert.ok(await page.evaluate(() => window.mdoksi.editor.state.doc.textContent.includes('\u00a0')), 'non-breaking space');
  await page.evaluate(() => { const ed = window.mdoksi.editor; ed.commands.setTextSelection({ from: 3, to: 8 }); });
  await page.keyboard.press('Control+k');
  assert.ok(await shown('#popLink'), '#popLink opened');
  await page.fill('#linkIn', 'example.com'); await page.press('#linkIn', 'Enter');
  assert.equal(await page.evaluate(() => window.mdoksi.editor.view.dom.querySelector('a[href]')?.getAttribute('href')), 'https://example.com');
  // a word in the header
  await page.evaluate(() => window.mdoksi.editHF('header', 'odd'));
  assert.ok(await until(() => !!(document.activeElement && document.activeElement.closest('.hf'))), 'the header has the focus');
  await page.keyboard.type(' Fejlecproba');
  assert.ok(await until(() => document.querySelector('.hf.editing')?.textContent.includes('Fejlecproba')), 'typed into header');
  await page.evaluate(() => window.mdoksi.closeHF());
  assert.ok(await until(() => !document.querySelector('.hf.editing')), 'header closed');
  await page.evaluate(() => document.querySelector('[data-pop="popFind"]').click());
  assert.ok(await shown('#popFind'), '#popFind opened');
  await page.fill('#findIn', 'Fejlecproba');
  assert.ok(await until(() => /1 találat \(ebből 1/.test(document.querySelector('#findInfo').textContent)), 'header match found');
  assert.match(await page.textContent('#findInfo'), /1 találat \(ebből 1/);
  await page.press('#findIn', 'Enter');
  assert.ok(await until(() => /élőfejben/.test(document.querySelector('#findInfo').textContent)), 'jumped to header match');
  assert.match(await page.textContent('#findInfo'), /élőfejben/);
  noErrors('features');
});

test('alignment menu, "more" menu, table of contents, panel switch', async () => {
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const ed = window.mdoksi.editor; ed.commands.setTextSelection(3); ed.view.focus(); });
  await click('#bAlign'); await page.waitForTimeout(150);
  await click('#popAlign [data-align="center"]'); await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => document.querySelector('#bAlign').dataset.al), 'center', 'the button shows the alignment in effect');
  assert.ok(await page.evaluate(() => document.querySelector('#bAlign').classList.contains('on')), 'highlighted when not left-aligned');
  await click('[data-pop="popMore"]'); await page.waitForTimeout(150);
  assert.ok(await page.evaluate(() => document.querySelectorAll('#popMore .cico svg').length >= 3), 'more menu with icons');
  await click('#popMore [data-more="toc"]'); await page.waitForTimeout(150);
  assert.ok(await visible('#popToc'));
  await page.evaluate(() => window.mdoksi.editor.commands.setTextSelection(1));
  await click('#tocAdd'); await page.waitForTimeout(1500);
  const toc = () => page.evaluate(() => { const out = []; window.mdoksi.editor.state.doc.forEach(n => { if (n.attrs && n.attrs.toc) out.push(n.attrs.indentLeft); }); return out; });
  const lines = await toc();
  assert.ok(lines.length >= 2, 'table of contents inserted'); assert.ok(lines.every(v => !v), 'no indent by default');
  await click('[data-pop="popMore"]'); await click('#popMore [data-more="toc"]'); await page.waitForTimeout(150);
  await page.check('#tocIndent'); await page.waitForTimeout(300);
  assert.ok((await toc()).some(v => v > 0), 'indent by level applied');
  await page.keyboard.press('Escape');
  await click('#navToggle'); await page.waitForTimeout(200);
  assert.equal(await page.textContent('#navLabel'), 'Címsorok'); assert.ok(await visible('#hlist'));
  await click('#navToggle'); await page.waitForTimeout(200);
  assert.equal(await page.textContent('#navLabel'), 'Oldalak');
  noErrors('menus and table of contents');
});

test('two pages side by side at a small zoom; a click goes back to editing there', async () => {
  await page.evaluate(() => { const ed = window.mdoksi.editor; const j = ed.getJSON(); ed.commands.setContent({ type: 'doc', content: [...j.content, ...j.content, ...j.content] }); });
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.mdoksi.setZoomAt(40));
  assert.ok(await until(() => document.querySelector('#ws').classList.contains('spreadmode') && document.querySelectorAll('#spread .spage[data-i]').length === window.mdoksi.pages), 'two-page view');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#spread .spage[data-i]').length), await page.evaluate(() => window.mdoksi.pages));
  const box = await (await page.$('#spread .spage[data-i="1"]')).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
  assert.ok(await until(() => !document.querySelector('#ws').classList.contains('spreadmode')), 'one page in a row again');
  noErrors('two-page view');
});

test('text never runs into a freely placed picture (with and without captions)', async () => {
  const setA = a => page.evaluate(a => { const ed = window.mdoksi.editor; let at = null; ed.state.doc.descendants((n, pos) => { if (at == null && n.type.name === 'image') at = { pos, n }; }); ed.view.dispatch(ed.state.tr.setNodeMarkup(at.pos, undefined, { ...at.n.attrs, ...a })); }, a);
  const overlaps = () => page.evaluate(() => {
    const D = window.mdoksi.editor.view.dom, img = D.querySelector('.imgw.pinned'), r = img.getBoundingClientRect(), k = D.getBoundingClientRect().width / D.offsetWidth;
    const ct = img.querySelector('.icap.top:not([hidden])'), cb = img.querySelector('.icap.bot:not([hidden])');
    const box = { l: r.left, r: r.right, t: ct ? ct.getBoundingClientRect().top : r.top, b: cb ? cb.getBoundingClientRect().bottom : r.bottom };
    const tw = document.createTreeWalker(D, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement.closest('.imgw,.pin-sp,.lm') ? 2 : 1 }), rg = document.createRange(), out = [];
    for (let t = tw.nextNode(); t; t = tw.nextNode()) {
      const lh = parseFloat(getComputedStyle(t.parentElement.closest('p,h1,h2,h3') || t.parentElement).lineHeight) * k;
      for (let i = 0; i < t.data.length; i++) {
        if (!t.data[i].trim()) continue;
        rg.setStart(t, i); rg.setEnd(t, i + 1); const q = rg.getBoundingClientRect(); if (!q.width) continue;
        const m = (q.top + q.bottom) / 2, h = Math.min(q.height, lh || q.height) / 2;
        if (Math.min(q.right, box.r) - Math.max(q.left, box.l) > 0.5 && Math.min(m + h, box.b) - Math.max(m - h, box.t) > 0.5) { out.push(t.data.slice(i, i + 12)); break; }
      }
    }
    return out;
  });
  await page.evaluate(() => window.mdoksi.setZoomAt(100)); await page.waitForTimeout(800);
  for (const a of [{ px: 0, py: -24 }, { px: 470, py: 12, capTop: 'Felső felirat', capBot: 'Forrás' }, { px: 470, py: 16 }, { px: 0, py: 30, capTop: '', capBot: 'Forrás: saját ábra' }]) {
    await setA(a); await page.waitForTimeout(1800);
    assert.deepEqual(await overlaps(), [], JSON.stringify(a));
  }
  noErrors('text wrap');
});

test('second ribbon row: the top of the first page can still be scrolled into view; the panel header stays put', async () => {
  await page.evaluate(() => window.mdoksi.setZoomAt(100)); await page.waitForTimeout(500);
  await page.evaluate(() => { document.querySelector('#ws').scrollTop = 0; });
  const y0 = await page.evaluate(() => document.querySelector('#outer').getBoundingClientRect().top);
  await page.evaluate(() => { const ed = window.mdoksi.editor; let at = null; ed.state.doc.descendants((n, pos) => { if (at == null && n.type.name === 'image') at = pos; }); ed.commands.setNodeSelection(at); ed.view.focus(); });
  await page.waitForTimeout(400);
  assert.ok(await visible('#imgBar'), 'picture row shown');
  assert.ok(Math.abs(await page.evaluate(() => document.querySelector('#outer').getBoundingClientRect().top) - y0) < 2, 'the pages did not move when the row appeared');
  await page.evaluate(() => { document.querySelector('#ws').scrollTop = 0; }); await page.waitForTimeout(100);
  assert.ok(await page.evaluate(() => document.querySelector('#outer').getBoundingClientRect().top >= document.querySelector('#imgBar').getBoundingClientRect().bottom), 'the top of the first page is below the row');
  // the left panel's header does not move while the panel is resized
  const tops = [];
  for (const w of [260, 200, 150, 120, 176]) { await page.evaluate(w => { document.querySelector('.main').style.setProperty('--lw', w + 'px'); }, w); await page.waitForTimeout(80); tops.push(await page.evaluate(() => Math.round(document.querySelector('#navToggle').getBoundingClientRect().top))); }
  assert.equal(new Set(tops).size, 1, 'header button top: ' + tops.join(','));
  noErrors('second row');
});

test('narrow window: every top-bar button stays on screen', async () => {
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 600, height: 760 }); await page.waitForTimeout(400);
  const off = await page.evaluate(() => [...document.querySelectorAll('.bar1 button')].filter(x => x.offsetParent).filter(x => { const r = x.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).length);
  assert.equal(off, 0);
  noErrors('narrow window');
});

test('fresh first launch stays clean (!dirty), Home has #homeDocx, File has #fOpen and no #fHome, #homeNew opens without confirm', async () => {
  const { ctx, dir } = await launchCtx();
  const p = ctx.pages()[0] || await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + String(e.stack || e)));
  p.on('console', m => { if (m.type() === 'error') errs.push('console.error: ' + m.text()); });
  p.on('response', r => { if (r.url().startsWith(url) && r.status() >= 400) errs.push(`http ${r.status()}: ${r.url()}`); });
  try {
    await p.goto(url, { waitUntil: 'load' });
    await p.waitForFunction(() => !!window.mdoksi && !document.querySelector('#home').hidden, null, { timeout: 6000 });
    await p.waitForTimeout(1000);
    assert.ok(await p.isVisible('#homeDocx'), 'Home screen shows Word (.docx) import button');
    assert.notEqual(await p.textContent('#status'), 'Nem mentett', 'fresh sample doc must not be marked dirty');
    await p.click('#homeNew');
    await p.waitForTimeout(400);
    assert.ok(await p.evaluate(() => document.querySelector('#cfm').hidden), 'no unsaved-changes confirmation on untouched first launch');
    assert.ok(await p.evaluate(() => document.querySelector('#home').hidden), 'Home screen closed after #homeNew');
    await p.click('#bFile');
    await p.waitForTimeout(150);
    assert.equal(await p.locator('#fHome').count(), 0, 'File menu does not have Kezdőképernyő (#fHome)');
    assert.ok(await p.isVisible('#fOpen'), 'File menu has Megnyitás (#fOpen)');
    assert.deepEqual(errs, [], 'fresh launch console/network/page errors');
  } finally {
    await closeCtx(ctx, dir);
  }
});

test('manual PageBreak survives subsequent typing', async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    const ed = window.mdoksi.editor;
    ed.commands.setContent('<p>Első oldal szöveg</p>');
    ed.commands.focus('end');
  });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.mdoksi.pages), 1, 'starts on 1 page');
  await click('[data-cmd="pageBreak"]');
  assert.ok(await until(() => window.mdoksi.pages === 2), 'page break creates page 2');
  await page.keyboard.type('Második oldal szövege');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.mdoksi.pages), 2, 'typing after pageBreak keeps 2 pages');
  assert.ok(await page.evaluate(() => window.mdoksi.editor.view.dom.querySelectorAll('.pg-sp, .pg-spb').length >= 1), 'page-break spacer preserved');
  noErrors('manual page break');
});

test('A5 multi-page spread mode click-to-edit exits cleanly', async () => {
  await page.evaluate(() => {
    const t = JSON.parse(JSON.stringify(window.mdoksi.tpl));
    t.page = 'A5';
    window.mdoksi.tpl = t;
    const paras = Array.from({ length: 30 }, (_, i) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: `${i + 1}. Feladat: Határozzuk meg az adott kifejezés értékét részletes indoklással!` }]
    }));
    window.mdoksi.editor.commands.setContent({ type: 'doc', content: paras });
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    if (!document.querySelector('#main').classList.contains('nopages')) document.querySelector('#pagesX').click();
    if (!document.querySelector('#main').classList.contains('noprops')) document.querySelector('#bTpl').click();
  });
  await page.waitForTimeout(500);
  if (await page.evaluate(() => !document.querySelector('#ws').classList.contains('spreadmode'))) {
    await page.evaluate(() => window.mdoksi.setZoomAt(50));
    await until(() => document.querySelector('#ws').classList.contains('spreadmode'));
  }
  const box = await (await page.$('#spread .spage[data-i="0"]')).boundingBox();
  assert.ok(box, 'spread page visible');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
  assert.ok(await until(() => !document.querySelector('#ws').classList.contains('spreadmode')), 'clicking A5 spread page exits spread mode');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => !document.querySelector('#ws').classList.contains('spreadmode')), 'stays out of spread mode');
  // restore A4 + left panel
  await page.evaluate(() => {
    const t = JSON.parse(JSON.stringify(window.mdoksi.tpl));
    t.page = 'A4';
    window.mdoksi.tpl = t;
    window.mdoksi.setZoomAt(100);
    if (document.querySelector('#main').classList.contains('nopages')) document.querySelector('#pagesOpen').click();
  });
  await page.waitForTimeout(500);
  noErrors('A5 spread mode');
});

test('MathLive Shift+Enter aligns top-level "=" on sum with subscript "="', async () => {
  await page.evaluate(() => { window.mdoksi.editor.commands.focus('end'); });
  await page.keyboard.press('Control+m');
  assert.ok(await shown('#mathDlg'), 'formula editor opened');
  const detailsOpen = await page.evaluate(() => document.querySelector('#mathDlg .md-tex').open);
  if (!detailsOpen) await page.click('#mathDlg .md-tex summary');
  await page.fill('#mdTex', '\\sum_{i=1}^{n} a_i = 10');
  await page.dispatchEvent('#mdTex', 'input');
  await page.waitForTimeout(200);
  await page.bringToFront();
  await page.evaluate(() => {
    document.querySelector('#mdTex').blur();
    document.querySelector('#mdField').focus();
  });
  await page.waitForTimeout(150);
  await page.locator('#mdField').press('Shift+Enter');
  await page.waitForTimeout(350);
  const res = await page.evaluate(() => ({
    tex: document.querySelector('#mdTex').value,
    mfVal: document.querySelector('#mdField').value,
    active: document.activeElement?.id || document.activeElement?.tagName,
    err: document.querySelector('#mdPrev .merr')?.title || null
  }));
  assert.equal(res.err, null, 'no TeX error after Shift+Enter');
  assert.ok(!res.tex.includes('i&=1'), 'subscript "=" not corrupted with &: ' + res.tex);
  assert.ok(/&=/.test(res.tex), 'top-level "=" aligned with &: ' + JSON.stringify(res));
  await page.keyboard.press('Escape');
  assert.ok(await until(() => document.querySelector('#mathDlg').hidden), 'formula editor closed');
  noErrors('MathLive Shift+Enter');
});

test('typed function names become commands in the formula editor (lg → \\lg, sin, tg…; not alpha)', async () => {
  const typeIn = async keys => {
    await page.evaluate(() => { window.mdoksi.editor.commands.focus('end'); });
    await page.keyboard.press('Control+m');
    assert.ok(await shown('#mathDlg'), 'formula editor opened');
    await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = ''; mf.focus(); });
    await page.locator('#mdField').pressSequentially(keys, { delay: 20 });
    await page.waitForTimeout(250);
    const v = await page.evaluate(() => document.querySelector('#mdField').value);
    await page.keyboard.press('Escape');
    assert.ok(await until(() => document.querySelector('#mathDlg').hidden), 'formula editor closed');
    return v.replace(/\s+/g, '');
  };
  assert.match(await typeIn('lgx'), /^\\lgx$/, 'lg');
  assert.match(await typeIn('lnx'), /^\\lnx$/, 'ln');
  assert.match(await typeIn('sinx+cosx'), /^\\sinx\+\\cosx$/, 'sin, cos');
  assert.match(await typeIn('tgx'), /^\\tgx$/, 'tg (Hungarian)');
  assert.match(await typeIn('ctgx'), /^\\ctgx$/, 'ctg (Hungarian)');
  assert.match(await typeIn('logx'), /^\\log_\{x\}$/, 'log gets a base slot (not lg + o)');
  assert.match(await typeIn('alpha'), /^alpha$/, 'alpha stays as typed (Greek letters: the palette)');
  assert.match(await typeIn('ab'), /^ab$/, 'plain letters stay letters');
  noErrors('typed function names');
});

test('Find Previous (Shift+Enter) and opt-in TeX Find/Replace (#frMath)', async () => {
  await page.evaluate(() => {
    window.mdoksi.editor.commands.setContent({
      type: 'doc',
      content: [{
        type: 'paragraph',
        content: [
          { type: 'text', text: 'alfa x béta x gamma ' },
          { type: 'math', attrs: { tex: 'x^2 + x', display: false, wrap: true } }
        ]
      }]
    });
    window.mdoksi.editor.commands.setTextSelection(1);
    window.mdoksi.editor.view.focus();
  });
  await page.waitForTimeout(400);
  await click('[data-pop="popFind"]');
  assert.ok(await shown('#popFind'), 'find popup shown');
  await page.fill('#findIn', 'x');
  await page.dispatchEvent('#findIn', 'input');
  await page.waitForTimeout(200);
  await page.press('#findIn', 'Enter'); await page.waitForTimeout(150);
  const firstHit = await page.textContent('#findInfo');
  await page.press('#findIn', 'Enter'); await page.waitForTimeout(150);
  const secondHit = await page.textContent('#findInfo');
  assert.match(firstHit, /^1\. \//, 'first hit');
  assert.match(secondHit, /^2\. \//, 'second hit');
  await page.press('#findIn', 'Shift+Enter'); await page.waitForTimeout(150);
  assert.match(await page.textContent('#findInfo'), /^1\. \//, 'Shift+Enter stepped back to first hit');
  await page.check('#frMath');
  await page.fill('#replIn', 't');
  await click('#findAll');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => {
    let tex = '';
    window.mdoksi.editor.state.doc.descendants(n => { if (n.type.name === 'math') tex = n.attrs.tex; });
    return { text: window.mdoksi.editor.state.doc.textContent, tex };
  });
  assert.equal(after.tex, 't^2 + t', 'opt-in #frMath replaced inside math TeX');
  assert.ok(!after.text.includes('x'), 'body text replaced too');
  await page.uncheck('#frMath');
  await page.keyboard.press('Escape');
  noErrors('find prev and frMath');
});

test('personal spellcheck dictionary (#dictBox) and typo navigation (#popSpellTools)', async () => {
  await page.evaluate(() => {
    window.mdoksi.editor.commands.setContent('<p>Helyesírás teszt: kutyakkk és macskakkk.</p>');
    window.mdoksi.editor.commands.focus('end');
  });
  if (await page.evaluate(() => !document.querySelector('[data-cmd="spell"]').classList.contains('on'))) {
    await click('[data-cmd="spell"]');
  }
  assert.ok(await until(() => window.mdoksi.editor.view.dom.querySelectorAll('.spell-err').length >= 2, null, 8000), 'spellcheck flagged both typos');
  await click('[data-pop="popSpellTools"]');
  assert.ok(await shown('#popSpellTools'), 'spell tools popup opened');
  await click('#spellNext'); await page.waitForTimeout(150);
  await click('#spellPrev'); await page.waitForTimeout(150);
  await click('#spellDictOpen');
  assert.ok(await shown('#dictBox'), 'personal dictionary dialog opened');
  await page.fill('#dictIn', 'kutyakkk');
  await click('#dictAdd');
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() => document.querySelector('#dictList').textContent.includes('kutyakkk')), 'word added to #dictList');
  assert.ok(await until(() => ![...window.mdoksi.editor.view.dom.querySelectorAll('.spell-err')].some(e => e.textContent === 'kutyakkk')), 'kutyakkk no longer flagged as typo');
  // remove it back to keep state tidy
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('#dictList button')].find(x => x.closest('div,li')?.textContent.includes('kutyakkk'));
    if (b) b.click();
  });
  await click('#dictDone');
  assert.ok(await until(() => document.querySelector('#dictBox').hidden), 'dictionary dialog closed');
  noErrors('spellcheck dict and nav');
});

test('comments: edit comment, delete single reply, orphan badge and cleanup', async () => {
  await page.evaluate(() => {
    window.mdoksi.editor.commands.setContent('<p>Első mondat megjegyzéssel. Második mondat.</p>');
    window.mdoksi.editor.commands.setTextSelection({ from: 1, to: 12 });
    window.mdoksi.editor.view.focus();
  });
  await click('#bCmt');
  await page.waitForTimeout(250);
  await page.fill('#cmtAuthor', 'Tanár');
  await page.fill('#cmtText', 'Eredeti megjegyzés');
  await click('#cmtAdd');
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.querySelectorAll('#cmtList .cmtcard').length === 1), 'comment card created');
  // edit comment
  await click('#cmtList .cmtcard [data-cact="edit"]');
  await page.waitForTimeout(150);
  await page.fill('#cmtList .cmtcard .cedit', 'Módosított megjegyzés');
  await click('#cmtList .cmtcard [data-cact="edit-save"]');
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => document.querySelector('#cmtList .cmtcard').textContent.includes('Módosított megjegyzés')), 'comment edited');
  // add 2 replies, delete 1st reply, verify 2nd remains
  await page.fill('#cmtList .cmtcard .cin', 'Első válasz');
  await click('#cmtList .cmtcard [data-cact="reply"]');
  await page.waitForTimeout(150);
  await page.fill('#cmtList .cmtcard .cin', 'Második válasz');
  await click('#cmtList .cmtcard [data-cact="reply"]');
  await page.waitForTimeout(150);
  await click('#cmtList .cmtcard [data-cact="del-reply"][data-ri="0"]');
  await page.waitForTimeout(150);
  await page.click('#cfm .btn.danger:not([hidden])');
  await page.waitForTimeout(200);
  const repliesTxt = await page.textContent('#cmtList .cmtcard');
  assert.ok(!repliesTxt.includes('Első válasz') && repliesTxt.includes('Második válasz'), 'single reply deleted while keeping second');
  // delete anchored text -> orphan badge + cleanup
  await page.evaluate(() => { window.mdoksi.editor.commands.setContent('<p>Csak az új szöveg.</p>'); });
  await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => !!document.querySelector('#cmtList .cmtcard.orphan')), 'orphan comment badge shown');
  await click('#cmtList [data-cact="clean-orphans"]');
  await page.waitForTimeout(150);
  await page.click('#cfm .btn.danger:not([hidden])');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#cmtList .cmtcard').length), 0, 'orphan comment cleaned up');
  await click('#bCmt');
  noErrors('comments edit/reply/orphan');
});

test('template panel: collapsible red #presetBox, #tplToFile reads "Sablon létrehozása", and Feladatsor preset applies cleanly', async () => {
  await page.evaluate(() => {
    if (document.querySelector('#main').classList.contains('noprops')) document.querySelector('#bTpl').click();
  });
  await page.waitForTimeout(200);
  // Collapse & expand #presetBox and verify red border stays intact both ways
  await click('#presetBox [data-sec-toggle="presets"]');
  await page.waitForTimeout(100);
  const collapsed = await page.evaluate(() => {
    const box = document.querySelector('#presetBox');
    const body = document.querySelector('#presetBody');
    const cs = getComputedStyle(box);
    return { closed: box.classList.contains('closed'), bodyHidden: getComputedStyle(body).display === 'none', bw: parseFloat(cs.borderTopWidth), bc: cs.borderTopColor };
  });
  assert.equal(collapsed.closed, true, '#presetBox collapses');
  assert.equal(collapsed.bodyHidden, true, '#presetBody hidden when collapsed');
  assert.ok(collapsed.bw >= 2, 'red border preserved when collapsed');
  await click('#presetBox [data-sec-toggle="presets"]');
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => document.querySelector('#presetBox').classList.contains('closed')), false, '#presetBox expands back');
  assert.equal((await page.textContent('#tplToFile')).trim(), 'Sablon létrehozása');
  await click('#presetBox [data-preset="feladatsor"]');
  assert.ok(await shown('#cfm'), 'preset confirmation dialog shown');
  await page.click('#cfm .btn.danger:not([hidden])');
  assert.ok(await until(() => window.mdoksi.tpl.preset === 'feladatsor'), 'Feladatsor preset applied');
  assert.equal((await page.textContent('#tplName')).trim(), 'Feladatsor');
  await page.waitForTimeout(400);
  noErrors('Feladatsor preset');
});

test('desktop-only Hungarian message on browser Save and Home live draft refresh', async () => {
  await page.evaluate(() => {
    window.mdoksi.editor.commands.setContent('<p>Mentés teszt tartalom</p>');
    window.mdoksi.editor.commands.focus('end');
  });
  await page.keyboard.type('!');
  await page.waitForTimeout(200);
  await click('#bSave');
  assert.ok(await shown('#cfm'), 'browser Save shows desktop-only dialog');
  const msg = await page.textContent('#cfmMsg');
  assert.ok(/asztali|alkalmazás|mentés/i.test(msg), 'Hungarian desktop-only message: ' + msg);
  assert.ok(!/Cannot read properties|invoke/i.test(msg), 'no raw JS error in message: ' + msg);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.evaluate(() => window.mdoksi.showHome(true));
  assert.ok(await shown('#home'), 'Home screen reopened');
  assert.ok(await visible('#homeDocx'), '#homeDocx visible on Home');
  assert.ok(await visible('#homeResume'), '#homeResume visible after returning to Home');
  noErrors('desktop-only save and home');
});

test('v1.4.2 fixes: space caret stability, red picture anchor, and paragraph hanging indent + Lektor mode', async () => {
  // Start a clean document from Home (confirm discard if previous test left unsaved edits)
  await page.click('#homeNew');
  if (await until(() => !document.querySelector('#cfm').hidden, null, 600)) {
    await page.click('#cfm .btn.danger:not([hidden])');
  }
  assert.ok(await until(() => document.querySelector('#home').hidden), 'Home closed for clean document');
  await page.waitForTimeout(300);
  // Enable Lektor mode
  await page.evaluate(() => {
    const b = document.querySelector('[data-cmd="marks"]');
    if (b && !b.classList.contains('on')) b.click();
  });
  await page.waitForTimeout(250);

  // 1. Space caret & Lektor space dot vertical stability
  await page.evaluate(() => { window.mdoksi.editor.commands.setContent('<p></p>'); window.mdoksi.editor.commands.focus('end'); });
  await page.keyboard.type('aa a');
  await page.waitForTimeout(200);
  const beforeSp = await page.evaluate(() => {
    const v = window.mdoksi.editor.view;
    const c = v.coordsAtPos(v.state.selection.from);
    return { top: c.top, bottom: c.bottom, h: c.bottom - c.top };
  });
  await page.keyboard.type('   ');
  await page.waitForTimeout(250);
  const afterSp = await page.evaluate(() => {
    const v = window.mdoksi.editor.view;
    const c = v.coordsAtPos(v.state.selection.from);
    const mspCount = v.dom.querySelectorAll('.msp-rel,.msp-bin,.msp-op').length;
    const dotTops = [...document.querySelectorAll('#marksLayer .mk-sp')].map(el => parseFloat(el.style.top));
    return { top: c.top, bottom: c.bottom, h: c.bottom - c.top, mspCount, dotTops };
  });
  assert.equal(afterSp.mspCount, 0, 'trailing spaces in prose must not be wrapped in .msp-*');
  assert.ok(Math.abs(afterSp.top - beforeSp.top) < 1, `caret top must not shift on Space (${beforeSp.top} vs ${afterSp.top})`);
  assert.ok(Math.abs(afterSp.h - beforeSp.h) < 1, `caret height must not shrink on Space (${beforeSp.h} vs ${afterSp.h})`);
  assert.equal(afterSp.dotTops.length, 4, 'all 4 spaces have Lektor dots');
  assert.ok(Math.max(...afterSp.dotTops) - Math.min(...afterSp.dotTops) < 0.5, `all Lektor space dots must share vertical alignment: ${afterSp.dotTops}`);

  // Also verify real math-adjacent trailing space ("x = ") keeps caret height & dot alignment
  await page.evaluate(() => { window.mdoksi.editor.commands.setContent('<p></p>'); window.mdoksi.editor.commands.focus('end'); });
  await page.keyboard.type('x = ');
  await page.waitForTimeout(250);
  const mathSp = await page.evaluate(() => {
    const dotTops = [...document.querySelectorAll('#marksLayer .mk-sp')].map(el => parseFloat(el.style.top));
    const v = window.mdoksi.editor.view;
    const c1 = v.coordsAtPos(2); // after 'x'
    const c2 = v.coordsAtPos(v.state.selection.from); // after 'x = '
    return { dotTops, h1: c1.bottom - c1.top, h2: c2.bottom - c2.top, top1: c1.top, top2: c2.top };
  });
  assert.ok(Math.abs(mathSp.top2 - mathSp.top1) < 1.5, `math space caret top aligned (${mathSp.top1} vs ${mathSp.top2})`);
  assert.ok(Math.abs(mathSp.h2 - mathSp.h1) < 1.5, `math space caret height aligned (${mathSp.h1} vs ${mathSp.h2})`);

  // 2. Picture anchor icon is red, vertically aligned to first line, and NOT shifted by Lektor marks
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await page.evaluate(src => {
    window.mdoksi.editor.commands.setContent({
      type: 'doc',
      content: [{
        type: 'paragraph',
        attrs: { spaceBefore: 18, indentLeft: 0.8 },
        content: [
          { type: 'image', attrs: { src, width: 100, wrap: 'wl', pin: true, rel: true, pg: 0, px: 470, py: 0 } },
          { type: 'text', text: 'Horgonyzott kép bekezdés jobb oldali képpel és térközzel előtte.' }
        ]
      }]
    });
    window.mdoksi.editor.commands.focus('end');
  }, PNG);
  await page.waitForTimeout(500);
  const anchorWithMarks = await page.evaluate(() => {
    const a = document.querySelector('#picAnchors .pic-anchor');
    const devs = document.querySelector('#marksLayer .mk-devs');
    const p = window.mdoksi.editor.view.dom.querySelector('p');
    const rg = document.createRange();
    for (let ch = p.firstChild; ch; ch = ch.nextSibling) {
      if (ch.nodeType === 3) { rg.selectNode(ch); break; }
    }
    const fl = rg.getClientRects()[0];
    const ar = a ? a.getBoundingClientRect() : null;
    const dr = devs ? devs.getBoundingClientRect() : null;
    const pr = p.getBoundingClientRect();
    return {
      color: a ? getComputedStyle(a).color : null,
      anchorX: a ? parseFloat(a.style.left) : null,
      anchorMidY: ar ? ar.top + ar.height / 2 : null,
      devsMidY: dr ? dr.top + dr.height / 2 : null,
      devsLeft: dr ? dr.left : null,
      paraRight: pr.right,
      firstLineMidY: fl ? fl.top + fl.height / 2 : null
    };
  });
  assert.equal(anchorWithMarks.color, 'rgb(218, 41, 28)', 'picture anchor icon must be Matekos red');
  assert.ok(Math.abs(anchorWithMarks.anchorMidY - anchorWithMarks.firstLineMidY) < 3, `picture anchor vertically centered on first line (${anchorWithMarks.anchorMidY} vs ${anchorWithMarks.firstLineMidY})`);
  assert.ok(Math.abs(anchorWithMarks.devsMidY - anchorWithMarks.firstLineMidY) < 3, `right-side Lektor label vertically centered on first line (${anchorWithMarks.devsMidY} vs ${anchorWithMarks.firstLineMidY})`);
  assert.ok(anchorWithMarks.devsLeft < anchorWithMarks.paraRight, `right-side Lektor label pushed inward beside right-wrapped image (${anchorWithMarks.devsLeft} < ${anchorWithMarks.paraRight})`);
  // Toggle Lektor mode OFF and verify picture anchor X does NOT move
  await page.evaluate(() => document.querySelector('[data-cmd="marks"]').click());
  await page.waitForTimeout(200);
  const anchorWithoutMarksX = await page.evaluate(() => {
    const a = document.querySelector('#picAnchors .pic-anchor');
    return a ? parseFloat(a.style.left) : null;
  });
  assert.equal(anchorWithMarks.anchorX, anchorWithoutMarksX, 'picture anchor X must NOT shift when Lektor marks are active');
  // Re-enable Lektor mode for remaining checks
  await page.evaluate(() => document.querySelector('[data-cmd="marks"]').click());
  await page.waitForTimeout(250);

  // 3. Paragraph hanging indent without automatic leftIndent + Lektor mode indicators
  await page.evaluate(() => {
    window.mdoksi.editor.commands.setContent('<p>Rövid egysoros bekezdés.</p>');
    window.mdoksi.editor.commands.focus('end');
  });
  await page.waitForTimeout(200);
  // Open paragraph popup and set hanging indent to 1.5 cm
  await page.evaluate(() => document.querySelector('[data-pop="popPara"]').click());
  assert.ok(await shown('#popPara'), '#popPara opened');
  await page.selectOption('#pfFirstKind', 'hang');
  await page.fill('#pfFirstVal', '1.5');
  await page.locator('#pfFirstVal').dispatchEvent('change');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  const oneLineHang = await page.evaluate(() => {
    const n = window.mdoksi.editor.getJSON().content[0];
    const p = window.mdoksi.editor.view.dom.querySelector('p');
    const cs = getComputedStyle(p);
    const inds = [...document.querySelectorAll('#marksLayer .mk-ind')].map(el => ({
      noline: el.classList.contains('noline'),
      w: parseFloat(el.style.width),
      label: el.querySelector('i')?.textContent || ''
    }));
    return { attrs: n.attrs, ml: parseFloat(cs.marginLeft), pl: parseFloat(cs.paddingLeft), ti: parseFloat(cs.textIndent), inds };
  });
  assert.equal(oneLineHang.attrs.indentLeft, null, 'hanging indent must NOT add leftIndent');
  assert.equal(oneLineHang.attrs.firstLine, -1.5);
  assert.ok(oneLineHang.ml < 0.5, 'margin-left stays 0');
  assert.ok(oneLineHang.pl > 50 && Math.abs(oneLineHang.pl + oneLineHang.ti) < 1, 'line 1 starts at left margin, lines 2+ indented by 1.5cm');
  assert.equal(oneLineHang.inds.length, 1);
  assert.equal(oneLineHang.inds[0].noline, true, '1-line hanging paragraph shows label only (no dashed line)');
  assert.match(oneLineHang.inds[0].label, /^függő 1,5/);

  // Make it multiline and verify line 1 starts at left margin, line 2 starts inward, and Lektor dashed line is on line 2 ONLY
  await page.evaluate(() => {
    const longTxt = 'Ez egy hosszú többsoros bekezdés amely biztosan legalább két vagy három sorba törik a dokumentum oldalán hogy ellenőrizhessük a függő behúzást és a lektor mód jelöléseit minden soron.';
    window.mdoksi.editor.commands.setContent({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { firstLine: -1.5 }, content: [{ type: 'text', text: longTxt }] }]
    });
  });
  await page.waitForTimeout(350);
  const multiHang = await page.evaluate(() => {
    const ed = window.mdoksi.editor.view.dom;
    const p = ed.querySelector('p');
    const rg = document.createRange();
    rg.selectNodeContents(p);
    const lines = [];
    for (const r of rg.getClientRects()) {
      if (r.width < 1) continue;
      if (!lines.length || r.top > lines[lines.length - 1].bottom - 1) lines.push(r);
    }
    const edL = ed.getBoundingClientRect().left;
    const inds = [...document.querySelectorAll('#marksLayer .mk-ind')].map(el => ({
      noline: el.classList.contains('noline'),
      top: parseFloat(el.style.top),
      w: parseFloat(el.style.width),
      label: el.querySelector('i')?.textContent || ''
    }));
    const sr = document.querySelector('#stack').getBoundingClientRect();
    const sc = sr.width / document.querySelector('#stack').offsetWidth || 1;
    const lineMids = lines.map(r => (r.top + r.height / 2 - sr.top) / sc);
    return { lineCount: lines.length, l1Offset: lines[0].left - edL, l2Offset: lines[1].left - edL, inds, lineMids };
  });
  assert.ok(multiHang.lineCount >= 2, 'paragraph wraps to multiple lines');
  assert.ok(Math.abs(multiHang.l1Offset) < 2, `line 1 starts at left margin (offset=${multiHang.l1Offset})`);
  assert.ok(multiHang.l2Offset > 30, `line 2 starts indented (offset=${multiHang.l2Offset})`);
  assert.equal(multiHang.inds.length, 1, 'hanging indicator shown on line 2 ONLY');
  assert.equal(multiHang.inds[0].noline, false, 'multiline hanging shows dashed line');
  assert.ok(Math.abs(multiHang.inds[0].top - multiHang.lineMids[1]) < 3, 'hanging indicator vertically aligned with line 2');

  // Add leftIndent = 1 cm as well -> left indent on line 1, hanging on line 2
  await page.evaluate(() => {
    window.mdoksi.editor.commands.setParaAttrs({ indentLeft: 1 });
  });
  await page.waitForTimeout(350);
  const bothInd = await page.evaluate(() => {
    const ed = window.mdoksi.editor.view.dom;
    const p = ed.querySelector('p');
    const rg = document.createRange();
    rg.selectNodeContents(p);
    const lines = [];
    for (const r of rg.getClientRects()) {
      if (r.width < 1) continue;
      if (!lines.length || r.top > lines[lines.length - 1].bottom - 1) lines.push(r);
    }
    const sr = document.querySelector('#stack').getBoundingClientRect();
    const sc = sr.width / document.querySelector('#stack').offsetWidth || 1;
    const lineMids = lines.map(r => (r.top + r.height / 2 - sr.top) / sc);
    const inds = [...document.querySelectorAll('#marksLayer .mk-ind')].map(el => ({
      top: parseFloat(el.style.top),
      w: parseFloat(el.style.width),
      label: el.querySelector('i')?.textContent || ''
    }));
    return { lineMids, inds };
  });
  assert.equal(bothInd.inds.length, 2, 'both left indent and hanging indent shown');
  const lInd = bothInd.inds.find(x => x.label.startsWith('behúzás'));
  const hInd = bothInd.inds.find(x => x.label.startsWith('függő'));
  assert.ok(lInd && hInd);
  assert.ok(Math.abs(lInd.top - bothInd.lineMids[0]) < 3, 'left indent indicator is on line 1');
  assert.ok(Math.abs(hInd.top - bothInd.lineMids[1]) < 3, 'hanging indent indicator is on line 2');

  // Turn off Lektor mode so state stays tidy
  await page.evaluate(() => {
    const b = document.querySelector('[data-cmd="marks"]');
    if (b && b.classList.contains('on')) b.click();
  });
  noErrors('v1.4.2 fixes');
});

test('formula editor: only words that stay words are converted, no π from p_i, <= and >=, units as text; the palette changes; MathLive commands draw', async () => {
  const openEd = async () => { await page.evaluate(() => { window.mdoksi.editor.commands.focus('end'); }); await page.keyboard.press('Control+m'); assert.ok(await shown('#mathDlg'), 'formula editor opened'); };

  const typeIn = async keys => {
    await openEd();
    await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = ''; mf.focus(); });
    await page.waitForTimeout(100);                                      // (the field takes the focus before the first key)
    for (const k of keys) { if (k.startsWith('#')) await page.locator('#mdField').press(k.slice(1)); else await page.locator('#mdField').pressSequentially(k, { delay: 20 }); }
    await page.waitForTimeout(200);
    const v = await page.evaluate(() => document.querySelector('#mdField').value);
    await page.keyboard.press('Escape');
    assert.ok(await until(() => document.querySelector('#mathDlg').hidden), 'formula editor closed');
    return v.replace(/\s+/g, '').replace(/\\operatorname\{\\mathrm\{(\w+)\}\}/g, '\\operatorname{$1}');   // (saved without the \mathrm: primesTeX)
  };
  const rawIn = async keys => { await openEd(); await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = ''; mf.focus(); });
    await page.locator('#mdField').pressSequentially(keys, { delay: 20 }); await page.waitForTimeout(150);
    const v = await page.evaluate(() => document.querySelector('#mdField').value); await page.keyboard.press('Escape'); await until(() => document.querySelector('#mathDlg').hidden); return v; };
  // a letter in an index is no part of a word before it (p_i is no π)
  assert.equal(await typeIn(['p_i']), 'p_{i}');
  assert.equal(await typeIn(['p^i']), 'p^{i}');
  assert.equal(await typeIn(['p', '#Control+l', 'i']), 'p_{i}', 'Ctrl+L: index');
  assert.equal(await typeIn(['p', '#Control+h', 'i']), 'p^{i}', 'Ctrl+H: exponent');
  // only words that stay words: no Greek letters, symbols or structures from typed names
  for (const w of ['pi', 'alpha', 'sqrt', 'NN', 'xx', 'oo']) assert.equal(await typeIn([w]), w, w + ' stays as typed');
  assert.equal(await typeIn(['sinx+cosx']), '\\sinx+\\cosx');
  assert.equal(await typeIn(['tgx']), '\\tgx');
  assert.equal(await typeIn(['dx']), '\\mathrm{d}x', 'no \\differentialD');
  assert.equal(await typeIn(['5cm+3dkg']), '5\\text{cm}+3\\text{dkg}', 'units are upright text, and the typing goes on in math');
  assert.equal(await typeIn(['2dm x']), '2\\text{dm}x');
  assert.equal(await typeIn(['8kg+1mm+2km+5ml']), '8\\text{kg}+1\\text{mm}+2\\text{km}+5\\text{ml}');
  assert.equal(await rawIn('5cm'), '5\\text{ cm}', 'a unit after a space');
  assert.equal(await typeIn(['lnko(a;b)+LNKO']), '\\operatorname{lnko}(a;b)+\\operatorname{LNKO}');
  assert.equal(await typeIn(['lkkt+LKKT+lnx']), '\\operatorname{lkkt}+\\operatorname{LKKT}+\\lnx', 'ln still works (lnko starts with it)');
  // symbols: <= and >= (=> stays)
  assert.equal(await typeIn(['a<=b']), 'a\\leb');
  assert.equal(await typeIn(['a>=b']), 'a\\geb');
  assert.equal(await typeIn(['a=>b']), 'a=>b');
  assert.equal(await typeIn(['a*b']), 'a\\cdotb');
  // the palette: … and ⋯ in Egyéb with the upright text button, named brackets, ° among the Greek letters
  await openEd();
  const tab = async name => { await page.evaluate(n => [...document.querySelectorAll('#mkTabs [data-c]')].find(b => b.textContent.trim() === n).click(), name); await page.waitForTimeout(100);
    return page.evaluate(() => [...document.querySelectorAll('#mkPal .mk[data-i]')].map(b => b.title)); };
  const basics = await tab('Alapok');
  assert.ok(['Kerek zárójel', 'Szögletes zárójel', 'Kapcsos zárójel'].every(t => basics.includes(t)), 'the brackets have names');
  assert.ok(!basics.includes('Pontok') && !basics.includes('Középső pontok'), 'the dots left Alapok');
  const other = await tab('Egyéb');
  assert.ok(other.includes('Pontok') && other.includes('Középső pontok') && other.some(t => /^Szöveg a képletben/.test(t)), 'Egyéb: ' + other);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#mkPal .mk[data-i]')].find(b => /^Szöveg a képletben/.test(b.title)).textContent), 'Szöveg');
  assert.ok((await tab('Görög')).includes('Fok'), 'the degree sign among the Greek letters');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#mkTabs [data-c]')].map(b => b.textContent.trim()).slice(-2)), ['Mértékegységek', 'Egyéb'], 'the units tab before Egyéb');
  assert.ok(basics.includes('Ezrelék') && basics.some(t => /^Szakaszos tizedes tört/.test(t)));
  const sets = await tab('Halmazok'), logic = await tab('Logika'), geo = await tab('Geometria');
  assert.ok(sets.includes('Nemnegatív valós számok') && sets.includes('Nemnegatív egész számok'));
  assert.ok(logic.includes('Nem következik') && logic.includes('Bizonyítás vége') && logic.includes('Tehát'));
  assert.ok(geo.includes('Nem párhuzamos') && geo.includes('Szög') && !geo.includes('Irányított szög'));
  // a unit button: upright text after a space, and the typing goes on in math
  await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = '2'; mf.focus(); mf.executeCommand('moveToMathfieldEnd'); });
  await tab('Mértékegységek');
  await page.evaluate(() => [...document.querySelectorAll('#mkPal .mk[data-i]')].find(b => b.textContent === 'cm²').click());
  await page.locator('#mdField').pressSequentially('+1', { delay: 20 });
  assert.equal(await page.evaluate(() => document.querySelector('#mdField').value), '2\\text{ cm}^2+1');
  await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = '20'; mf.focus(); mf.executeCommand('moveToMathfieldEnd'); });
  await page.evaluate(() => [...document.querySelectorAll('#mkPal .mk[data-i]')].find(b => b.title === 'Celsius-fok').click());
  await page.locator('#mdField').pressSequentially('+1', { delay: 20 });
  assert.equal(await page.evaluate(() => document.querySelector('#mdField').value), '20\\degree\\text{C}+1', '°C: the degree sign outside the text, no space before it');
  // the upright text button: \text{…} to type into
  await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = ''; mf.focus(); });
  await tab('Egyéb');
  await page.evaluate(() => [...document.querySelectorAll('#mkPal .mk[data-i]')].find(b => /^Szöveg a képletben/.test(b.title)).click());
  await page.locator('#mdField').pressSequentially('ha sin x', { delay: 20 });
  await page.locator('#mdField').press('ArrowRight');                  // at the end: back to the formula
  await page.locator('#mdField').pressSequentially('+sinx', { delay: 20 });
  assert.equal(await page.evaluate(() => document.querySelector('#mdField').value.replace(/\s+(?=[\\+])/g, '')), '\\text{ha sin x}+\\sin x', 'no conversions in the text; → leaves it');
  await page.keyboard.press('Escape');
  await until(() => document.querySelector('#mathDlg').hidden);
  // formulas saved with MathLive's own commands draw (no red TeX)
  await page.evaluate(() => window.mdoksi.editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'math', attrs: { tex: String.raw`\imaginaryI^2+\exponentialE^x+\int x\,\differentialD x+\differencedelta y`, display: false, wrap: true } }, { type: 'math', attrs: { tex: String.raw`20\degree\text{C}`, display: false, wrap: true } }, { type: 'math', attrs: { tex: String.raw`2\text{ \degree C}`, display: false, wrap: true } }, { type: 'math', attrs: { tex: String.raw`\angle A+\measuredangle B`, display: false, wrap: true } }] }] }));
  assert.ok(await until(() => { const m = [...document.querySelectorAll('.ProseMirror .math')]; return m.length === 4 && m.every(x => x.querySelector('svg')); }), 'drawn');
  assert.equal(await page.evaluate(() => document.querySelectorAll('.ProseMirror .math .merr, .ProseMirror .math [data-mjx-error]').length), 0, 'no red TeX');
  const ang = await page.evaluate(() => { const m = [...document.querySelectorAll('.ProseMirror .math')].pop(); return ['2220', '2221', '2222'].map(c => m.querySelectorAll(`[data-c="${c}"]`).length); });
  assert.deepEqual(ang, [0, 0, 2], 'an angle is always drawn as ∢');
  noErrors('formula editor 1.4.8');
});

test('e and i are always italic (palette, pasted TeX, older formulas); a newer version: the update item is light red; links to the latest release', async () => {
  const openEd = async () => { await page.evaluate(() => { window.mdoksi.editor.commands.focus('end'); }); await page.keyboard.press('Control+m'); assert.ok(await shown('#mathDlg'), 'formula editor opened'); };
  await page.evaluate(() => { window.__ed = () => window.mdoksi.editor; });

  // the palette's e
  await openEd();
  await page.evaluate(() => { const mf = document.querySelector('#mdField'); mf.value = ''; mf.focus(); [...document.querySelectorAll('#mkTabs [data-c]')].find(b => b.textContent.trim() === 'Függvények').click(); [...document.querySelectorAll('#mkPal .mk[data-i]')].find(b => b.title === 'Euler-szám').click(); });
  assert.equal(await page.evaluate(() => document.querySelector('#mdField').value), 'e', 'Euler-szám: a plain e');
  await page.keyboard.press('Escape'); await until(() => document.querySelector('#mathDlg').hidden);
  // pasted TeX is corrected: a copied formula (HTML) and $…$ text
  const texs = () => page.evaluate(() => { const r = []; window.__ed().state.doc.descendants(n => { if (n.type.name === 'math') r.push(n.attrs.tex); }); return r; });
  await page.evaluate(() => { window.__ed().commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] }); window.__ed().commands.focus('end'); window.__ed().commands.insertContent('<p>x <span class="math" data-tex="\\mathrm{e}^{\\mathrm{i}x}">$\\mathrm{e}^{\\mathrm{i}x}$</span></p>'); });
  assert.deepEqual(await texs(), ['e^{ix}'], 'a pasted formula');
  await page.evaluate(() => { window.__ed().commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] }); window.__ed().commands.focus('end');
    const dt = new DataTransfer(); dt.setData('text/plain', 'Euler: $\\mathrm{e}^{\\mathrm{i}\\pi}+1=0$'); window.__ed().view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  assert.ok(await until(() => { let t = null; window.__ed().state.doc.descendants(n => { if (n.type.name === 'math') t = n.attrs.tex; }); return t === 'e^{i\\pi}+1=0'; }), 'pasted $…$ text: ' + JSON.stringify(await texs()));
  // drawn: \mathrm{e} and \mathrm{i} (older files) look exactly like e and i
  await page.evaluate(() => window.__ed().commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'math', attrs: { tex: '\\mathrm{e}+\\mathrm{i}', display: false, wrap: true } }, { type: 'text', text: ' ' }, { type: 'math', attrs: { tex: 'e+i', display: false, wrap: true } }] }] }));
  assert.ok(await until(() => { const m = [...window.__ed().view.dom.querySelectorAll('.math')]; return m.length === 2 && m.every(x => x.querySelector('svg')); }));
  const glyphs = await page.evaluate(() => [...window.__ed().view.dom.querySelectorAll('.math')].map(m => [...m.querySelectorAll('[data-c]')].map(g => g.getAttribute('data-c')).join(' ')));
  assert.equal(glyphs[0], glyphs[1], 'the same italic letters: ' + glyphs);
  // a newer version: "Frissítések keresése" is light red, and the links lead to the latest release
  await page.route('https://raw.githubusercontent.com/mr-kardos/teszt/update.json*', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: '99.0.0', message: 'Új verzió', url: 'https://example.com/' }) }));
  await page.evaluate(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return null; }; });
  assert.equal(await page.evaluate(() => window.mdoksi.runUpdateCheck('https://raw.githubusercontent.com/mr-kardos/teszt/update.json')), true);
  const fu = await page.evaluate(() => { const b = document.querySelector('#fUpdates'), cs = getComputedStyle(b), acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const probe = document.createElement('i'); probe.style.color = acc; document.body.appendChild(probe); const accRgb = getComputedStyle(probe).color; probe.remove();
    return { cls: b.classList.contains('has-update'), bg: cs.backgroundColor, acc: accRgb, hint: document.querySelector('#fVer').textContent }; });
  assert.ok(fu.cls && fu.bg === fu.acc, 'light red: ' + JSON.stringify(fu));
  assert.equal(fu.hint, 'új: v99.0.0');
  await page.evaluate(() => document.querySelector('#updGo').click());          // a link to another site: the app's own page instead
  await page.evaluate(() => document.querySelector('#fUpdates').click());
  assert.ok(await until(() => window.__opened.length === 2));
  assert.deepEqual(await page.evaluate(() => window.__opened), ['https://github.com/mr-kardos/matekos-doksi/releases/latest', 'https://github.com/mr-kardos/matekos-doksi/releases/latest']);
  await page.unroute('https://raw.githubusercontent.com/mr-kardos/teszt/update.json*');
  noErrors('e, i, updates');
});
