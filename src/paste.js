// Text pasted from other programs (Word, web pages, PDF viewers): the content without the look of its source.
// Kept: paragraphs, headings (they take the document's own Főcím / Cím / Alcím styles), lists with their levels,
// tables, bold, italic, underline, super- and subscript, links. Dropped: fonts, sizes, colours, spacing, pictures
// (a copied picture file is pasted separately). Text copied inside the app is kept exactly as it is.
import { ommlToTeX, uniToTeX } from './importDocx.js';

const escH = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = t => escH(t).replace(/"/g, '&quot;');
const mathSpan = (tex, display) => `<span data-tex="${escA(tex)}" data-display="${display ? 1 : 0}" data-wrap="1"></span>`;

/* ---------- formulas in pasted HTML ---------- */
const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const ENT = { nbsp: ' ', lt: '&lt;', gt: '&gt;', amp: '&amp;', quot: '&quot;', apos: '&apos;' };
/** Word puts its equations on the clipboard as OMML in a conditional comment (and a picture for other programs). */
export function wordEquationToTeX(frag) {
  let x = frag.replace(/<(?!\/?m:)[^>]*>/g, '');                                 // Word's own HTML tags inside the equation
  x = x.replace(/<(m:[\w]+)([^>]*?)(\/?)>/g, (t, name, attrs, end) =>          // unquoted attribute values: quoted
    `<${name}${attrs.replace(/(\s[\w:-]+)=([^\s"'>/]+)/g, '$1="$2"')}${end}>`);
  x = x.replace(/&(\w+);/g, (t, n) => ENT[n] ?? t).replace(/&(?!(?:lt|gt|amp|quot|apos|#\d+|#x[\da-f]+);)/gi, '&amp;');
  const d = new DOMParser().parseFromString(`<r xmlns:m="${M_NS}">${x}</r>`, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) return '';
  return [...d.documentElement.children].filter(c => /^m:oMath(Para)?$/.test(c.tagName)).map(ommlToTeX).filter(Boolean).join(' \\quad ');
}
function wordEquations(html) {
  return html
    .replace(/<!--\[if gte msEquation \d+\]>([\s\S]*?)<!\[endif\]-->/gi, (t, frag) => {
      let tex = ''; try { tex = wordEquationToTeX(frag); } catch (e) { tex = ''; }
      return tex ? mathSpan(tex, /<m:oMathPara/i.test(frag)) : '';
    })
    .replace(/<!\[if !msEquation\]>[\s\S]*?<!\[endif\]>/gi, '');                // the picture of the same equation
}
const MML_FN = /^(sin|cos|tan|tg|cot|ctg|log|ln|lg|exp|lim|max|min|sup|inf|det|arcsin|arccos|arctan|sinh|cosh|tanh|gcd|deg|dim|ker|arg)$/;
const MML_ACC = { '¯': '\\overline', '‾': '\\overline', '→': '\\vec', '^': '\\hat', 'ˆ': '\\hat', '~': '\\tilde', '˜': '\\tilde', '˙': '\\dot', '¨': '\\ddot', '⏞': '\\overbrace' };
/** MathML (web pages) -> TeX: its own TeX annotation if it has one (Wikipedia, MathJax pages), otherwise converted. */
export function mathmlToTeX(el) {
  const ann = el.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="TeX"], annotation[encoding="text/x-latex"]');
  if (ann && ann.textContent.trim()) return ann.textContent.trim().replace(/^\\displaystyle\s*/, '').replace(/^\{\\displaystyle\s*([\s\S]*)\}$/, '$1').trim();
  const m = e => {
    if (!e) return '';
    const k = [...e.children], all = () => k.map(m).join(''), txt = e.textContent.trim();
    switch (e.localName) {
      case 'mi': return txt.length > 1 ? (MML_FN.test(txt) ? `\\${txt} ` : `\\mathrm{${txt}}`) : uniToTeX(txt);
      case 'mn': return txt;
      case 'mo': return uniToTeX(txt) + (/^[a-z]{2,}$/i.test(txt) ? ' ' : '');
      case 'mtext': return txt ? `\\text{${txt.replace(/[{}\\]/g, '')}}` : '';
      case 'mspace': return '\\,';
      case 'msup': return `{${m(k[0])}}^{${m(k[1])}}`;
      case 'msub': return `{${m(k[0])}}_{${m(k[1])}}`;
      case 'msubsup': return `{${m(k[0])}}_{${m(k[1])}}^{${m(k[2])}}`;
      case 'mfrac': return `\\frac{${m(k[0])}}{${m(k[1])}}`;
      case 'msqrt': return `\\sqrt{${all()}}`;
      case 'mroot': return `\\sqrt[${m(k[1])}]{${m(k[0])}}`;
      case 'mover': { const a = k[1] && k[1].textContent.trim(); return MML_ACC[a] ? `${MML_ACC[a]}{${m(k[0])}}` : `\\overset{${m(k[1])}}{${m(k[0])}}`; }
      case 'munder': { const b = m(k[0]).trim(); return /^\\?lim$/.test(b) ? `\\lim_{${m(k[1])}}` : `\\underset{${m(k[1])}}{${b}}`; }
      case 'munderover': return `${m(k[0])}_{${m(k[1])}}^{${m(k[2])}}`;
      case 'mfenced': { const o = e.getAttribute('open') ?? '(', c = e.getAttribute('close') ?? ')', f = s => s === '{' ? '\\{' : s === '}' ? '\\}' : s || '.'; return `\\left${f(o)} ${k.map(m).join(e.getAttribute('separators') ?? ',')} \\right${f(c)}`; }
      case 'mtable': return `\\begin{matrix}${k.map(r => [...r.children].map(m).join(' & ')).join(' \\\\ ')}\\end{matrix}`;
      case 'mtd': case 'mtr': return all();
      case 'annotation': case 'annotation-xml': return '';
      case 'semantics': return m(k[0]);
      default: return all();
    }
  };
  return m(el).replace(/\s{2,}/g, ' ').trim();
}

/** Plain text: a TeX environment or a $$…$$ / \[…\] spread over several lines stays together (one formula). */
export function joinPastedTeX(text) {
  const one = s => s.replace(/[ \t]*\r?\n[ \t]*/g, ' ');
  return String(text)
    .replace(/\\begin\{([a-zA-Z]+\*?)\}[\s\S]*?\\end\{\1\}/g, one)
    .replace(/\$\$[\s\S]+?\$\$/g, s => /\n\s*\n/.test(s) ? s : one(s))                 // never across an empty line
    .replace(/\\\[[\s\S]+?\\\]/g, s => /\n\s*\n/.test(s) ? s : one(s));
}
const BLOCK = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|DT|DD|TR|TD|TH)$/;
const SKIP = /^(SCRIPT|STYLE|HEAD|TITLE|META|LINK|NOSCRIPT|IMG|PICTURE|SVG|OBJECT|IFRAME|COLGROUP|COL)$/i;

/** Numbering style of a list from its first number as Word wrote it ("a)", "1)", "I.", …); null = 1. 2. 3. */
function numStyleOf(sym) {
  if (/^\d+\)$/.test(sym)) return 'decimal-paren';
  if (/^[ivxlcdm]+[.)]$/.test(sym)) return 'lower-roman';
  if (/^[IVXLCDM]+[.)]$/.test(sym)) return 'upper-roman';
  if (/^[a-z][.)]$/.test(sym)) return 'lower-alpha';
  if (/^[A-Z][.)]$/.test(sym)) return 'upper-alpha';
  return null;
}
/** Word writes list items as paragraphs ("mso-list: l0 level2 lfo1") with the symbol as text: make real lists of them. */
function wordLists(body) {
  const doc = body.ownerDocument;
  const paras = [...body.querySelectorAll('p, h1, h2, h3, h4, h5, h6')].filter(p => /mso-list\s*:/i.test(p.getAttribute('style') || '') && !p.closest('li'));
  let stack = [];                                  // the open lists of the current run: [{el, level}]
  for (const p of paras) {
    const level = +(/level(\d+)/i.exec(p.getAttribute('style'))?.[1] || 1);
    const ign = [...p.querySelectorAll('span')].find(s => /mso-list\s*:\s*ignore/i.test(s.getAttribute('style') || ''));
    const sym = ign ? ign.textContent.replace(/[\s\u00a0]+/g, '') : '';
    if (ign) ign.remove();
    const ordered = /^(\d+|[a-zA-Z]|[ivxlcdmIVXLCDM]+)[.)]$/.test(sym);
    const make = () => { const l = doc.createElement(ordered ? 'ol' : 'ul'); const ns = ordered && numStyleOf(sym); if (ns) l.setAttribute('data-num', ns); return l; };
    if (!stack.length || p.previousElementSibling !== stack[0].el) { const l = make(); p.before(l); stack = [{ el: l, level }]; }
    while (stack.length > 1 && level < stack[stack.length - 1].level) stack.pop();
    let top = stack[stack.length - 1];
    if (level > top.level && top.el.lastElementChild) { const l = make(); top.el.lastElementChild.appendChild(l); top = { el: l, level }; stack.push(top); }
    const li = doc.createElement('li'); top.el.appendChild(li); li.appendChild(p);
  }
}

export function cleanPastedHTML(html) {
  if (/data-pm-slice/.test(html)) return html;                // copied inside the app: keep it as it is
  const d = new DOMParser().parseFromString(wordEquations(html), 'text/html');
  wordLists(d.body);
  /** Blocks of `n` go to `out` (HTML strings); `buf.s` is the paragraph being collected, `buf.tag` its tag (p / h1–h3). */
  const run = (n, st, out, buf) => {
    const flush = () => { if (buf.s.trim()) out.push(`<${buf.tag || 'p'}>${buf.s.trim()}</${buf.tag || 'p'}>`); buf.s = ''; };
    for (const c of n.childNodes) {
      if (c.nodeType === 3) {
        let t = escH(c.data.replace(/[\s\u00a0]+/g, ' ')); if (!t) continue;
        if (st.sup) t = `<sup>${t}</sup>`; else if (st.sub) t = `<sub>${t}</sub>`;
        if (st.u) t = `<u>${t}</u>`; if (st.i) t = `<em>${t}</em>`; if (st.b && !st.head) t = `<strong>${t}</strong>`;
        if (st.a) t = `<a href="${st.a.replace(/"/g, '&quot;')}">${t}</a>`;
        buf.s += t; continue;
      }
      if (c.nodeType !== 1) continue;
      // formulas: Word's equations (made into formula spans above), MathML of web pages
      if (c.hasAttribute('data-tex')) { const t = c.getAttribute('data-tex'); if (t.trim()) buf.s += mathSpan(t, c.getAttribute('data-display') === '1'); continue; }
      if (c.localName === 'math') { let t = ''; try { t = mathmlToTeX(c); } catch (e) { t = ''; } if (t) buf.s += mathSpan(t, c.getAttribute('display') === 'block'); else buf.s += escH(c.textContent); continue; }
      if (SKIP.test(c.tagName)) continue;
      if (c.tagName === 'BR') { flush(); continue; }
      const s2 = { ...st }, cs = c.style, fw = cs && cs.fontWeight, va = cs && cs.verticalAlign;
      if (/^(B|STRONG)$/.test(c.tagName)) s2.b = !(fw === 'normal' || (fw && +fw < 600));
      if (fw === 'bold' || +fw >= 600) s2.b = true; else if (fw === 'normal' || (fw && +fw < 600)) s2.b = false;
      if (/^(I|EM)$/.test(c.tagName) || (cs && cs.fontStyle === 'italic')) s2.i = true;
      if (c.tagName === 'U' || (cs && /underline/.test(cs.textDecoration || cs.textDecorationLine || ''))) s2.u = true;
      if (c.tagName === 'SUP' || va === 'super') { s2.sup = true; s2.sub = false; }
      if (c.tagName === 'SUB' || va === 'sub') { s2.sub = true; s2.sup = false; }
      if (c.tagName === 'A' && c.getAttribute('href')) s2.a = c.getAttribute('href');
      if (c.tagName === 'UL' || c.tagName === 'OL') {                    // a list stays a list, with its levels
        flush();
        const items = [];
        const item = el => { const io = [], ib = { s: '' }; run(el, s2, io, ib); if (ib.s.trim()) io.push('<p>' + ib.s.trim() + '</p>'); return io; };
        for (const li of c.children) {
          if (li.tagName === 'LI') { const io = item(li); if (!io.length || !io[0].startsWith('<p>')) io.unshift('<p></p>'); items.push(io); }
          else if (li.tagName === 'UL' || li.tagName === 'OL') { const io = item({ childNodes: [li] }); if (items.length) items[items.length - 1].push(...io); else items.push(['<p></p>', ...io]); }
        }
        const tag = c.tagName.toLowerCase(), ns = tag === 'ol' && c.getAttribute('data-num');
        if (items.length) out.push(`<${tag}${ns ? ` data-num="${ns}"` : ''}>${items.map(io => '<li>' + io.join('') + '</li>').join('')}</${tag}>`);
        continue;
      }
      if (c.tagName === 'TABLE') {                                        // a table stays a table (rows, cells, merged cells)
        flush();
        const rows = [];
        for (const tr of c.querySelectorAll('tr')) {
          if (tr.closest('table') !== c) continue;
          const cells = [];
          for (const td of tr.children) {
            if (td.tagName !== 'TD' && td.tagName !== 'TH') continue;
            const io = [], ib = { s: '' }; run(td, { ...s2, b: td.tagName === 'TH' ? false : s2.b }, io, ib); if (ib.s.trim()) io.push('<p>' + ib.s.trim() + '</p>');
            const span = ['colspan', 'rowspan'].map(a => +td.getAttribute(a) > 1 ? ` ${a}="${+td.getAttribute(a)}"` : '').join('');
            cells.push(`<td${span}>${io.join('') || '<p></p>'}</td>`);
          }
          if (cells.length) rows.push('<tr>' + cells.join('') + '</tr>');
        }
        if (rows.length) out.push('<table><tbody>' + rows.join('') + '</tbody></table>');
        continue;
      }
      const block = BLOCK.test(c.tagName), head = /^H[1-3]$/.test(c.tagName) ? c.tagName.toLowerCase() : null;
      if (block) flush();
      if (head) { buf.tag = head; s2.head = true; }                              // a heading: the document's own heading style
      run(c, s2, out, buf);
      if (block) flush();
      if (head) buf.tag = null;
    }
  };
  const out = [], buf = { s: '' };
  run(d.body, {}, out, buf);
  if (buf.s.trim()) out.push('<p>' + buf.s.trim() + '</p>');
  return out.join('') || '<p></p>';
}
