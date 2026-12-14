// Real pagination for one continuous ProseMirror document.
// After every change the natural layout is measured and invisible spacer widgets are
// inserted so that each line, table row or picture lands inside a page's text area:
//   • inside a paragraph: an inline spacer at the start of the first line that does not fit
//     (the paragraph splits across pages; justified lines stay justified)
//   • before a block / list item / table: a block spacer
//   • between table rows: a spacer row
// Orphan/widow control and keep-with-next (headings) are applied.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { TableMap } from '@tiptap/pm/tables';
import { geometry } from '../template.js';
import { layoutTabs } from '../tabs.js';

export const pgKey = new PluginKey('pagination');

const SKIP_CLASSES = ['shy', 'pin-sp', 'pinned', 'tab', 'lm', 'pg-sp', 'pg-spb', 'ibar', 'isize', 'ih', 'fcaret', 'column-resize-handle'];
const EPS = 1;                  // 1 CSS px tolerance for subpixel/zoom rounding at page boundaries

function lineBoxes(dom, Y, LH, scale = 1, erTop = 0, mt = 0) {
  const groups = [];
  const range = document.createRange();
  const add = (r, isText) => {
    if (r.height <= 0 || r.width <= 0) return;
    groups.push({ top: Y(r.top), bottom: Y(r.bottom), left: r.left, width: r.width, cy: (r.top + r.bottom) / 2, text: isText });
  };
  const walk = el => {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) {
        if (!n.data.length) continue;
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) add(r, true);
      } else if (n.nodeType === 1) {
        const c = n.classList;
        if (SKIP_CLASSES.some(k => c.contains(k))) continue;
        if (c.contains('imgw')) {
          if (c.contains('inl') || c.contains('ctr')) for (const r of n.getClientRects()) {
            const k = n.offsetWidth ? r.width / n.offsetWidth : 1, ct = (+n.dataset.capT || 0) * k, cb = (+n.dataset.capB || 0) * k;   // captions above / below
            add(ct || cb ? { top: r.top - ct, bottom: r.bottom + cb, left: r.left, width: r.width, height: r.height + ct + cb } : r, false);
          }
          continue;
        }
        if (c.contains('math')) { for (const r of n.getClientRects()) add(r, false); continue; }
        if (n.tagName === 'BR') continue;
        walk(n);
      }
    }
  };
  walk(dom);
  groups.sort((a, b) => (a.top + a.bottom) - (b.top + b.bottom));
  const lines = [];
  const mergeTol = Math.max(0.5, LH * 0.15);
  for (const r of groups) {
    const mid = (r.top + r.bottom) / 2;
    const L = lines.length ? lines[lines.length - 1] : null;
    if (L && mid >= L.top - mergeTol && mid <= L.bottom + mergeTol) {
      L.top = Math.min(L.top, r.top); L.bottom = Math.max(L.bottom, r.bottom);
      L.left = Math.min(L.left, r.left);
      L.right = Math.max(L.right, r.left + r.width);
      if (r.text) { L.tTop = Math.min(L.tTop, r.top); L.tBot = Math.max(L.tBot, r.bottom); }
      else { L.oTop = Math.min(L.oTop, r.top); L.oBot = Math.max(L.oBot, r.bottom); }
    } else {
      lines.push({
        top: r.top, bottom: r.bottom, left: r.left, right: r.left + r.width, cy: r.cy,
        tTop: r.text ? r.top : Infinity, tBot: r.text ? r.bottom : -Infinity,
        oTop: r.text ? Infinity : r.top, oBot: r.text ? -Infinity : r.bottom
      });
    }
  }
  return lines.map(L => {
    const hasText = Number.isFinite(L.tTop);
    const hasObj = Number.isFinite(L.oTop);
    let boxTop, boxBottom;
    if (hasText) {
      const th = L.tBot - L.tTop;
      if (th <= LH) {
        const halfLead = (LH - th) / 2;
        boxTop = L.tTop - halfLead;
        boxBottom = boxTop + LH;
      } else if (th <= LH * 1.35) {
        // Minor font ascender/descender overhang beyond line-height: the CSS line box is still LH tall,
        // centered on the text box so descenders never inconsistently push the bottom line to the next page.
        const mid = (L.tTop + L.tBot) / 2;
        boxTop = mid - LH / 2;
        boxBottom = mid + LH / 2;
      } else {
        boxTop = L.tTop;
        boxBottom = L.tBot;
      }
      if (hasObj) {
        boxTop = Math.min(boxTop, L.oTop);
        boxBottom = Math.max(boxBottom, L.oBot);
      }
    } else {
      boxTop = L.top;
      boxBottom = Math.max(boxTop + LH, L.bottom);
    }
    const cy = erTop + ((boxTop + boxBottom) / 2 - mt) * scale;
    return { top: boxTop, bottom: boxBottom, cx: Number.isFinite(L.left) ? L.left : null, rx: Number.isFinite(L.right) ? L.right : null, cy };
  });
}

/** Keep-with-next of a block (headings by default, or as set on the paragraph / in its style). */
function keepsNext(node, tpl) {
  if (!node || !node.isTextblock) return false;
  const sty = (tpl.styles || {})[node.type.name === 'heading' ? 'h' + node.attrs.level : 'p'];
  return node.attrs.keepNext === true || (node.attrs.keepNext !== false && (sty ? !!sty.keepNext : node.type.name === 'heading'));
}
/** Where a partial layout must start for a change at `from`: the top-level block containing it – or earlier, while
 *  the block before is kept with the next one (a heading that may have to move with it). Returns a position. */
export function restartPos(doc, from, tpl) {
  const kids = []; doc.forEach((n, off) => kids.push({ n, off }));
  let i = kids.findIndex(k => k.off + k.n.nodeSize > from);
  if (i < 0) i = kids.length - 1;
  while (i > 0 && (keepsNext(kids[i - 1].n, tpl) || kids[i - 1].n.type.name === 'pageBreak')) i--;
  return i <= 0 ? 0 : kids[i].off;
}

export function measure(view, tpl, scale, startPos = 0) {
  const g = geometry(tpl);
  const er = view.dom.getBoundingClientRect();
  const Y = cy => (cy - er.top) / scale + g.mt;
  const pageOf = y => Math.max(0, Math.floor(y / g.P));
  const contentH = g.H - g.mt - g.mb;
  const decos = [];
  let shift = 0, maxBottom = g.mt;
  let last = null;            // previous block (for keep-with-next)
  let keepRun = [];           // the blocks right before the current one that are kept with the next (Cím, Alcím…)

  const blockSpacer = (pos, h) => decos.push(Decoration.widget(pos, () => {
    const d = document.createElement('div'); d.className = 'pg-spb'; d.style.height = h + 'px'; return d;
  }, { side: -1, key: 'b' + pos + ':' + h.toFixed(1), ignoreSelection: true }));
  const inlineSpacer = (pos, h) => decos.push(Decoration.widget(pos, () => {
    const s = document.createElement('span'); s.className = 'pg-sp'; s.style.height = h + 'px'; return s;
  }, { side: -1, marks: [], key: 'i' + pos + ':' + h.toFixed(1), ignoreSelection: true }));
  const rowSpacer = (pos, cols, h) => decos.push(Decoration.widget(pos, () => {
    const tr = document.createElement('tr'); tr.className = 'pg-row';
    const td = document.createElement('td'); td.colSpan = cols; td.style.height = h + 'px'; tr.appendChild(td); return tr;
  }, { side: -1, key: 'r' + pos + ':' + h.toFixed(1), ignoreSelection: true }));

  const targetOf = (pos, chain) => {
    let t = { pos };
    for (let i = chain.length - 1; i >= 0; i--) { if (chain[i].pos + 1 === t.pos) t = { pos: chain[i].pos }; else break; }
    return t.pos;
  };
  const topOfPos = pos => { const d = view.nodeDOM(pos); return d && d.getBoundingClientRect ? Y(d.getBoundingClientRect().top) : null; };

  // Push a whole block to the next page – together with the blocks before it that are kept with the next one and
  // stand on the same page (a Cím followed by an Alcím: both go with the text under them). A heading already at
  // the top of its page stays (moving it would only leave an empty page).
  const pushBlock = (targetPos, natTop, page) => {
    let first = null;
    for (let j = keepRun.length - 1; j >= 0; j--) { const b = keepRun[j]; if (b.page !== page || b.atTop) break; first = b; }
    if (first) {
      const h = g.contentTop(page + 1) - (first.top + first.shiftAt);
      if (h > 0.5) { blockSpacer(first.pos, h); shift += h; for (const b of keepRun) b.atTop = true; keepRun = []; return; }
    }
    const h = g.contentTop(page + 1) - (natTop + shift);
    if (h > 0.5) { blockSpacer(targetPos, h); shift += h; }
  };

  const doTextblock = (node, pos, chain) => {
    const dom = view.nodeDOM(pos);
    if (!dom || !dom.getBoundingClientRect) return;
    const cs = getComputedStyle(dom);
    const fs = parseFloat(cs.fontSize) || 16;
    const LH = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
    const br = dom.getBoundingClientRect();
    const blockTop = Y(br.top);
    let lines = lineBoxes(dom, Y, LH, scale, er.top, g.mt);
    if (!lines.length) {
      const pt = parseFloat(cs.paddingTop) || 0;
      lines = [{ top: blockTop + pt, bottom: blockTop + pt + LH, cx: null, rx: null, cy: null }];
    }
    // clamp minor subpixel / descender overhang on the last line to the paragraph's actual content bottom
    const padB = parseFloat(cs.paddingBottom) || 0;
    const contentBot = Y(br.bottom) - padB;
    const lastLine = lines[lines.length - 1];
    if (lastLine.bottom > contentBot && lastLine.bottom - contentBot <= LH * 0.35) lastLine.bottom = contentBot;
    // floating pictures belong to the line they are anchored on
    for (const f of dom.querySelectorAll('.imgw.wl, .imgw.wr')) {
      const r = f.getBoundingClientRect(), fb = Y(r.bottom);
      const anchorTop = Y(r.top) - (parseFloat(getComputedStyle(f).marginTop) || 0);   // the line the picture is anchored to
      let k = 0;
      for (let i = 0; i < lines.length; i++) if (lines[i].top <= anchorTop + 1) k = i;
      lines[k].bottom = Math.max(lines[k].bottom, fb);
    }
    const target = targetOf(pos, chain);
    const targetTop = topOfPos(target) ?? blockTop;
    const bands = [];
    let shiftAtBlock = shift;
    let localShift = 0, pushedBlock = false, k = 0, guard = 0;
    const pushedLines = new Set();
    while (k < lines.length && guard++ < 1000) {
      const L = lines[k];
      const t = L.top + shift, b = L.bottom + shift;
      const p = pageOf(t), cTop = g.contentTop(p), cBot = g.contentBottom(p);
      const inHeaderZone = t < cTop - EPS;
      // a line taller than a whole page (a big picture) cannot fit anywhere: it starts at the top of a page, so it
      // runs over as little as possible
      const overflow = b > cBot + EPS && ((b - t) <= contentH || t > cTop + EPS);
      if ((inHeaderZone || overflow || t >= cBot - EPS) && !pushedLines.has(k)) {
        const blkAtTop = Math.abs((targetTop + shift) - g.contentTop(pageOf(targetTop + shift))) < 1.5;
        let kb = k;
        if (!inHeaderZone && lines.length > 1) {
          if (kb === lines.length - 1 && kb >= 2 && !pushedLines.has(kb - 1)) kb = kb - 1;          // no single widow line at the top
          if (kb === 1 && !pushedBlock && !blkAtTop) kb = 0;                                        // no single orphan line at the bottom (unless already at top of page)
        }
        if (kb === 0 && !inHeaderZone && (pushedBlock || blkAtTop)) kb = k;
        if (kb === 0) {
          if (inHeaderZone) { const h = cTop - (targetTop + shift); if (h > 0.5) { blockSpacer(target, h); shift += h; shiftAtBlock += h; } }
          else { const before = shift; pushBlock(target, targetTop, pageOf(targetTop + shift)); shiftAtBlock += (shift - before); }
          pushedBlock = true; pushedLines.add(0); k = 0;
          continue;
        } else {
          const Lk = lines[kb], tk = Lk.top + shift, pk = pageOf(tk);
          const dest = inHeaderZone && kb === k ? g.contentTop(pk) : g.contentTop(pk + 1);
          const h = dest - tk;
          let lpos = null;
          if (Lk.cx != null) {
            const maxPos = pos + node.nodeSize - 1;
            let minPos = pos + 1;
            const prevL = lines[kb - 1];
            const l0 = lines[0] && lines[0].cx != null ? view.posAtCoords({ left: lines[0].cx + 0.5 * scale, top: lines[0].cy }) : null;
            if (prevL) {
              const pStart = prevL.cx != null ? view.posAtCoords({ left: prevL.cx + 0.5 * scale, top: prevL.cy }) : null;
              const pEnd = prevL.rx != null ? view.posAtCoords({ left: prevL.rx - 0.5 * scale, top: prevL.cy }) : null;
              const monotonic = !l0 || l0.pos <= pos + 1 || (pStart && l0.pos < pStart.pos) || (pEnd && l0.pos < pEnd.pos);
              if (monotonic) {
                if (kb >= 2 && pStart && pStart.pos > minPos && pStart.pos < maxPos) minPos = pStart.pos;
                if (pEnd && pEnd.pos - 1 > minPos && pEnd.pos < maxPos) minPos = pEnd.pos - 1;
              }
            }
            const okPos = hit => hit && hit.pos > minPos && hit.pos < maxPos ? hit.pos : null;
            lpos = okPos(view.posAtCoords({ left: Lk.cx + 0.5 * scale, top: Lk.cy }))
              ?? okPos(view.posAtCoords({ left: Lk.cx + 2 * scale, top: Lk.cy }));
            if (lpos == null && prevL && prevL.rx != null) {
              lpos = okPos(view.posAtCoords({ left: prevL.rx + 0.5 * scale, top: prevL.cy }));
            }
          }
          if (h > 0.5 && lpos != null) {
            inlineSpacer(lpos, h);
            if (node.attrs.shade) bands.push([Lk.top - blockTop + localShift, h]);
            shift += h; localShift += h;
            pushedLines.add(kb); k = kb;
            continue;
          }
          pushedLines.add(kb); pushedLines.add(k);
        }
      }
      k++;
    }
    if (bands.length) {
      const c = 'var(--shade)';
      let stops = [], at = 0;
      for (const [a, h] of bands) { stops.push(`${c} ${at}px`, `${c} ${a}px`, `transparent ${a}px`, `transparent ${a + h}px`); at = a + h; }
      stops.push(`${c} ${at}px`, `${c} 100%`);
      decos.push(Decoration.node(pos, pos + node.nodeSize, { style: `background-color:transparent;background-image:linear-gradient(to bottom,${stops.join(',')})` }));
    }
    const bottom = Y(br.bottom) + shift;
    maxBottom = Math.max(maxBottom, bottom, lines[lines.length - 1].bottom + shift);
    const keep = keepsNext(node, tpl);
    last = { pos: target, top: targetTop, shiftAt: shiftAtBlock, page: pageOf(targetTop + shiftAtBlock), keep, atTop: Math.abs(targetTop + shiftAtBlock - g.contentTop(pageOf(targetTop + shiftAtBlock))) < 1 };
    keepRun = keep ? [...keepRun, last] : [];
  };

  /* A table row that may break across pages: its cells' contents are laid out one by one, each with its own page
     breaks inside the cell (as the text outside tables); the row grows by what its fullest cell needs. Only rows
     without borders and fill (e.g. "Két hasáb"), so that no border or colour runs over the gap between the pages. */
  const splittableRow = row => { let ok = true; row.forEach(c => { if (c.attrs.borderWidth !== 0 || c.attrs.background) ok = false; }); return ok; };
  const allCellsPushed = (row, rpos, fromIdx) => {
    let anyCell = false, pushed = true;
    row.forEach((cell, coff) => {
      if (!cell.childCount) return;
      anyCell = true;
      const firstPos = rpos + 1 + coff + 1;
      let hit = false;
      for (let j = fromIdx; j < decos.length; j++) {
        const d = decos[j];
        if (d.from === firstPos && d.spec && d.spec.key && d.spec.key[0] === 'b') { hit = true; break; }
      }
      if (!hit) pushed = false;
    });
    return anyCell && pushed;
  };
  const splitRow = (row, rpos, rowBottom) => {
    const base = shift, saved = { last, keepRun };
    let grow = 0;
    row.forEach((cell, coff) => {
      const cpos = rpos + 1 + coff;
      shift = base; last = null; keepRun = [];
      cell.forEach((child, off) => visit(child, cpos + 1 + off, []));       // (no chain: a break never leaves the cell)
      // the bottom of the cell's content once its own breaks are in: its last block, the padding, the added room
      const cd = view.nodeDOM(cpos), lastKid = cell.lastChild && view.nodeDOM(cpos + cell.content.size + 1 - cell.lastChild.nodeSize);
      if (cd && lastKid && lastKid.getBoundingClientRect) {
        const padB = parseFloat(getComputedStyle(cd).paddingBottom) || 0;
        grow = Math.max(grow, Y(lastKid.getBoundingClientRect().bottom) + padB + (shift - base) - rowBottom);
      }
    });
    shift = base + Math.max(0, grow);
    last = saved.last; keepRun = [];
  };

  const doTable = (node, pos, chain) => {
    const wrap = view.nodeDOM(pos);
    if (!wrap) return;
    const target = targetOf(pos, chain);
    const tTop = topOfPos(target) ?? Y(wrap.getBoundingClientRect().top);
    let cols = 0; node.firstChild && node.firstChild.forEach(c => { cols += c.attrs.colspan || 1; });
    // Group rows linked by rowspan > 1 so a page-break spacer row is never inserted in the middle of a vertical span
    const map = TableMap.get(node);
    const rowList = [];
    node.forEach((row, off, i) => rowList.push({ row, rpos: pos + 1 + off, i }));
    const rowGroups = [];
    for (let i = 0; i < rowList.length; i++) {
      let linked = false;
      if (i > 0 && map.width > 0 && i < map.height) {
        for (let c = 0; c < map.width; c++) {
          if (map.map[i * map.width + c] === map.map[(i - 1) * map.width + c]) { linked = true; break; }
        }
      }
      if (linked && rowGroups.length) rowGroups[rowGroups.length - 1].push(rowList[i]);
      else rowGroups.push([rowList[i]]);
    }
    for (const grp of rowGroups) {
      const first = grp[0], lastR = grp[grp.length - 1];
      const tr0 = view.nodeDOM(first.rpos), tr1 = view.nodeDOM(lastR.rpos);
      if (!tr0 || !tr0.getBoundingClientRect || !tr1 || !tr1.getBoundingClientRect) continue;
      const r0 = tr0.getBoundingClientRect(), r1 = tr1.getBoundingClientRect();
      let t = Y(r0.top) + shift, b = Y(r1.bottom) + shift;
      let p = pageOf(t), cTop = g.contentTop(p), cBot = g.contentBottom(p);
      // If row 0 lands inside the header zone of page p, align the table to cTop of page p (not page p + 1)
      if (first.i === 0 && t < cTop - 0.5) {
        const h = cTop - (tTop + shift);
        if (h > 0.5) { blockSpacer(target, h); shift += h; t = Y(r0.top) + shift; b = Y(r1.bottom) + shift; p = pageOf(t); cTop = g.contentTop(p); cBot = g.contentBottom(p); }
      }
      const canSplit = grp.length === 1 && splittableRow(first.row);
      const tall = (b - t) > contentH;
      // a single borderless/unshaded row reaching over the bottom of the page may break inside its cells
      if (canSplit && t >= cTop - 0.5 && t < cBot - 0.5 && b > cBot + 0.5) {
        const savedLen = decos.length, savedShift = shift, savedMax = maxBottom;
        const savedKeep = keepRun, savedLast = last;
        splitRow(first.row, first.rpos, Y(r1.bottom));
        if (first.i === 0 && savedKeep.length && allCellsPushed(first.row, first.rpos, savedLen)) {
          const tblPage = pageOf(tTop + savedShift);
          let hasMovableKeep = false;
          for (let j = savedKeep.length - 1; j >= 0; j--) {
            const bk = savedKeep[j];
            if (bk.page !== tblPage || bk.atTop) break;
            hasMovableKeep = true;
          }
          if (hasMovableKeep) {
            decos.length = savedLen; shift = savedShift; maxBottom = savedMax;
            keepRun = savedKeep; last = savedLast;
            pushBlock(target, tTop, tblPage);
            t = Y(r0.top) + shift; b = Y(r1.bottom) + shift;
            p = pageOf(t); cTop = g.contentTop(p); cBot = g.contentBottom(p);
            if (t >= cTop - 0.5 && t < cBot - 0.5 && b > cBot + 0.5) {
              splitRow(first.row, first.rpos, Y(r1.bottom));
            }
          }
        }
        maxBottom = Math.max(maxBottom, Y(r1.bottom) + shift);
        continue;
      }
      if (t < cTop - 0.5 || (b > cBot + 0.5 && (!tall || t > cTop + EPS)) || t >= cBot - 0.5) {
        if (first.i === 0) {
          const before = shift;
          pushBlock(target, tTop, pageOf(tTop + shift));
          if (shift > before) {
            t = Y(r0.top) + shift; b = Y(r1.bottom) + shift;
            p = pageOf(t); cTop = g.contentTop(p); cBot = g.contentBottom(p);
            if (b > cBot + 0.5 && t > cTop + EPS) {
              if (canSplit) splitRow(first.row, first.rpos, Y(r1.bottom));
              else if ((b - t) <= contentH) pushBlock(target, tTop, pageOf(tTop + shift));
            }
          }
        } else {
          const dest = t < cTop - 0.5 ? cTop : g.contentTop(p + 1);
          const h = dest - t;
          if (h > 0.5) { rowSpacer(first.rpos, Math.max(1, cols), h); shift += h; }
        }
      }
      maxBottom = Math.max(maxBottom, Y(r1.bottom) + shift);
    }
    const wr = wrap.getBoundingClientRect();
    maxBottom = Math.max(maxBottom, Y(wr.bottom) + shift);
    last = { pos: target, top: tTop, shiftAt: shift, page: pageOf(tTop + shift), keep: false, atTop: true };
    keepRun = [];
  };

  const visit = (node, pos, chain) => {
    if (node.isTextblock) return doTextblock(node, pos, chain);
    if (node.type.name === 'table' && node.attrs.pin) return;      // a freely placed table: not in the text flow
    if (node.type.name === 'table') return doTable(node, pos, chain);
    if (node.type.name === 'pageBreak') {
      const d = view.nodeDOM(pos);
      if (d) {
        const bot = Y(d.getBoundingClientRect().bottom) + shift;
        const prevPage = pageOf(Math.max(g.mt, maxBottom) - 0.5);
        const targetPage = Math.min(pageOf(bot - 0.5), prevPage) + 1;
        const h = g.contentTop(targetPage) - bot;
        const hasNext = pos + node.nodeSize < view.state.doc.content.size;
        if (h > 0.5 && hasNext) { blockSpacer(pos + node.nodeSize, h); shift += h; }
        maxBottom = Math.max(maxBottom, hasNext ? Math.max(bot, g.contentTop(targetPage)) : Math.min(bot, g.contentBottom(prevPage)));
        last = null; keepRun = [];
      }
      return;
    }
    const next = chain.concat([{ pos }]);
    node.forEach((child, off) => visit(child, pos + 1 + off, next));
  };
  // a partial layout: the blocks before startPos keep their spacers (their DOM already stands where it belongs), so
  // seed maxBottom from them (if everything from startPos onward is a pinned table, pageCount must not collapse to 1)
  if (startPos > 0) {
    view.state.doc.forEach((child, off) => {
      if (off < startPos && !(child.type.name === 'table' && child.attrs.pin)) {
        const d = view.nodeDOM(off);
        if (d && d.getBoundingClientRect) maxBottom = Math.max(maxBottom, Y(d.getBoundingClientRect().bottom));
      }
    });
  }
  view.state.doc.forEach((child, off) => { if (off >= startPos) visit(child, off, []); });

  const pages = Math.max(1, pageOf(maxBottom - 1) + 1);
  return { decos, pages };
}

/**
 * The first page break that is not where it should be once all breaks are in, or null. The breaks are worked out on
 * the text as it is without them – but moving text to the next page can change how it flows: a paragraph that was
 * beside a picture (narrow, more lines) stands at full width on the next page and becomes shorter, so everything after
 * it moves up and a later line could slip into the header. Returns the position to lay out again from.
 */
export function firstMisplaced(view, tpl, scale) {
  const g = geometry(tpl), er = view.dom.getBoundingClientRect();
  const Y = cy => (cy - er.top) / scale + g.mt, pageOf = y => Math.max(0, Math.floor(y / g.P));
  const set = pgKey.getState(view.state);
  if (!set) return null;
  for (const d of set.find()) {
    const k = d.spec && d.spec.key;
    if (!k || (k[0] !== 'b' && k[0] !== 'i' && k[0] !== 'r')) continue;
    let top = null, want = null;
    try {
      if (k[0] === 'b' || k[0] === 'r') {                      // a block or table row moved to the next page: its top at the text area's top
        const n = view.nodeDOM(d.from); if (!n || !n.getBoundingClientRect) continue;
        top = Y(n.getBoundingClientRect().top); want = g.contentTop(pageOf(top + 1));
      } else {                                                 // a line moved to the next page: its line box at the top
        const c = view.coordsAtPos(d.from, 1), $p = view.state.doc.resolve(d.from);
        const blk = $p.depth ? view.nodeDOM($p.before()) : null; if (!blk || !blk.getBoundingClientRect) continue;
        const cs = getComputedStyle(blk), fs = parseFloat(cs.fontSize) || 16, LH = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
        const th = (c.bottom - c.top) / scale;
        top = Y(c.top); want = g.contentTop(pageOf(top + 1)) + Math.max(0, (LH - th) / 2);
      }
    } catch (e) { continue; }
    if (top != null && Math.abs(top - want) > 1.5) return d.from;
  }
  return null;
}

export const Pagination = Extension.create({
  name: 'pagination',
  addOptions() { return { getTpl: null, getScale: () => 1, onLayout: null }; },
  addStorage() { return { relayout: () => {}, pages: 1 }; },
  addProseMirrorPlugins() {
    const opts = this.options, storage = this.storage;
    let timer = 0, running = false;
    // What the next round has to do. Typing only changes the text from a place on: the pages before it stay as they
    // are (dirtyFrom: the first changed position since the last round). Anything else – zoom, template, fonts, a
    // formula drawn, a picture moved – lays out the whole document, tabs included (full).
    let dirtyFrom = 0, full = true, fixRounds = 0;
    const run = (view, fixing = false) => {
      if (running || !view.dom.isConnected || !opts.getTpl) return;
      if (!fixing) fixRounds = 0;
      running = true;
      opts.beforeRun && opts.beforeRun();          // the app keeps the view where it is while the layout is redone
      const tpl = opts.getTpl(), scale = opts.getScale() || 1;
      const doFull = full, from = doFull ? 0 : restartPos(view.state.doc, Math.min(dirtyFrom, view.state.doc.content.size), tpl);
      full = false; dirtyFrom = Infinity;
      try {
        const old = pgKey.getState(view.state);
        // (only what starts at the restart block or later: a band of shading of the block before ends exactly there)
        const kept = from > 0 ? old.remove(old.find(from, view.state.doc.content.size + 1).filter(d => d.from >= from)) : DecorationSet.empty;
        view.dispatch(view.state.tr.setMeta(pgKey, kept).setMeta('addToHistory', false));
        if (doFull) layoutTabs(view.dom, scale);   // after typing, the tab plugin has already laid out the changed lines
        const res = measure(view, tpl, scale, from);
        view.dispatch(view.state.tr.setMeta(pgKey, (from > 0 ? kept : DecorationSet.empty).add(view.state.doc, res.decos)).setMeta('addToHistory', false));
        storage.pages = res.pages;
        opts.onLayout && opts.onLayout(res.pages);
        // the breaks may have changed how the text flows (see firstMisplaced): lay out again from the first one that is
        // off, with the breaks before it kept and the text after it measured where it really is now (a few rounds)
        if (fixRounds < 3) {
          const bad = firstMisplaced(view, tpl, scale);
          if (bad != null) { fixRounds++; dirtyFrom = Math.min(dirtyFrom, bad); clearTimeout(timer); timer = setTimeout(() => run(view, true), 0); }
        }
      } catch (e) { full = true; throw e; }
      finally { running = false; opts.afterRun && opts.afterRun(); }
    };
    return [new Plugin({
      key: pgKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, old) { const m = tr.getMeta(pgKey); return m || old.map(tr.mapping, tr.doc); }
      },
      props: { decorations(state) { return pgKey.getState(state); } },
      view(view) {
        const schedule = (d = 120) => { clearTimeout(timer); timer = setTimeout(() => run(view), d); };
        storage.relayout = (d = 0) => { full = true; schedule(d); };
        storage.relayoutNow = () => { full = true; clearTimeout(timer); run(view); };
        const onRelayout = () => { full = true; schedule(20); };
        view.dom.addEventListener('kv-relayout', onRelayout);
        schedule(0);
        return {
          update(v, prev) {
            if (v.state.doc === prev.doc) return;
            const at = prev.doc.content.findDiffStart(v.state.doc.content);
            if (at != null) dirtyFrom = Math.min(dirtyFrom, at);     // positions before it are the same in both documents
            schedule();
          },
          destroy() { clearTimeout(timer); view.dom.removeEventListener('kv-relayout', onRelayout); }
        };
      }
    })];
  }
});
