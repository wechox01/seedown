// App entry: loads the settings, builds the editor and the shell.

import { SettingsService, type Settings } from "./mygo";
import { initEditor } from "./editor";
import { initUI } from "./ui";
import { applySettings, newTab } from "./tabs";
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
