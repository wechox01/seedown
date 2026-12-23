// The find-and-replace panel. It rides on @codemirror/search's query,
// highlight and replace commands but replaces the default panel UI with
// one that matches the app's minimal look: narrow inputs, icon toggles
// for case, extended escapes and regular expressions, and a match
// counter. Extended and regexp modes are mutually exclusive.

import { EditorView, type Panel, type ViewUpdate } from "@codemirror/view";
import {
  StateEffect,
  StateField,
  type Extension,
} from "@codemirror/state";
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

type Options = "caseSensitive" | "regexp" | "extended";

interface SearchFlags {
  caseSensitive: boolean;
  regexp: boolean;
  extended: boolean;
}

interface SearchForm {
  search: string;
  replace: string;
  extended: boolean;
  initialized: boolean;
}

const DEFAULT_FORM: SearchForm = {
  search: "",
  replace: "",
  extended: false,
  initialized: false,
};

const setSearchForm = StateEffect.define<Partial<SearchForm>>();

// The raw fields and extended flag survive closing and reopening the
// panel in a tab, and are per tab like the query itself.
const searchFormField = StateField.define<SearchForm>({
  create: () => ({ ...DEFAULT_FORM }),
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setSearchForm)) {
        value = { ...value, ...effect.value };
      }
    }
    return value;
  },
});

/** searchPanelExtension adds the search state with the custom panel. */
export function searchPanelExtension(): Extension {
  return [searchFormField, search({ top: true, createPanel: createPanel })];
}

/**
 * unescapeExtended interprets the escapes extended mode supports: \t,
 * \n, \r, \f, \v, \0, \\, \xHH, \uHHHH and \u{...}. Unknown escapes stay
 * as typed so a misspelled escape cannot silently change the query.
 */
function unescapeExtended(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch !== "\\" || i + 1 >= input.length) {
      out += ch;
      continue;
    }
    const next = input[++i]!;
    switch (next) {
      case "n":
        out += "\n";
        break;
      case "r":
        out += "\r";
        break;
      case "t":
        out += "\t";
        break;
      case "f":
        out += "\f";
        break;
      case "v":
        out += "\v";
        break;
      case "0":
        out += "\0";
        break;
      case "\\":
        out += "\\";
        break;
      case "x": {
        const hex = input.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 2;
        } else {
          out += "\\x";
        }
        break;
      }
      case "u": {
        if (input[i + 1] === "{") {
          const end = input.indexOf("}", i + 2);
          const hex = end > i + 2 ? input.slice(i + 2, end) : "";
          if (end > 0 && /^[0-9a-fA-F]{1,6}$/.test(hex)) {
            const code = Number.parseInt(hex, 16);
            if (code <= 0x10ffff) {
              out += String.fromCodePoint(code);
              i = end;
              break;
            }
          }
          out += "\\u";
          break;
        }
        const hex = input.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i += 4;
        } else {
          out += "\\u";
        }
        break;
      }
      default:
        out += `\\${next}`;
    }
  }
  return out;
}

/** buildQuery turns the raw form and modes into a CodeMirror query. */
function buildQuery(form: { search: string; replace: string }, flags: SearchFlags): SearchQuery {
  const extended = flags.extended;
  const search = extended ? unescapeExtended(form.search) : form.search;
  const replace = extended ? unescapeExtended(form.replace) : form.replace;
  return new SearchQuery({
    search,
    replace,
    caseSensitive: flags.caseSensitive,
    regexp: flags.regexp,
    // Escapes are interpreted only by extended mode; literal keeps
    // CodeMirror from unquoting plain and regexp fields behind our back.
    literal: true,
    wholeWord: false,
  });
}

function createPanel(view: EditorView): Panel {
  // The raw fields survive close and reopen in the editor state; seed
  // the inputs and toggles from them and from the active query.
  const query = getSearchQuery(view.state);
  const form = view.state.field(searchFormField);
  const rawSearch = form.initialized ? form.search : query.search;
  const rawReplace = form.initialized ? form.replace : query.replace;
  const flags: SearchFlags = {
    caseSensitive: query.caseSensitive,
    regexp: query.regexp,
    extended: form.extended,
  };

  const find = document.createElement("input");
  find.type = "text";
  find.className = "search-find";
  find.placeholder = "Find";
  find.setAttribute("aria-label", "Find");
  // openSearchPanel focuses and selects the [main-field] element.
  find.setAttribute("main-field", "true");
  find.value = rawSearch;

  const replace = document.createElement("input");
  replace.type = "text";
  replace.className = "search-replace";
  replace.placeholder = "Replace";
  replace.setAttribute("aria-label", "Replace");
  replace.value = rawReplace;

  const toggles = new Map<Options, HTMLButtonElement>();
  const toggle = (option: Options, label: string, title: string): HTMLButtonElement => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.className = "search-btn search-toggle";
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.setAttribute("aria-pressed", String(flags[option]));
    btn.classList.toggle("active", flags[option]);
    btn.addEventListener("click", () => {
      const next = !flags[option];
      flags[option] = next;
      if (next && option === "regexp") flags.extended = false;
      if (next && option === "extended") flags.regexp = false;
      syncToggles();
      commit();
      find.focus();
    });
    toggles.set(option, btn);
    return btn;
  };

  const syncToggles = (): void => {
    for (const [option, btn] of toggles) {
      btn.classList.toggle("active", flags[option]);
      btn.setAttribute("aria-pressed", String(flags[option]));
    }
  };

  const count = document.createElement("span");
  count.className = "search-count";
  count.setAttribute("aria-live", "polite");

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
  closeBtn.classList.add("search-close");
  const replaceOne = iconButton("Replace", "Replace next match (Enter in Replace)");
  replaceOne.classList.add("search-replace-btn");
  const replaceAllBtn = iconButton("All", "Replace all matches");
  replaceAllBtn.classList.add("search-replace-btn");

  prev.addEventListener("click", () => findPrevious(view));
  next.addEventListener("click", () => findNext(view));
  closeBtn.addEventListener("click", () => closeSearchPanel(view));
  replaceOne.addEventListener("click", () => replaceNext(view));
  replaceAllBtn.addEventListener("click", () => replaceAll(view));

  const dom = document.createElement("div");
  dom.className = "search-panel";

  const options = document.createElement("div");
  options.className = "search-options";
  options.setAttribute("role", "group");
  options.setAttribute("aria-label", "Search options");
  options.append(
    toggle("caseSensitive", "Aa", "Match case"),
    toggle("extended", "\\n", "Extended search (\\t, \\n, …)"),
    toggle("regexp", ".*", "Use regular expression"),
  );

  const actions = document.createElement("div");
  actions.className = "search-actions";
  actions.append(prev, next, closeBtn);

  const findRow = document.createElement("div");
  findRow.className = "search-row";
  findRow.append(find, options, count, actions);

  const replaceActions = document.createElement("div");
  replaceActions.className = "search-actions";
  replaceActions.append(replaceOne, replaceAllBtn);

  const replaceRow = document.createElement("div");
  replaceRow.className = "search-row";
  replaceRow.append(replace, replaceActions);

  dom.append(findRow, replaceRow);

  /** commit sends the raw fields and toggles to the editor state. */
  function commit(): void {
    view.dispatch({
      effects: [
        setSearchForm.of({
          search: find.value,
          replace: replace.value,
          extended: flags.extended,
          initialized: true,
        }),
        setSearchQuery.of(buildQuery({ search: find.value, replace: replace.value }, flags)),
      ],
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

  // Editing while the panel is open changes the document many times
  // between frames; coalescing the full rescan into one per animation
  // frame keeps the counter current without rescanning every keystroke.
  // Query changes and panel mounts scan at once instead.
  let scanFrame = 0;

  /** scheduleCount refreshes the counter, coalescing rescans into one
   * frame; a selection move alone only reads the cached offsets. */
  function scheduleCount(rescan: boolean): void {
    if (!rescan) {
      updateCount(false);
      return;
    }
    if (scanFrame) return;
    scanFrame = requestAnimationFrame(() => {
      scanFrame = 0;
      updateCount(true);
    });
  }

  function updateCount(rescan: boolean): void {
    if (!lastQuery.search) {
      matchStarts = [];
      count.textContent = "";
      count.classList.remove("invalid");
      return;
    }
    if (!lastQuery.valid) {
      matchStarts = [];
      count.textContent = "Invalid";
      count.classList.add("invalid");
      return;
    }
    count.classList.remove("invalid");
    if (rescan) {
      if (scanFrame) {
        cancelAnimationFrame(scanFrame);
        scanFrame = 0;
      }
      scanMatches();
    }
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
        scheduleCount(update.docChanged);
      }
    },
    destroy() {
      if (scanFrame) cancelAnimationFrame(scanFrame);
      scanFrame = 0;
    },
  };
}

/**
 * openSearch shows the panel and focuses the find field, or the replace
 * field withReplace. It only acts in edit mode with a tab open.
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
function closeSearch(): void {
  const view = getEditorView();
  if (view && searchPanelOpen(view.state)) closeSearchPanel(view);
}

// The panel belongs to the editor: take it down when the preview or the
// empty state takes over.
onChange(() => {
  if (mode !== "edit" || !activeTab()) closeSearch();
});
