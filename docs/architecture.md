# Architecture

Seedown is a MyGo desktop app: a Go host around the system webview, with
a TypeScript frontend. The Go side owns everything that needs the
operating system — file dialogs, file IO, encodings, settings storage —
and the frontend owns everything the user sees. The two halves talk over
MyGo's typed IPC.

## Go services and typed IPC

Each backend capability is a small package in `internal/`, exposing a
struct that `main.go` registers with `mygo.Bind`:

- `internal/fileio` — `FileService` with `open`, `read`, `save`,
  `saveAs` and `takePending`.
  The methods block on the native dialogs, read and write files, and
  return or take the encoding and newline of each file. The types
  `Encoding` (`utf-8`, `utf-8-bom`, `utf-16le`, `utf-16be`, `gb18030`,
  `gbk`) and `Newline`
  (`CRLF`, `LF`, `CR`) live in this package so code generation sees them.
  Saves write a temporary file beside the target and rename it into
  place, keeping the existing permissions and writing through symlinks;
  read-only files are refused and a failed save leaves the old file
  untouched. On Windows, a replace refused because another program holds
  the file open without delete sharing falls back to an in-place write,
  which is not atomic. Reads are size-bounded both by the initial stat
  and by a limited read. The package also holds the queue of paths the
  system asked the app to open (`AddPending`), broadcasts the
  `open-files` event when one arrives, and drains the queue in
  `takePending`.
- `internal/document` — `DocumentService` with `analyze`, making the
  outline headings and the character and word counts of a document in one
  call, and `render` and `imageURL` wrapping `internal/markdown`.
  Headings are parsed line by line (ATX and setext, skipping fenced and
  indented code) and their levels mapped to dense 1-based indent depths.
  Characters are code points without newlines; words are CJK characters
  plus runs of ASCII letters and digits.
- `internal/settings` — `SettingsService` with `load`, `save` and
  `path`, storing one JSON file under `os.UserConfigDir()`.
- `internal/fonts` — `FontService` with `list`, returning the installed
  system font families sorted and deduplicated for the settings dialog.
  On Linux it reads fontconfig through `fc-list` and falls back to
  scanning the font directories; macOS and Windows scan their system and
  user font directories with a pure-Go SFNT name reader. The list is
  cached for the process lifetime, so newly installed fonts appear after
  a restart.
- `internal/links` — `LinkService` with `open`, validating that the URL
  is an absolute `http`, `https` or `mailto` link before handing it to
  MyGo's `Shell.OpenExternal`, so the frontend opens web links in the
  system browser without exposing other schemes.
- `internal/appstate` — `AppStateService`, the one bit of shared state
  between the halves: whether unsaved tabs exist, used by the window
  close guard, plus `closeWindow` for the frontend to close for real.

`go tool mygo generate` parses the bound packages and writes
`src/mygo.ts` with typed functions and string-union types for the
enums. The frontend never builds an IPC call by hand; a service change
starts with editing Go, then regenerating. Union types require the types
to sit in a package mygo's generator parses (the module path is a single
segment, so the types share `internal/fileio` with `FileService`).

Encoding detection in `internal/fileio/encoding.go` runs in a fixed
order: UTF-8 BOM, UTF-16 BOM (little or big endian), UTF-8 validity,
GB18030 decode plus round-trip check, and UTF-8 as the fallback with
invalid bytes mapped to U+FFFD. Saving to
GBK fails on characters GBK cannot represent instead of silently
replacing them.

## Opening files from the system

`mygo.config.ts` declares Markdown and text files in `fileAssociations`,
so the installed app appears in the file manager's Open With menu.
`main.go` calls `SetOpenFileExtensions` with the same extensions so
command-line launches (`mygo dev`, `go run`) recognize them too, and
`RequestSingleInstanceLock` keeps a single process: a later launch
forwards its command line to the running instance, `OnSecondInstance`
focuses the main window, and `OnOpenFile` receives the files.

`OnOpenFile` calls `fileio.AddPending`, which queues the path and
broadcasts the `open-files` event. The page subscribes to the event and
calls `openPendingFiles`, which drains the queue with `takePending` and
reads each path into a tab. At startup it drains once before showing the
landing page, so a launch with a file opens that file instead of an empty
window. The queue is the source of truth: an event emitted before the
page is ready is harmless because the path stays queued. The landing
page's Open File button and the top bar's open button call
`FileService.Open`, which opens the system file picker.

Files dragged from the file manager onto the window arrive through
MyGo's runtime `onFileDrop` event, which carries their paths. `main.ts`
passes them to `openDroppedFiles`, which keeps only `.md` and
`.markdown` paths (case-insensitive) and reads each into a new tab with
`FileService.Read`, so externally dropped files get the same encoding
and newline detection as any other open path. Other file types are
ignored.

## Frontend modules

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
- `preview.ts` — the render pipeline (below). The preview module is
  imported on the first preview, so startup loads only the editor and
  shell.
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
  through the preview blocks' `data-src-line` attributes (below): the
  editor's top visible line picks the preview block to align, and the
  preview's top edge picks the editor line to reveal, with positions
  inside a block spread evenly over its source lines. Scrolling to
  either end of one pane scrolls the other to its end.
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

## Render pipeline

The Go side renders the Markdown: `DocumentService.Render` turns the
source into the preview pane's HTML through `internal/markdown`
(goldmark with GFM, footnotes and the math extension, chroma code
colors). Raw HTML is omitted and dangerous URLs are neutralized on the
Go side.
The renderer stamps every heading with its source line as `data-line`,
which the outline uses to scroll the preview, and stamps top-level
blocks (plus the items of a top-level list, which render as one tall
element) with their first source line as `data-src-line`, which scroll
sync maps through.

`preview.ts` inserts the returned HTML into the pane and renders its
math: every `.math-inline` and `.math-block` element carries the
HTML-escaped math source as its text, and `math-render.ts` uses KaTeX
to render it back into the element, keeping the source text when a
formula cannot be parsed. The whole preview stack is a dynamic import,
keeping it out of the startup bundle; KaTeX and its stylesheet live in
their own on-demand chunk shared with the editor's formula preview. The
outline learns about each completed render through `onPreviewRendered`.

The build serves only KaTeX's woff2 fonts. A small Vite plugin strips
the woff and ttf fallback sources from KaTeX's stylesheet before the
CSS is processed, which keeps all supported webviews working while
removing those files from the embedded frontend.

## Image protocol

The preview may reference local images, which the webview cannot load
from a page. `internal/images` registers a `seedown-img` protocol
handler; the Go renderer rewrites the `src` of local images to
`seedown-img://localhost/?doc=<document path>&src=<image src>` and
leaves other URL schemes untouched. On Windows WebView2 cannot load a
custom scheme URL from a page, so there the frontend uses
`http://seedown-img.localhost/?doc=<document path>&src=<image src>`,
which the MyGo backend maps back to the scheme. The handler resolves the source
against the document's directory. Resolution strips query and fragment
parts, decodes percent-escape sequences (so a file name that literally
contains `%20` must be written `%2520`), and understands Unix roots,
Windows drive letters, drive-relative leading slashes, `file://` URLs
and UNC shares. The resolved path must be absolute without a `..`
element, restricted to bitmap extensions (SVG is refused as a script
risk) that exist as regular files, and is served with
`http.ServeContent` for Range support. `DocumentService.ImageURL` exposes
the same rewriting to editor-mode image clicks, so the lightbox resolves
local paths exactly like the preview.

## Settings persistence

`SettingsService` stores one JSON document in
`os.UserConfigDir()/seedown/settings.json`; the first load writes the
defaults. Values carried: the color theme (`system`, `light` or `dark`),
editor and preview font families, editor font size (clamped in both the
dialog and the loader), the UI font size, the image width, the default
open mode for new tabs and the
default newline for new files. Unknown or
missing values fall back to the defaults, so older settings files gain
the system theme. A file that does not parse is kept as
`settings.json.bak` and the defaults replace it, so the app keeps
working and the user's data survives under the backup.
The settings dialog fills the editor and preview fields' shared datalist
from `FontService.List` while keeping both fields freely editable, so
any family the system resolves can be entered even if it is missing from
the list. The frontend applies font settings as CSS variables on the
document root, so the editor and preview pick them up without
rerenders. The preview font changes the prose in `.markdown-body`; code
keeps `--editor-font` and KaTeX rules keep the formula fonts.

The frontend resolves the theme to `data-theme="light"` or
`data-theme="dark"` on the root, so explicit choices override the system
scheme and the system choice follows it live. Both `style.css` and
`chroma.css` key their dark colors off that attribute, and `color-scheme`
follows the same attribute so scrollbars and native controls match.
`index.html` resolves the system scheme in its head before the stylesheet
loads to avoid a first-paint flash.

## Window close guard

The window's `OnClose` handler asks `AppStateService` whether unsaved
tabs exist (the frontend reports the flag whenever it changes) and, if
so, prevents the close and calls `window.__seedownQuitConfirm?.()` in
the page, which shows the save / don't save / cancel dialog and closes
the window through `AppStateService.closeWindow` when allowed. The
handler answers true once it has run; a second close while it waits is
ignored, and an eval error or a page without the handler destroys the
window instead of leaving it wedged.

## End-to-end testing

An e2e build embeds the built frontend and links MyGo's automation
plugin:

```sh
pnpm run build:web && CGO_ENABLED=0 go build -tags e2e -o /tmp/opencode/seedown-e2e .
MYGO_AUTOMATION=/tmp/opencode/seedown.sock /tmp/opencode/seedown-e2e &
mygo-automation open --socket /tmp/opencode/seedown.sock
```

The window is a web page, so the harness drives it with `eval` only
(`mygo-automation eval`); key shortcuts are synthetic `KeyboardEvent`s
dispatched on `window`, and text insertion uses
`document.execCommand("insertText")`. The page exposes `__seedownDoc()`
(the active document) and `__seedownSetPath()` (fake a file path) for
assertions. Native file dialogs cannot be automated. The page's pure
logic (tab titles, escape decoding) is covered by `pnpm test` (vitest).
