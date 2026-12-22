// Package document interprets Markdown documents for the outline and the
// status bar: heading positions and text statistics.
package document

import (
	"regexp"
	"sort"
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

var (
	atxRe         = regexp.MustCompile(`^ {0,3}(#{1,6})(.*)$`)
	setextRe      = regexp.MustCompile(`^ {0,3}(=+|-+)[ \t]*$`)
	fenceRe       = regexp.MustCompile("^ {0,3}(`{3,}|~{3,})")
	indentedRe    = regexp.MustCompile(`^(?: {4}|\t)`)
	closingHashRe = regexp.MustCompile(`[ \t]+#+[ \t]*$`)
)

// parseHeadings returns the headings of a Markdown document in document
// order. Fenced and indented code is skipped, ATX headings need a space
// after the hashes and a setext underline marks the paragraph above it.
func parseHeadings(content string) []Heading {
	content = strings.ReplaceAll(content, "\r\n", "\n")
	content = strings.ReplaceAll(content, "\r", "\n")
	lines := strings.Split(content, "\n")
	headings := make([]Heading, 0)
	fence := "" // the open fence's marker, "" when outside code
	para := 0   // first line of the current paragraph run, 0 when none
	for i, line := range lines {
		marker := ""
		if m := fenceRe.FindStringSubmatch(line); m != nil {
			marker = m[1]
		}
		if fence != "" {
			// A closing fence repeats the marker, at least as long, alone.
			if marker != "" && strings.HasPrefix(marker, fence) &&
				strings.TrimSpace(line[len(marker):]) == "" {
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
		if m := setextRe.FindStringSubmatch(line); m != nil && para != 0 {
			level := 2
			if m[1][0] == '=' {
				level = 1
			}
			parts := make([]string, 0, i-para+1)
			for _, part := range lines[para-1 : i] {
				parts = append(parts, strings.TrimSpace(part))
			}
			headings = append(headings, Heading{
				Line:  para,
				Level: level,
				Text:  strings.Join(parts, " "),
			})
			para = 0
			continue
		}
		if m := atxRe.FindStringSubmatch(line); m != nil {
			rest := m[2]
			if rest == "" || rest[0] == ' ' || rest[0] == '\t' {
				if text := headingText(rest); text != "" {
					headings = append(headings, Heading{
						Line:  i + 1,
						Level: len(m[1]),
						Text:  text,
					})
				}
				para = 0
				continue
			}
		}
		if strings.TrimSpace(line) == "" {
			para = 0
			continue
		}
		if para == 0 && indentedRe.MatchString(line) {
			continue // an indented code block
		}
		if para == 0 {
			para = i + 1
		}
	}
	return headings
}

// headingText strips the closing hash sequence from an ATX heading.
func headingText(rest string) string {
	text := strings.TrimSpace(rest)
	text = closingHashRe.ReplaceAllString(text, "")
	return strings.TrimSpace(text)
}

// withDepths maps every heading's level to a dense 1-based indent depth.
func withDepths(headings []Heading) []Heading {
	levels := make(map[int]struct{}, len(headings))
	for _, heading := range headings {
		levels[heading.Level] = struct{}{}
	}
	sorted := make([]int, 0, len(levels))
	for level := range levels {
		sorted = append(sorted, level)
	}
	sort.Ints(sorted)
	depthOf := make(map[int]int, len(sorted))
	for i, level := range sorted {
		depthOf[level] = i + 1
	}
	for i := range headings {
		headings[i].Depth = depthOf[headings[i].Level]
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
