// The find-and-replace panel. It rides on @codemirror/search's query,
// highlight and replace commands but replaces the default panel UI with
// one that matches the app's minimal look: narrow inputs, icon toggles
// for case, whole-word and regexp matching and a match counter.

import { EditorView, type Panel, type ViewUpdate } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  SearchQuery,
  searchPanelOpen,
  setSearchQuery,
} from "@codemirror/search";
import { getEditorView } from "./editor";
import { activeTab, mode, onChange } from "./state";

/** MAX_MATCHES caps the matches the counter scans for. */
const MAX_MATCHES = 10000;

type Options = "caseSensitive" | "wholeWord" | "regexp";

/** searchPanelExtension adds the search state with the custom panel. */
export function searchPanelExtension(): Extension {
  return search({ top: true, createPanel: createPanel });
}

function createPanel(view: EditorView): Panel {
  // The query survives close and reopen in the editor state; seed the
  // fields and toggles from it.
  const query = getSearchQuery(view.state);
  const flags: Record<Options, boolean> = {
    caseSensitive: query.caseSensitive,
    wholeWord: query.wholeWord,
    regexp: query.regexp,
  };

  const find = document.createElement("input");
  find.type = "text";
  find.className = "search-find";
  find.placeholder = "Find";
  find.setAttribute("aria-label", "Find");
  // openSearchPanel focuses and selects the [main-field] element.
  find.setAttribute("main-field", "true");
  find.value = query.search;

  const replace = document.createElement("input");
  replace.type = "text";
  replace.className = "search-replace";
  replace.placeholder = "Replace";
  replace.setAttribute("aria-label", "Replace");
  replace.value = query.replace;

  const toggle = (option: Options, label: string, title: string): HTMLButtonElement => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.className = "search-btn search-toggle";
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.classList.toggle("active", flags[option]);
    btn.addEventListener("click", () => {
      flags[option] = !flags[option];
      btn.classList.toggle("active", flags[option]);
      commit();
      find.focus();
    });
    return btn;
  };

  const count = document.createElement("span");
  count.className = "search-count";

  const iconButton = (label: string, title: string): HTMLButtonElement => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.className = "search-btn";
    btn.title = title;
    btn.setAttribute("aria-label", title);
    return btn;
  };

  const prev = iconButton("↑", "Previous match (Shift+Enter)");
  const next = iconButton("↓", "Next match (Enter)");
  const closeBtn = iconButton("×", "Close (Escape)");
  const replaceOne = iconButton("Replace", "Replace next match (Enter in Replace)");
  const replaceAllBtn = iconButton("All", "Replace all matches");

  prev.addEventListener("click", () => findPrevious(view));
  next.addEventListener("click", () => findNext(view));
  closeBtn.addEventListener("click", () => closeSearchPanel(view));
  replaceOne.addEventListener("click", () => replaceNext(view));
  replaceAllBtn.addEventListener("click", () => replaceAll(view));

  const dom = document.createElement("div");
  dom.className = "search-panel";

  const findRow = document.createElement("div");
  findRow.className = "search-row";
  findRow.append(
    find,
    toggle("caseSensitive", "Aa", "Match case"),
    toggle("wholeWord", "ab", "Match whole word"),
    toggle("regexp", ".*", "Use regular expression"),
    count,
    prev,
    next,
    closeBtn,
  );

  const replaceRow = document.createElement("div");
  replaceRow.className = "search-row";
  replaceRow.append(replace, replaceOne, replaceAllBtn);

  dom.append(findRow, replaceRow);

  /** commit sends the fields and toggles to the editor state. */
  function commit(): void {
    view.dispatch({
      effects: setSearchQuery.of(
        new SearchQuery({
          search: find.value,
          replace: replace.value,
          caseSensitive: flags.caseSensitive,
          wholeWord: flags.wholeWord,
          regexp: flags.regexp,
        }),
      ),
    });
  }

  find.addEventListener("input", commit);
  replace.addEventListener("input", commit);

  dom.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSearchPanel(view);
    } else if (e.key === "Enter" && (e.target === find || e.target === replace)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.target === replace) replaceNext(view);
      else if (e.shiftKey) findPrevious(view);
      else findNext(view);
    }
  });

  let lastQuery = query;
  function syncButtons(): void {
    const valid = lastQuery.valid && !view.state.readOnly;
    for (const btn of [next, prev, replaceOne, replaceAllBtn]) btn.disabled = !valid;
  }

  // matchStarts caches where each match begins, capped at MAX_MATCHES,
  // so selection moves only binary-search it instead of rescanning.
  let matchStarts: number[] = [];

  /** scanMatches recomputes the cached offsets for the current doc. */
  function scanMatches(): void {
    matchStarts = [];
    if (!lastQuery.search || !lastQuery.valid) return;
    const cursor = lastQuery.getCursor(view.state);
    for (let step = cursor.next(); !step.done; step = cursor.next()) {
      matchStarts.push(step.value.from);
      if (matchStarts.length >= MAX_MATCHES) break;
    }
  }

  function updateCount(rescan: boolean): void {
    if (!lastQuery.search || !lastQuery.valid) {
      matchStarts = [];
      count.textContent = "";
      return;
    }
    if (rescan) scanMatches();
    const head = view.state.selection.main.head;
    let before = 0;
    let lo = 0;
    let hi = matchStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (matchStarts[mid]! < head) {
        before = mid + 1;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const total = matchStarts.length;
    count.textContent =
      total >= MAX_MATCHES ? "9999+" : `${Math.min(before + 1, total)}/${total}`;
  }

  return {
    dom,
    top: true,
    mount() {
      syncButtons();
      updateCount(true);
      find.focus();
      find.select();
    },
    update(update: ViewUpdate) {
      const query = getSearchQuery(update.state);
      if (!query.eq(lastQuery)) {
        lastQuery = query;
        syncButtons();
        updateCount(true);
      } else if (update.docChanged || update.selectionSet) {
        updateCount(update.docChanged);
      }
    },
  };
}

/**
 * openSearch shows the panel and focuses the find field, or the replace
 * field with withReplace. It only acts in edit mode with a tab open.
 */
export function openSearch(withReplace = false): boolean {
  const view = getEditorView();
  if (!view || mode !== "edit" || !activeTab()) return false;
  openSearchPanel(view);
  if (withReplace) {
    view.dom.querySelector<HTMLInputElement>(".search-replace")?.focus();
  }
  return true;
}

/** closeSearch hides the panel when it is open. */
export function closeSearch(): void {
  const view = getEditorView();
  if (view && searchPanelOpen(view.state)) closeSearchPanel(view);
}

// The panel belongs to the editor: take it down when the preview or the
// empty state takes over.
onChange(() => {
  if (mode !== "edit" || !activeTab()) closeSearch();
});
