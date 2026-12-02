// Matekos Doksi – the editor.
//
// Its code is in the folder  src/main/ , one file per topic. When the app is built (and in "npm run dev"),
// vite.config.js joins the files listed below, in this order, into this one module – so they share one scope and
// behave exactly as one long file would. Rules that follow from this:
//   * every `import` is in 01-setup.js; paths in them are relative to src/ (this file's folder);
//   * a name declared at the top level of one part is visible in all the others (no export / import between them);
//   * a new part must be added to this list (tests/code.test.mjs checks that no file is forgotten).
//
//@part main/01-setup.js                           imports, shared state, small helpers
//@part main/02-editor.js                          the text editor and its extensions
//@part main/03-layout.js                          sheets, page breaks, free pictures and their text wrap, zoom
//@part main/04-overlays.js                        picture frame, table selectors
//@part main/05-toolbar.js                         the ribbon and its commands
//@part main/06-word-count.js                      word count and statistics
//@part main/07-context-menu.js                    right-click menu, format painter
//@part main/07b-spelling-and-find.js              spell checking, find and replace (also in headers / footers)
//@part main/07c-fonts-popups-colours.js           fonts, popups and their keyboard use, colour pickers, letter spacing
//@part main/07d-lists-and-paragraphs.js           lists, line spacing, paragraph settings, tab stops, lines above / below
//@part main/07e-table-tools.js                    table tools
//@part main/08-pictures.js                        pictures
//@part main/09-header-footer.js                   header and footer editing
//@part main/10-formula-editor.js                  formula editor and live preview
//@part main/11-side-panels.js                     page list, headings, template panel
//@part main/12-comments.js                        comments
//@part main/12b-left-panel-and-page-pictures.js   left panel, page miniatures, headings list, pictures of pages
//@part main/12c-template-panel.js                 template panel (right), header ranges, ready-made templates
//@part main/13-status-dialogs-loading.js          status, messages, error texts, questions, loading a document safely
//@part main/13b-contents-and-hyphenation.js       table of contents, automatic hyphenation
//@part main/13c-save-open-print-import.js         PDF, saving, printing, opening, new document, Word import
//@part main/13d-menus-export-help-theme.js        top bar menus, Markdown / LaTeX export, formula pictures, help, light / dark mode
//@part main/13e-zoom-home-updates.js              zoom, home screen, update notice, shortcuts, quit question
//@part main/14-start.js                           start-up
