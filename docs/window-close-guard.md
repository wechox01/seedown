# Window close guard

The window's `OnClose` handler asks `AppStateService` whether unsaved
tabs exist (the frontend reports the flag whenever it changes) and, if
so, prevents the close and calls `window.__seedownQuitConfirm?.()` in
the page, which shows the save / don't save / cancel dialog and closes
the window through `AppStateService.closeWindow` when allowed. The
handler answers true once it has run; a second close while it waits is
ignored, and an eval error or a page without the handler destroys the
window instead of leaving it wedged.
