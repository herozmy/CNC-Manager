package instance

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"cnc-manager/internal/config"
)

func TestOpenAndReopen(t *testing.T) {
	dataDir := t.TempDir()
	cfg, err := config.Load(func(key string) string {
		if key == "CNC_DATA_DIR" {
			return dataDir
		}
		return ""
	})
	if err != nil {
		t.Fatal(err)
	}

	for run := 0; run < 2; run++ {
		app, err := Open(t.Context(), cfg, "test", nil)
		if err != nil {
			t.Fatalf("open %d: %v", run, err)
		}
		response := httptest.NewRecorder()
		app.Handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/auth/status", nil))
		app.Close()
		if response.Code != http.StatusOK {
			t.Fatalf("open %d: status = %d, body = %s", run, response.Code, response.Body)
		}
	}

	for _, path := range []string{cfg.Layout.DBPath, cfg.Layout.NCDir, cfg.Layout.KeyPath} {
		if _, err := os.Stat(path); err != nil {
			t.Error(err)
		}
	}
}
