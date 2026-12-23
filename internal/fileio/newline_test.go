package fileio

import (
	"strings"
	"testing"
)

func TestDetectNewline(t *testing.T) {
	tests := []struct {
		name    string
		content string
		want    Newline
	}{
		{"empty", "", NewlineLF},
		{"no break", "one line", NewlineLF},
		{"lf", "a\nb", NewlineLF},
		{"crlf", "a\r\nb", NewlineCRLF},
		{"cr", "a\rb", NewlineCR},
		{"first break wins", "a\r\nb\nc", NewlineCRLF},
		{"first break wins cr", "a\rbb\n", NewlineCR},
		{"leading lf", "\na\r\n", NewlineLF},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := DetectNewline(tt.content); got != tt.want {
				t.Errorf("DetectNewline(%q) = %q, want %q", tt.content, got, tt.want)
			}
		})
	}
}

func TestNormalizeNewline(t *testing.T) {
	tests := []struct {
		name    string
		content string
		to      Newline
		want    string
	}{
		{"lf to lf", "a\nb\nc\n", NewlineLF, "a\nb\nc\n"},
		{"crlf to lf", "a\r\nb\r\n", NewlineLF, "a\nb\n"},
		{"cr to lf", "a\rb\r", NewlineLF, "a\nb\n"},
		{"mixed to lf", "a\r\nb\rc\nd", NewlineLF, "a\nb\nc\nd"},
		{"lf to crlf", "a\nb\n", NewlineCRLF, "a\r\nb\r\n"},
		{"cr to crlf", "a\rb\r", NewlineCRLF, "a\r\nb\r\n"},
		{"crlf to crlf", "a\r\nb\r\n", NewlineCRLF, "a\r\nb\r\n"},
		{"lf to cr", "a\nb", NewlineCR, "a\rb"},
		{"empty", "", NewlineCRLF, ""},
		{"unknown style defaults to lf", "a\r\nb", Newline("unix"), "a\nb"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := NormalizeNewline(tt.content, tt.to); got != tt.want {
				t.Errorf("NormalizeNewline(%q, %q) = %q, want %q", tt.content, tt.to, got, tt.want)
			}
		})
	}
}

func BenchmarkNormalizeNewline(b *testing.B) {
	content := strings.Repeat("line of Markdown text\n", 10_000)
	b.Run("fast path lf to lf", func(b *testing.B) {
		for i := 0; i < b.N; i++ {
			NormalizeNewline(content, NewlineLF)
		}
	})
	b.Run("convert lf to crlf", func(b *testing.B) {
		for i := 0; i < b.N; i++ {
			NormalizeNewline(content, NewlineCRLF)
		}
	})
}
