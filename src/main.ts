// App entry: loads the settings, builds the editor and the shell and
// wires the keyboard shortcuts.

import { SettingsService, type Settings } from "./mygo";
import { mode, setMode } from "./state";
import { initEditor } from "./editor";
import { initUI } from "./ui";
import {
  applySettings,
  closeActiveTab,
  newTab,
  openFiles,
  saveActiveTab,
  saveActiveTabAs,
} from "./tabs";
import { WELCOME } from "./welcome";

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
applyEditorFont(settings);

// The first launch opens an untitled tab with a Markdown tour.
newTab(WELCOME);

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
  }
});
