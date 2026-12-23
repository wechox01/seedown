package fonts

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"golang.org/x/image/font/gofont/goregular"
)

func TestSplitFamilies(t *testing.T) {
	got := splitFamilies("DejaVu Sans, DejaVu Sans Condensed, Foo\\, Bar")
	want := []string{"DejaVu Sans", " DejaVu Sans Condensed", " Foo, Bar"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("splitFamilies = %q, want %q", got, want)
	}
}

func TestUniqueSorted(t *testing.T) {
	got := uniqueSorted([]string{"noto sans", " DejaVu Sans ", "Noto Sans", "", "Alpha", "noto sans"})
	want := []string{"Alpha", "DejaVu Sans", "noto sans"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("uniqueSorted = %q, want %q", got, want)
	}
}

func TestFamiliesFromFontFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "Go-Regular.ttf")
	if err := os.WriteFile(path, goregular.TTF, 0o644); err != nil {
		t.Fatal(err)
	}

	got := familiesFromFontFile(path)
	if len(got) != 1 || got[0] != "Go" {
		t.Errorf("familiesFromFontFile = %q, want [Go]", got)
	}
}

func TestListIsSortedAndUnique(t *testing.T) {
	got := (FontService{}).List()
	seen := make(map[string]bool, len(got))
	for i, name := range got {
		if name == "" || name != strings.TrimSpace(name) {
			t.Errorf("List[%d] = %q, want a trimmed non-empty name", i, name)
		}
		key := strings.ToLower(name)
		if seen[key] {
			t.Errorf("List has duplicate %q", name)
		}
		seen[key] = true
		if i > 0 && strings.ToLower(got[i-1]) > key {
			t.Errorf("List is not sorted: %q before %q", got[i-1], name)
		}
	}
}

func TestFamiliesFromInvalidFontFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "broken.ttf")
	if err := os.WriteFile(path, []byte("not a font"), 0o644); err != nil {
		t.Fatal(err)
	}

	if got := familiesFromFontFile(path); len(got) != 0 {
		t.Errorf("familiesFromFontFile = %q, want none", got)
	}
}

func TestListReturnsCopy(t *testing.T) {
	first := (FontService{}).List()
	if len(first) == 0 {
		t.Skip("no fonts installed")
	}
	first[0] = "mutated by caller"
	second := (FontService{}).List()
	if second[0] == "mutated by caller" {
		t.Error("List returned the cached slice, so a caller could mutate the cache")
	}
}
