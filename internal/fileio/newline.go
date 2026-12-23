package fileio

import "strings"

// Newline is a newline style.
type Newline string

const (
	// NewlineCRLF is the carriage return and line feed pair that Windows
	// writes.
	NewlineCRLF Newline = "CRLF"
	// NewlineLF is the line feed that Unix writes.
	NewlineLF Newline = "LF"
	// NewlineCR is the lone carriage return that classic Mac OS wrote.
	NewlineCR Newline = "CR"
)

// DetectNewline returns the style of the first line break in content, and
// NewlineLF when it has none.
func DetectNewline(content string) Newline {
	i := strings.IndexAny(content, "\r\n")
	if i < 0 || content[i] == '\n' {
		return NewlineLF
	}
	if i+1 < len(content) && content[i+1] == '\n' {
		return NewlineCRLF
	}
	return NewlineCR
}

// NormalizeNewline converts every line break in content to the style to,
// which defaults to NewlineLF when it is not a known style. Content that
// already uses only the target style comes back without a copy.
func NormalizeNewline(content string, to Newline) string {
	switch to {
	case NewlineCRLF, NewlineCR:
	default:
		to = NewlineLF
	}
	if alreadyNormalized(content, to) {
		return content
	}
	var b strings.Builder
	b.Grow(len(content))
	start := 0
	for i := 0; i < len(content); i++ {
		switch content[i] {
		case '\r':
			b.WriteString(content[start:i])
			// A carriage return before a line feed is one break.
			if i+1 < len(content) && content[i+1] == '\n' {
				i++
			}
			b.WriteString(newlineOf(to))
			start = i + 1
		case '\n':
			b.WriteString(content[start:i])
			b.WriteString(newlineOf(to))
			start = i + 1
		}
	}
	b.WriteString(content[start:])
	return b.String()
}

// alreadyNormalized reports whether content holds only the line breaks of
// to, so NormalizeNewline can return it as is.
func alreadyNormalized(content string, to Newline) bool {
	switch to {
	case NewlineLF:
		return !strings.ContainsRune(content, '\r')
	case NewlineCR:
		return !strings.ContainsRune(content, '\n')
	default: // NewlineCRLF
		for i := 0; i < len(content); i++ {
			switch content[i] {
			case '\r':
				if i+1 >= len(content) || content[i+1] != '\n' {
					return false
				}
				i++
			case '\n':
				return false
			}
		}
		return true
	}
}

// newlineOf returns the line break bytes of style.
func newlineOf(style Newline) string {
	switch style {
	case NewlineCRLF:
		return "\r\n"
	case NewlineCR:
		return "\r"
	default:
		return "\n"
	}
}
