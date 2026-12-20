# Seedown

A minimal Markdown editor for the desktop, built with
[MyGo](https://github.com/egoist/mygo) and a web frontend.

## Features

- **Tabbed editing** — open many files (Ctrl+O), each tab keeps its own
  cursor, undo history and scroll position; unsaved tabs are marked with a
  dot and ask before closing.
- **CodeMirror 6 editor** with line numbers, line wrapping, search
  (Ctrl+F), undo/redo and Markdown syntax highlighting.
- **Live preview** (Ctrl+E) — CommonMark rendering with KaTeX math
  (`$…$` inline, `$$…$$` block), highlight.js code colors and DOMPurify
  sanitization.
- **Local images** — relative and absolute image paths in the document
  resolve against the document's directory and load through a
  `seedown-img://` protocol served by the Go side.
- **Encodings and newlines** — opens and saves UTF-8, UTF-8 BOM and
  GBK/GB18030 files with CRLF, LF or CR newlines, per file.
- **Save guards** — Ctrl+S saves, Ctrl+Shift+S saves as, and quitting with
  unsaved tabs asks what to do with them.

## Keyboard shortcuts

| Keys | Action |
| ---- | ------ |
| Ctrl+O | Open files |
| Ctrl+N | New untitled tab |
| Ctrl+S | Save |
| Ctrl+Shift+S | Save as |
| Ctrl+W | Close tab |
| Ctrl+E | Toggle edit / preview |
| Ctrl+F | Search in the document |

## Development

Requirements: Go, pnpm, and the GTK4 / WebKitGTK libraries MyGo needs on
Linux.

```sh
pnpm install     # frontend dependencies
mygo dev         # run the app with the Vite dev server and live reload
pnpm run build   # build the app (and Linux packages) into build/
pnpm run generate
pnpm run typecheck
go test ./...
```

## Structure

```
main.go               app entry: bindings, protocol, close guard
internal/fileio/      file dialogs, encodings, newlines
internal/settings/    persisted user preferences
internal/images/      seedown-img:// protocol serving preview images
internal/appstate/    unsaved-tab state for the close guard
src/                  web frontend (TypeScript)
  editor.ts           CodeMirror 6 setup, one view serving all tabs
  state.ts            tabs, active tab and view mode
  tabs.ts             open / save / close flows over the backend
  preview.ts          markdown-it + KaTeX + highlight.js + DOMPurify
  images.ts           local image path rewriting
  ui.ts               tab bar, mode switch, panes
  modal.ts            unsaved-changes dialogs
```
