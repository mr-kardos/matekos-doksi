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
    await page.mouse.click(700, 420);
    await page.evaluate(id => document.querySelector(`[data-pop="${id}"]`).click(), id);
    assert.ok(await shown('#' + id), 'popup ' + id);
    await page.keyboard.press('Escape'); await page.evaluate(() => document.body.click());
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
  await page.keyboard.press('Control+k'); await page.waitForTimeout(150);
  assert.ok(await visible('#popLink'));
  await page.fill('#linkIn', 'example.com'); await page.press('#linkIn', 'Enter');
  assert.equal(await page.evaluate(() => window.mdoksi.editor.view.dom.querySelector('a[href]')?.getAttribute('href')), 'https://example.com');
  // a word in the header
  await page.evaluate(() => window.mdoksi.editHF('header', 'odd'));
  assert.ok(await until(() => !!(document.activeElement && document.activeElement.closest('.hf'))), 'the header has the focus');
  await page.keyboard.type(' Fejlecproba'); await page.evaluate(() => window.mdoksi.closeHF()); await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('[data-pop="popFind"]').click());
  await page.fill('#findIn', 'Fejlecproba');
  await page.waitForFunction(() => /ebből 1/.test(document.querySelector('#findInfo').textContent), null, { timeout: 3000 }).catch(() => {});
  assert.match(await page.textContent('#findInfo'), /1 találat \(ebből 1/);
  await page.press('#findIn', 'Enter'); await page.waitForTimeout(400);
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

test('fresh first launch stays clean (!dirty), Home has #homeDocx, File has #fNewWin, #homeNew opens without confirm', async () => {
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
    assert.ok(await p.isVisible('#fNewWin'), 'File menu has Új ablak (#fNewWin)');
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

test('template panel: #tplToFile reads "Sablon létrehozása" and Feladatsor preset applies cleanly', async () => {
  await page.evaluate(() => {
    if (document.querySelector('#main').classList.contains('noprops')) document.querySelector('#bTpl').click();
  });
  await page.waitForTimeout(200);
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
  await click('#bFile'); await page.waitForTimeout(150);
  await click('#fHome');
  assert.ok(await shown('#home'), 'Home screen reopened');
  assert.ok(await visible('#homeDocx'), '#homeDocx visible on Home');
  assert.ok(await visible('#homeResume'), '#homeResume visible after returning to Home');
  noErrors('desktop-only save and home');
});
