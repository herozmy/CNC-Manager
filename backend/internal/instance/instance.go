// Package instance opens the data and HTTP handler shared by the standalone
// server and the embedded iOS server.
package instance

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"

	"cnc-manager/internal/config"
	"cnc-manager/internal/datalock"
	"cnc-manager/internal/httpapi"
	"cnc-manager/internal/ncstore"
	"cnc-manager/internal/repo"
	"cnc-manager/internal/store"
	"cnc-manager/internal/web"
)

type Instance struct {
	Handler *httpapi.Server
	Repo    *repo.Repo
	close   func()
}

func Open(ctx context.Context, cfg config.Config, version string, log *slog.Logger) (*Instance, error) {
	if err := os.MkdirAll(cfg.DataDir, 0755); err != nil {
		return nil, err
	}
	lock, err := datalock.Acquire(filepath.Join(cfg.DataDir, ".cnc-manager.lock"))
	if err != nil {
		return nil, err
	}
	db, err := store.Open(cfg.Layout.DBPath)
	if err != nil {
		lock.Close()
		return nil, err
	}
	closeData := func() {
		db.Close()
		lock.Close()
	}
	if err := store.Migrate(ctx, db); err != nil {
		closeData()
		return nil, err
	}
	key, err := ncstore.LoadOrCreateKey(cfg.Layout.KeyPath)
	if err != nil {
		closeData()
		return nil, err
	}
	files, err := ncstore.New(cfg.Layout.NCDir, cfg.MaxUploadBytes, key)
	if err != nil {
		closeData()
		return nil, err
	}
	repository := repo.New(db)
	handler := httpapi.New(httpapi.Options{
		DataDir: cfg.DataDir, Version: version, Repo: repository, Files: files,
		Log: log, SessionLifetime: cfg.SessionLifetime, Static: web.Handler(),
	})
	return &Instance{Handler: handler, Repo: repository, close: closeData}, nil
}

func (i *Instance) Close() {
	i.close()
}
