package markdown

import (
	"strings"
	"sync"
	"testing"
)

func render(t *testing.T, source string) string {
	t.Helper()
	out, err := Render([]byte(source), "notes/todo.md")
	if err != nil {
		t.Fatalf("Render(%q) error: %v", source, err)
	}
	return string(out)
}

func TestRenderConcurrent(t *testing.T) {
	// The shared goldmark instance is read-only: concurrent renders with
	// different documents must not interfere.
	docs := []struct {
		source, docPath, want string
	}{
		{"![](./pics/a.png)", "notes/todo.md", "doc=notes%2Ftodo.md"},
		{"![](./pics/a.png)", "diary/2026.md", "doc=diary%2F2026.md"},
		{"# T\n\n---\n", "", `<h1 data-src-line="1" data-line="1">`},
	}
	var wg sync.WaitGroup
	for i := 0; i < 64; i++ {
		tt := docs[i%len(docs)]
		wg.Add(1)
		go func() {
			defer wg.Done()
			out, err := Render([]byte(tt.source), tt.docPath)
			if err != nil {
				t.Errorf("Render(%q) error: %v", tt.source, err)
				return
			}
			if !strings.Contains(string(out), tt.want) {
				t.Errorf("Render(%q) as %q misses %q:\n%s", tt.source, tt.docPath, tt.want, out)
			}
		}()
	}
	wg.Wait()
}

func TestRenderSourceLineAnchors(t *testing.T) {
	tests := []struct {
		name string
		doc  string
		want []string
	}{
		{
			name: "top level blocks carry their first line",
			doc:  "# Title\n\nPara.\n\n## Sub\n",
			want: []string{
				`<h1 data-src-line="1" data-line="1">Title</h1>`,
				`<p data-src-line="3">Para.</p>`,
				`<h2 data-src-line="5" data-line="5">Sub</h2>`,
			},
		},
		{
			name: "list items carry their own line",
			doc:  "- one\n- two\n\nafter\n",
			want: []string{
				`<ul data-src-line="1">`,
				`<li data-src-line="1">one</li>`,
				`<li data-src-line="2">two</li>`,
				`<p data-src-line="4">after</p>`,
			},
		},
		{
			name: "fenced code anchors on the opening fence",
			doc:  "intro\n\n```go\ncode\n```\n\noutro\n",
			want: []string{
				`<p data-src-line="1">intro</p>`,
				`<pre class="chroma" data-src-line="3">`,
				`<p data-src-line="7">outro</p>`,
			},
		},
		{
			name: "thematic break anchors on its line",
			doc:  "above\n\n---\n\nbelow\n",
			want: []string{
				`<hr data-src-line="3">`,
				`<p data-src-line="5">below</p>`,
			},
		},
		{
			name: "blockquote and table inherit their first line",
			doc:  "> quoted\n\n| a |\n|---|\n| 1 |\n",
			want: []string{
				`<blockquote data-src-line="1">`,
				`<table data-src-line="3">`,
			},
		},
		{
			name: "math block anchors on its opening delimiter",
			doc:  "$$\nx\n$$\n\nafter\n",
			want: []string{
				`<div class="math-block" data-src-line="1">`,
				`<p data-src-line="5">after</p>`,
			},
		},
		{
			name: "math block with delimiters sharing formula lines anchors on both",
			doc:  "intro\n\n$$a+\nb$$\n\nafter\n",
			want: []string{
				`<div class="math-block" data-src-line="3">a+` + "\n" + `b</div>`,
				`<p data-src-line="6">after</p>`,
			},
		},
		{
			name: "math block with only closing delimiter sharing a line",
			doc:  "$$\na+\nb$$\n\nafter\n",
			want: []string{
				`<div class="math-block" data-src-line="1">a+` + "\n" + `b</div>`,
				`<p data-src-line="5">after</p>`,
			},
		},
		{
			name: "math block with only opening delimiter sharing a line",
			doc:  "$$a+\nb\n$$\n\nafter\n",
			want: []string{
				`<div class="math-block" data-src-line="1">a+` + "\n" + `b` + "\n" + `</div>`,
				`<p data-src-line="5">after</p>`,
			},
		},
		{
			name: "escaped closing delimiters stay in a math block's source",
			doc:  "$$a\\$$\nb\n$$\n\nafter\n",
			want: []string{
				`<div class="math-block" data-src-line="1">a\$$` + "\n" + `b` + "\n" + `</div>`,
				`<p data-src-line="5">after</p>`,
			},
		},
		{
			name: "an escaped closing delimiter does not end a one-line block",
			doc:  "$$ a\\$$\nlater\n$$\n\nafter\n",
			want: []string{
				`<div class="math-block" data-src-line="1"> a\$$` + "\n" + `later` + "\n" + `</div>`,
				`<p data-src-line="5">after</p>`,
			},
		},
		{
			name: "setext heading anchors on its text line",
			doc:  "Title\n=====\n",
			want: []string{`<h1 data-src-line="1" data-line="1">Title</h1>`},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			for _, fragment := range tt.want {
				if !strings.Contains(got, fragment) {
					t.Errorf("Render output misses %q:\n%s", fragment, got)
				}
			}
		})
	}
}

func TestRenderImages(t *testing.T) {
	const seedown = "seedown-img://localhost/?doc=notes%2Ftodo.md&amp;src="
	tests := []struct {
		name string
		src  string
		want string
	}{
		{
			name: "relative source is rewritten",
			src:  "./pics/a.png",
			want: `<img src="` + seedown + `.%2Fpics%2Fa.png"`,
		},
		{
			name: "absolute source is rewritten",
			src:  "/abs/a.png",
			want: `<img src="` + seedown + `%2Fabs%2Fa.png"`,
		},
		{
			name: "file scheme is rewritten",
			src:  "file:///abs/a.png",
			want: `<img src="` + seedown + `file%3A%2F%2F%2Fabs%2Fa.png"`,
		},
		{
			name: "windows drive is a local path",
			src:  `C:\pics\a.png`,
			want: `<img src="` + seedown + `C%3A%5Cpics%5Ca.png"`,
		},
		{
			name: "remote source passes through",
			src:  "https://example.com/a.png",
			want: `<img src="https://example.com/a.png"`,
		},
		{
			name: "data image passes through",
			src:  "data:image/png;base64,AAAA",
			want: `<img src="data:image/png;base64,AAAA"`,
		},
		{
			name: "query source passes through",
			src:  "?size=big",
			want: `<img src="?size=big"`,
		},
		{
			name: "fragment source passes through",
			src:  "#anchor",
			want: `<img src="#anchor"`,
		},
		{
			name: "protocol-relative source passes through",
			src:  "//cdn.example.com/a.png",
			want: `<img src="//cdn.example.com/a.png"`,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, "![]("+tt.src+")")
			if !strings.Contains(got, tt.want) {
				t.Errorf("image %q rendered as\n%s\nwant fragment %q", tt.src, got, tt.want)
			}
		})
	}
}

func TestImageURL(t *testing.T) {
	if got := ImageURL("https://example.com/a.png", "notes/todo.md"); got != "https://example.com/a.png" {
		t.Errorf("remote image URL = %q, want it unchanged", got)
	}
	if got := ImageURL("", "notes/todo.md"); got != "" {
		t.Errorf("empty image URL = %q, want empty", got)
	}
	local := ImageURL("./pics/a.png", "notes/todo.md")
	if !strings.Contains(local, "doc=notes%2Ftodo.md") || !strings.Contains(local, "src=.%2Fpics%2Fa.png") {
		t.Errorf("local image URL = %q, want document and source query parameters", local)
	}
}

func TestRenderMath(t *testing.T) {
	tests := []struct {
		name string
		doc  string
		want string
	}{
		{
			name: "block math is isolated and escaped",
			doc:  "$$\n<b>&x</b>\n$$\n",
			want: "<div class=\"math-block\" data-src-line=\"1\">&lt;b&gt;&amp;x&lt;/b&gt;\n</div>",
		},
		{
			name: "inline math keeps its raw source",
			doc:  "e: $e^{i\\pi}+1=0$ end\n",
			want: `<span class="math-inline">e^{i\pi}+1=0</span>`,
		},
		{
			name: "inline math keeps an escaped dollar in its source",
			doc:  `price: $a \$5 + b$ end` + "\n",
			want: `<span class="math-inline">a \$5 + b</span>`,
		},
		{
			name: "an escaped backslash does not escape the closing dollar",
			doc:  `set: $a \\$ b$ end` + "\n",
			want: `<span class="math-inline">a \\</span>`,
		},
		{
			name: "single line block",
			doc:  "$$ a+b $$\n",
			want: `<div class="math-block" data-src-line="1"> a+b </div>`,
		},
		{
			name: "multi-line block with content on delimiter lines",
			doc:  "$$a+\nb$$\n",
			want: "<div class=\"math-block\" data-src-line=\"1\">a+\nb</div>",
		},
		{
			name: "multi-line block with closing delimiter alone",
			doc:  "$$a+\nb\n$$   \n",
			want: "<div class=\"math-block\" data-src-line=\"1\">a+\nb\n</div>",
		},
		{
			name: "multi-line block with opening delimiter alone",
			doc:  "$$\na+\nb$$  \n",
			want: "<div class=\"math-block\" data-src-line=\"1\">a+\nb</div>",
		},
		{
			name: "multi-line block escapes content before closing delimiter",
			doc:  "$$a+\n<b>&&x</b>$$\n",
			want: "<div class=\"math-block\" data-src-line=\"1\">a+\n&lt;b&gt;&amp;&amp;x&lt;/b&gt;</div>",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			if !strings.Contains(got, tt.want) {
				t.Errorf("Render(%q) =\n%s\nwant fragment %q", tt.doc, got, tt.want)
			}
		})
	}
}

func TestRenderMathIsolation(t *testing.T) {
	tests := []struct {
		name   string
		doc    string
		absent string
	}{
		{
			name:   "no markdown inside block math",
			doc:    "$$\n**bold** and [link](https://x.com)\n$$\n",
			absent: "<strong>",
		},
		{
			name:   "no markdown inside block math with shared delimiter lines",
			doc:    "$$**bold**\n[link](https://x.com)$$\n",
			absent: "<strong>",
		},
		{
			name:   "shared delimiter lines leave no raw markers",
			doc:    "$$a+\nb$$\n",
			absent: "$$",
		},
		{
			name:   "prices stay text",
			doc:    "costs $5 and $10 each\n",
			absent: "math-inline",
		},
		{
			name:   "an escaped dollar opens no math",
			doc:    `costs \$5 and \$10 each` + "\n",
			absent: "math-inline",
		},
		{
			name:   "an escaped closing dollar closes no math",
			doc:    `value $a\$ stays text` + "\n",
			absent: "math-inline",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			if strings.Contains(got, tt.absent) {
				t.Errorf("Render(%q) contains %q:\n%s", tt.doc, tt.absent, got)
			}
		})
	}
}

func TestRenderTaskList(t *testing.T) {
	tests := []struct {
		name string
		doc  string
		want []string
	}{
		{
			name: "unchecked item",
			doc:  "- [ ] todo\n",
			want: []string{
				`<li data-src-line="1" class="task-list-item">`,
				`<input class="task-list-item-checkbox" disabled="" type="checkbox">`,
			},
		},
		{
			name: "checked item",
			doc:  "- [x] done\n",
			want: []string{
				`<input class="task-list-item-checkbox" checked="" disabled="" type="checkbox">`,
			},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			for _, fragment := range tt.want {
				if !strings.Contains(got, fragment) {
					t.Errorf("Render(%q) misses %q:\n%s", tt.doc, fragment, got)
				}
			}
		})
	}
}

func TestRenderFootnotes(t *testing.T) {
	got := render(t, "text[^1]\n\n[^1]: the note\n")
	for _, fragment := range []string{
		`<div class="footnotes" role="doc-endnotes">`,
		`<hr class="footnotes-sep">`,
		`class="footnote-ref"`,
		`class="footnote-backref"`,
	} {
		if !strings.Contains(got, fragment) {
			t.Errorf("footnote output misses %q:\n%s", fragment, got)
		}
	}
}

func TestRenderCodeBlocks(t *testing.T) {
	tests := []struct {
		name string
		doc  string
		want []string
	}{
		{
			name: "known language is highlighted with chroma classes",
			doc:  "```go\npackage main\n```\n",
			want: []string{
				`<pre class="chroma" data-src-line="1">`,
				`<code class="language-go">`,
				`<span class="kn">package</span>`,
			},
		},
		{
			name: "unknown language stays escaped",
			doc:  "```notalang\n<b>\n```\n",
			want: []string{
				`<pre data-src-line="1"><code class="language-notalang">&lt;b&gt;`,
			},
		},
		{
			name: "indented code has no language",
			doc:  "para:\n\n\tindented\n",
			want: []string{`<pre data-src-line="3"><code>indented`},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			for _, fragment := range tt.want {
				if !strings.Contains(got, fragment) {
					t.Errorf("Render(%q) misses %q:\n%s", tt.doc, fragment, got)
				}
			}
		})
	}
}

func TestRenderNeutralizesDangerousURLs(t *testing.T) {
	tests := []struct {
		name string
		doc  string
	}{
		{"javascript link", "[click](javascript:alert(1))"},
		{"data link", "[click](data:text/html;base64,AAAA)"},
		{"vbscript link", "[click](vbscript:x)"},
		{"data image", "![x](data:text/html;base64,AAAA)"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			if strings.Contains(strings.ToLower(got), "javascript:") ||
				strings.Contains(strings.ToLower(got), "vbscript:") ||
				strings.Contains(got, "data:text/html") {
				t.Errorf("Render(%q) leaks the dangerous URL:\n%s", tt.doc, got)
			}
		})
	}
}

func TestRenderOmitsRawHTML(t *testing.T) {
	got := render(t, "before\n\n<div onclick=\"x()\">raw</div>\n\nafter\n")
	if strings.Contains(got, "<div") || strings.Contains(got, "onclick") {
		t.Errorf("raw HTML leaked:\n%s", got)
	}
	if !strings.Contains(got, "raw HTML omitted") {
		t.Errorf("raw HTML omission is not indicated:\n%s", got)
	}
}

func TestRenderManyThematicBreaks(t *testing.T) {
	// Each break must anchor on its own line even when the document has
	// hundreds of them: the line index is built once per render.
	var sb strings.Builder
	const breaks = 200
	for i := 0; i < breaks; i++ {
		sb.WriteString("---\n\n")
	}
	got := render(t, sb.String())
	if n := strings.Count(got, `<hr data-src-line="`); n != breaks {
		t.Errorf("got %d anchored thematic breaks, want %d", n, breaks)
	}
	for _, want := range []string{`<hr data-src-line="1">`, `<hr data-src-line="399">`} {
		if !strings.Contains(got, want) {
			t.Errorf("Render output misses %q", want)
		}
	}
}

func BenchmarkRenderThematicBreaks(b *testing.B) {
	source := []byte(strings.Repeat("---\n\n", 1000))
	b.ReportAllocs()
	for b.Loop() {
		if _, err := Render(source, "notes/todo.md"); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkRenderLargeDocument(b *testing.B) {
	var sb strings.Builder
	for i := 0; i < 500; i++ {
		sb.WriteString("# Heading\n\nParagraph with [a link](https://example.com) and ![](./pics/a.png).\n\n```go\nx := 1\n```\n\n- item one\n- item two\n\n$$\nx + y\n$$\n\n---\n\n")
	}
	source := []byte(sb.String())
	b.ReportAllocs()
	b.SetBytes(int64(len(source)))
	for b.Loop() {
		if _, err := Render(source, "notes/todo.md"); err != nil {
			b.Fatal(err)
		}
	}
}

func TestRenderGFM(t *testing.T) {
	tests := []struct {
		name string
		doc  string
		want string
	}{
		{"strikethrough", "~gone~", "<del>gone</del>"},
		{"autolink", "see https://example.com now", `<a href="https://example.com"`},
		{"table", "| a | b |\n|---|---|\n| 1 | 2 |\n", "<tbody>"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := render(t, tt.doc)
			if !strings.Contains(got, tt.want) {
				t.Errorf("Render(%q) misses %q:\n%s", tt.doc, tt.want, got)
			}
		})
	}
}
