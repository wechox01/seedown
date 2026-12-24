# Opening files from the system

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
