// Package document interprets Markdown documents for the outline and the
// status bar: heading positions and text statistics.
package document

import (
	"strings"

	"seedown/internal/markdown"
)

// Heading is one heading of a Markdown document.
type Heading struct {
	// Line is the 1-based source line the heading starts on.
	Line int `json:"line"`
	// Level is the heading level: 1 for `#`, 6 for `######`.
	Level int `json:"level"`
	// Depth is the heading's level mapped to a dense 1-based indent depth,
	// so a document using only `#` and `###` indents them as 1 and 2.
	Depth int `json:"depth"`
	// Text is the heading's text without its markers.
	Text string `json:"text"`
}

// Analysis is what the frontend shows about a document.
type Analysis struct {
	// Chars counts the code points other than newlines.
	Chars int `json:"chars"`
	// Words counts CJK characters plus runs of ASCII letters and digits.
	Words int `json:"words"`
	// Headings are the document's headings in document order.
	Headings []Heading `json:"headings"`
}

// DocumentService analyzes Markdown documents for the frontend.
type DocumentService struct{}

// Analyze returns the text statistics and outline headings of content.
func (DocumentService) Analyze(content string) Analysis {
	chars, words := countText(content)
	return Analysis{
		Chars:    chars,
		Words:    words,
		Headings: withDepths(parseHeadings(content)),
	}
}

// ImageURL returns the URL the preview loads src from for the document at
// docPath. Local sources are rewritten to the image protocol, remote and
// data sources pass through, and an empty source stays empty.
func (DocumentService) ImageURL(src, docPath string) string {
	return markdown.ImageURL(src, docPath)
}

// Render renders the Markdown content into the HTML fragment the preview
// pane shows. docPath is the path of the document the content belongs to,
// "" when it is untitled; local image sources are rewritten against it.
func (DocumentService) Render(content, docPath string) (string, error) {
	html, err := markdown.Render([]byte(content), docPath)
	if err != nil {
		return "", err
	}
	return string(html), nil
}

// parseHeadings returns the headings of a Markdown document in document
// order. Fenced and indented code is skipped, ATX headings need a space
// after the hashes and a setext underline marks the paragraph above it.
// The parse is a heuristic: container blocks are not tracked, so a
// setext underline inside a blockquote or list item counts as a heading
// for the document, as does the text above it.
//
// Lines are walked by byte offset — \r\n, \n and \r all terminate a
// line — so the document is never copied or split into lines.
func parseHeadings(content string) []Heading {
	headings := make([]Heading, 0)
	fence := ""    // the open fence's marker, "" when outside code
	para := 0      // first line of the current paragraph run, 0 when none
	paraStart := 0 // byte offset of the paragraph's first line
	for start, line, next := 0, 1, 0; start < len(content); start, line = next, line+1 {
		end := start
		for end < len(content) && content[end] != '\n' && content[end] != '\r' {
			end++
		}
		next = end
		if next < len(content) { // skip the \r\n, \n or \r terminator
			next++
			if content[end] == '\r' && next < len(content) && content[next] == '\n' {
				next++
			}
		}
		text := content[start:end]

		marker, markerEnd := fenceMarker(text)
		if fence != "" {
			// A closing fence repeats the marker, at least as long, alone.
			if marker != "" && strings.HasPrefix(marker, fence) &&
				strings.TrimSpace(text[markerEnd:]) == "" {
				fence = ""
			}
			para = 0
			continue
		}
		if marker != "" {
			fence = marker
			para = 0
			continue
		}
		if level := setextLevel(text); level != 0 && para != 0 {
			headings = append(headings, Heading{
				Line:  para,
				Level: level,
				Text:  paragraphText(content, paraStart, start),
			})
			para = 0
			continue
		}
		if level, rest := atxHeading(text); level != 0 {
			if text := headingText(rest); text != "" {
				headings = append(headings, Heading{
					Line:  line,
					Level: level,
					Text:  text,
				})
			}
			para = 0
			continue
		}
		switch {
		case strings.TrimSpace(text) == "":
			para = 0
		case para == 0 && indentedCode(text):
			// an indented code block
		case para == 0:
			para, paraStart = line, start
		}
	}
	return headings
}

// fenceMarker returns the code fence marker opening the line and the
// offset just past it, "" when the line opens no fence: up to three
// leading spaces followed by three or more backticks or tildes.
func fenceMarker(line string) (marker string, after int) {
	i := 0
	for i < len(line) && i < 3 && line[i] == ' ' {
		i++
	}
	if i >= len(line) {
		return "", 0
	}
	c := line[i]
	if c != '`' && c != '~' {
		return "", 0
	}
	n := i
	for n < len(line) && line[n] == c {
		n++
	}
	if n-i < 3 {
		return "", 0
	}
	return line[i:n], n
}

// setextLevel returns the heading level of a setext underline, 0 when
// the line is not one: up to three leading spaces followed by a run of
// = (level 1) or - (level 2) and nothing but blanks.
func setextLevel(line string) int {
	i := 0
	for i < len(line) && i < 3 && line[i] == ' ' {
		i++
	}
	if i >= len(line) {
		return 0
	}
	c := line[i]
	if c != '=' && c != '-' {
		return 0
	}
	j := i + 1
	for j < len(line) && line[j] == c {
		j++
	}
	for ; j < len(line); j++ {
		if line[j] != ' ' && line[j] != '\t' {
			return 0
		}
	}
	if c == '=' {
		return 1
	}
	return 2
}

// atxHeading returns the level and the text remainder of an ATX heading
// line, 0 when the line is not one: up to three leading spaces followed
// by one to six hashes and a space, a tab, or the end of the line.
func atxHeading(line string) (level int, rest string) {
	i := 0
	for i < len(line) && i < 3 && line[i] == ' ' {
		i++
	}
	if i >= len(line) || line[i] != '#' {
		return 0, ""
	}
	j := i
	for j < len(line) && line[j] == '#' && j-i < 6 {
		j++
	}
	if j < len(line) && line[j] != ' ' && line[j] != '\t' {
		return 0, ""
	}
	return j - i, line[j:]
}

// headingText strips the closing hash sequence from an ATX heading.
func headingText(rest string) string {
	text := strings.TrimSpace(rest)
	end := len(text)
	for end > 0 && text[end-1] == '#' {
		end--
	}
	if end > 0 && end < len(text) && (text[end-1] == ' ' || text[end-1] == '\t') {
		text = text[:end]
	}
	return strings.TrimSpace(text)
}

// indentedCode reports whether the line starts an indented code block.
func indentedCode(line string) bool {
	return strings.HasPrefix(line, "    ") || strings.HasPrefix(line, "\t")
}

// paragraphText joins the trimmed lines between the offsets from and to
// with single spaces, forming a setext heading's text.
func paragraphText(content string, from, to int) string {
	parts := make([]string, 0, 4)
	for start := from; start < to; {
		end := start
		for end < len(content) && content[end] != '\n' && content[end] != '\r' {
			end++
		}
		if part := strings.TrimSpace(content[start:end]); part != "" {
			parts = append(parts, part)
		}
		next := end
		if next < to { // skip the \r\n, \n or \r terminator
			next++
			if content[end] == '\r' && next < to && content[next] == '\n' {
				next++
			}
		}
		start = next
	}
	return strings.Join(parts, " ")
}

// withDepths maps every heading's level to a dense 1-based indent depth.
func withDepths(headings []Heading) []Heading {
	var present, depthOf [7]int // heading levels are 1 through 6
	for _, heading := range headings {
		if heading.Level > 0 && heading.Level < len(present) {
			present[heading.Level] = 1
		}
	}
	depth := 0
	for level := 1; level < len(present); level++ {
		if present[level] != 0 {
			depth++
			depthOf[level] = depth
		}
	}
	for i := range headings {
		if level := headings[i].Level; level > 0 && level < len(depthOf) {
			headings[i].Depth = depthOf[level]
		}
	}
	return headings
}

// countText counts the code points without newlines and the words: every
// CJK character is one word, and every run of ASCII letters and digits is
// one word.
func countText(text string) (chars, words int) {
	inWord := false
	for _, r := range text {
		if r == '\n' || r == '\r' {
			inWord = false // a newline ends the word it interrupted
			continue
		}
		chars++
		switch {
		case isCJK(r):
			words++
			inWord = false
		case isWordChar(r):
			if !inWord {
				words++
			}
			inWord = true
		default:
			inWord = false
		}
	}
	return chars, words
}

// isCJK reports whether the rune is an East Asian character.
func isCJK(r rune) bool {
	return (r >= 0x4e00 && r <= 0x9fff) || // CJK unified ideographs
		(r >= 0x3400 && r <= 0x4dbf) || // extension A
		(r >= 0xf900 && r <= 0xfaff) || // compatibility ideographs
		(r >= 0x20000 && r <= 0x2ebef) || // extensions B to F
		(r >= 0x3040 && r <= 0x30ff) || // kana
		(r >= 0xac00 && r <= 0xd7af) // hangul syllables
}

// isWordChar reports whether the rune is an ASCII letter or digit.
func isWordChar(r rune) bool {
	return (r >= '0' && r <= '9') ||
		(r >= 'A' && r <= 'Z') ||
		(r >= 'a' && r <= 'z')
}
