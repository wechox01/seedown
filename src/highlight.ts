// highlight.js with a curated language set for Markdown code fences and
// the light and dark color themes, selected by the page's color scheme.

import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import markdown from "highlight.js/lib/languages/markdown";
import php from "highlight.js/lib/languages/php";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import sql from "highlight.js/lib/languages/sql";
import swift from "highlight.js/lib/languages/swift";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
// Code colors follow the page's scheme: the two themes load inside media
// queries, so no rerender is needed when it changes.
import hljsLight from "highlight.js/styles/github.css?inline";
import hljsDark from "highlight.js/styles/github-dark.css?inline";

const languages = {
  bash,
  c,
  cpp,
  csharp,
  css,
  diff,
  go,
  java,
  javascript,
  json,
  kotlin,
  markdown,
  php,
  plaintext,
  python,
  ruby,
  rust,
  sql,
  swift,
  typescript,
  xml,
  yaml,
};
for (const [name, language] of Object.entries(languages)) {
  hljs.registerLanguage(name, language);
}
hljs.registerAliases("shell", { languageName: "bash" });

/** installTheme appends the highlight.js color themes to the document. */
export function installTheme(): void {
  const theme = document.createElement("style");
  theme.textContent =
    `@media (prefers-color-scheme: light) {\n${hljsLight}\n}` +
    `\n@media (prefers-color-scheme: dark) {\n${hljsDark}\n}`;
  document.head.append(theme);
}

/** highlight returns highlighted HTML for source, or "" if lang is unknown. */
export function highlight(source: string, lang: string): string {
  if (!lang || !hljs.getLanguage(lang)) return "";
  try {
    return hljs.highlight(source, { language: lang, ignoreIllegals: true }).value;
  } catch {
    return "";
  }
}
