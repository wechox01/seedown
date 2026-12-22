// Document analysis: the outline headings and the status bar's text
// statistics come from Go, cached per immutable editor document so the
// outline and the status bar share one backend call for each change.

import type { Text } from "@codemirror/state";
import { DocumentService, type Analysis } from "./mygo";

const pending = new WeakMap<Text, Promise<Analysis>>();

/** analyzeDocument returns the analysis of doc, requesting it once. */
export function analyzeDocument(doc: Text): Promise<Analysis> {
  let request = pending.get(doc);
  if (!request) {
    request = DocumentService.analyze(doc.toString()).catch((err: unknown) => {
      pending.delete(doc);
      throw err;
    });
    pending.set(doc, request);
  }
  return request;
}
