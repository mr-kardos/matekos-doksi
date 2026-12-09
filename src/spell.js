// Hungarian spell checking with Hunspell (WebAssembly) and the Magyar Ispell 1.9 dictionary (LibreOffice;
// MPLv2 / LGPLv3+, public/spell). Works the same on every computer – it does not depend on the operating system.
// Misspelled words get a red wavy underline (a decoration: not part of the document, never exported);
// right-click shows suggestions, "add to dictionary" and "ignore".
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const spellKey = new PluginKey('spell');
let hun = null, loading = null, enabled = true, loadErr = null, errListener = null;
const MAX_CACHE = 20000;
const cache = new Map(), ignored = new Set();
const USER_KEY = 'matekosdoksi.userdict';
let userWords = new Set();
try { userWords = new Set(JSON.parse(localStorage.getItem(USER_KEY) || '[]')); } catch (e) { /* none */ }

function saveUserWords() {
  try { localStorage.setItem(USER_KEY, JSON.stringify([...userWords])); } catch (e) { /* full or unavailable */ }
}
function cacheSet(w, okVal) {
  if (cache.size >= MAX_CACHE) {
    let drop = 2000;
    for (const k of cache.keys()) { cache.delete(k); if (--drop <= 0) break; }
  }
  cache.set(w, okVal);
}
export function onSpellError(fn) { errListener = typeof fn === 'function' ? fn : null; }
export const spellError = () => loadErr;

const fetchDict = async url => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status} (${url})`);
  return r.text();
};
export function loadSpell() {
  if (!loading) loading = (async () => {
    loadErr = null;
    const [{ createHunspellFromStrings }, aff, dic] = await Promise.all([
      import('hunspell-wasm'),
      fetchDict('./spell/hu_HU.aff'),
      fetchDict('./spell/hu_HU.dic')
    ]);
    hun = await createHunspellFromStrings(aff, dic);
    return hun;
  })().catch(e => {
    console.warn('spell', e);
    loadErr = e;
    loading = null;
    if (errListener) try { errListener(e); } catch (err) { /* ignore */ }
    throw e;
  });
  return loading;
}

// Common Hungarian case, ordinal, multiplier and adjective suffixes attached via hyphen to variables/numbers/expressions
// (e.g. x-szel, a-val, n-edik, 5-től, 10-es, f(x)-szel, α-val, 100%-os).
const HUN_ATTACHED_SUFFIXES = new Set([
  'a', 'e', 'i', 'o', 'u', 'á', 'é', 'í', 'ó', 'ö', 'ő', 'ú', 'ü', 'ű',
  'ba', 'be', 'ban', 'ben', 'ból', 'ből', 'ra', 're', 'ról', 'ről', 'n', 'on', 'en', 'ön',
  'hoz', 'hez', 'höz', 'nál', 'nél', 'tól', 'től', 'nak', 'nek', 'ig', 'ként', 'kor', 'ul', 'ül', 'ért',
  't', 'at', 'et', 'ot', 'öt', 'k', 'ak', 'ek', 'ok', 'ök', 'ai', 'ei', 'ái', 'éi', 'ja', 'je', 'juk', 'jük',
  'val', 'vel', 'bal', 'bel', 'cal', 'cel', 'dal', 'del', 'fal', 'fel', 'gal', 'gel', 'hal', 'hel',
  'jal', 'jel', 'kal', 'kel', 'lal', 'lel', 'mal', 'mel', 'nal', 'nel', 'pal', 'pel', 'ral', 'rel',
  'sal', 'sel', 'tal', 'tel', 'zal', 'zel', 'szal', 'szel', 'csal', 'csel', 'nyal', 'nyel', 'lyal', 'lyel', 'gyal', 'gyel', 'tyal', 'tyel', 'zsal', 'zsel',
  'vá', 'vé', 'bá', 'bé', 'cá', 'cé', 'dá', 'dé', 'fá', 'fé', 'gá', 'gé', 'ká', 'ké', 'lá', 'lé', 'má', 'mé', 'ná', 'né', 'pá', 'pé', 'rá', 'ré', 'sá', 'sé', 'tá', 'té', 'zá', 'zé', 'szá', 'szé',
  'as', 'es', 'os', 'ös', 's', 'ás', 'és', 'ós', 'ős', 'asok', 'esek', 'osok', 'ösök', 'ast', 'est', 'ost', 'öst',
  'adik', 'edik', 'odik', 'ödik', 'dik', 'adika', 'edike', 'odika', 'ödike', 'adikán', 'edikén', 'adiki', 'ediki',
  'szor', 'szer', 'ször', 'szoros', 'szeres', 'szörös', 'szorosa', 'szerese', 'szöröse', 'szorosát', 'szeresét', 'szörösét',
  'féle', 'fajta', 'szög', 'szögű', 'oldalú', 'elemű', 'jegyű', 'tagú', 'fokú', 'dimenziós', 'szerű', 'szerűen', 'szerűek',
  'ed', 'ad', 'od', 'öd', 'ede', 'ada', 'oda', 'öde', 'edet', 'adat', 'odot', 'ödöt', 'edrész', 'adrész'
]);
const MATH_ABBREVS = new Set([
  'sin', 'cos', 'tg', 'ctg', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctg', 'arcctg', 'arctan', 'arccot',
  'sinh', 'cosh', 'tanh', 'sh', 'ch', 'th', 'log', 'ln', 'lg', 'exp', 'lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf',
  'mod', 'div', 'gcd', 'lcm', 'lnko', 'lkkt', 'sgn', 'det', 'dim', 'ker', 'deg', 'rad', 'grad',
  'dx', 'dy', 'dz', 'dt', 'du', 'dv', 'mm', 'cm', 'dm', 'km', 'mg', 'kg', 'dkg', 'ml', 'dl', 'cl', 'hl', 'hz', 'khz', 'mhz', 'ghz', 'pa', 'kpa', 'mpa', 'kw', 'mw', 'kwh'
]);
const MATH_STEMS = [
  'koordinátarendszer', 'koordinátasík', 'koordinátatengely', 'koordinátá', 'értékkészlet', 'értelmezési',
  'monotonitás', 'konvexitás', 'konkavitás', 'inflexiós', 'szélsőérték', 'aszimptotá', 'aszimptota',
  'diszkrimináns', 'együttható', 'másodfokú', 'elsőfokú', 'harmadfokú', 'negyedfokú', 'polinom', 'binomiális',
  'kombinatorika', 'permutáció', 'variáció', 'kombináció', 'valószínűségszámítás', 'hipergeometrikus',
  'trigonometria', 'trigonometrikus', 'logaritmus', 'logaritmikus', 'exponenciális', 'hatványfüggvény',
  'gyökfüggvény', 'abszolútérték', 'törtegyenlet', 'egyenletrendszer', 'egyenlőtlenség', 'egyenlőtlenségrendszer',
  'számegyenes', 'intervallum', 'részhalmaz', 'komplementer', 'kardinalitás', 'bijektív', 'injektív', 'szürjektív',
  'derivált', 'integrál', 'határérték', 'differenciálható', 'differenciálegyenlet', 'skaláris', 'vektoriális',
  'szögfelező', 'oldalfelező', 'súlyvonal', 'magasságvonal', 'köréírható', 'beírható', 'középponti', 'kerületi',
  'egybevágóság', 'hasonlóság', 'szimmetria', 'szimmetrikus', 'téglatest', 'tetraéder', 'oktaéder', 'dodekaéder', 'ikozaéder',
  'testátló', 'lapátló', 'alaplap', 'oldallap', 'szinusztétel', 'koszinusztétel', 'szinusz', 'koszinusz', 'tangens', 'kotangens',
  'pitagorasz', 'thalész', 'euklidész', 'euklideszi', 'euler', 'gauss', 'fermat', 'fibonacci', 'pascal', 'descartes',
  'viète', 'viete', 'cramer', 'lagrange', 'cauchy', 'bernoulli', 'bayes', 'csebisev', 'chebyshev', 'geogebra', 'geogebrá',
  'mathtype', 'latex', 'overleaf', 'prímszám', 'prímtényezős', 'oszthatóság', 'kongruencia', 'kongruens',
  'feladatsor', 'megoldókulcs', 'részpont', 'részfeladat', 'alapfeladat', 'szorgalmi', 'zárthelyi', 'tizedesvessző'
];
const STEM_SUFFIX_RE = /^(?:[aáeéiíoóöőuúüű]?[kntmszrljvdgbpfch]{0,3}[aáeéiíoóöőuúüű]?[knltmr]{0,2})$/u;

/** True when `w` is a valid Hungarian math/STEM prose token (e.g. x-szel, a-val, n-edik, α-val, koordinátarendszerben). */
export function isMathProseToken(w, prevChar = '', prevPrevChar = '') {
  if (!w) return false;
  const low = w.toLowerCase();
  if (MATH_ABBREVS.has(low)) return true;
  // Suffix right after a hyphen attached to a number, closing bracket, unit/percent/degree, or formula (\ufffc)
  if ((prevChar === '-' || prevChar === '–') && prevPrevChar && /[\d)\]\}%°′″\ufffc]/.test(prevPrevChar)) {
    if (HUN_ATTACHED_SUFFIXES.has(low)) return true;
  }
  // Variable (1-2 Latin or Greek letters, e.g. x-szel, a-val, AB-vel, α-val, n-edik) + Hungarian suffix
  const hy = w.indexOf('-');
  if (hy > 0 && hy <= 2 && w.indexOf('-', hy + 1) < 0) {
    const base = w.slice(0, hy), suf = w.slice(hy + 1).toLowerCase();
    if (/^[A-Za-z\u0370-\u03FF]{1,2}$/.test(base) && HUN_ATTACHED_SUFFIXES.has(suf)) return true;
  }
  // Hyphenated math compounds like "Pitagorasz-tétel", "Thalész-kör", "Euler-egyenes"
  if (hy > 2) {
    const parts = low.split('-');
    if (parts.length === 2 && MATH_STEMS.some(st => parts[0] === st || parts[0].startsWith(st)) && (parts[1].length >= 2 && (HUN_ATTACHED_SUFFIXES.has(parts[1]) || parts[1].startsWith('tétel') || parts[1].startsWith('kör') || parts[1].startsWith('egyenes') || parts[1].startsWith('háromszög') || parts[1].startsWith('féle') || parts[1].startsWith('rendszer') || parts[1].startsWith('formula') || parts[1].startsWith('sor')))) {
      return true;
    }
  }
  // Curated Hungarian math stems + optional inflectional suffix
  for (const st of MATH_STEMS) {
    if (low === st) return true;
    if (low.startsWith(st)) {
      const rest = low.slice(st.length);
      if (rest.length <= 7 && (HUN_ATTACHED_SUFFIXES.has(rest) || STEM_SUFFIX_RE.test(rest))) return true;
    }
  }
  return false;
}

const WORD = /[\p{L}][\p{L}\p{M}]*(?:[’'-][\p{L}\p{M}]+)*/gu;
export function checkWord(w, prevChar = '', prevPrevChar = '') {
  if (!w || w.length < 2 || ignored.has(w) || userWords.has(w) || userWords.has(w.toLowerCase())) return true;
  if (/^[\p{Lu}]+$/u.test(w) && w.length <= 4) return true;          // abbreviations (ÁFA, SI…)
  if (isMathProseToken(w, prevChar, prevPrevChar)) return true;
  let r = cache.get(w);
  if (r === undefined) {
    r = hun ? (hun.testSpelling(w) || (w.includes('-') && w.split('-').every(p => !p || isMathProseToken(p) || hun.testSpelling(p)))) : true;
    cacheSet(w, r);
  }
  return r;
}
function build(doc) {
  if (!hun || !enabled) return DecorationSet.empty;
  const decos = [];
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return;
    // Join contiguous non-code/non-link text nodes so words split by bold/italic/comment marks are checked whole
    let run = '', map = [];
    const flush = () => {
      if (run) {
        WORD.lastIndex = 0; let m;
        while ((m = WORD.exec(run))) {
          const prev = m.index > 0 ? run[m.index - 1] : '';
          const prev2 = m.index > 1 ? run[m.index - 2] : '';
          if (!checkWord(m[0], prev, prev2)) {
            const from = map[m.index], to = map[m.index + m[0].length - 1] + 1;
            decos.push(Decoration.inline(from, to, { class: 'spell-err', 'data-word': m[0] }));
          }
        }
      }
      run = ''; map = [];
    };
    n.forEach((c, off) => {
      if (c.isText) {
        if (c.marks.some(mk => mk.type.name === 'code' || mk.type.name === 'link')) { flush(); return; }
        const base = pos + 1 + off;
        for (let i = 0; i < c.text.length; i++) { run += c.text[i]; map.push(base + i); }
      } else if (c.type.name === 'math') {
        // Keep \ufffc in the run so a suffix right after a formula (e.g. $f(x)$-szel) is recognized as attached
        run += '\ufffc'; map.push(pos + 1 + off);
      } else {
        flush();
      }
    });
    flush();
    return false;
  });
  return DecorationSet.create(doc, decos);
}
/** The spell-check plugin: re-checks shortly after the text changes. */
export function spellPlugin() {
  let timer = 0;
  return new Plugin({
    key: spellKey,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, old) { const m = tr.getMeta(spellKey); if (m) return m; return tr.docChanged ? old.map(tr.mapping, tr.doc) : old; }
    },
    props: { decorations(st) { return spellKey.getState(st); } },
    view(view) {
      const run = () => { if (!view.dom.isConnected) return; view.dispatch(view.state.tr.setMeta(spellKey, build(view.state.doc)).setMeta('addToHistory', false)); };
      const later = (d = 500) => { clearTimeout(timer); timer = setTimeout(run, d); };
      view._spellRun = later;
      if (enabled) loadSpell().then(() => later(50)).catch(() => {});
      return { update(v, prev) { if (enabled && v.state.doc !== prev.doc) later(); }, destroy() { clearTimeout(timer); } };
    }
  });
}
export function setSpellEnabled(view, on) {
  enabled = on;
  if (on) return loadSpell().then(() => { view._spellRun && view._spellRun(0); return true; }).catch(() => { enabled = false; return false; });
  view.dispatch(view.state.tr.setMeta(spellKey, DecorationSet.empty).setMeta('addToHistory', false));
  return Promise.resolve(false);
}
export const spellReady = () => !!hun;
export function suggestions(word) { try { return hun ? hun.getSpellingSuggestions(word).slice(0, 7) : []; } catch (e) { return []; } }
export function getUserWords() { return [...userWords].sort((a, b) => a.localeCompare(b, 'hu')); }
export function addUserWord(word, view) {
  const w = String(word || '').trim();
  if (!w) return false;
  userWords.add(w); saveUserWords();
  cache.delete(w); cache.delete(w.toLowerCase());
  if (view && view._spellRun) view._spellRun(0);
  return true;
}
export function removeUserWord(word, view) {
  const w = String(word || '').trim();
  if (!w || !userWords.has(w)) return false;
  userWords.delete(w); saveUserWords();
  cache.delete(w); cache.delete(w.toLowerCase());
  if (view && view._spellRun) view._spellRun(0);
  return true;
}
export function addToDictionary(word, view) { return addUserWord(word, view); }
export function ignoreWord(word, view) { ignored.add(word); if (view && view._spellRun) view._spellRun(0); }
export function resetIgnored(view) { ignored.clear(); if (view && enabled && view._spellRun) view._spellRun(0); }
/** Remove / bring back the underlines (e.g. while a PDF is made). */
export function hideSpell(view) { view.dispatch(view.state.tr.setMeta(spellKey, DecorationSet.empty).setMeta('addToHistory', false)); }
export function showSpell(view) { if (enabled) view._spellRun && view._spellRun(0); }
