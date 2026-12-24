// Package links opens web links in the system browser for the frontend.
package links

import (
	"errors"
	"net/url"
	"strings"

	"github.com/egoist/mygo"
)

// ErrUnsupportedScheme reports a link outside the schemes the app opens.
var ErrUnsupportedScheme = errors.New("unsupported link scheme")

// LinkService opens web links with the system browser.
type LinkService struct{}

// Open opens rawURL in the system browser. Only http, https and mailto links
// are accepted, so the frontend cannot ask the system to run other schemes.
func (LinkService) Open(rawURL string) error {
	rawURL = strings.TrimSpace(rawURL)
	if err := validate(rawURL); err != nil {
		return err
	}
	return mygo.Shell.OpenExternal(rawURL)
}

// validate checks that rawURL, trimmed of surrounding whitespace, is an
// absolute http, https or mailto URL.
func validate(rawURL string) error {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Scheme == "" {
		return ErrUnsupportedScheme
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https", "mailto":
		return nil
	default:
		return ErrUnsupportedScheme
	}
}
