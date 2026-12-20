// The content of a new untitled tab: a short tour of the Markdown the
// preview renders, with the syntax written out beside it.

export const WELCOME = `# Welcome to Seedown

A minimal Markdown editor. This file lives in a tab that is not saved
yet: press **Ctrl+S** to save it, **Ctrl+E** to switch between editing
and this preview, **Ctrl+O** to open a file.

## Text

Inline styles: *italic*, **bold**, ***bold italic***, \`inline code\`,
~~strikethrough~~ and [a link](https://commonmark.org).

## Lists

1. Ordered lists number themselves
2. Sub items indent
   - unordered item
   - another one
3. Back to the ordered list

Task lists track what is left:

- [x] write the outline
- [ ] write the text

## Quotes

> Blockquotes hold a pull quote or a note.
> > They nest, too.

## Code

\`\`\`ts
// Fenced code gets highlighted.
export function greet(name: string): string {
  return \`Hello, \${name}!\`;
}
\`\`\`

## Tables

| Syntax   | Renders as      |
| -------- | --------------- |
| \`# Title\` | a heading       |
| \`- item\`  | a list item     |

## Math

Inline math like $E = mc^2$ sits in the text, while

$$
\\int_{0}^{\\infty} e^{-x^2} \\, dx = \\frac{\\sqrt{\\pi}}{2}
$$

gets its own centered block.

Footnotes live at the bottom of the page[^1].

[^1]: Like this one — click the reference to jump here.

---

Write Markdown on the left, read it on the right.
`;
