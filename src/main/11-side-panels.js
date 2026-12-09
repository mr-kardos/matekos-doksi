/* ------------------------------------------------------------------ */
/* Side panels: page list (left), template editor (right)              */
/* ------------------------------------------------------------------ */
const lsGet = k => load(k);
const LSK = { left: 'matekosdoksi.leftw', right: 'matekosdoksi.rightw', panel: 'matekosdoksi.panel', sections: 'matekosdoksi.sections' };
const mainEl = $('#main'), plist = $('#plist'), props = $('#props');
function setLeftWidth(w) { w = Math.max(120, Math.min(420, Math.round(w))); document.body.style.setProperty('--lw', w + 'px'); mainEl.style.setProperty('--lw', w + 'px'); return w; }
function setRightWidth(w) { w = Math.max(260, Math.min(560, Math.round(w))); document.body.style.setProperty('--rw', w + 'px'); mainEl.style.setProperty('--rw', w + 'px'); return w; }
setLeftWidth(+lsGet(LSK.left) || 176); setRightWidth(+lsGet(LSK.right) || 320);
/** Dragging a panel edge. While dragging only the grid of the main area changes (one element: a panel width kept in a
 *  CSS variable on the body made the browser restyle the whole document, every page and every miniature, at each mouse
 *  move), at most once per frame; the variable is set once, when the edge is let go. */
function splitter(el, get, set, key, sign, track, cap) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag');
    const x0 = e.clientX, w0 = get();
    const tracks = getComputedStyle(mainEl).gridTemplateColumns.split(' ');
    let raf = 0, lastX = x0;
    const clampW = x => Math.round(Math.max(track === 0 ? 120 : 260, Math.min(track === 0 ? 420 : 560, w0 + sign * (x - x0))));
    const frame = () => {
      raf = 0;
      if (tracks.length === 5) { tracks[track] = `min(${clampW(lastX)}px, ${cap}vw)`; tracks[2] = '1fr'; mainEl.style.gridTemplateColumns = tracks.join(' '); }
      else set(clampW(lastX));
      applyZoom();
    };
    const mv = ev => { lastX = ev.clientX; if (!raf) raf = requestAnimationFrame(frame); };
    const up = ev => {
      try { el.releasePointerCapture(ev.pointerId); } catch (err) { /* already released on cancel */ }
      el.classList.remove('drag');
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (raf) cancelAnimationFrame(raf), raf = 0;
      mainEl.style.gridTemplateColumns = '';
      if (ev.type === 'pointerup') lsSet(key, String(set(w0 + sign * (ev.clientX - x0))));
      applyZoom();
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}
splitter($('#lsplit'), () => $('#pagesNav').getBoundingClientRect().width, setLeftWidth, LSK.left, 1, 0, 24);
splitter($('#rsplit'), () => props.getBoundingClientRect().width, setRightWidth, LSK.right, -1, 4, 40);
/** The right panel shows the template editor or the comments ("cmt"). */
function panelVisible(v, view = 'tpl') {
  mainEl.classList.toggle('noprops', !v); document.body.classList.toggle('noprops-on', !v);
  $('#props').classList.toggle('cmtmode', v && view === 'cmt');
  $('#bTpl').classList.toggle('primary', v && view !== 'cmt'); $('#bCmt').classList.toggle('primary', v && view === 'cmt');
  lsSet(LSK.panel, v && view !== 'cmt' ? '1' : '0'); applyZoom();
  if (v && view !== 'cmt') fillPanel();
  if (v && view === 'cmt') renderComments();
  if (typeof drawComments === 'function') drawComments();
}
const panelView = () => mainEl.classList.contains('noprops') ? null : ($('#props').classList.contains('cmtmode') ? 'cmt' : 'tpl');
$('#bTpl').addEventListener('click', () => panelVisible(panelView() !== 'tpl', 'tpl'));
$('#bCmt').addEventListener('click', () => panelVisible(panelView() !== 'cmt', 'cmt'));

