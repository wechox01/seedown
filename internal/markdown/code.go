package markdown

import (
	"bytes"

	"github.com/alecthomas/chroma/v2"
	chromahtml "github.com/alecthomas/chroma/v2/formatters/html"
	"github.com/alecthomas/chroma/v2/lexers"
	"github.com/alecthomas/chroma/v2/styles"
	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

// chromaStyle is the light theme of the generated src/chroma.css; the
// dark one lives in that file's dark media query.
var chromaStyle = styles.Get("github")

// codeRenderer renders fenced and indented code blocks, highlighting
// fenced code with chroma in place of the highlight.js pipeline of
// src/highlight.ts. It replaces the stock renderer, which drops
// data-* attributes and cannot highlight.
type codeRenderer struct{}

func (r codeRenderer) RegisterFuncs(reg renderer.NodeRendererFuncRegisterer) {
	reg.Register(gast.KindFencedCodeBlock, r.renderFencedCodeBlock)
	reg.Register(gast.KindCodeBlock, r.renderCodeBlock)
}

func (codeRenderer) renderFencedCodeBlock(w util.BufWriter, source []byte, node gast.Node, entering bool) (gast.WalkStatus, error) {
	if !entering {
		return gast.WalkContinue, nil
	}
	n := node.(*gast.FencedCodeBlock)
	language := ""
	if lang := n.Language(source); lang != nil {
		language = string(lang)
	}
	code := blockText(n.Lines(), source)

	if language != "" {
		if lexer := lexers.Get(language); lexer != nil {
			if iterator, err := lexer.Tokenise(nil, code); err == nil {
				return writeHighlighted(w, node, language, iterator)
			}
		}
	}
	writePlainCode(w, node, language, code)
	return gast.WalkContinue, nil
}

// writeHighlighted formats the tokenized code. The formatter calls back
// into the pre wrapper for the surrounding tags, which carry the source
// line anchor and the language class.
func writeHighlighted(w util.BufWriter, node gast.Node, language string, iterator chroma.Iterator) (gast.WalkStatus, error) {
	formatter := chromahtml.New(
		chromahtml.WithClasses(true),
		chromahtml.WithPreWrapper(fenceWrapper{
			pre: `<pre class="chroma"` + srcLineAttrHTML(node) + `>`,
			codeTag: `<code class="language-` +
				string(util.EscapeHTML([]byte(language))) + `">`,
		}),
	)
	if err := formatter.Format(w, chromaStyle, iterator); err != nil {
		return gast.WalkContinue, err
	}
	_, _ = w.WriteString("\n")
	return gast.WalkContinue, nil
}

// fenceWrapper lets the chroma formatter emit the block's tags with the
// anchor attribute of the code renderer.
type fenceWrapper struct {
	pre     string
	codeTag string
}

func (p fenceWrapper) Start(code bool, styleAttr string) string {
	if code {
		return p.pre + p.codeTag
	}
	return "<pre" + styleAttr + ">"
}

func (p fenceWrapper) End(code bool) string {
	if code {
		return "</code></pre>"
	}
	return "</pre>"
}

func (codeRenderer) renderCodeBlock(w util.BufWriter, source []byte, node gast.Node, entering bool) (gast.WalkStatus, error) {
	if !entering {
		return gast.WalkContinue, nil
	}
	n := node.(*gast.CodeBlock)
	writePlainCode(w, n, "", blockText(n.Lines(), source))
	return gast.WalkContinue, nil
}

// writePlainCode writes an unhighlighted block, keeping the markdown-it
// language- class for unknown fence languages.
func writePlainCode(w util.BufWriter, node gast.Node, language, code string) {
	_, _ = w.WriteString("<pre")
	_, _ = w.WriteString(srcLineAttrHTML(node))
	_, _ = w.WriteString("><code")
	if language != "" {
		_, _ = w.WriteString(` class="language-`)
		_, _ = w.Write(util.EscapeHTML([]byte(language)))
		_, _ = w.WriteString(`"`)
	}
	_, _ = w.WriteString(">")
	_, _ = w.Write(util.EscapeHTML([]byte(code)))
	_, _ = w.WriteString("</code></pre>\n")
}

// blockText joins a node's source line segments.
func blockText(lines *text.Segments, source []byte) string {
	var buf bytes.Buffer
	for i := range lines.Len() {
		seg := lines.At(i)
		buf.Write(seg.Value(source))
	}
	return buf.String()
}
