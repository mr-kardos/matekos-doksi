# Matekos Doksi 1.4.8

Document editor (WYSIWYG, print-ready pages) with live inline TeX, the twin of **Matekos Prezi**. Built with
**TipTap** (text editor), **MathJax 4** (formulas), **MathLive** (visual formula editor) and **Tauri 2**
(Windows/macOS app). The formula editor, `$…$` typing, pasted TeX, tables, lists, colours and fonts are the
same code as in Matekos Prezi.

Each document uses one of 9 font sets (text font + matching MathJax 4 math font), chosen in the template
panel: TeX Gyre Bonum (default), Pagella, Termes, Schola, Latin Modern, New Computer Modern, STIX Two,
Fira Sans, DejaVu Serif – plus 16 more text families for single passages. Every font was tested for the
Hungarian letters ő ű Ő Ű (also inside formulas, `\text{…}`, bold and italic). The fonts are built into the
app and embedded in every PDF, so documents look identical on every computer and on paper.

## Installers without a terminal

See **HOW-TO-MAKE-INSTALLERS.md**: GitHub builds the Windows setup wizard and the Mac .dmg for you.

## Build the desktop app yourself

You build on the system you are targeting (Windows installer on Windows, Mac app on a Mac).
One-time setup: Node.js LTS, Rust (`rustup`), and on Windows the "Microsoft C++ Build Tools"
(Desktop development with C++); on macOS `xcode-select --install`.

```
npm install
npm run tauri build
```

The installer ends up in `src-tauri/target/release/bundle/`. Development with hot reload: `npm run tauri dev`.

## Features

* Pages exactly as printed: paper size (A4, A5, A6, A3, custom), margins, gutter, mirrored margins, real line-by-line
  page breaks (keep with next, no widows / orphans), page miniatures in the left panel, zoom.
* Text: bold / italic / underline / strike, super- and subscript, capitals, letter spacing, colour, highlight,
  line shading (margin to margin), lines above / below paragraphs, alignment, indents, first-line and hanging
  indents, line spacing, space before / after, tabulators (left, centre, right; dotted or line fill; a right tab
  whose text does not fit moves to the next line at its stop), format painter, find and replace.
* Formulas: `$…$` becomes a formula when the closing `$` is typed; pasted `$…$`, `$$…$$`, `\(…\)`, `\[…\]` become
  formulas automatically; visual formula editor (MathLive) with favourites; Hungarian notation (tg, ctg, decimal
  comma); formulas take the font, size, weight and colour of the text around them.
* Lists: bullets (any symbol, a picture or the Matekos infinity sign), numbering (1. 1) a) A. i. I.), start numbers,
  nesting by Tab / Shift+Tab that moves exactly the selected items, inner lists on the same line (1. a) …).
* Tables: insert / delete rows and columns (new ones take the look of their neighbours), merge cells, fill,
  borders (also invisible – shown dashed while working in the table), widths, heights, cell margins, alignment;
  "Két hasáb": a borderless two-column layout (selected text is divided into it). Tables can also be placed freely
  on the page (move handle), with the text wrapping around them.
* Pictures: in the line, on their own line, or with text wrapping / over / behind the text; wrapped pictures move
  freely once selected, stay inside the margins and move with their paragraph (as in Word); resizing from any corner;
  picture row under the ribbon: crop, original picture, opacity, corner rounding, placement, replace, delete.
* Templates (right panel; changes stay in the document, a template file is only changed by „Sablonfájl frissítése”): page, header and footer (edited on the page, three columns, fields for page number,
  page count, date, title; first page number; odd / even / first page; own header texts for page ranges), watermark, paragraph styles (Normál, Főcím,
  Cím, Alcím: font, size, colour, B/I/U, shading, alignment, spacing, indents, letter spacing, tabulators, keep with
  next, no space between same-style paragraphs), default list symbols. Built-in templates Sima and Feladatsor
  (`public/presets/*.mdsab`); any template can be saved as a **Matekos Doksi Sablon** (.mdsab) and used in other
  documents.
* The app's own right-click menu (text, formulas, pictures, tables, lists); word count and statistics at the bottom
  of the left panel.
* Comments: on text, pictures or table cells; purple marks on the page (never printed); reply, resolve, delete;
  listed in document order; saved in the document.
* Eye mode: spaces, paragraph ends, line breaks, tabs (with their stop), indents, space before / after, hidden
  table borders and differences from the paragraph styles, drawn in green over the text.
* Spell checking: Hunspell with the Hungarian Magyar Ispell dictionary, built in (works the same on every computer).
* Import: Word (.docx – text, formatting, lists, tables, MathType and Word equations as TeX), Markdown (.md).
  Export: exact PDF (text stays text, formulas as vectors), printing, Markdown.
* Saving: "Mentés" writes the document's own `.mdoksi` file (asks only the first time), "Mentés másként" writes a new
  file; autosave keeps your work if the app closes unexpectedly. Light and dark mode.

## Changes

* 0.10.2 – safety (as in Matekos Prezi): every window keeps its own automatic draft, pictures are stored once (not
  with every change); unsaved documents of windows that are no longer running can be restored from the home screen;
  new / open / import and a double-clicked file never discard unsaved work silently; saving writes a temporary file
  first and then swaps it in; the home screen lists the recently used documents; a "new version" notice at start-up
  (`src/updates.js`, `update.json`); automated tests (`npm test`).

* 0.10.3 – checking and editing (as in Matekos Prezi):
  * comments: the reviewer's name and icon (typed once, kept by the app), open / all filter, stepping to the next /
    previous open comment, the number of open comments on the page miniatures;
  * pasted text arrives without the look of its source – paragraphs, headings, lists (also Word's), tables, bold,
    italic, underline, super- / subscript and links stay (`src/paste.js`);
  * list symbols take the size and colour their item's text starts with; only `- ` starts a list while typing;
    `"` becomes „ or ”, `--` becomes – (not inside a `$…` formula; Backspace undoes the correction);
  * find: also across formatting changes inside a paragraph, and in the TeX code of formulas (search only);
  * zoom with Ctrl/⌘ + wheel, a touchpad pinch and Ctrl/⌘ + plus / minus / 0;
  * formula editor: the "Egyéb" tab holds Space, Nagy space, Óriás space and the frame (`\boxed`).

* 0.10.4 – picture captions: a text above and / or below a picture ("Felirat…" in the picture row), centred to the
  picture and moving with it (also with freely placed pictures: the text keeps clear of the captions); their look
  (size, colour, italic, bold) is part of the template: Szövegstílusok → Képfelirat. Stored on the picture
  (`capTop`, `capBot`).

* 0.10.5 – undo / redo also cover the template (page, margins, styles, header and footer, template files), in the
  order the changes were made; page miniatures are drawn again only for the pages that changed (and each takes only
  its own line shading); the left panel can list the document's headings with their page ("Címsorok") – a click
  goes there.

* 0.10.6:
  * table of contents (ribbon, next to the page break): written from the headings (Főcím, Cím, Alcím) as ordinary
    paragraphs – text, dotted right tab, page number; the same button refreshes it, and it is refreshed before a
    PDF / printing;
  * automatic hyphenation (template → Szövegstílusok → "Automatikus elválasztás", off by default): Hungarian rules
    (the TeX patterns `hyph-hu`, through the `hyphen` package – loaded only when switched on). The text is not
    changed: the words at the start of a line get invisible break points as decorations, so the result is the same
    on Windows, on the Mac and in the PDF.

* 1.0.0 – fixes:
  * dot leaders of tab stops are round "…" dots on the baseline (screen and PDF), as in Word;
  * the tab stop popup shows the template's stops of the paragraph style too – changing them there changes only the
    selected paragraphs; every stop has an edit button (position and fill);
  * zoom: a touchpad pinch / touch screen pinch is recognised by the pointer's place (Mac gesture events too);
  * comments: ▲ ▼ and a click on a card scroll the document to the comment (our own scrolling animation – the
    browser's smooth scrolls cancelled each other); the page miniatures' comment counts are taken from the drawn
    highlights and are hidden while the comments are hidden and the panel is closed; a click on a page miniature
    always scrolls to the page;
  * picture captions: applied with OK (Mégse / Esc leaves them unchanged); the text wrapped around a picture keeps
    clear of its captions;
  * table of contents: refreshing keeps each line's own text and formatting (only the page numbers are renewed;
    new headings get the look of the existing lines of their level);
  * a narrow left panel puts its buttons under each other.

* 1.0.1:
  * template: the picture captions have a style card like the paragraph styles (font, size, colour, bold, italic,
    underline), right under them; "Automatikus elválasztás" is in the Normál card; the header page ranges stand
    under the page types and can hold for every page or only the odd / even ones;
  * header / footer: the middle column is centred and the right one right-aligned by default;
  * "Lektor mód" (the eye button) also shows the hanging indent of list items;
  * list symbols: the room before the text grows with the list's widest symbol (as in Matekos Prezi);
  * the window can be made as narrow as half a screen;
  * formula editor: the Space and Óriás space buttons show their names; File menu and right-click menu with icons.

* 1.0.2: fixes a start-up error of 1.0.0 – 1.0.1 (the comment marks of the page miniatures were asked for before the
  miniatures existed, which stopped the rest of the app from starting: buttons without icons, empty menus and
  settings); in a narrow window the document title moves to its own row, so every button of the top bar stays
  reachable.

* 1.0.3: the text wraps around freely placed pictures with captions again (a caption's text was taken for a line
  of the paragraph, so the wrap area was placed wrong); the paragraph settings show a list item's hanging indent
  (the room of its symbol) with its value; Lektor mód: indents in the same row share one label, so the labels never
  cover each other; larger edit / delete buttons for the tab stops; a narrow left panel keeps its close button at the
  top right (only "Címsorok" moves under "Oldalak").

* 1.1.0:
  * non-breaking space: Ctrl/⌘+Shift+Space (also in the right-click menu); Lektor mód shows it as °;
  * links: ribbon button and Ctrl/⌘+K (on the selection, or the address itself as text), Ctrl/⌘ + click opens them;
    they stay clickable in the PDF and are kept by the Markdown import / export;
  * find and replace also in the headers and footers (after the matches of the text);
  * long documents: typing no longer freezes the app for seconds when there are many freely placed pictures (every
    paragraph is measured once per round, unchanged text-wrap floats and page miniatures are kept, the rounds
    between page breaks and text wrap are limited, with a final round when things are quiet);
  * the line above a picture is no longer pushed beside it (the picture has no wrap margin above it, and the float of
    a line inside a paragraph is anchored in that line);
  * code: the editor's code is in `src/main/`, one file per topic (as in Matekos Prezi; the built app is the same as
    before the split); `npm test` also checks the parts; `npm run test:app` builds the app and runs it in a headless
    Chrome – it clicks every ribbon button and popup and tries a few features (the first time:
    `npx playwright install chromium`).

* 1.2.0:
  * two pages side by side when the zoom is so small that they fit (in a book with mirrored margins the first page
    stands alone on the right); these are pictures of the pages – a click goes back to the last zoom with one page
    in a row, with the cursor at the place clicked;
  * ribbon: the four alignments are one button with a menu (its icon shows the alignment in effect); new order –
    style, alignment, paragraph, tab stops, indents, lists, Háttérszín (formerly line shading), horizontal line, two
    columns | formula, table, picture, page break | find, spelling, Lektor mód | "⋯" more: link, table of contents,
    non-breaking space, comment (menus with icons);
  * table of contents: its own popup – insert, refresh, and its look (indent by level – off by default –, bold main
    headings, dots / line / nothing to the number; kept in the template, applied to the existing lines too);
  * left panel: one switch button for pages / headings;
  * text never runs into a freely placed picture: a line counts by its line box (not by its taller glyph box), and a
    line that only just reaches the picture still makes room.

* 1.2.1: a cropped picture can be moved right up to the margins (its drag picture showed the whole, uncropped picture
  shifted by the cropped part, so it was placed off by that amount); while the picture / table row is shown, the
  document can be scrolled up so that the top of the first page is visible below it (the pages do not move when the
  row appears); the left panel's switch stays in place and its icon and text are aligned; ribbon: the indent buttons
  come right after the numbered list, the alignment button has no arrow and is highlighted for every alignment but
  left, "⋯ További funkciók" without the comment item; the look of the table of contents is stored in the document
  (`toc` in the .mdoksi file), not in the template.

* 1.2.2: the ready-made "Feladatsor" template is the new one (`public/presets/feladatsor.mdsab`); the alignment
  button is as wide as the other buttons, with its icon in the middle.

* 1.3.0:
  * formulas: broken TeX is shown in red with the reason in Hungarian (and announced before a PDF); pasted LaTeX
    environments (align, gather, equation…), MathML of web pages and equations copied from Word become formulas; a
    formula copied out arrives as its TeX; the formula editor follows its formula while the text changes; a
    "Többsoros" tab and Shift+Enter for equations aligned at their "=" signs; a formula can be saved as SVG / PNG or
    copied as a picture; "Számozás újrakezdése" works;
  * long documents: typing stays fast with many tabs and formulas (tabs laid out in rounds and only where the text
    changed, page breaks measured again only from the change on);
  * page breaks: a Cím with its Alcím moves together with the text under it; no single line of a three-line
    paragraph; rows without borders ("Két hasáb") continue on the next page;
  * safety: a document file is checked before it is opened (a newer or damaged file is refused, never opened empty);
    files are saved through a temporary file that is flushed to the disk; the app reaches only the files the user
    chose; "quit without saving" really throws the changes away; the questions start on the safe button;
  * Word import: pictures in the line or tied to their paragraph, Symbol characters, aligned equation systems, the
    paper size and margins; an unreadable MathType equation is marked as an error;
  * LaTeX export (.tex, or .zip with the pictures); Esc closes menus and the formula editor, the arrow keys move in
    menus; help and the list of shortcuts (F1); Ctrl/⌘+N; zoom keys on a Hungarian keyboard; deleting a comment asks
    first.

* 1.3.1:
  * pasting from Word: MathType formulas become formulas (read from the clipboard's RTF; an unreadable one is a
    boxed "?" with a warning); Word formulas pasted on the Mac no longer arrive twice, nor do KaTeX / MathJax
    formulas of web pages; a degree sign already in a superscript gets one superscript;
  * pictures land exactly where they are dropped; the text around one or more pictures settles fully (no line under
    a picture, no empty band below it);
  * eye mode: a menu to choose what it shows – text formatting, paragraph formatting, formulas highlighted;
  * lists: space before / after set on items stays as set, also when the level changes or the numbering restarts;
  * the page count at the bottom of the left panel; resizing the side panels is smooth; a little room after the
    paragraph style box.

* 1.3.2:
  * mathematical signs typed as text (= + − < > ≤ ≥ ≠ ± × ÷ ° ′ ″ ( ) [ ] { } | ∞ ∈ ⊂ → …) are drawn with the glyphs of
    the formulas (`src/symbols.js`: a small font made from the math font at start-up), on the screen and in the PDF;
    a space typed next to them is as wide as TeX makes it (`src/editor/symbolSpacing.js`);
  * with Bonum, every Greek letter – in the formulas and in the text – comes from STIX Two (Bonum's α looked like
    its a);
  * the formula editor's degree and prime signs (\degree, \prime, \doubleprime, x^{\prime}^{\prime}) are written as
    TeX writes them: no more "\doubleprime" error, no large prime on the line.

* 1.3.3:
  * brackets typed as they are – ( ) [ ] \{ \} – grow with their content (as \left … \right, with the spacing of a
    plain bracket); unpaired ones (Hungarian intervals), sized ones and \text{…} stay as they are;
  * integrals have their limits above and below the sign; primes in a superscript (x^{''}) and typed ′ ″ are plain
    TeX primes;
  * in fonts without a math version (Lato, Roboto…) ° ′ ″ % and brackets keep the font's own look;
  * a selected formula can be made bold / normal again and again; making a formula in a bold heading normal no
    longer moves everything below it; tall pieces of formulas that may break into lines keep room above and below.

* 1.3.4:
  * page breaks: once the breaks are in, the pages are checked and laid out again from a break that moved (a
    paragraph beside a picture becomes shorter on the next page) – no line slips into the header any more;
  * Greek letters are upright everywhere: in the formulas (also bold) and in italic text, on the screen and in the PDF.

* 1.4.0:
  * find and replace: stepping backwards (Find Previous / Shift+Enter) and replacing directly inside formula TeX code;
  * spell checking: personal dictionary ("Hozzáadás a szótárhoz") and recognition of Hungarian math suffixes;
  * preflight and headers / footers: header and footer overflow warnings, plus a preflight check before printing or
    exporting to PDF;
  * multi-window and Word import: improved multi-window handling and importing Word (.docx) documents directly from
    the home screen;
  * comments: editing comments, deleting individual replies, and automatic cleanup of orphaned comments;
  * LaTeX export polish and bug fixes across pagination, formulas, MathType (MTEF) / Word (.docx) import, LaTeX and
    PDF export, security, and the desktop app.

* 1.4.1:
  * desktop & templates: fixed a deadlock when opening a new window (`Új ablak` now runs asynchronously), fixed
    `Feladatsor` preset loading with proper header/footer font loading and error reporting, fixed opening recent files
    from the home screen across app updates, and renamed the template creation button to "Sablon létrehozása";
  * formulas & math typography: aligned inline formulas cleanly to the surrounding text baseline, auto-sized paired
    `|…|` absolute-value bars around tall expressions, and refined TeX operator spacing around plain-text math signs;
  * layout & pictures: fixed cursor/line-jump glitches when typing spaces, added a range-selection highlight and
    Word-style paragraph anchor icon for freely placed pictures, tightened bottom-line pagination consistency, and
    preserved relative indents on paragraphs wrapped beside pictures.

* 1.4.2:
  * typing & Lektor mode: fixed trailing-space caret shift via an `includes('')` guard in `src/editor/symbolSpacing.js`,
    and lowered the Lektor-mode space dot by adjusting `Doksi Space` font metrics;
  * pictures: changed the paragraph anchor icon for freely placed pictures to red;
  * hanging indentation: stopped auto-adding left indent when setting a hanging indent, started the first line at the
    left margin when left indent is 0, and updated Lektor-mode hanging/left indent labels to display cleanly on
    single-line and multiline paragraphs.

* 1.4.6:
  * editor & pagination: fixes across lists, undo history, pagination, and layout performance;
  * math & formulas: fixes across the MathJax engine (including balanced spacing around the degree sign `°` / `\degree`),
    formula editor (including auto-expanding height for multi-line equations), inline formula nodes, and tab-stop layout;
  * Lektor mode & pictures: instant incremental in-text Lektor mark updates while typing, first-line vertical alignment
    for Lektor labels and image anchor icons, inward Lektor label offset beside wrapped images, and independent anchor placement;
  * I/O, import/export & desktop: hardened file persistence and Tauri security, targeted macOS open-files events to a
    single window, eliminated sample-document flash when opening recent files, and fixed DOCX/MathType (MTEF) import
    plus PDF and LaTeX export issues;
  * UI & editing: collapsible Templates box in the right panel, fixes across find/replace, spell checking,
    headers/footers, context menus, paragraph/list controls, and template panels.

* 1.4.7:
  * formula editor: typed function names become their commands, as in Matekos Prezi (`lg` → `\lg`, `ln`, `sin`,
    `cos`, `tg`, `ctg`, `sqrt`, `alpha`…); a finished name is converted as soon as it cannot continue, or on Enter.
* 1.4.8:
  * formula editor: only names that stay words are converted while typing (function names such as `sin`, `tg`,
    `lg`, `log`, `lim`, `max`; `dx`; the units `mm`, `cm`, `dm`, `km`, `kg`, `dkg` as upright text) – no Greek
    letters, symbols or structures from typed names any more; `<=` → ≤, `>=` → ≥;
  * formula editor: a letter typed in an index or exponent is no longer joined with the letter before it (`p_i`
    no longer becomes π); MathLive's `\imaginaryI`, `\exponentialE`, `\differentialD` and `\differencedelta`
    are written and drawn as plain TeX (they showed as red TeX);
  * formula palette: the two "…" buttons moved to Egyéb, with a new "Álló szöveg" (upright text, `\text`) button
    (→ at its end goes back to the formula); the three bracket buttons have their names; ° also among the Greek letters.
  * formula editor: a Mértékegységek tab (lengths, areas, volumes, capacities, masses, times, km/h, m/s, °C, Ft) – units
    are upright text after a space (`\text{ cm}`), typed or from the buttons; typed `ml`, `lnko`/`LNKO`, `lkkt`/`LKKT`;
    new signs: ‰, repeating decimals (a dot over the digit), ℝ₀⁺, ℤ₀⁺, ⇏, ∎, ∦; the text button is "Szöveg";
  * an angle is always drawn as ∢ (`\angle` and `\measuredangle` too, also in older files);
  * unsaved changes when closing: Mégse, Kilépés mentés nélkül, Mentés és kilépés – only the last one red.
  * the constants e and i are always plain italic letters: `\mathrm{e}`, `\mathrm{i}` (also in pasted TeX and older
    formulas) and MathLive's `\exponentialE`, `\imaginaryI` become e, i;
  * "Frissítések keresése" in the File menu is light red while a newer version is out; the update links open the
    latest release (`…/releases/latest`).

## File format

`.mdoksi` is JSON: `{ app: 'matekos-doksi', v: 2, title, tpl, doc, colors, comments, customTpl }` – `doc` is the
TipTap document, `tpl` the template. `.mdsab` (Matekos Doksi Sablon) is JSON with the template only.
A file with a higher `v` than the app knows is refused (it was made by a newer version).

## Project layout

* `src/main.js` – the list of the editor's parts in `src/main/` (one file per topic, joined into one module by
  `vite.config.js`): setup, editor, layout, overlays, toolbar, menus, pictures, header / footer, formula editor,
  panels, comments, templates, documents, export, home screen, start-up
* `src/editor/extensions.js` – TipTap extensions (paragraph formatting, typing, page break, tabs…); it also passes on
  the topical ones: `lists.js`, `tables.js`, `mathNode.js` (formulas in the text), `pictures.js` (pictures, freely
  placed objects); `shared.js` – small helpers
* `src/editor/pagination.js` – line-by-line page breaks
* `src/pages.js`, `src/template.js` – page sheets, headers / footers, template defaults
* `src/pdf.js` – exact PDF export; `src/latex.js` – LaTeX export; `src/marks.js` – eye mode; `src/shading.js` – line shading
* `src/importDocx.js`, `src/mtef.js` – Word / MathType import; `src/markdown.js` – Markdown import / export;
  `src/paste.js` – pasted text, formulas from Word and web pages
* `src/mathEditor.js` – the formula editor; `src/math.js` – MathJax; `src/spell.js` – spell checking;
  `src/fontsets.js`, `src/fonts/` – fonts
* `public/presets/` – built-in templates; `public/spell/` – the Hungarian dictionary
* `src-tauri/` – the desktop app (Rust: safe saving, file access), installer settings, icons
* `tests/` – `npm test` (unit tests), `npm run test:app` (the whole app in a headless Chrome); `npm run lint`;
  `scripts/set-version.mjs` – `npm run set-version -- 1.3.0`; GitHub runs the tests on every push
  (`.github/workflows/test.yml`)
