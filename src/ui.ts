// The app shell: the tab bar, the edit/preview switch and which pane
// shows. It re-renders on every app state change.

import { activeId, activeTab, mode, onChange, setActive, setMode, tabs } from "./state";
import { refreshEditor, showTab } from "./editor";
import { renderPreview } from "./preview";
import { closeTab, newTab, openFiles, tabTitle } from "./tabs";

let tabbar: HTMLElement;
let editorHost: HTMLElement;
let previewPane: HTMLElement;
let emptyPane: HTMLElement;
let editButton: HTMLButtonElement;
let previewButton: HTMLButtonElement;

/** shownId is the tab whose state currently sits in the editor view. */
let shownId = 0;

/** initUI wires the shell to the app state. */
export function initUI(): void {
  tabbar = document.getElementById("tabbar")!;
  editorHost = document.getElementById("editor-host")!;
  previewPane = document.getElementById("preview")!;
  emptyPane = document.getElementById("empty")!;
  editButton = document.getElementById("mode-edit") as HTMLButtonElement;
  previewButton = document.getElementById("mode-preview") as HTMLButtonElement;

  editButton.addEventListener("click", () => setMode("edit"));
  previewButton.addEventListener("click", () => setMode("preview"));
  document
    .getElementById("tabbar-new")
    ?.addEventListener("click", () => newTab());
  document
    .getElementById("empty-new")
    ?.addEventListener("click", () => newTab());
  document
    .getElementById("empty-open")
    ?.addEventListener("click", () => void openFiles());

  onChange(sync);
  sync();
}

function sync(): void {
  renderTabbar();
  renderModeSwitch();

  const tab = activeTab();
  emptyPane.hidden = tab !== undefined;
  editorHost.hidden = tab === undefined || mode !== "edit";
  previewPane.hidden = tab === undefined || mode !== "preview";
  if (!tab) {
    shownId = 0;
    return;
  }

  if (tab.id !== shownId) {
    shownId = tab.id;
    showTab(tab);
  } else if (mode === "edit") {
    // The editor pane may have been hidden: re-measure, keep focus.
    refreshEditor();
  }

  if (mode === "preview") {
    renderPreview(
      previewPane,
      tab.state.doc.toString(),
      directoryOf(tab.path),
    );
  }
}

function renderTabbar(): void {
  tabbar.replaceChildren();
  for (const tab of tabs) {
    const el = document.createElement("div");
    el.className = tab.id === activeId ? "tab active" : "tab";
    el.title = tab.path || "Not saved yet";

    const label = document.createElement("span");
    label.className = tab.dirty ? "tab-title dirty" : "tab-title";
    label.textContent = tabTitle(tab);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "tab-close";
    close.textContent = "×";
    close.title = "Close (Ctrl+W)";
    close.addEventListener("click", (e) => {
      e.stopPropagation();
      void closeTab(tab.id);
    });

    el.addEventListener("click", () => setActive(tab.id));
    el.append(label, close);
    tabbar.append(el);
  }
}

function renderModeSwitch(): void {
  editButton.classList.toggle("active", mode === "edit");
  previewButton.classList.toggle("active", mode === "preview");
}

function directoryOf(path: string): string {
  if (!path) return "";
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i > 0 ? path.slice(0, i) : "";
}
