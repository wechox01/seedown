package links

import (
	"errors"
	"testing"
)

func TestValidate(t *testing.T) {
	tests := []struct {
		name string
		url  string
		ok   bool
	}{
		{name: "https", url: "https://example.com/a?b=c", ok: true},
		{name: "http", url: "http://example.com", ok: true},
		{name: "mailto", url: "mailto:user@example.com", ok: true},
		{name: "upper case scheme", url: "HTTPS://example.com", ok: true},
		{name: "surrounding whitespace", url: "  https://example.com  ", ok: true},
		{name: "empty", url: "", ok: false},
		{name: "relative", url: "/docs/readme.md", ok: false},
		{name: "javascript", url: "javascript:alert(1)", ok: false},
		{name: "file", url: "file:///etc/passwd", ok: false},
		{name: "missing scheme", url: "example.com", ok: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validate(tt.url)
			if tt.ok && err != nil {
				t.Fatalf("validate(%q) = %v, want nil", tt.url, err)
			}
			if !tt.ok && !errors.Is(err, ErrUnsupportedScheme) {
				t.Fatalf("validate(%q) = %v, want ErrUnsupportedScheme", tt.url, err)
			}
		})
	}
}
