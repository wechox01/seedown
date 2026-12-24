// Package fonts lists the font families installed on the system.
package fonts

import (
	"bufio"
	"bytes"
	"context"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"golang.org/x/image/font/sfnt"
)

// FontService lists the system font families offered by the settings dialog.
type FontService struct{}

// listCache holds the List result for the process lifetime. cached is
// separate so an empty result — a system without fonts — is cached too.
var listCache struct {
	sync.Mutex
	families []string
	cached   bool
}

// List returns the installed font family names, sorted and without
// duplicates. The list is cached for the process lifetime, so fonts
// installed while the app runs appear after a restart; callers receive a
// copy and cannot mutate the cache. On Linux it asks fontconfig first and
// scans the font directories when fontconfig is unavailable; elsewhere it
// scans the platform's font directories. Unreadable fonts and directories
// are skipped.
func (FontService) List() []string {
	listCache.Lock()
	defer listCache.Unlock()
	if !listCache.cached {
		listCache.families = discoverFamilies()
		listCache.cached = true
	}
	return append([]string(nil), listCache.families...)
}

// discoverFamilies gathers the sorted, unique family names from fontconfig
// or, when it is unavailable, from the font directories.
func discoverFamilies() []string {
	if runtime.GOOS == "linux" {
		if families := fontconfigFamilies(); families != nil {
			return families
		}
	}
	return uniqueSorted(scanFontDirs())
}

// fontconfigFamilies asks fc-list for the sorted family names, nil when
// fc-list is missing, fails or finds no fonts.
func fontconfigFamilies() []string {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "fc-list", "--format=%{family}\n").Output()
	if err != nil {
		return nil
	}
	var families []string
	scanner := bufio.NewScanner(bytes.NewReader(out))
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		families = append(families, splitFamilies(scanner.Text())...)
	}
	if scanner.Err() != nil {
		return nil
	}
	if cleaned := uniqueSorted(families); len(cleaned) > 0 {
		return cleaned
	}
	return nil
}

// splitFamilies splits one fc-list family line into its comma-separated
// family names, keeping escaped commas inside a name.
func splitFamilies(line string) []string {
	var families []string
	var current strings.Builder
	escaped := false
	for _, r := range line {
		switch {
		case escaped:
			current.WriteRune(r)
			escaped = false
		case r == '\\':
			escaped = true
		case r == ',':
			families = append(families, current.String())
			current.Reset()
		default:
			current.WriteRune(r)
		}
	}
	if escaped {
		current.WriteRune('\\')
	}
	families = append(families, current.String())
	return families
}

// scanFontDirs reads the family names of every supported font file in the
// system and user font directories.
func scanFontDirs() []string {
	var families []string
	for _, dir := range fontDirs() {
		_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if d.IsDir() {
				return nil
			}
			switch strings.ToLower(filepath.Ext(path)) {
			case ".ttf", ".otf", ".ttc", ".otc":
				families = append(families, familiesFromFontFile(path)...)
			}
			return nil
		})
	}
	return families
}

// fontDirs returns the directories the platform installs system and user
// fonts in.
func fontDirs() []string {
	home, _ := os.UserHomeDir()
	var dirs []string
	switch runtime.GOOS {
	case "linux":
		data := os.Getenv("XDG_DATA_HOME")
		if data == "" && home != "" {
			data = filepath.Join(home, ".local", "share")
		}
		if data != "" {
			dirs = append(dirs, filepath.Join(data, "fonts"))
		}
		if home != "" {
			dirs = append(dirs, filepath.Join(home, ".fonts"))
		}
		dirs = append(dirs, "/usr/local/share/fonts", "/usr/share/fonts")
	case "darwin":
		if home != "" {
			dirs = append(dirs, filepath.Join(home, "Library", "Fonts"))
		}
		dirs = append(dirs, "/Library/Fonts", "/System/Library/Fonts")
	case "windows":
		if windir := os.Getenv("WINDIR"); windir != "" {
			dirs = append(dirs, filepath.Join(windir, "Fonts"))
		}
		if local := os.Getenv("LOCALAPPDATA"); local != "" {
			dirs = append(dirs, filepath.Join(local, "Microsoft", "Windows", "Fonts"))
		}
	}
	return dirs
}

// familiesFromFontFile reads the family names of a TTF, OTF or font
// collection file. It prefers the typographic family and falls back to the
// legacy family name.
func familiesFromFontFile(path string) []string {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer func() { _ = f.Close() }()

	var fonts []*sfnt.Font
	switch strings.ToLower(filepath.Ext(path)) {
	case ".ttc", ".otc":
		collection, err := sfnt.ParseCollectionReaderAt(f)
		if err != nil {
			return nil
		}
		for i := 0; i < collection.NumFonts(); i++ {
			font, err := collection.Font(i)
			if err == nil {
				fonts = append(fonts, font)
			}
		}
	default:
		font, err := sfnt.ParseReaderAt(f)
		if err != nil {
			return nil
		}
		fonts = append(fonts, font)
	}

	var names []string
	var buf sfnt.Buffer
	for _, font := range fonts {
		for _, id := range []sfnt.NameID{sfnt.NameIDTypographicFamily, sfnt.NameIDFamily} {
			name, err := font.Name(&buf, id)
			if err != nil {
				continue
			}
			name = strings.TrimSpace(strings.ReplaceAll(name, "\x00", ""))
			if name != "" {
				names = append(names, name)
				break
			}
		}
	}
	return names
}

// uniqueSorted trims, deduplicates and case-insensitively sorts family names.
// The lowercase sort keys are computed once per name instead of once per
// comparison.
func uniqueSorted(names []string) []string {
	type family struct{ name, key string }
	families := make([]family, 0, len(names))
	seen := make(map[string]struct{}, len(names))
	for _, name := range names {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		key := strings.ToLower(name)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		families = append(families, family{name: name, key: key})
	}
	sort.Slice(families, func(i, j int) bool {
		if families[i].key != families[j].key {
			return families[i].key < families[j].key
		}
		return families[i].name < families[j].name
	})
	result := make([]string, len(families))
	for i, f := range families {
		result[i] = f.name
	}
	return result
}
