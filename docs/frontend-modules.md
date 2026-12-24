# Frontend modules

`src/` has no UI framework. A hand-written store (`state.ts`) holds the
tabs, the active tab and the view mode; anything that changes state
calls `notify()`, and modules subscribed via `onChange` re-read what
they show. The modules are:

- `editor.ts` — one CodeMirror 6 `EditorView` serves every tab.
  Switching tabs swaps in that tab's own `EditorState`, which carries
  the document, cursor, undo history and scroll position, so tabs are
  independent with a single view. Other modules reach the view through
  `view.ts`, which keeps it off the editor module's import graph. Its
  syntax highlight style resolves
  colors through the CSS variables in `style.css`, so the editor follows
  the light and dark themes without reconfiguring state. A small inline
  parser marks `$…$` and `$$…$$` math as opaque, so markdown link syntax
  inside formulas is not highlighted. Line decorations give fenced and
  indented code blocks a card background, while inline code gets the
  preview's background pill; the selection layer uses the same CSS
  variable as the preview's `::selection` highlight.
- `math-preview.ts` — when the editor has focus and the cursor is inside
  an inline or display math node, a non-interactive popover anchored to
  the formula shows its KaTeX rendering and follows edits, scrolling and
  window resizing. KaTeX and its stylesheet load through a dynamic import
  only when a formula preview is first needed; invalid intermediate
  formulas keep the popover hidden.
- `math-render.ts` — the shared KaTeX entry point for `preview.ts` and
  `math-preview.ts`; both reuse the same KaTeX chunk and stylesheet on
  demand.
- `tabs.ts` — open, save, save-as and close flows over `FileService`.
  Each tab remembers its encoding and newline; a dirty tab asks before
  closing. `openPendingFiles` drains files the system asked to open and
  reads each into a tab, while `openDroppedFiles` filters externally
  dropped paths to Markdown files and opens each in a new tab.
- `preview.ts` — the render pipeline ([render-pipeline.md](render-pipeline.md)).
  The preview module is imported on the first preview, so startup loads
  only the editor and shell.
- `preview-events.ts` — click and hover behavior for the rendered
  document: image clicks open `lightbox.ts`, web links go through
  `links.ts` to the system browser, in-page anchors such as footnote
  references scroll within the preview and never navigate the webview,
  and hover shows `tooltip.ts` with the link URL or footnote text.
- `lightbox.ts` — the image viewer overlay: fits the image to the window,
  zooms around the pointer with the wheel, buttons or `+`/`-`/`0`, pans
  by dragging or with the arrow keys, and closes on Escape or a click on
  the backdrop.
- `links.ts` — recognizes web link schemes and calls
  `LinkService.Open`, reporting failures with the error dialog.
- `tooltip.ts` — one shared pointer-following tooltip for preview hover
  targets, clamped inside the window.
- `editor-actions.ts` — Ctrl+click (Cmd+click on macOS) in the
  CodeMirror view reads the Markdown syntax tree to open links and
  images and scans footnote references and definitions to jump between
  them. Images resolve through `DocumentService.ImageURL`, matching what
  the preview loads.
- `scrollsync.ts` — keeps the editor and the preview at the same part of
  the document across mode switches. Both directions map positions
  through the preview blocks' `data-src-line` attributes
  ([render-pipeline.md](render-pipeline.md)): the editor's top visible
  line picks the preview block to align, and the preview's top edge picks
  the editor line to reveal, with positions inside a block spread evenly
  over its source lines. Scrolling to either end of one pane scrolls the
  other to its end.
- `toc.ts` — renders the outline sidebar from the headings
  `DocumentService.Analyze` returns, click-to-scroll in either mode and
  an entry highlighted to the current position. It keeps the rendered
  entries and preview heading marks and tracks preview scrolling once
  per animation frame.
- `statusbar.ts` — mode, path, newline, encoding, and the character and
  word counts from `DocumentService.Analyze`. Typing updates are
  debounced.
- `analysis.ts` — caches the Go analysis per immutable editor document,
  so the outline and the status bar share one backend call for each
  changed document.
- `search.ts` — the find-and-replace panel. It uses
  `@codemirror/search`'s query, highlight and replace commands but
  replaces the default panel UI with its own DOM. Case sensitive,
  extended and regexp toggles sit in one row; there is no whole-word
  toggle. Extended mode interprets escapes such as `\t`, `\n`, `\r`,
  `\xHH` and `\uHHHH`, and is mutually exclusive with regexp mode. A
  per-tab `StateField` keeps the raw fields and extended flag across close
  and reopen, and the panel focuses the replace field on demand through
  the active panel DOM.
- `settings.ts` — the single owner of the preferences: load at startup,
  `updateSettings(patch)` applies at once and persists. Persistence is
  serialized one write at a time so out-of-order saves cannot leave an
  older snapshot on disk. The theme setting stores system, light or dark
  and resolves to a concrete `data-theme` on the document root; while set
  to system it listens to `prefers-color-scheme` changes. Fonts, the text
  and UI font sizes and the image width apply as CSS variables on the
  root — interface text derives from the UI size and text content such as
  the editor, the preview and the landing title derives from the text
  size; tabs read the default open mode when they open.
- `settings-ui.ts`, `modal.ts` — the settings dialog and the
  promise-based dialogs for unsaved changes and errors; both restore
  focus to the element they came from when they close.
- `paths.ts`, `escapes.ts` — pure helpers: the tab display name and
  the extended-mode escape decoding, with vitest tests.
- `ui.ts` — the app shell: tab bar, open and new buttons, mode switch,
  which pane shows, the Seedown landing page when no tab is open, and
  the lazy preview. It skips tab bar rebuilds and preview renders whose
  inputs did not change, debounces renders while the user types and
  renders at once on tab and mode switches, re-renders when appearance
  settings change, and publishes `onPreviewRendered` for the
  outline.

`main.ts` subscribes to `events.openFiles` and drains pending files at
startup, leaving the landing page when none opened. Keyboard shortcuts
are one `keydown` listener on `window` in `main.ts`; an open modal takes
the keys first.
