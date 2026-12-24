package main

import (
	"context"
	_ "embed"
	"errors"
	"log"
	"sync/atomic"
	"time"

	"github.com/egoist/mygo"

	"seedown/internal/appstate"
	"seedown/internal/document"
	"seedown/internal/fileio"
	"seedown/internal/fonts"
	"seedown/internal/images"
	"seedown/internal/links"
	"seedown/internal/settings"
)

//go:embed resources/icon.png
var appIcon []byte

// mainWindow is the app's single window, focused when another launch hands
// its command line over. The pointer keeps the write in WhenReady and the
// reads in the callbacks off each other.
var mainWindow atomic.Pointer[mygo.Window]

// quitConfirmPending tells whether the close handler is waiting on the
// page's quit confirm, so a second close does not spawn another one.
var quitConfirmPending atomic.Bool

func main() {
	// A second launch hands its command line to the running instance, so
	// files opened from the file manager reach the existing window.
	if !mygo.App.RequestSingleInstanceLock() {
		return
	}

	// Bind the backend services: `mygo generate` turns their methods into
	// typed TypeScript functions in src/mygo.ts.
	preferences, err := settings.New()
	if err != nil {
		log.Fatal(err)
	}
	state := &appstate.AppStateService{}
	mygo.Bind(document.DocumentService{})
	mygo.Bind(fileio.FileService{})
	mygo.Bind(fonts.FontService{})
	mygo.Bind(links.LinkService{})
	mygo.Bind(preferences)
	mygo.Bind(state)

	// Command-line launches open these types too; mygo.config.ts declares
	// them as file associations so the file manager offers Seedown.
	mygo.App.SetOpenFileExtensions("md", "markdown", "txt")
	mygo.App.OnOpenFile(fileio.AddPending)
	mygo.App.OnSecondInstance(func(args []string, workingDir string) {
		if win := mainWindow.Load(); win != nil {
			win.Restore()
			win.Focus()
		}
	})

	mygo.App.WhenReady(func() {
		// The preview loads local images from this scheme.
		if err := images.Register(); err != nil {
			log.Printf("register the %s protocol: %v", images.Scheme, err)
		}
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:           "Seedown",
			Width:           960,
			Height:          640,
			MinWidth:        480,
			MinHeight:       360,
			BackgroundColor: "light-dark(#f6f7f9, #0f1115)", // the page's --bg in src/style.css
			// Opens where the user left it last time.
			StateKey: "main",
			// The frontend: devUrl during `mygo dev`, frontendDist
			// embedded by `mygo build` otherwise (see mygo.config.ts).
			URL: "/",
		})
		mainWindow.Store(win)
		if err := win.SetIcon(appIcon); err != nil {
			log.Printf("set window icon: %v", err)
		}
		win.OnClose(func(e *mygo.CloseEvent) {
			if !state.Unsaved() {
				return
			}
			// The page knows the open tabs: let it ask the user what to
			// do with the unsaved ones before the window goes away.
			e.PreventDefault()
			if !quitConfirmPending.CompareAndSwap(false, true) {
				return // a confirm is already waiting on the page
			}
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			go func() {
				defer cancel()
				// The confirm resolves whatever the user picks, so the
				// flag resets for the next close either way; the close
				// itself comes back through OnClose.
				defer quitConfirmPending.Store(false)
				taken, err := win.Page().EvalContext(ctx, "window.__seedownQuitConfirm?.()")
				if errors.Is(err, context.DeadlineExceeded) {
					// The page may still be showing the confirm: leave
					// the window alone rather than discard unsaved work
					// under the dialog; a later close asks again and may
					// stack a second dialog over the first.
					return
				}
				if err != nil {
					log.Printf("ask the page about unsaved tabs: %v", err)
				}
				if err != nil || taken != true {
					// The page cannot answer: destroy skips OnClose,
					// whose confirm would never complete.
					win.Destroy()
				}
			}()
		})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
