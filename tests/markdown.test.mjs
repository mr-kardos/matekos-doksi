// Markdown import & export (src/markdown.js): code-block math protection, entity decoding,
// safe link hrefs, table cell pipe/norm handling, whitespace marks, and omitted-image counts.
import test from 'node:test';
import assert from 'node:assert/strict';
const { importMarkdown, exportMarkdown } = await import('../src/markdown.js');

const flat = doc => { const out = []; const walk = n => { out.push(n); (n.content || []).forEach(walk); }; walk(doc); return out; };

test('importMarkdown preserves $ inside code blocks/spans, decodes entities once, and blocks unsafe link hrefs', () => {
  const src = [
    '# Cím',
    '',
    'Képlet: $x^2 + 1$ és \\(a +\nb\\).',
    '',
    'Kód: `$not_math$` és szöveg: &amp;lt;tag&amp;gt;.',
    '',
    '```js',
    'const price = "$$50$$";',
    '```',
    '',
    '[Biztonságos](https://example.com) és [Veszélyes](javascript:alert(1)).'
  ].join('\n');
  const r = importMarkdown(src);
  const nodes = flat(r.doc);
  const maths = nodes.filter(n => n.type === 'math');
  assert.deepEqual(maths.map(m => m.attrs.tex), ['x^2 + 1', 'a +\nb']);
  const texts = nodes.filter(n => n.type === 'text').map(n => n.text).join(' ');
  assert.ok(texts.includes('$not_math$'), 'inline code $ stays literal');
  assert.ok(texts.includes('$$50$$'), 'fenced code $$ stays literal');
  assert.ok(texts.includes('&lt;tag&gt;'), '&amp;lt; is decoded once to &lt;, not <');
  const links = nodes.filter(n => n.type === 'text' && (n.marks || []).some(m => m.type === 'link'));
  assert.equal(links.length, 1);
  assert.equal(links[0].marks.find(m => m.type === 'link').attrs.href, 'https://example.com');
});

test('exportMarkdown escapes $/~, skips bold whitespace, preserves |x| in table cells, and counts all omitted images', () => {
  const img = { type: 'image', attrs: { src: 'data:image/png;base64,AA==' } };
  const doc = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Fejezet' }, img] },
      { type: 'paragraph', content: [
        { type: 'text', text: ' ', marks: [{ type: 'bold' }] },
        { type: 'text', text: 'Ár: $5 ~ $10' }
      ] },
      { type: 'table', content: [{ type: 'tableRow', content: [
        { type: 'tableCell', content: [{ type: 'paragraph', content: [
          { type: 'math', attrs: { tex: '\\left|x\\right| + \\|v\\|' } },
          { type: 'text', text: ' a | b' },
          img
        ] }] },
        { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'OK' }] }] }
      ] }] }
    ]
  };
  const r = exportMarkdown(doc, '');
  assert.equal(r.report.images, 2, 'counts omitted images in both heading and table cell');
  assert.ok(!r.md.includes('****'), 'bold whitespace does not emit ****');
  assert.ok(r.md.includes('\\$5 \\~ \\$10'), '$ and ~ are escaped in prose');
  assert.ok(r.md.includes('$\\left\\vert x\\right\\vert  + \\Vert v\\Vert $') || r.md.includes('$\\left\\vert x\\right\\vert + \\Vert v\\Vert $'), '|x| uses \\vert and norm uses \\Vert in table cells');
  assert.ok(r.md.includes('a \\| b') && !r.md.includes('a \\\\| b'), 'text pipe escaped once, not double-escaped');
});
