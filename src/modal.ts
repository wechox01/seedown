// Frontend dialogs: a small promise-based modal the tab and quit flows
// use to ask the user what to do with unsaved changes.

export interface DialogButton {
  id: string;
  label: string;
  kind?: "primary" | "danger";
}

/** showDialog shows a modal and resolves with the id of the button. */
export function showDialog(
  title: string,
  body: string,
  buttons: DialogButton[],
): Promise<string> {
  return new Promise((resolve) => {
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
      resolve(id);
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
