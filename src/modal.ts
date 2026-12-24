// Frontend dialogs: a small promise-based modal the tab and quit flows
// use to ask the user what to do with unsaved changes.

/** trapTabKey keeps Tab focus inside root while a dialog is open. */
export function trapTabKey(root: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== "Tab") return;
  const focusable = Array.from(
    root.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  const active = document.activeElement;
  if (e.shiftKey) {
    if (active === first || !root.contains(active)) {
      e.preventDefault();
      last.focus();
    }
  } else if (active === last || !root.contains(active)) {
    e.preventDefault();
    first.focus();
  }
}

interface DialogButton {
  id: string;
  label: string;
  kind?: "primary" | "danger";
}

/** isOverlayOpen reports whether a modal dialog, the image lightbox, or a
 * status bar menu currently covers the app. */
export function isOverlayOpen(): boolean {
  return (
    document.querySelector(".modal-backdrop, .lightbox, .sb-menu") !== null
  );
}

// showDialog shows one dialog at a time; a dialog opened while another
// is up waits here and appears once the current one resolves, so error
// messages queue behind a quit confirmation instead of stacking on it.
let dialogOpen = false;
const dialogQueue: Array<() => void> = [];

/** showDialog shows a modal and resolves with the id of the button. */
function showDialog(
  title: string,
  body: string,
  buttons: DialogButton[],
): Promise<string> {
  if (dialogOpen) {
    return new Promise((resolve) => {
      dialogQueue.push(() => {
        void showDialog(title, body, buttons).then(resolve);
      });
    });
  }
  return new Promise((resolve) => {
    dialogOpen = true;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    const card = document.createElement("div");
    card.className = "modal";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", title);

    const heading = document.createElement("h2");
    heading.className = "modal-title";
    heading.textContent = title;
    const text = document.createElement("p");
    text.className = "modal-body";
    text.textContent = body;
    const bar = document.createElement("div");
    bar.className = "modal-buttons";

    const done = (id: string): void => {
      backdrop.remove();
      window.removeEventListener("keydown", onKey, true);
      if (previous?.isConnected) previous.focus();
      dialogOpen = false;
      resolve(id);
      dialogQueue.shift()?.();
    };
    for (const b of buttons) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = b.label;
      btn.className = b.kind ? `btn ${b.kind}` : "btn";
      btn.addEventListener("click", () => done(b.id));
      bar.append(btn);
    }

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        done("cancel");
      } else {
        trapTabKey(backdrop, e);
      }
    };
    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) done("cancel");
    });

    card.append(heading, text, bar);
    backdrop.append(card);
    document.body.append(backdrop);
    window.addEventListener("keydown", onKey, true);
    bar.querySelector<HTMLButtonElement>(".primary")?.focus();
  });
}

export type CloseChoice = "save" | "discard" | "cancel";

/** confirmUnsaved asks what to do with an unsaved document. */
export function confirmUnsaved(title: string): Promise<CloseChoice> {
  return showDialog(
    title,
    "Your changes will be lost if you don't save them.",
    [
      { id: "save", label: "Save", kind: "primary" },
      { id: "discard", label: "Don't Save", kind: "danger" },
      { id: "cancel", label: "Cancel" },
    ],
  ) as Promise<CloseChoice>;
}

/** alertError reports a failed backend call. */
export async function alertError(title: string, detail: string): Promise<void> {
  await showDialog(title, detail, [{ id: "ok", label: "OK", kind: "primary" }]);
}
