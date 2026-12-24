<div align="center">

<img src="./resources/icon.png" width="128" alt="Seedown icon" />

# Seedown

A minimal desktop Markdown editor built with [MyGo](https://github.com/egoist/mygo) and a web frontend.

[English](README.md) | [简体中文](README.zh-CN.md)

[![Go](https://img.shields.io/badge/Go-1.27.3-00ADD8?logo=go&logoColor=white)](https://go.dev/)
[![MyGo](https://img.shields.io/badge/MyGo-1.0.0--beta.15-4b7bec)](https://github.com/egoist/mygo)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-2ea44f)](#build-and-run)
[![License](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)

</div>

Seedown is a lightweight Markdown editor for Windows, Linux and macOS. It combines a CodeMirror 6 editor with Go-rendered live preview, and keeps editing fast by loading preview-only features on demand.

## Features

- Tabbed editing: each tab keeps its own cursor, undo history and scroll position; unsaved tabs are marked with a dot and ask before closing.
- System integration: open files from the file manager's "Open with" menu, the command line or later app launches into the running window, or drag Markdown files onto the window to open them in new tabs.
- Editor: CodeMirror 6 with line numbers, line wrapping, Markdown syntax highlighting and undo/redo.
- Live preview: CommonMark rendering with tables, task lists, footnotes, KaTeX math (`$…$` inline, `$$…$$` block) and chroma code colors for common languages. Raw HTML and dangerous URLs are omitted. Switching between editing and preview keeps the same part of the document in view.
- Preview interactions: web links open in the system browser, footnote references jump within the preview, and hovering shows a link's URL or a footnote's text. Clicking an image opens a window-fitted lightbox with wheel, button and keyboard zoom, drag and arrow-key panning; Escape or a backdrop click closes it.
- Editor navigation: Ctrl+click (Cmd+click on macOS) on a Markdown link, image or footnote follows the same target as clicking it in the preview.
- Formula preview: while the cursor is inside inline or display math, a floating popover shows the KaTeX rendering and updates as the formula is edited.
- Outline sidebar: lists the document's headings, jumps to a heading on click and tracks the current position; toggle it from the title bar or a shortcut.
- Local images: relative and absolute image paths resolve against the document's directory and load through the app's `seedown-img://` protocol, sharing the same resolution in edit and preview modes.
- Landing page and file dialog: the app starts on a Seedown landing page with an Open File button; the top bar also has an open button. Both open the system file picker.
- Status bar: view mode, file path, newline style, encoding, character and word counts (CJK characters count per character, ASCII text per word).
- Encodings and newlines: open and save UTF-8, UTF-8 BOM, UTF-16 LE/BE, GBK and GB18030 files with CRLF, LF or CR newlines, per file.
- Find and replace: case, extended and regular-expression matching, replace one or all, with a match counter. Extended mode interprets escapes such as `\t` and `\n` and is mutually exclusive with regular expressions.
- Settings: theme (follow the system, light or dark), editor and preview fonts (picked from installed system fonts or typed freely), text and UI font sizes, image width, default open mode and default newline for new files, applied and persisted at once. Preview code keeps the editor font and math keeps KaTeX's fonts.

## Keyboard Shortcuts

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

## Build and Run

Requirements: Go, pnpm, and the GTK4 / WebKitGTK libraries MyGo needs on Linux.

### Run locally

```sh
pnpm install       # frontend dependencies
go tool mygo dev   # run the app with the Vite dev server and live reload
```

### Build

One command builds every desktop platform from any machine into `build/` (Linux also gets the tar.gz archive, deb, rpm and PKGBUILD):

```sh
go tool mygo build -platform windows/amd64,linux/amd64,darwin/amd64,darwin/arm64
```

Without `-platform`, the build targets the current platform only.

### Development checks

```sh
go tool mygo generate  # regenerate the typed frontend bindings after
                       # changing a bound Go service
pnpm run typecheck     # TypeScript check
pnpm test              # frontend unit tests
go test ./...          # Go tests
```

## License

Seedown is licensed under the [GNU General Public License v3.0](LICENSE).
