//go:build e2e

// The end-to-end harness: an e2e build embeds the frontend and links the
// automation plugin, which `mygo-automation` drives over the socket given
// in MYGO_AUTOMATION. Ordinary builds leave this file out.

package main

import (
	"embed"
	"io/fs"
	"log"

	"github.com/egoist/mygo"
	_ "github.com/egoist/mygo/plugins/automation"
)

//go:embed all:dist
var dist embed.FS

func init() {
	web, err := fs.Sub(dist, "dist")
	if err != nil {
		log.Fatal(err)
	}
	mygo.SetFrontend(web)
}
