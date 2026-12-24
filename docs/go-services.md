# Go services and typed IPC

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
