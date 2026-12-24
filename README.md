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
  and later launches into the running window. Dragging Markdown files
  from the file manager onto the window opens each in a new tab.
- CodeMirror 6 editor with line numbers, line wrapping, Markdown syntax
  highlighting and undo/redo.
- Live preview: CommonMark rendering with tables, task lists, footnotes,
  KaTeX math (`$…$` inline, `$$…$$` block) and chroma code colors for
  common languages, all rendered by the Go side, which omits raw HTML
  and dangerous URLs. Switching between editing and previewing keeps
  the same part of the document in view. The preview stack loads on the
  first preview, so editing starts light.
- Preview interaction: web links open in the system browser, footnote
  references jump within the preview, and hovering shows a link's URL or
  a footnote's text. Clicking an image opens a
  lightbox fitted to the window with wheel, button and keyboard zoom,
  drag and arrow-key panning, and Escape or a backdrop click closes it.
- Editor navigation: Ctrl+click (Cmd+click on macOS) on a Markdown link,
  image or footnote follows the same target as clicking it in the preview.
- Editor formula preview: while the cursor is inside inline or display
  math, a floating popover shows the KaTeX rendering and updates as the
  formula is edited. KaTeX loads on demand.
- Outline sidebar: the document's headings, with a click to jump and an
  entry tracking the current position; toggle it from the title bar or a
  shortcut.
- Local images: relative and absolute image paths in the document resolve
  against the document's directory and load through a `seedown-img://`
  protocol served by the app. The editor uses the same resolved URL when
  an image is opened from source mode.
- Landing page and file dialog: the app starts on a Seedown landing page
  with an Open File button; the top bar also has an open button. Both
  open the system file picker.
- Status bar: view mode, file path, newline style, encoding, character
  and word counts (CJK characters count per character, ASCII text per
  word).
- Encodings and newlines: opens and saves UTF-8, UTF-8 BOM, UTF-16 LE/BE,
  GBK and GB18030 files with CRLF, LF or CR newlines, per file.
- Find and replace: case, extended and regular-expression matching,
  replace one or all, with a match counter. Extended mode interprets
  escapes such as `\t` and `\n` and is mutually exclusive with regular
  expressions.
- Settings: theme (follow the system, light or dark), editor and preview
  fonts (picked from installed system fonts or typed freely), text and UI
  font sizes, image width, default open mode and default newline for new
  files, applied and persisted at once. Preview code keeps the editor
  font and math keeps KaTeX's fonts.

## Keyboard shortcuts

| Keys | Action |
| ---- | ------ |
| Ctrl+O | Open files |
| Ctrl+N | New untitled tab |
| Ctrl+S | Save |
| Ctrl+Shift+S | Save as |
| Ctrl+W | Close tab |
| Ctrl+Tab | Next tab (wraps around) |
| Ctrl+Shift+Tab | Previous tab (wraps around) |
| Ctrl+E | Toggle edit / preview |
| Ctrl+Shift+T | Toggle the outline sidebar |
| Ctrl+F | Find (edit mode) |
| Ctrl+H | Find and replace (edit mode) |
| Ctrl+, | Settings |
| Ctrl+Click | In the editor: follow a link, image or footnote target |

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
pnpm test              # frontend unit tests
go test ./...          # Go tests
```
