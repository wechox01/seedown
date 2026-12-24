# End-to-end testing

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
