//go:build ios && cgo

// The iOS app owns the process. The server stays available while that process
// lives, so switching connections does not interrupt ongoing local writes.
package main

import "C"

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"path/filepath"
	"sync"
	"time"

	"cnc-manager/internal/config"
	"cnc-manager/internal/instance"
)

var version = "dev"

var local struct {
	sync.Mutex
	port int
}

// CNCStartLocal starts the local instance once and returns its port. On error
// it returns zero and gives the caller an error string to release with free.
//
//export CNCStartLocal
func CNCStartLocal(dataDir *C.char, errorMessage **C.char) C.int {
	local.Lock()
	defer local.Unlock()

	*errorMessage = nil
	if local.port != 0 {
		return C.int(local.port)
	}

	port, err := startLocal(C.GoString(dataDir))
	if err != nil {
		*errorMessage = C.CString(err.Error())
		return 0
	}
	local.port = port
	return C.int(port)
}

func startLocal(dataDir string) (int, error) {
	if !filepath.IsAbs(dataDir) {
		return 0, errors.New("iOS 数据目录必须是绝对路径")
	}
	cfg, err := config.Load(func(name string) string {
		if name == "CNC_DATA_DIR" {
			return dataDir
		}
		return ""
	})
	if err != nil {
		return 0, err
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	app, err := instance.Open(ctx, cfg, version, slog.Default())
	if err != nil {
		cancel()
		listener.Close()
		return 0, err
	}

	host := listener.Addr().String()
	srv := &http.Server{
		ReadHeaderTimeout: 10 * time.Second,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Host != host {
				http.Error(w, "Unexpected host", http.StatusForbidden)
				return
			}
			app.Handler.ServeHTTP(w, r)
		}),
	}
	workerDone := make(chan struct{})
	go func() {
		defer close(workerDone)
		app.Handler.RunBackupSchedule(ctx)
	}()
	go func() {
		if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("iOS local server stopped", "error", err)
		}
		cancel()
		<-workerDone
		shutdownCtx, stop := context.WithTimeout(context.Background(), 10*time.Second)
		defer stop()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			srv.Close()
		}
		app.Close()
		local.Lock()
		local.port = 0
		local.Unlock()
	}()
	return listener.Addr().(*net.TCPAddr).Port, nil
}

func main() {}
