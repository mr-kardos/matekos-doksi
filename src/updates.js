// "A new version is out" notice. At start-up the app reads a small announcement file (update.json) and, when
// the version in it is newer than this app's, shows the message with a download button. Nothing is sent about the
// user; without internet (or without the file) the app simply starts as usual.
// To announce an update: edit update.json in the GitHub repository (version, message, url).
export const UPDATE_URL = 'https://raw.githubusercontent.com/mr-kardos/matekos-doksi/main/update.json';
export const APP_VERSION = __APP_VERSION__;

function parseSemver(v) {
  const s = String(v || '').trim().replace(/^v/i, '').split('+')[0];
  const dash = s.indexOf('-');
  const coreStr = dash < 0 ? s : s.slice(0, dash);
  const preStr = dash < 0 ? '' : s.slice(dash + 1);
  const core = coreStr.split('.').map(x => parseInt(x, 10) || 0);
  const pre = preStr ? preStr.split('.').filter(Boolean) : [];
  return { core, pre };
}
export function newer(a, b) {           // is version a newer than b? (SemVer: 1.3.4 > 1.3.4-beta.1)
  const x = parseSemver(a), y = parseSemver(b);
  for (let i = 0; i < Math.max(x.core.length, y.core.length); i++) {
    const ax = x.core[i] || 0, by = y.core[i] || 0;
    if (ax !== by) return ax > by;
  }
  if (!x.pre.length && !y.pre.length) return false;
  if (!x.pre.length) return true;        // final release is newer than pre-release of same core
  if (!y.pre.length) return false;       // pre-release is older than final release of same core
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (i >= x.pre.length) return false;
    if (i >= y.pre.length) return true;
    const ap = x.pre[i], bp = y.pre[i];
    if (ap === bp) continue;
    const an = /^\d+$/.test(ap), bn = /^\d+$/.test(bp);
    if (an && bn) return parseInt(ap, 10) > parseInt(bp, 10);
    if (an !== bn) return !an;           // per SemVer: numeric < non-numeric
    return ap > bp;
  }
  return false;
}
/** {version, message, url} when there is a newer version, otherwise null (also on any error). */
export async function checkForUpdate(url = UPDATE_URL) {
  if (!url || /FELHASZNALONEV/.test(url)) return null;          // not set up yet
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.version && newer(j.version, APP_VERSION) ? j : null;
  } catch (e) { return null; }
  finally { clearTimeout(t); }
}
export async function openLink(url) {
  // only web and e-mail addresses (a link in an imported or received document must never run anything)
  if (!/^(https?:|mailto:)/i.test(String(url || '').trim())) return;
  try { if (window.__TAURI_INTERNALS__) { const {openUrl} = await import('@tauri-apps/plugin-opener'); await openUrl(url); return; } } catch (e) { /* fall back */ }
  window.open(url, '_blank', 'noopener');
}
