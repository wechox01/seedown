// App entry: loads the settings, builds the editor and the shell and
// wires the keyboard shortcuts and the quit confirmation.

import { AppStateService, SettingsService, type Settings } from "./mygo";
import { activeTab, mode, notify, onChange, setMode, tabs } from "./state";
import { initEditor } from "./editor";
import { openSearch } from "./search";
import { initUI } from "./ui";
import { initTOC, toggleTOC } from "./toc";
import { initStatusbar } from "./statusbar";
import {
  applySettings,
  closeActiveTab,
  newTab,
  openFiles,
  saveActiveTab,
  saveActiveTabAs,
  saveAllDirty,
} from "./tabs";
import { confirmUnsaved } from "./modal";
import { WELCOME } from "./welcome";

declare global {
  interface Window {
    /** The window's OnClose handler asks the page to confirm unsaved tabs. */
    __seedownQuitConfirm?: () => Promise<void>;
    /** The e2e harness reads the active document, since the editor
     * renders only the visible part of it into the DOM. */
    __seedownDoc?: () => string;
  }
}

const DEFAULT_FONT =
  'ui-monospace, "Cascadia Mono", Consolas, "Noto Sans Mono CJK SC", monospace';

function applyEditorFont(settings: Settings): void {
  const host = document.getElementById("editor-host")!;
  host.style.setProperty(
    "--editor-font",
    settings.fontFamily ? `"${settings.fontFamily}", ${DEFAULT_FONT}` : DEFAULT_FONT,
  );
  host.style.setProperty("--editor-font-size", `${settings.fontSize}px`);
}

const settings = await SettingsService.load();
applySettings(settings);
initEditor(document.getElementById("editor-host")!);
initUI();
initTOC();
initStatusbar(settings);
applyEditorFont(settings);

// The first launch opens an untitled tab with a Markdown tour.
newTab(WELCOME);

// The e2e harness reads the active document through this hook.
window.__seedownDoc = () => activeTab()?.state.doc.toString() ?? "";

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
  if (document.querySelector(".modal-backdrop")) return; // a dialog owns the keys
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
  }
});

window.__seedownQuitConfirm = async () => {
  const choice = await confirmUnsaved("Quit with unsaved changes?");
  if (choice === "cancel") return;
  if (choice === "save") {
    if (!(await saveAllDirty())) return;
  } else {
    // The user gives the changes up: nothing blocks closing anymore.
    await AppStateService.setUnsaved(false);
  }
  await AppStateService.closeWindow();
};
