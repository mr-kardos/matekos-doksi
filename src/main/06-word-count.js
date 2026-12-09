/* ------------------------------------------------------------------ */
/* Page count (bottom of the left panel) and statistics                */
/* ------------------------------------------------------------------ */
function docStats() {
  const doc = editor.state.doc;
  let wordText = '', charText = '', images = 0, tables = 0;
  doc.descendants((n, pos, parent) => {
    if (n.type.name === 'image') { images++; return false; }
    if (n.type.name === 'table') tables++;
    if (n.isTextblock) { if (parent && parent.type.name === 'listItem' && parent.attrs.ghost && parent.firstChild === n) return false; wordText += '\n'; charText += '\n'; }
    if (n.isText) { wordText += n.text; charText += n.text; }
    if (n.type.name === 'math') { wordText += ' ƒ '; charText += 'ƒ'; }          // a formula counts as one word / one character
    if (n.type.name === 'tab' || n.type.name === 'hardBreak') { wordText += ' '; charText += ' '; }
    return true;
  });
  const words = (wordText.match(/\S+/g) || []).length;
  const chars = charText.replace(/\n/g, '').length, noSpace = charText.replace(/\s/g, '').length;
  // lines as they are on the pages (hidden holder lines and the app's own marks left out)
  let lines = 0;
  const sc = scale || 1, r = document.createRange();
  for (const b of editor.view.dom.querySelectorAll('p,h1,h2,h3')) {
    if (!b.getBoundingClientRect().height) continue;
    const tops = new Set();
    let hasText = false;
    for (let ch = b.firstChild; ch; ch = ch.nextSibling) {
      if (ch.nodeType === 1 && ch.matches('.lm,.pg-sp,.pg-spb,.pin-sp,.icap')) continue;
      if (ch.nodeType === 3 && ch.data.trim()) hasText = true;
      else if (ch.nodeType === 1 && ch.classList.contains('math')) hasText = true;
      r.selectNode(ch);
      for (const q of r.getClientRects()) if (q.width > 1 && q.height > 4 * sc) tops.add(Math.round(q.bottom / (4 * sc)));
    }
    lines += Math.max(hasText ? 1 : 0, tops.size);
  }
  return { words, chars, noSpace, lines, images, tables };
}
let statsTimer = 0;
function statsSoon() { clearTimeout(statsTimer); statsTimer = setTimeout(showPageCount, 300); }
/** The number of pages at the bottom of the left panel (the word count and the rest: a click on it). */
function showPageCount() { const el = $('#wordCount'), t = `${pageCount.toLocaleString('hu-HU')} oldal`; if (el.textContent !== t) el.textContent = t; }
$('#wordCount').addEventListener('click', e => {
  const st = docStats(), f = n => n.toLocaleString('hu-HU');
  $('#statsBody').innerHTML = [['Oldalak', pageCount], ['Szavak', st.words], ['Karakterek (szóközökkel)', st.chars], ['Karakterek (szóközök nélkül)', st.noSpace], ['Sorok', st.lines], ['Képek', st.images], ['Táblázatok', st.tables]]
    .map(([k, v]) => `<div class="srow"><span>${k}</span><b>${f(v)}</b></div>`).join('');
  showPop('popStats', e.currentTarget);
});

