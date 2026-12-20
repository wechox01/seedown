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
// which defaults to NewlineLF when it is not a known style.
func NormalizeNewline(content string, to Newline) string {
	switch to {
	case NewlineCRLF, NewlineCR:
	default:
		to = NewlineLF
	}
	// Reduce every style to a bare line feed, then expand to the target.
	content = strings.ReplaceAll(content, "\r\n", "\n")
	content = strings.ReplaceAll(content, "\r", "\n")
	switch to {
	case NewlineCRLF:
		return strings.ReplaceAll(content, "\n", "\r\n")
	case NewlineCR:
		return strings.ReplaceAll(content, "\n", "\r")
	default:
		return content
	}
}
