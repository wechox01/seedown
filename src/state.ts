// The app state: the open tabs, the active one and the view mode. Every
// change ends in notify(), which re-renders the subscribed UI.

import type { EditorState } from "@codemirror/state";
import type { Encoding, Newline } from "./mygo";

/** Mode is what the main pane shows. */
export type Mode = "edit" | "preview";

/** Tab is one open file with its own editor state. */
export interface Tab {
  readonly id: number;
  /** The absolute file path, or "" while the tab is untitled. */
  path: string;
  encoding: Encoding;
  newline: Newline;
  /** The tab's editor state: document, cursor and undo history. */
  state: EditorState;
  scrollTop: number;
  dirty: boolean;
}

let nextId = 1;

export const tabs: Tab[] = [];

export let activeId = 0;

export let mode: Mode = "edit";

type Listener = () => void;
const listeners = new Set<Listener>();

/** onChange calls fn after every state change and returns an unsubscribe. */
export function onChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(): void {
  for (const fn of listeners) fn();
}

export function activeTab(): Tab | undefined {
  return tabs.find((tab) => tab.id === activeId);
}

export function addTab(tab: Omit<Tab, "id">): Tab {
  const added: Tab = { id: nextId++, ...tab };
  tabs.push(added);
  activeId = added.id;
  notify();
  return added;
}

export function setActive(id: number): void {
  if (activeId === id) return;
  activeId = id;
  notify();
}

export function removeTab(id: number): void {
  const i = tabs.findIndex((tab) => tab.id === id);
  if (i < 0) return;
  tabs.splice(i, 1);
  if (activeId === id) {
    const next = tabs[Math.min(i, tabs.length - 1)];
    activeId = next ? next.id : 0;
  }
  notify();
}

export function setMode(next: Mode): void {
  if (mode === next) return;
  mode = next;
  notify();
}
