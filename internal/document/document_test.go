package document

import (
	"reflect"
	"strings"
	"testing"
)

func TestParseHeadings(t *testing.T) {
	tests := []struct {
		name string
		doc  string
		want []Heading
	}{
		{
			name: "ATX levels and closing hashes",
			doc:  "# One\n## Two ##\n### Three ### extra\n",
			want: []Heading{
				{Line: 1, Level: 1, Text: "One"},
				{Line: 2, Level: 2, Text: "Two"},
				{Line: 3, Level: 3, Text: "Three ### extra"},
			},
		},
		{
			name: "ATX needs a space after the hashes",
			doc:  "#No heading\n# Yes\n####### Not a heading\n",
			want: []Heading{{Line: 2, Level: 1, Text: "Yes"}},
		},
		{
			name: "up to three leading spaces",
			doc:  "   ## Indented\n    ## Code\n",
			want: []Heading{{Line: 1, Level: 2, Text: "Indented"}},
		},
		{
			name: "setext headings join their paragraph",
			doc:  "Title\n=====\n\nSub\n---\n",
			want: []Heading{
				{Line: 1, Level: 1, Text: "Title"},
				{Line: 4, Level: 2, Text: "Sub"},
			},
		},
		{
			name: "setext needs a paragraph",
			doc:  "---\n\n===\n",
			want: []Heading{},
		},
		{
			name: "fenced code hides headings",
			doc:  "```md\n# Not a heading\n```\n# Heading\n",
			want: []Heading{{Line: 4, Level: 1, Text: "Heading"}},
		},
		{
			name: "a longer fence closes the block",
			doc:  "~~~\n# Hidden\n~~~~\n# Shown\n",
			want: []Heading{{Line: 4, Level: 1, Text: "Shown"}},
		},
		{
			name: "an unterminated fence hides the rest",
			doc:  "```\n# Hidden\n",
			want: []Heading{},
		},
		{
			name: "an indented closing fence closes the block",
			doc:  "```\n# Hidden\n   ```\n# Shown\n",
			want: []Heading{{Line: 4, Level: 1, Text: "Shown"}},
		},
		{
			name: "closing hashes need a preceding blank",
			doc:  "# One###\n# Two ###\n# Three ###\t\n",
			want: []Heading{
				{Line: 1, Level: 1, Text: "One###"},
				{Line: 2, Level: 1, Text: "Two"},
				{Line: 3, Level: 1, Text: "Three"},
			},
		},
		{
			name: "lazy continuation joins the setext paragraph",
			doc:  "Title\n    continued\n===\n",
			want: []Heading{{Line: 1, Level: 1, Text: "Title continued"}},
		},
		{
			name: "CRLF and CR lines",
			doc:  "# One\r\nText\r\n## Two\r",
			want: []Heading{
				{Line: 1, Level: 1, Text: "One"},
				{Line: 3, Level: 2, Text: "Two"},
			},
		},
		{
			name: "empty document",
			doc:  "",
			want: []Heading{},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := parseHeadings(tt.doc)
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("parseHeadings(%q) = %+v, want %+v", tt.doc, got, tt.want)
			}
		})
	}
}

func BenchmarkParseHeadingsLarge(b *testing.B) {
	var sb strings.Builder
	for i := 0; i < 2000; i++ {
		sb.WriteString("## Heading\n\nParagraph line one\nline two\n\n```go\ncode\n```\n\n---\n\n")
	}
	doc := sb.String()
	b.ReportAllocs()
	b.SetBytes(int64(len(doc)))
	for b.Loop() {
		parseHeadings(doc)
	}
}

func TestHeadingDepths(t *testing.T) {
	got := withDepths(parseHeadings("## Two\n# One\n### Three\n## Two again\n"))
	want := []int{2, 1, 3, 2}
	if len(got) != len(want) {
		t.Fatalf("got %d headings, want %d", len(got), len(want))
	}
	for i := range got {
		if got[i].Depth != want[i] {
			t.Errorf("heading %d depth = %d, want %d", i, got[i].Depth, want[i])
		}
	}
}

func TestAnalyzeCounts(t *testing.T) {
	tests := []struct {
		name      string
		text      string
		wantChars int
		wantWords int
	}{
		{"empty", "", 0, 0},
		{"ASCII words", "hello world", 11, 2},
		{"punctuation separates words", "one,two-three", 13, 3},
		{"newlines are not characters", "a\nb\r\nc", 3, 3},
		{"CJK characters count per character", "你好 world", 8, 3},
		{"kana and hangul", "ひらがな 한글", 7, 6},
		{"mixed runs", "abc中def", 7, 3},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := (DocumentService{}).Analyze(tt.text)
			if got.Chars != tt.wantChars || got.Words != tt.wantWords {
				t.Errorf("Analyze(%q) = %d chars, %d words, want %d, %d",
					tt.text, got.Chars, got.Words, tt.wantChars, tt.wantWords)
			}
		})
	}
}
