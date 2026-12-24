package images

import (
	"errors"
	"net/url"
	"strings"
)

// errUnresolvable reports a local image path that is empty, malformed or
// climbs above its filesystem root.
var errUnresolvable = errors.New("cannot resolve image path")

// dirOf returns the directory part of path, or "" when it has none.
func dirOf(path string) string {
	i := strings.LastIndexAny(path, `/\`)
	if i < 0 {
		return ""
	}
	if i == 0 {
		return path[:1]
	}
	return path[:i]
}

// resolveLocal resolves src against baseDir, the directory of the Markdown
// file, and returns the absolute path. It rejects paths that are empty,
// drive-relative or climb above the filesystem root.
func resolveLocal(baseDir, src string) (string, error) {
	path := strings.TrimSpace(src)
	if path == "" {
		return "", errUnresolvable
	}
	if strings.HasPrefix(strings.ToLower(path), "file:") {
		u, err := url.Parse(path)
		if err != nil {
			return "", errUnresolvable
		}
		switch {
		case u.Opaque != "":
			opaque := u.Opaque
			if decoded, err := url.PathUnescape(opaque); err == nil {
				opaque = decoded
			}
			if hasDrivePrefix(opaque) || strings.HasPrefix(opaque, "/") {
				// A drive path or root-anchored value keeps it; the
				// slash lets the drive form strip it below, as
				// file:C:/a.png names drive C.
				path = "/" + opaque
			} else {
				// file:pics/a.png is relative, like a bare path.
				path = opaque
			}
		case u.Host != "" && len(u.Host) == 2 &&
			isASCIIAlpha(u.Host[0]) && u.Host[1] == ':':
			// file://C:/a.png names a Windows drive.
			path = u.Host + u.Path
		case u.Host != "":
			// A host makes it a UNC path: file://server/share/a.png.
			path = "//" + u.Host + u.Path
		default:
			path = u.Path
		}
	} else {
		if i := strings.IndexAny(path, "?#"); i >= 0 {
			path = path[:i]
		}
		if decoded, err := url.PathUnescape(path); err == nil {
			path = decoded
		}
	}
	// Windows paths use backslashes as separators; normalize before the
	// drive-letter handling below, so file:C:\pics\a.png resolves.
	path = strings.ReplaceAll(path, `\`, "/")
	// Browser file URLs put a slash before Windows drive letters.
	if len(path) >= 4 && path[0] == '/' &&
		isASCIIAlpha(path[1]) && path[2] == ':' && path[3] == '/' {
		path = path[1:]
	}
	if path == "" {
		return "", errUnresolvable
	}

	root := ""
	windowsBase := hasDrivePrefix(baseDir) || strings.HasPrefix(baseDir, `\`)
	switch {
	case hasDriveRoot(path):
		// Windows absolute: the drive letter rides along as a segment.
	case windowsBase && hasDrivePrefix(path):
		return "", errUnresolvable // a Windows drive-relative path
	case strings.HasPrefix(path, "//"):
		root, path = "//", path[2:]
	case strings.HasPrefix(path, "/"):
		if drive := driveOf(baseDir); drive != "" {
			// On Windows a leading slash is relative to the document's drive.
			path = drive + path
		} else {
			root, path = "/", path[1:]
		}
	default:
		base := strings.TrimRight(strings.ReplaceAll(baseDir, `\`, "/"), "/")
		if base == "" {
			if baseDir == "" {
				return "", errUnresolvable
			}
			base = "/"
		}
		switch {
		case strings.HasPrefix(base, "//"):
			root, base = "//", base[2:]
		case strings.HasPrefix(base, "/"):
			root, base = "/", base[1:]
		}
		if base != "" {
			path = base + "/" + path
		}
	}

	parts := make([]string, 0, strings.Count(path, "/")+1)
	// A drive letter or a UNC share cannot be popped by "..".
	floor := 0
	if hasDrivePrefix(path) {
		floor = 1
	} else if root == "//" {
		floor = 2
	}
	for _, seg := range strings.Split(path, "/") {
		switch seg {
		case "", ".":
			continue
		case "..":
			if len(parts) <= floor {
				return "", errUnresolvable // climbs above the root
			}
			parts = parts[:len(parts)-1]
		default:
			parts = append(parts, seg)
		}
	}
	if len(parts) == 0 {
		return "", errUnresolvable
	}
	return root + strings.Join(parts, "/"), nil
}

// hasDrivePrefix reports whether path starts with a Windows drive letter and
// colon. hasDriveRoot additionally requires the slash after it.
func hasDrivePrefix(path string) bool {
	return len(path) >= 2 && isASCIIAlpha(path[0]) && path[1] == ':'
}

func hasDriveRoot(path string) bool {
	return len(path) >= 3 && isASCIIAlpha(path[0]) && path[1] == ':' && path[2] == '/'
}

// driveOf returns the drive letter and colon of a base path rooted in a
// drive, such as `C:\docs` or `C:/docs`, or "" otherwise.
func driveOf(path string) string {
	if len(path) >= 3 && isASCIIAlpha(path[0]) && path[1] == ':' &&
		(path[2] == '/' || path[2] == '\\') {
		return path[:2]
	}
	return ""
}

func isASCIIAlpha(b byte) bool {
	return (b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z')
}
