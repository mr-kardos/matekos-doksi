// Pasted text (src/paste.js): the content survives – paragraphs, headings, lists, tables – the look of the source does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
globalThis.DOMParser = new JSDOM('').window.DOMParser;
const { cleanPastedHTML, rtfEquations, hasMathType } = await import('../src/paste.js');
const CFB = (await import('cfb')).default;

/** A MathType equation as Word puts it into the clipboard's RTF: MTEF 5 in "Equation Native", in an OLE compound
 *  file, in an OLE 1.0 object, as hex in \objdata. */
function mathTypeRTF(objects) {
  const u32 = n => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  const str = s => [...u32(s.length + 1), ...Buffer.from(s), 0];
  const obj = chars => {
    const mtef = [5, 1, 1, 7, 0, ...Buffer.from('DSMT7'), 0, 0, 1, 0, ...chars.flatMap(([tf, c]) => [2, 0, tf, c.charCodeAt(0), 0]), 0, 0];
    const native = new Uint8Array(28 + mtef.length); native[0] = 28; native.set(mtef, 28);
    const cfb = CFB.utils.cfb_new(); CFB.utils.cfb_add(cfb, 'Equation Native', native);
    const bin = [...new Uint8Array(CFB.write(cfb, { type: 'array' }))];
    const ole1 = [...u32(0x501), ...u32(2), ...str('Equation.DSMT4'), ...u32(0), ...u32(0), ...u32(bin.length), ...bin];
    const hex = Buffer.from(ole1).toString('hex').replace(/(.{128})/g, '$1\r\n');
    return `{\\object\\objemb{\\*\\objclass Equation.DSMT4}\\objw300\\objh200{\\*\\objdata ${hex}}{\\result{\\pict\\wmetafile8 0100}}}`;
  };
  return `{\\rtf1\\ansi{\\fonttbl{\\f0 Times;}}Táv: ${objects.map(o => o ? obj(o) : '{\\object\\objemb{\\*\\objclass Excel.Sheet.12}{\\*\\objdata 00}}').join(' és ')}}`;
}
const vml = id => `<!--[if gte vml 1]><v:shape id="_x0000_i${id}" type="#_x0000_t75" style='width:20pt;height:12pt' o:ole=""><v:imagedata src="file:///C:/clip_image00${id}.wmz" o:title=""/></v:shape><![endif]--><![if !vml]><img width=27 height=17 src="file:///C:/clip_image00${id}.gif" v:shapes="_x0000_i${id}"><![endif]><!--[if gte mso 9]><xml><o:OLEObject Type="Embed" ProgID="Equation.DSMT4" ShapeID="_x0000_i${id}" DrawAspect="Content" ObjectID="_17${id}"></o:OLEObject></xml><![endif]-->`;

test('MathType objects copied from Word become formulas (their data read from the RTF of the clipboard)', () => {
  const rtf = mathTypeRTF([[[0x83, 'x']], null, [[0x88, '1'], [0x88, '2']]]);
  const tex = rtfEquations(rtf);
  assert.equal(tex.length, 2);                                       // the Excel object is not an equation
  assert.equal(tex[0], 'x'); assert.equal(tex[1], '12');
  const html = `<p class=MsoNormal>Távolság: ${vml(1)} és ${vml(2)} m.</p>`;
  assert.ok(hasMathType(html));
  assert.equal(cleanPastedHTML(html, { mathType: tex }), '<p>Távolság: <span data-tex="x" data-display="0" data-wrap="1"></span> és <span data-tex="12" data-display="0" data-wrap="1"></span> m.</p>');
  // without the RTF (or an unreadable object): a marked formula where it stood, never a silent gap
  assert.equal(cleanPastedHTML(html), '<p>Távolság: <span data-tex="\\boxed{?}" data-display="0" data-wrap="1"></span> és <span data-tex="\\boxed{?}" data-display="0" data-wrap="1"></span> m.</p>');
  assert.ok(!hasMathType('<p>sima</p>'));
});

test('Word equations pasted on the Mac (WebKit rewrites the conditional comments) arrive once, not twice', () => {
  const eq = '<m:oMath><m:r>x</m:r></m:oMath>';
  const mac = `<p>Szög: <!--[if gte msEquation 12]>${eq}<![endif]--><!--[if !msEquation]--><span style="font-family: 'Cambria Math';">x</span><!--[endif]--> vége</p>`;
  assert.equal(cleanPastedHTML(mac), '<p>Szög: <span data-tex="x" data-display="0" data-wrap="1"></span> vége</p>');
});

test('a degree sign typed as a superscript in Word gets one superscript, not two', () => {
  const eq = '<m:oMath><m:sSup><m:e><m:r>60</m:r></m:e><m:sup><m:r>°</m:r></m:sup></m:sSup><m:r>+30°</m:r></m:oMath>';
  assert.equal(cleanPastedHTML(`<p>Szög: <!--[if gte msEquation 12]>${eq}<![endif]--></p>`), '<p>Szög: <span data-tex="{60}^{\\circ}+30^{\\circ}" data-display="0" data-wrap="1"></span></p>');
});

test('web formulas (KaTeX, MathJax) arrive once: their MathML, not the drawn copy beside it', () => {
  const kx = '<p>a <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">x2</span></span> b</p>';
  assert.equal(cleanPastedHTML(kx), '<p>a <span data-tex="x^2" data-display="0" data-wrap="1"></span> b</p>');
  const mj = '<p>a <mjx-container class="MathJax"><mjx-math aria-hidden="true">y</mjx-math><mjx-assistive-mml><math><mi>y</mi></math></mjx-assistive-mml></mjx-container> b</p>';
  assert.equal(cleanPastedHTML(mj), '<p>a <span data-tex="y" data-display="0" data-wrap="1"></span> b</p>');
});

test('paragraphs keep bold, italic, underline, super- / subscript and links only', () => {
  assert.equal(cleanPastedHTML('<p style="font-size:30px;color:red;font-family:Arial">Egy <b>vastag</b> és <span style="font-style:italic">dőlt</span> x<sup>2</sup> a<span style="vertical-align:sub">n</span> <a href="https://x.hu">link</a></p><div>Második<br>harmadik</div>'),
    '<p>Egy <strong>vastag</strong> és <em>dőlt</em> x<sup>2</sup> a<sub>n</sub> <a href="https://x.hu">link</a></p><p>Második</p><p>harmadik</p>');
  assert.equal(cleanPastedHTML(''), '<p></p>');
});

test('headings stay headings (they take the document\'s own styles), deeper ones become paragraphs', () => {
  assert.equal(cleanPastedHTML('<h1 style="color:blue"><b>Főcím</b></h1><h2>Cím</h2><h3>Alcím</h3><h4>Negyedik</h4><p>szöveg</p>'),
    '<h1>Főcím</h1><h2>Cím</h2><h3>Alcím</h3><p>Negyedik</p><p>szöveg</p>');
});

test('lists stay lists, with their levels', () => {
  assert.equal(cleanPastedHTML('<p>Előtte</p><ul><li>egy</li><li>kettő<ul><li>belső</li></ul></li></ul><ol><li><p>első</p></li><li>második</li></ol><p>Utána</p>'),
    '<p>Előtte</p><ul><li><p>egy</p></li><li><p>kettő</p><ul><li><p>belső</p></li></ul></li></ul><ol><li><p>első</p></li><li><p>második</p></li></ol><p>Utána</p>');
});

test('Word lists (paragraphs with mso-list) become real lists', () => {
  const p = (lvl, sym, text) => `<p class="MsoListParagraph" style="mso-list:l0 level${lvl} lfo1"><!--[if !supportLists]--><span style="mso-list:Ignore">${sym}<span>&nbsp;&nbsp;</span></span><!--[endif]-->${text}</p>`;
  assert.equal(cleanPastedHTML('<p>Cím</p>' + p(1, '·', 'egy') + p(2, 'o', 'belső') + p(1, '·', 'kettő') + '<p>Vége</p>'),
    '<p>Cím</p><ul><li><p>egy</p><ul><li><p>belső</p></li></ul></li><li><p>kettő</p></li></ul><p>Vége</p>');
  assert.equal(cleanPastedHTML(p(1, 'a)', 'első') + p(1, 'b)', 'második')), '<ol data-num="lower-alpha"><li><p>első</p></li><li><p>második</p></li></ol>');
});

test('tables stay tables, with merged cells; pictures and colours are dropped', () => {
  assert.equal(cleanPastedHTML('<table style="border:1px solid red"><colgroup><col></colgroup><tr><th>A</th><td colspan="2" style="background:yellow"><p><b>B</b></p><p>C</p></td></tr><tr><td rowspan="2"><img src="x.png">D</td><td></td><td><ul><li>e</li></ul></td></tr></table><p>után</p>'),
    '<table><tbody><tr><td><p>A</p></td><td colspan="2"><p><strong>B</strong></p><p>C</p></td></tr><tr><td rowspan="2"><p>D</p></td><td><p></p></td><td><ul><li><p>e</p></li></ul></td></tr></tbody></table><p>után</p>');
});

test('text copied inside the app is kept exactly as it is', () => {
  const own = '<p data-pm-slice="1 1 []" style="font-size: 12px;color:red">x</p>';
  assert.equal(cleanPastedHTML(own), own);
});

test('paste sanitization blocks data-num breakout, comment data-pm-slice bypass, and unsafe internal slice payloads', () => {
  const out = cleanPastedHTML('<ol data-num="x&quot;><img src=https://evil.test/x>"><li>hi</li></ol>');
  assert.equal(out, '<ol><li><p>hi</p></li></ol>');

  const commentBypass = '<!-- data-pm-slice --><p style="color:red"><img src="https://evil.test/p.png"><a href="javascript:alert(1)">katt</a></p>';
  assert.equal(cleanPastedHTML(commentBypass), '<p>katt</p>');

  const badSlice = '<p data-pm-slice="1 1 []" onclick="alert(1)" style="font-family:url(javascript:1);color:red"><script>alert(1)</script><img src="https://evil.test/x.png"><a href="javascript:alert(1)">ok</a></p>';
  const cleaned = cleanPastedHTML(badSlice);
  assert.ok(!cleaned.includes('<script'), 'strips script in slice');
  assert.ok(!cleaned.includes('onclick'), 'strips event handler in slice');
  assert.ok(!cleaned.includes('evil.test'), 'strips external img in slice');
  assert.ok(!cleaned.includes('javascript:'), 'strips javascript href/style in slice');
});

test('Word HTML entities, MathML surrogate pairs & text escaping, and alpha vs Roman list detection', async () => {
  const { wordEquationToTeX, mathmlToTeX } = await import('../src/paste.js');
  assert.equal(wordEquationToTeX('<m:oMath><m:r><m:t>&alpha; &le; &pi; + 30&deg;</m:t></m:r></m:oMath>'), 'α \\le π + 30^{\\circ}');

  const mml = new DOMParser().parseFromString('<math><mi>𝑥</mi><mtext>50%</mtext></math>', 'text/html');
  assert.equal(mathmlToTeX(mml.querySelector('math')), '𝑥\\text{50\\%}');

  const wl = sym => `<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">${sym}</span>elem</p>`;
  assert.equal(cleanPastedHTML(wl('c)')), '<ol data-num="lower-alpha"><li><p>elem</p></li></ol>');
  assert.equal(cleanPastedHTML(wl('d)')), '<ol data-num="lower-alpha"><li><p>elem</p></li></ol>');
  assert.equal(cleanPastedHTML(wl('i.')), '<ol data-num="lower-roman"><li><p>elem</p></li></ol>');
  assert.equal(cleanPastedHTML(wl('II.')), '<ol data-num="upper-roman"><li><p>elem</p></li></ol>');
});
