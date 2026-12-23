package markdown

import (
	"bytes"

	"github.com/yuin/goldmark"
	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

var (
	mathBlockKind  = gast.NewNodeKind("MathBlock")
	mathInlineKind = gast.NewNodeKind("MathInline")
)

// math is the KaTeX extension: $…$ spans and $$…$$ blocks become
// isolated elements carrying the HTML-escaped math source, with no
// Markdown parsing inside. The frontend reads the element's textContent
// and hands it to katex.render.
type math struct{}

func newMath() *math { return &math{} }

func (math) Extend(m goldmark.Markdown) {
	m.Parser().AddOptions(
		parser.WithBlockParsers(util.Prioritized(mathBlockParser{}, 190)),
		parser.WithInlineParsers(util.Prioritized(mathInlineParser{}, 500)),
	)
}

// mathBlock is a $$…$$ block. Its lines hold the math source segments;
// singleLine marks a block that opened and closed on one line, whose
// content line is the anchor line itself. openStandalone and
// closeStandalone record whether each delimiter occupies a line of its
// own, which the line anchors use to find the block's source span.
type mathBlock struct {
	gast.BaseBlock
	singleLine      bool
	openStandalone  bool
	closeStandalone bool
	value           []byte
}

func newMathBlock() *mathBlock {
	return &mathBlock{}
}

func (*mathBlock) Kind() gast.NodeKind { return mathBlockKind }

// IsRaw keeps the second parse phase from running inline parsers over
// the block's raw math lines.
func (*mathBlock) IsRaw() bool { return true }

func (n *mathBlock) Dump(source []byte, level int) {
	gast.DumpHelper(n, source, level, nil, nil)
}

// mathInline is a $…$ span of raw math source.
type mathInline struct {
	gast.BaseInline
	value []byte
}

func newMathInline(value []byte) *mathInline {
	return &mathInline{value: value}
}

func (*mathInline) Kind() gast.NodeKind { return mathInlineKind }

func (n *mathInline) Dump(source []byte, level int) {
	gast.DumpHelper(n, source, level, nil, nil)
}

// mathBlockParser parses $$…$$ blocks. A block may close on the same
// line it opened; otherwise the opening $$ may be alone on its line or
// share it with the formula, and the closing $$ may be alone on its
// line or end a formula line.
type mathBlockParser struct{}

func (mathBlockParser) Trigger() []byte { return []byte{'$'} }

func (mathBlockParser) Open(_ gast.Node, reader text.Reader, pc parser.Context) (gast.Node, parser.State) {
	line, segment := reader.PeekLine()
	pos := pc.BlockOffset()
	if pos < 0 || pos+1 >= len(line) || line[pos] != '$' || line[pos+1] != '$' {
		return nil, parser.NoChildren
	}
	rest := bytes.TrimRight(line[pos+2:], " \t\r\n")
	start := segment.Start - segment.Padding + pos + 2
	node := newMathBlock()
	if bytes.HasSuffix(rest, []byte("$$")) &&
		backslashRun(rest[:len(rest)-2])%2 == 0 {
		// One line holds the whole block: $$ x $$.
		node.Lines().Append(text.NewSegment(start, start+len(rest)-2))
		node.singleLine = true
	} else if len(bytes.TrimSpace(rest)) == 0 {
		node.openStandalone = true
	} else {
		// The opening delimiter shares its line with the formula; keep
		// the rest of the line, including its newline.
		node.Lines().Append(text.NewSegment(start, segment.Stop))
	}
	// The block stays isolated: its lines are raw math, never parsed
	// as markdown.
	reader.AdvanceToEOL()
	return node, parser.NoChildren
}

func (mathBlockParser) Continue(node gast.Node, reader text.Reader, _ parser.Context) parser.State {
	n := node.(*mathBlock)
	if n.singleLine {
		return parser.Close
	}
	line, segment := reader.PeekLine()
	trimmed := bytes.TrimRight(line, " \t\r\n")
	if bytes.HasSuffix(trimmed, []byte("$$")) &&
		backslashRun(trimmed[:len(trimmed)-2])%2 == 0 {
		bodyLen := len(trimmed) - 2
		if len(bytes.TrimSpace(trimmed[:bodyLen])) == 0 {
			n.closeStandalone = true
		} else if bodyLen > segment.Padding {
			// Content before the closing delimiter belongs to the formula.
			stop := segment.Start + bodyLen - segment.Padding
			n.Lines().Append(text.NewSegment(segment.Start, stop))
		}
		reader.AdvanceToEOL()
		return parser.Close
	}
	n.Lines().Append(segment)
	reader.AdvanceToEOL()
	return parser.Continue | parser.NoChildren
}

func (mathBlockParser) Close(node gast.Node, reader text.Reader, _ parser.Context) {
	n := node.(*mathBlock)
	source := reader.Source()
	lines := n.Lines()
	size := 0
	for i := range lines.Len() {
		seg := lines.At(i)
		size += seg.Len()
	}
	value := make([]byte, 0, size)
	for i := range lines.Len() {
		seg := lines.At(i)
		value = append(value, seg.Value(source)...)
	}
	n.value = value
}

func (mathBlockParser) CanInterruptParagraph() bool { return true }

func (mathBlockParser) CanAcceptIndentedLine() bool { return false }

// mathInlineParser parses $…$ spans on one line. The opening $ must not
// be followed by whitespace and the closing $ must not be preceded by
// it, so prices like "$5 and $10" stay text. A backslash-escaped $, as
// in \$, is literal math text: goldmark does not run this parser on an
// escaped opening $, and the parser skips an escaped closing one.
type mathInlineParser struct{}

func (mathInlineParser) Trigger() []byte { return []byte{'$'} }

func (mathInlineParser) Parse(_ gast.Node, block text.Reader, _ parser.Context) gast.Node {
	line, _ := block.PeekLine()
	if len(line) < 2 || line[1] == '$' {
		return nil // a block delimiter or a lone dollar
	}
	if line[1] == ' ' || line[1] == '\t' {
		return nil
	}
	end := indexUnescapedDollar(line[1:])
	if end < 1 {
		return nil
	}
	content := line[1 : 1+end]
	if last := content[len(content)-1]; last == ' ' || last == '\t' {
		return nil
	}
	block.Advance(end + 2)
	return newMathInline(content)
}

// indexUnescapedDollar returns the offset of the first '$' in s that no
// backslash escapes, -1 when there is none. A dollar preceded by an odd
// number of backslashes belongs to the math source, as in \$.
func indexUnescapedDollar(s []byte) int {
	for i := 0; i < len(s); i++ {
		if s[i] != '$' {
			continue
		}
		if backslashRun(s[:i])%2 == 0 {
			return i
		}
	}
	return -1
}

// backslashRun returns the length of the run of backslashes ending s.
func backslashRun(s []byte) int {
	n := 0
	for n < len(s) && s[len(s)-1-n] == '\\' {
		n++
	}
	return n
}

// mathRenderer outputs the math elements the frontend's katex step
// expects.
type mathRenderer struct{}

func (r mathRenderer) RegisterFuncs(reg renderer.NodeRendererFuncRegisterer) {
	reg.Register(mathBlockKind, r.renderMathBlock)
	reg.Register(mathInlineKind, r.renderMathInline)
}

func (mathRenderer) renderMathBlock(w util.BufWriter, _ []byte, node gast.Node, entering bool) (gast.WalkStatus, error) {
	n := node.(*mathBlock)
	if entering {
		_, _ = w.WriteString(`<div class="math-block"`)
		_, _ = w.WriteString(srcLineAttrHTML(n))
		_, _ = w.WriteString(">")
		_, _ = w.Write(util.EscapeHTML(n.value))
	} else {
		_, _ = w.WriteString("</div>\n")
	}
	return gast.WalkContinue, nil
}

func (mathRenderer) renderMathInline(w util.BufWriter, _ []byte, node gast.Node, entering bool) (gast.WalkStatus, error) {
	if entering {
		n := node.(*mathInline)
		_, _ = w.WriteString(`<span class="math-inline">`)
		_, _ = w.Write(util.EscapeHTML(n.value))
		_, _ = w.WriteString("</span>")
	}
	return gast.WalkContinue, nil
}
