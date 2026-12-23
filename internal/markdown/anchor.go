package markdown

import (
	"bytes"
	"strconv"

	gast "github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

const (
	// srcLineAttr anchors a preview block to its first source line for
	// scroll sync between the editor and the preview (src/scrollsync.ts).
	srcLineAttr = "data-src-line"
	// lineAttr anchors a heading to its source line for the outline
	// (src/toc.ts).
	lineAttr = "data-line"
)

// anchors stamps the source line attributes the preview's scroll sync
// and outline rely on. It mirrors the seedown_source_lines rule of
// src/preview.ts: every top-level block plus the items of a top-level
// list carries data-src-line with its first source line, and every
// heading also carries data-line.
//
// Top-level list items are anchors too: a list renders as one tall
// element, so the items carry the marks the spans are measured over.
type anchors struct{}

func (anchors) Transform(doc *gast.Document, reader text.Reader, pc parser.Context) {
	li := sharedLineIndex(pc, reader.Source())
	cursor := 1 // scan floor for blocks that leave no traceable line
	for block := doc.FirstChild(); block != nil; block = block.NextSibling() {
		line := attrLine(block)
		if line < 1 {
			line = blockFirstLine(block, li)
		}
		if line < 1 {
			line = li.firstNonBlank(cursor)
		}
		if line > 0 {
			setLineAttr(block, srcLineAttr, line)
		}
		if list, ok := block.(*gast.List); ok {
			for item := list.FirstChild(); item != nil; item = item.NextSibling() {
				if itemLine := blockFirstLine(item, li); itemLine > 0 {
					setLineAttr(item, srcLineAttr, itemLine)
				}
			}
		}
		cursor = blockLastLine(block, li, line) + 1
	}
	_ = gast.Walk(doc, func(n gast.Node, entering bool) (gast.WalkStatus, error) {
		if _, ok := n.(*gast.Heading); ok && entering {
			if line := blockFirstLine(n, li); line > 0 {
				setLineAttr(n, lineAttr, line)
			}
		}
		return gast.WalkContinue, nil
	})
}

// setLineAttr stores the 1-based line as an attribute value.
func setLineAttr(n gast.Node, name string, line int) {
	n.SetAttributeString(name, strconv.Itoa(line))
}

// attrLine reads back a line attribute set during parsing, 0 when
// absent.
func attrLine(n gast.Node) int {
	value, ok := n.AttributeString(srcLineAttr)
	if !ok {
		return 0
	}
	switch v := value.(type) {
	case []byte:
		line, _ := strconv.Atoi(string(v))
		return line
	case string:
		line, _ := strconv.Atoi(v)
		return line
	}
	return 0
}

// srcLineAttrHTML renders the node's data-src-line attribute for the
// renderers that output their tag by hand.
func srcLineAttrHTML(n gast.Node) string {
	value, ok := n.AttributeString(srcLineAttr)
	if !ok {
		return ""
	}
	switch v := value.(type) {
	case []byte:
		return " " + srcLineAttr + `="` + string(v) + `"`
	case string:
		return " " + srcLineAttr + `="` + v + `"`
	}
	return ""
}

// blockFirstLine returns the 1-based source line a block starts on, or 0
// when the block leaves no traceable line. Container blocks without
// lines of their own, such as lists and block quotes, inherit the line
// of their first content.
func blockFirstLine(n gast.Node, li lineIndex) int {
	if fenced, ok := n.(*gast.FencedCodeBlock); ok {
		if fenced.Info != nil {
			// The info string sits on the opening fence line, which is
			// the anchor line: the node's own lines start below it.
			return li.lineOf(fenced.Info.Segment.Start)
		}
		if lines := fenced.Lines(); lines.Len() > 0 {
			return li.lineOf(lines.At(0).Start) - 1
		}
		return 0
	}
	if math, ok := n.(*mathBlock); ok {
		if lines := math.Lines(); lines.Len() > 0 {
			line := li.lineOf(lines.At(0).Start)
			if !math.singleLine {
				line--
			}
			return line
		}
		return 0
	}
	if lines := n.Lines(); lines.Len() > 0 {
		return li.lineOf(lines.At(0).Start)
	}
	for child := n.FirstChild(); child != nil; child = child.NextSibling() {
		if line := blockFirstLine(child, li); line > 0 {
			return line
		}
	}
	return 0
}

// blockLastLine returns the 1-based source line a block ends on, or
// fallback when nothing traceable remains.
func blockLastLine(n gast.Node, li lineIndex, fallback int) int {
	if lines := n.Lines(); lines.Len() > 0 {
		seg := lines.At(lines.Len() - 1)
		offset := seg.Stop - 1
		if offset < seg.Start {
			offset = seg.Start
		}
		line := li.lineOf(offset)
		if closesWithFence(n) {
			line++ // the closing fence or delimiter line
		}
		return line
	}
	for child := n.LastChild(); child != nil; child = child.PreviousSibling() {
		if line := blockLastLine(child, li, 0); line > 0 {
			return line
		}
	}
	return fallback
}

// closesWithFence reports whether the block ends on a line of its own
// that its node lines do not cover.
func closesWithFence(n gast.Node) bool {
	if _, ok := n.(*gast.FencedCodeBlock); ok {
		return true
	}
	math, ok := n.(*mathBlock)
	return ok && !math.singleLine
}

// sharedLineIndex returns a line index of the source being parsed,
// building it at most once per parse and sharing it through the parser
// context with the other parsers and transformers of the render.
func sharedLineIndex(pc parser.Context, source []byte) lineIndex {
	if li, ok := pc.Get(lineIndexKey).(lineIndex); ok {
		return li
	}
	li := newLineIndex(source)
	pc.Set(lineIndexKey, li)
	return li
}

// lineIndex maps byte offsets of a source to 1-based line numbers.
type lineIndex struct {
	starts []int // offset of each line's first byte
	source []byte
}

func newLineIndex(source []byte) lineIndex {
	starts := make([]int, 1, bytes.Count(source, []byte{'\n'})+1)
	for i, b := range source {
		if b == '\n' {
			starts = append(starts, i+1)
		}
	}
	return lineIndex{starts: starts, source: source}
}

// lineOf returns the 1-based line the byte offset is on.
func (li lineIndex) lineOf(offset int) int {
	lo, hi := 0, len(li.starts)-1
	for lo < hi {
		mid := (lo + hi + 1) / 2
		if li.starts[mid] <= offset {
			lo = mid
		} else {
			hi = mid - 1
		}
	}
	return lo + 1
}

// lineText returns a line's bytes without its terminator.
func (li lineIndex) lineText(line int) []byte {
	if line < 1 || line > len(li.starts) {
		return nil
	}
	start := li.starts[line-1]
	end := len(li.source)
	if line < len(li.starts) {
		end = li.starts[line] - 1 // without the newline
	}
	text := li.source[start:end]
	return bytes.TrimSuffix(text, []byte{'\r'})
}

// firstNonBlank returns the first line at or above from that has
// content, or 0 when there is none.
func (li lineIndex) firstNonBlank(from int) int {
	for line := max(from, 1); line <= len(li.starts); line++ {
		if len(bytes.TrimSpace(li.lineText(line))) > 0 {
			return line
		}
	}
	return 0
}

// breakParserPriority puts breakParser just before goldmark's thematic
// break parser, which it replaces.
const breakParserPriority = 199

// breakNode is a thematic break carrying its source line as an
// attribute, which the stock node keeps no trace of. Embedding the
// stock node keeps its kind and rendering unchanged.
type breakNode struct {
	gast.ThematicBreak
}

// breakParser is goldmark's thematic break parser, adapted from
// parser/thematic_break.go, recording the break's source line so the
// anchors transformer can stamp data-src-line.
type breakParser struct{}

func (breakParser) Trigger() []byte { return []byte{'-', '*', '_'} }

func (breakParser) Open(_ gast.Node, reader text.Reader, pc parser.Context) (gast.Node, parser.State) {
	line, segment := reader.PeekLine()
	if isBreakLine(line, reader.LineOffset()) {
		node := &breakNode{ThematicBreak: *gast.NewThematicBreak()}
		line := sharedLineIndex(pc, reader.Source()).lineOf(segment.Start)
		node.SetAttributeString(srcLineAttr, strconv.Itoa(line))
		reader.AdvanceToEOL()
		return node, parser.NoChildren
	}
	return nil, parser.NoChildren
}

func (breakParser) Continue(gast.Node, text.Reader, parser.Context) parser.State {
	return parser.Close
}

func (breakParser) Close(gast.Node, text.Reader, parser.Context) {}

func (breakParser) CanInterruptParagraph() bool { return true }

func (breakParser) CanAcceptIndentedLine() bool { return false }

// isBreakLine reports whether the line is a thematic break; copied from
// goldmark's parser/thematic_break.go to keep parsing semantics.
func isBreakLine(line []byte, offset int) bool {
	width, pos := util.IndentWidth(line, offset)
	if width > 3 {
		return false
	}
	mark := byte(0)
	count := 0
	for i := pos; i < len(line); i++ {
		c := line[i]
		if util.IsSpace(c) {
			continue
		}
		if mark == 0 {
			mark = c
			count = 1
			if mark == '*' || mark == '-' || mark == '_' {
				continue
			}
			return false
		}
		if c != mark {
			return false
		}
		count++
	}
	return count > 2
}
