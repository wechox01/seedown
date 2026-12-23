package markdown

import (
	"html"
	"strings"

	"github.com/alecthomas/chroma/v2"
	"github.com/alecthomas/chroma/v2/lexers"
	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

// codeRenderer renders fenced and indented code blocks, highlighting
// fenced code with chroma class names and keeping the pre wrapper's
// source line anchor and language class.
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

// writeHighlighted streams the tokenized code with chroma's class names
// inside the pre wrapper. The formatter is not used because it recomputes
// the style's CSS for every block; code class names come from the same
// chroma.StandardTypes table the stylesheet was generated from.
func writeHighlighted(w util.BufWriter, node gast.Node, language string, iterator chroma.Iterator) (gast.WalkStatus, error) {
	_, _ = w.WriteString(`<pre class="chroma"`)
	_, _ = w.WriteString(srcLineAttrHTML(node))
	_, _ = w.WriteString(`><code class="language-`)
	_, _ = w.Write(util.EscapeHTML([]byte(language)))
	_, _ = w.WriteString(`">`)
	lineOpen := false
	for token := iterator(); token != chroma.EOF; token = iterator() {
		if token.Value == "" {
			continue
		}
		for {
			newline := strings.IndexByte(token.Value, '\n')
			if !lineOpen {
				_, _ = w.WriteString(`<span class="line"><span class="cl">`)
				lineOpen = true
			}
			if newline < 0 {
				writeToken(w, token.Type, token.Value)
				break
			}
			writeToken(w, token.Type, token.Value[:newline+1])
			_, _ = w.WriteString(`</span></span>`)
			lineOpen = false
			token.Value = token.Value[newline+1:]
			if token.Value == "" {
				break
			}
		}
	}
	if lineOpen {
		_, _ = w.WriteString(`</span></span>`)
	}
	_, _ = w.WriteString("</code></pre>\n")
	return gast.WalkContinue, nil
}

// writeToken writes one chroma token, wrapped in its class span when it
// has one.
func writeToken(w util.BufWriter, t chroma.TokenType, value string) {
	escaped := html.EscapeString(value)
	if class := tokenClass(t); class != "" {
		_, _ = w.WriteString(`<span class="`)
		_, _ = w.WriteString(class)
		_, _ = w.WriteString(`">`)
		_, _ = w.WriteString(escaped)
		_, _ = w.WriteString(`</span>`)
		return
	}
	_, _ = w.WriteString(escaped)
}

// tokenClass returns the CSS class of a token type, inheriting from
// parent types the way chroma's HTML formatter does.
func tokenClass(t chroma.TokenType) string {
	for ; t != 0; t = t.Parent() {
		if class, ok := chroma.StandardTypes[t]; ok {
			return class
		}
	}
	return ""
}

func (codeRenderer) renderCodeBlock(w util.BufWriter, source []byte, node gast.Node, entering bool) (gast.WalkStatus, error) {
	if !entering {
		return gast.WalkContinue, nil
	}
	n := node.(*gast.CodeBlock)
	writePlainCode(w, n, "", blockText(n.Lines(), source))
	return gast.WalkContinue, nil
}

// writePlainCode writes an unhighlighted block, keeping its source line
// anchor and the language class for fences chroma has no lexer for.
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
	size := 0
	for i := range lines.Len() {
		seg := lines.At(i)
		size += seg.Len()
	}
	var b strings.Builder
	b.Grow(size)
	for i := range lines.Len() {
		seg := lines.At(i)
		b.Write(seg.Value(source))
	}
	return b.String()
}
