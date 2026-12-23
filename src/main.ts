// App entry: loads the settings, builds the editor and the shell and
// wires the keyboard shortcuts and the quit confirmation.

import { AppStateService, events } from "./mygo";
import { onFileDrop } from "mygo-runtime";
import { activeTab, mode, notify, onChange, setMode, tabs } from "./state";
import { initEditor } from "./editor";
import { openSearch } from "./search";
import { initUI } from "./ui";
import { initTOC, toggleTOC } from "./toc";
import { initStatusbar } from "./statusbar";
import { loadSettings } from "./settings";
import {
  closeActiveTab,
  cycleTab,
  newTab,
  openDroppedFiles,
  openFiles,
  openPendingFiles,
  saveActiveTab,
  saveActiveTabAs,
  saveAllDirty,
} from "./tabs";
import { confirmUnsaved, isOverlayOpen } from "./modal";
import { openSettings } from "./settings-ui";

declare global {
  interface Window {
    /** The window's OnClose handler asks the page to confirm unsaved tabs. */
    __seedownQuitConfirm?: () => Promise<boolean>;
    /** The e2e harness reads the active document, since the editor
     * renders only the visible part of it into the DOM. */
    __seedownDoc?: () => string;
    /** The e2e harness fakes a file path on the active tab to check
     * the status bar's path formatting. */
    __seedownSetPath?: (path: string) => void;
  }
}

await loadSettings();
initEditor(document.getElementById("editor-host")!);
initUI();
initTOC();
initStatusbar();

// Files the system opens from the file manager, the command line or a
// second launch arrive through the backend's pending queue.
events.openFiles.on(() => void openPendingFiles());
onFileDrop(({ paths }) => void openDroppedFiles(paths));
// Open the files the app was started with; otherwise keep the landing page.
await openPendingFiles();

// The e2e harness reads the active document through this hook.
window.__seedownDoc = () => activeTab()?.state.doc.toString() ?? "";
window.__seedownSetPath = (path) => {
  const tab = activeTab();
  if (tab) {
    tab.path = path;
    notify();
  }
};

// The Go side refuses to close the window while tabs are unsaved.
let lastUnsaved: boolean | null = null;
onChange(() => {
  const unsaved = tabs.some((tab) => tab.dirty);
  if (unsaved !== lastUnsaved) {
    lastUnsaved = unsaved;
    void AppStateService.setUnsaved(unsaved);
  }
});

window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (isOverlayOpen()) return; // a dialog or the lightbox owns the keys
  const key = e.key.toLowerCase();
  switch (key) {
    case "o":
      e.preventDefault();
      void openFiles();
      break;
    case "s": {
      e.preventDefault();
      if (e.shiftKey) void saveActiveTabAs();
      else void saveActiveTab();
      break;
    }
    case "w":
      e.preventDefault();
      void closeActiveTab();
      break;
    case "n":
      e.preventDefault();
      newTab();
      break;
    case "tab":
      e.preventDefault();
      cycleTab(e.shiftKey ? -1 : 1);
      break;
    case "e":
      e.preventDefault();
      setMode(mode === "edit" ? "preview" : "edit");
      break;
    case "t":
      if (e.shiftKey) {
        e.preventDefault();
        toggleTOC();
      }
      break;
    case "f":
    case "h": {
      e.preventDefault();
      if (mode === "edit" && activeTab()) openSearch(key === "h");
      break;
    }
    case ",":
      e.preventDefault();
      openSettings();
      break;
  }
});

document.getElementById("settings-open")?.addEventListener("click", openSettings);

window.__seedownQuitConfirm = async () => {
  const choice = await confirmUnsaved("Quit with unsaved changes?");
  // Every resolved choice keeps or closes the window on purpose; the
  // backend falls back only when this handler never ran at all.
  if (choice === "cancel") return true;
  if (choice === "save") {
    if (!(await saveAllDirty())) return true;
  } else {
    // The user gives the changes up: nothing blocks closing anymore.
    await AppStateService.setUnsaved(false);
  }
  await AppStateService.closeWindow();
  return true;
};
