// The app shell: the tab bar, the edit/preview switch and which pane
// shows. It re-renders on every app state change, skipping the work that
// did not change.

import type { Text } from "@codemirror/state";
import {
  activeId,
  activeTab,
  mode,
  onChange,
  setActive,
  setMode,
  tabs,
  type Mode,
  type Tab,
} from "./state";
import { refreshEditor, restoreEditorScroll, showTab, scrollToLine } from "./editor";
import { tabTitle } from "./paths";
import { closeTab, newTab, openFiles } from "./tabs";
import { previewTargetLine, scrollPreviewToEditor } from "./scrollsync";
import { onSettingsChanged } from "./settings";

let tabbar: HTMLElement;
let editorHost: HTMLElement;
let previewPane: HTMLElement;
let emptyPane: HTMLElement;
let editButton: HTMLButtonElement;
let previewButton: HTMLButtonElement;

/** shownId is the tab whose state currently sits in the editor view. */
let shownId = 0;

/** editorShown records whether the editor pane was visible last sync. */
let editorShown = false;

/** lastMode is the mode of the previous sync, to detect mode switches. */
let lastMode: Mode = mode;

/** pendingPreviewSync defers the editor-to-preview scroll sync to when
 * the preview pane's content is ready. */
let pendingPreviewSync = false;

/** tabbarKey is the rendered tab bar's inputs, to skip identical renders. */
let tabbarKey = "";

/** previewModule is loaded on first preview, keeping it off the startup path. */
let previewModule: Promise<typeof import("./preview")> | undefined;
let previewSeq = 0;

/** Typing re-renders wait this long for the keystrokes to settle; tab
 * and mode switches render at once instead. */
const PREVIEW_DEBOUNCE_MS = 200;
let previewTimer: number | undefined;
// previewRendered keys on the immutable Text object: the document only
// changes identity when its content changes, so no source copy is kept.
let previewRendered:
  | { id: number; path: string; doc: Text }
  | undefined;

type PreviewListener = (tabId: number) => void;
const previewListeners = new Set<PreviewListener>();

/** onPreviewRendered calls fn after the preview pane is updated. */
export function onPreviewRendered(fn: PreviewListener): () => void {
  previewListeners.add(fn);
  return () => previewListeners.delete(fn);
}

/** refreshPreview drops the rendered-preview cache and re-renders the
 * active preview, for inputs outside the document such as the preview
 * font and image width settings. */
function refreshPreview(): void {
  previewRendered = undefined;
  cancelPreviewRender();
  if (mode !== "preview") return;
  const tab = activeTab();
  if (tab) requestPreview(tab);
}

/** cancelPreviewRender drops a pending debounced render. */
function cancelPreviewRender(): void {
  window.clearTimeout(previewTimer);
  previewTimer = undefined;
}

/** schedulePreviewRender defers the render until typing settles. The
 * timer re-reads the state when it fires, so it never renders for a
 * tab that has since been closed or left. */
function schedulePreviewRender(tab: Tab): void {
  cancelPreviewRender();
  previewTimer = window.setTimeout(() => {
    previewTimer = undefined;
    const current = activeTab();
    if (!current || current.id !== tab.id || mode !== "preview") return;
    requestPreview(current);
  }, PREVIEW_DEBOUNCE_MS);
}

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
    .getElementById("topbar-open")
    ?.addEventListener("click", () => void openFiles());
  document
    .getElementById("empty-open")
    ?.addEventListener("click", () => void openFiles());

  onChange(sync);
  // The preview's font and image width come from the preferences: drop
  // the rendered cache when they change so the pane does not wait for
  // the next edit.
  onSettingsChanged((patch) => {
    if (
      patch.previewFontFamily !== undefined ||
      patch.imageMaxWidth !== undefined
    ) {
      refreshPreview();
    }
  });
  sync();
}

function sync(): void {
  renderTabbar();
  renderModeSwitch();

  const toPreview = mode === "preview" && lastMode !== "preview";
  const toEdit = mode === "edit" && lastMode === "preview";
  lastMode = mode;
  // Read the preview's position while its pane is still on screen.
  const previewLine = toEdit ? previewTargetLine(previewPane) : 0;

  const tab = activeTab();
  const editorVisible = tab !== undefined && mode === "edit";
  emptyPane.hidden = tab !== undefined;
  editorHost.hidden = !editorVisible;
  previewPane.hidden = tab === undefined || mode !== "preview";
  if (!tab) {
    shownId = 0;
    editorShown = false;
    cancelPreviewRender();
    previewSeq++;
    pendingPreviewSync = false;
    return;
  }

  const tabSwitched = tab.id !== shownId;
  if (tabSwitched) {
    shownId = tab.id;
    cancelPreviewRender();
    showTab(tab);
  } else if (editorVisible && !editorShown) {
    // The editor pane just came back: show the part of the document the
    // preview displayed, keeping the tab's own position when the
    // preview has nothing to align to, then re-measure and keep the
    // keyboard there.
    if (toEdit && previewLine > 0) {
      scrollToLine(previewLine);
    } else {
      restoreEditorScroll();
    }
    refreshEditor();
  }
  editorShown = editorVisible;

  if (mode === "preview") {
    if (toPreview) pendingPreviewSync = true;
    // Tab and mode switches render at once so switching feels instant;
    // keystrokes in the same tab wait for the typing to settle.
    if (toPreview || tabSwitched) {
      cancelPreviewRender();
      requestPreview(tab);
    } else {
      schedulePreviewRender(tab);
    }
  } else {
    cancelPreviewRender();
    previewSeq++;
    pendingPreviewSync = false;
  }
}

function renderTabbar(): void {
  const key =
    `${activeId}` +
    "\u0000" +
    tabs
      .map(
        (tab) =>
          `${tab.id}\u0000${tab.dirty ? 1 : 0}\u0000${tab.path}\u0001${tabTitle(tab.path)}`,
      )
      .join("\u0002");
  if (key === tabbarKey) return;
  tabbarKey = key;

  tabbar.replaceChildren();
  for (const tab of tabs) {
    const el = document.createElement("div");
    el.className = tab.id === activeId ? "tab active" : "tab";
    el.title = tab.path || "Not saved yet";

    const label = document.createElement("span");
    label.className = tab.dirty ? "tab-title dirty" : "tab-title";
    label.textContent = tabTitle(tab.path);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "tab-close";
    close.textContent = "×";
    close.title = "Close (Ctrl+W)";
    close.addEventListener("click", (e) => {
      e.stopPropagation();
      void closeTab(tab.id).then(() => {
        // The clicked button is gone; hand the keyboard back to the editor.
        if (document.activeElement === document.body && !editorHost.hidden) {
          refreshEditor();
        }
      });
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

/** requestPreview renders the active preview when its inputs changed. */
function requestPreview(tab: Tab): void {
  const doc = tab.state.doc;
  const path = tab.path;
  if (
    previewRendered &&
    previewRendered.id === tab.id &&
    previewRendered.path === path &&
    previewRendered.doc === doc
  ) {
    previewSeq++; // cancel an obsolete render still waiting on the module
    applyPreviewSync();
    return;
  }

  const seq = ++previewSeq;
  const source = doc.toString();
  const loading = (previewModule ??= import("./preview"));
  void (async () => {
    let render: typeof import("./preview").renderPreview;
    try {
      ({ renderPreview: render } = await loading);
    } catch (err) {
      if (previewModule === loading) previewModule = undefined;
      if (seq === previewSeq) {
        pendingPreviewSync = false;
        previewPane.textContent = `The preview could not be loaded: ${String(err)}`;
      }
      return;
    }
    if (seq !== previewSeq) return;
    const isStale = () => seq !== previewSeq;
    try {
      await render(previewPane, source, path, isStale);
    } catch (err) {
      if (seq === previewSeq) {
        pendingPreviewSync = false;
        previewPane.textContent = `The preview could not be rendered: ${String(err)}`;
      }
      return;
    }
    if (seq !== previewSeq) return;
    previewRendered = { id: tab.id, path, doc };
    for (const fn of previewListeners) fn(tab.id);
    // A fresh preview shows the tab's remembered position, the same
    // spot the editor would restore.
    pendingPreviewSync = false;
    if (mode === "preview") scrollPreviewToEditor(previewPane);
  })();
}

/** applyPreviewSync lines the fresh preview up with the editor. */
function applyPreviewSync(): void {
  if (!pendingPreviewSync) return;
  pendingPreviewSync = false;
  scrollPreviewToEditor(previewPane);
}
