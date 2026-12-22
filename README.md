English | [简体中文](README.zh-CN.md)

# Seedown

A minimal Markdown editor for the desktop, built with
[MyGo](https://github.com/egoist/mygo) and a web frontend. It runs on
Windows, Linux and macOS.

## Features

- Tabbed editing: open many files, each tab keeps its own cursor, undo
  history and scroll position; unsaved tabs are marked with a dot and ask
  before closing.
- Opens files from the file manager's "Open with" menu, the command line
  and later launches into the running window.
- CodeMirror 6 editor with line numbers, line wrapping, Markdown syntax
  highlighting and undo/redo.
- Live preview: CommonMark rendering with tables, task lists, footnotes,
  KaTeX math (`$…$` inline, `$$…$$` block), highlight.js code colors for
  common languages and DOMPurify sanitization. The preview stack loads on
  the first preview, so editing starts light.
- Outline sidebar: the document's headings, with a click to jump and an
  entry tracking the current position; toggle it from the title bar or a
  shortcut.
- Local images: relative and absolute image paths in the document resolve
  against the document's directory and load through a `seedown-img://`
  protocol served by the app.
- Status bar: view mode, file path, newline style, encoding, character
  and word counts (CJK characters count per character, ASCII text per
  word).
- Encodings and newlines: opens and saves UTF-8, UTF-8 BOM and
  GBK/GB18030 files with CRLF, LF or CR newlines, per file.
- Find and replace: case, whole-word and regular-expression matching,
  replace one or all, with a match counter.
- Settings: editor and preview fonts (picked from installed system
  fonts or typed freely), editor size, path separator display, default
  newline for new files and the outline's visibility, applied and
  persisted at once. Preview code keeps the editor font and math keeps
  KaTeX's fonts.

## Keyboard shortcuts

| Keys | Action |
| ---- | ------ |
| Ctrl+O | Open files |
| Ctrl+N | New untitled tab |
| Ctrl+S | Save |
| Ctrl+Shift+S | Save as |
| Ctrl+W | Close tab |
| Ctrl+E | Toggle edit / preview |
| Ctrl+Shift+T | Toggle the outline sidebar |
| Ctrl+F | Find |
| Ctrl+H | Find and replace |
| Ctrl+, | Settings |

On macOS the shortcuts use Cmd instead of Ctrl.

## Build and run

Requirements: Go, pnpm, and the GTK4 / WebKitGTK libraries MyGo needs on
Linux.

```sh
pnpm install       # frontend dependencies
go tool mygo dev   # run the app with the Vite dev server and live reload
```

One command builds every desktop platform from any machine into
`build/` (Linux also gets the tar.gz archive, deb, rpm and PKGBUILD):

```sh
go tool mygo build -platform windows/amd64,linux/amd64,darwin/amd64,darwin/arm64
```

Without `-platform`, the build targets the current platform only.

For development checks:

```sh
go tool mygo generate  # regenerate the typed frontend bindings after
                       # changing a bound Go service
pnpm run typecheck     # TypeScript check
go test ./...          # Go tests
```

## Structure

```
main.go               app entry: bindings, protocol, file opens, close guard
e2e.go                e2e build: embeds dist and the automation plugin
internal/document/    outline headings and text statistics
internal/fileio/      file dialogs, encodings, newlines, safe saves, pending opens
internal/settings/    persisted user preferences
internal/fonts/       installed system font families for the font picker
internal/images/      seedown-img:// protocol serving preview images
internal/appstate/    unsaved-tab state for the close guard
docs/architecture.md  how the halves fit together
index.html            page shell
src/                  web frontend (TypeScript + CSS)
  main.ts             wiring, shortcuts and quit confirmation
  state.ts            tabs, active tab and view mode
  editor.ts           CodeMirror 6 setup, one view serving all tabs
  tabs.ts             open / save / close flows over the backend
  preview.ts          markdown-it + KaTeX + DOMPurify pipeline
  highlight.ts        highlight.js languages and color themes
  toc.ts              outline sidebar
  statusbar.ts        status bar
  analysis.ts         cached Go document analysis shared by outline and status bar
  search.ts           find-and-replace panel
  settings.ts         settings load / apply / persist
  settings-ui.ts      settings dialog
  images.ts           local image source rewriting to the image protocol
  ui.ts               tab bar, mode switch, panes, lazy preview
  modal.ts            unsaved-changes and error dialogs
  welcome.ts          tour text of a new tab
  style.css           light and dark theme
  mygo.ts             generated typed IPC bindings (mygo generate)
mygo.config.ts        MyGo app identity, file associations and build hooks
vite.config.ts        Vite dev server and build options
```
