// The app's single editor view, shared by the modules that need it without
// pulling in the whole editor module.

import type { EditorView } from "@codemirror/view";

let view: EditorView | undefined;

/** setEditorView records the single editor view. */
export function setEditorView(next: EditorView): void {
  view = next;
}

/** getEditorView returns the single editor view, or undefined before init. */
export function getEditorView(): EditorView | undefined {
  return view;
}
