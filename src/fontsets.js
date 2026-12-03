// The 9 font sets of Matekos Prezi: a text font and the MathJax 4 math font made for it.
// Every text font and every math font was checked to contain the Hungarian letters (ő ű Ő Ű and the other accented
// letters) – also inside formulas (\\text{…}). Computer Modern (MathJax 'tex') and Asana Math failed that test and are not offered.
// The chosen set is stored in the document template (tpl.font); the app shows and exports with exactly these files.
import { symbolsForFamily } from './symbols.js';
const FILES = import.meta.glob('./fonts/families/*/*.{ttf,otf}', {query: '?url', import: 'default', eager: true});
const fileOf = (fam, st) => Object.entries(FILES).find(([p]) => p.includes(`/families/${fam}/${st}.`))?.[1];

export const FONT_SETS = {
  bonum:   {label: 'TeX Gyre Bonum',        text: 'bonum',   math: 'bonum',   note: 'Bookman-szerű, kerek, jól olvasható'},
  pagella: {label: 'TeX Gyre Pagella',      text: 'pagella', math: 'pagella', note: 'Palatino-szerű, elegáns'},
  termes:  {label: 'TeX Gyre Termes',       text: 'termes',  math: 'termes',  note: 'Times-szerű'},
  schola:  {label: 'TeX Gyre Schola',       text: 'schola',  math: 'schola',  note: 'Century Schoolbook, tankönyvi'},
  modern:  {label: 'Latin Modern',          text: 'lmodern', math: 'modern',  note: 'a klasszikus LaTeX-kép'},
  newcm:   {label: 'New Computer Modern',   text: 'newcm',   math: 'newcm',   note: 'modern LaTeX-kép'},
  stix2:   {label: 'STIX Two',              text: 'stix2',   math: 'stix2',   note: 'Times-szerű, tudományos'},
  fira:    {label: 'Fira Sans',             text: 'fira',    math: 'fira',    note: 'talpatlan, kivetítve nagyon olvasható'},
  dejavu:  {label: 'DejaVu Serif',          text: 'dejavu',  math: 'dejavu',  note: 'széles, erős, kis méretben is jó'},
};
export const DEFAULT_FONT = 'bonum';
/** Has this text family a math version (a font set)? null / undefined: the document's default, Bonum. */
export const isMathFamily = fam => !fam || Object.values(FONT_SETS).some(f => f.text === fam);
/** Other text fonts (no math version): all four styles, Hungarian letters checked; subset to Latin/Greek/symbols. */
export const OTHER_FONTS = {
  liberationsans: 'Liberation Sans (Arial-szerű)', carlito: 'Carlito (Calibri-szerű)', caladea: 'Caladea (Cambria-szerű)',
  liberationmono: 'Liberation Mono (Courier-szerű)', roboto: 'Roboto', opensans: 'Open Sans', lato: 'Lato', montserrat: 'Montserrat',
  inter: 'Inter', notosans: 'Noto Sans', notoserif: 'Noto Serif', libertine: 'Linux Libertine', ubuntu: 'Ubuntu',
  atkinson: 'Atkinson Hyperlegible', comicneue: 'Comic Neue', jetbrains: 'JetBrains Mono'
};
/** All text families: key -> label. Math-capable ones first (key = the text family of a font set). */
export function allFamilies() {
  const math = [], seen = new Set();
  for (const f of Object.values(FONT_SETS)) if (!seen.has(f.text)) { seen.add(f.text); math.push([f.text, f.label]); }
  return {math, other: Object.entries(OTHER_FONTS)};
}
export const familyLabel = fam => { for (const f of Object.values(FONT_SETS)) if (f.text === fam) return f.label; return OTHER_FONTS[fam] ?? fam; };
export const familyCSS = fam => `'MP ${fam}'`;
/** Family key from a computed CSS font-family ("MP lato", serif …). */
export const familyFromCSS = css => (String(css).match(/MP ([a-z0-9]+)/) || [])[1] || null;
/** Greek letters typed in Bonum text come from STIX Two (Bonum's α is nearly the same shape as its a); the formulas of
 *  Bonum take their Greek from STIX Two as well (src/math.js). The PDF export draws them the same way. */
export const GREEK_RANGE = 'U+0370-03FF, U+1F00-1FFF';
export const isGreek = cp => (cp >= 0x370 && cp <= 0x3ff) || (cp >= 0x1f00 && cp <= 0x1fff);
const greekDone = new Set();
export function bonumGreek(cssName) {
  if (greekDone.has(cssName)) return; greekDone.add(cssName);
  for (const [st, weight, style] of STYLES) {
    const url = fileOf('stix2', st.replace('i', '') || 'r'); if (!url) continue;     // upright in italic text too
    try { const ff = new FontFace(cssName, `url(${url})`, { weight, style, unicodeRange: GREEK_RANGE }); document.fonts.add(ff); } catch (e) { /* Bonum's own Greek stays */ }
  }
}
/** Greek letters are upright everywhere: in italic text of any other family they come from its upright faces. */
function uprightGreekText(fam) {
  const css = 'MP ' + fam;
  if (fam === 'bonum' || greekDone.has(css)) return; greekDone.add(css);
  for (const [st, weight] of [['r', '400'], ['b', '700']]) {
    const url = fileOf(fam, st); if (!url) continue;
    try { document.fonts.add(new FontFace(css, `url(${url})`, { weight, style: 'italic', unicodeRange: GREEK_RANGE })); } catch (e) { /* its italic Greek stays */ }
  }
}
/** Register every family with the browser; the files are fetched only when a family is actually used. */
export function registerAllFamilies() {
  const {math, other} = allFamilies();
  for (const [fam] of [...math, ...other]) {
    if (loaded.has(fam)) continue;
    const list = STYLES.map(([st, weight, style]) => { const url = fileOf(fam, st); if (!url) return null;
      try { const ff = new FontFace('MP ' + fam, `url(${url})`, {weight, style}); document.fonts.add(ff); return ff; } catch (e) { return null; } });
    loaded.set(fam, Promise.resolve(list));
    if (fam === 'bonum') bonumGreek('MP bonum'); else uprightGreekText(fam);
    symbolsForFamily('MP ' + fam, isMathFamily(fam));              // its mathematical signs: those of the formulas (after its own faces)
  }
}
/** URL of one style ('r', 'b', 'i', 'bi') of a family. */
export const familyFileURL = (fam, st) => fileOf(fam, st);
export const fontSet = key => FONT_SETS[key] ?? FONT_SETS[DEFAULT_FONT];
export const familyName = key => 'MP ' + fontSet(key).text;
const STYLES = [['r', '400', 'normal'], ['b', '700', 'normal'], ['i', '400', 'italic'], ['bi', '700', 'italic']];

const loaded = new Map();   // family -> promise
/** Register a text font (4 styles) with the browser. */
export function loadTextFamily(fam) {
  if (loaded.has(fam)) return loaded.get(fam).then(list => Promise.all((list || []).map(ff => ff && ff.load ? ff.load().catch(() => null) : ff)));
  const p = Promise.all(STYLES.map(([st, weight, style]) => {
    const url = fileOf(fam, st); if (!url) return null;
    try { const ff = new FontFace('MP ' + fam, `url(${url})`, {weight, style}); document.fonts.add(ff); return ff.load().catch(() => null); }
    catch (e) { return null; }
  }));
  loaded.set(fam, p); if (fam === 'bonum') bonumGreek('MP bonum'); else uprightGreekText(fam); symbolsForFamily('MP ' + fam, isMathFamily(fam)); return p;
}
/** Use a font set for the slides (CSS variable --slide-font). */
export function applyTextFont(key) {
  const fam = fontSet(key).text;
  document.documentElement.style.setProperty('--slide-font', `'MP ${fam}', Georgia, serif`);
  return loadTextFamily(fam);
}
/** The raw font files of a text family (for turning text into outlines in PowerPoint / PDF export). */
export async function familyFiles(fam) {
  const out = {};
  for (const [st] of STYLES) out[st] = await (await fetch(fileOf(fam, st))).arrayBuffer();
  return out;
}
export const fontFiles = key => familyFiles(fontSet(key).text);
