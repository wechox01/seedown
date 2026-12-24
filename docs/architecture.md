# Architecture

Seedown is a MyGo desktop app: a Go host around the system webview, with
a TypeScript frontend. The Go side owns everything that needs the
operating system — file dialogs, file IO, encodings, settings storage —
and the frontend owns everything the user sees. The two halves talk over
MyGo's typed IPC.

- [Go services and typed IPC](go-services.md) — the backend packages
  bound to the frontend and the generated IPC bindings.
- [Opening files from the system](file-opening.md) — file associations,
  single instance handling and drag-and-drop.
- [Frontend modules](frontend-modules.md) — the hand-written state
  store and each module's responsibility.
- [Render pipeline](render-pipeline.md) — Go-side Markdown rendering,
  KaTeX math and the local image protocol.
- [Settings persistence](settings.md) — the settings file, the values
  it carries and how the frontend applies them.
- [Window close guard](window-close-guard.md) — preventing a close
  while unsaved tabs exist.
- [End-to-end testing](e2e-testing.md) — driving the app with MyGo's
  automation plugin.
