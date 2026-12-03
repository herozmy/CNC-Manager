//go:build cgo

package backup

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"image"
	"image/jpeg"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jmoiron/sqlx"
	_ "github.com/mattn/go-sqlite3"

	"cnc-manager/internal/store"
)

// Exercise the pure-Go SQLite used by Linux and the native SQLite used by iOS.
func TestPortableBackupAcrossSQLiteDrivers(t *testing.T) {
	ctx := context.Background()
	nativeOpen := func(path string) (*sqlx.DB, error) {
		u := url.URL{Path: path}
		db, err := sqlx.Connect("sqlite3", "file:"+u.EscapedPath()+"?_foreign_keys=on&_journal_mode=WAL&_busy_timeout=5000")
		if err == nil {
			db.SetMaxOpenConns(1)
		}
		return db, err
	}
	for _, nativeSource := range []bool{false, true} {
		for _, schema := range []int{8, 9, 10, 11} {
			t.Run(fmt.Sprintf("nativeSource=%t/schema=%d", nativeSource, schema), func(t *testing.T) {
				sourceOpen, destOpen := store.Open, nativeOpen
				if nativeSource {
					sourceOpen, destOpen = destOpen, sourceOpen
				}
				source, srcDB := fixtureWithOpen(t, "sourceadmin", sourceOpen)
				rel := seed(t, source, srcDB)
				const utf8NC = "\xef\xbb\xbfO1000\r\n(精铣程序)\r\nG01 X-1.250\r\nM30\r\n"
				blob, err := source.Files.Save(strings.NewReader(utf8NC))
				if err != nil {
					t.Fatal(err)
				}
				exec := func(query string, args ...any) {
					t.Helper()
					if _, err := srcDB.Exec(query, args...); err != nil {
						t.Fatal(query, err)
					}
				}
				exec(`INSERT INTO nc_blob VALUES (?,?,?,?,?)`, blob.SHA256, blob.SizeBytes, blob.Encoding, blob.RelPath, "now")
				exec(`INSERT INTO nc_version(id,program_id,version_no,sha256,file_name,created_at) VALUES(12,9,2,?,'精铣程序.NC','now')`, blob.SHA256)
				exec(`UPDATE nc_program SET current_version_id=12 WHERE id=9`)
				var photo bytes.Buffer
				if err := jpeg.Encode(&photo, image.NewRGBA(image.Rect(0, 0, 8, 8)), nil); err != nil {
					t.Fatal(err)
				}
				digest := fmt.Sprintf("%x", sha256.Sum256(photo.Bytes()))
				const marks = `[{"kind":"text","x":20,"y":80,"text":"固定端"}]`
				if schema >= 9 {
					exec(`INSERT INTO operation_photo VALUES(8,?,?)`, digest, photo.Bytes())
				}
				if schema >= 10 {
					exec(`INSERT INTO photo_annotation VALUES(8,?,2,?)`, digest, marks)
				} else {
					exec(`DROP TABLE photo_annotation`)
				}
				if schema < 9 {
					exec(`DROP TABLE operation_photo`)
				}
				if schema < 11 {
					exec(`ALTER TABLE user_session DROP COLUMN idle_timeout`)
				}
				exec(`DELETE FROM schema_migration WHERE version > ?`, fmt.Sprintf("%04d_zz", schema))
				raw := archive(t, source)
				dest, dstDB := fixtureWithOpen(t, "destination", destOpen)
				_, oldToken, err := dest.Repo.Login(ctx, "destination", "password123", time.Hour, false)
				if err != nil {
					t.Fatal(err)
				}
				keyBefore, err := os.ReadFile(dest.Layout.KeyPath)
				if err != nil {
					t.Fatal(err)
				}
				stage, err := dest.Inspect(ctx, bytes.NewReader(raw), int64(len(raw)))
				if err != nil {
					t.Fatal(err)
				}
				defer stage.Close()
				if stage.Summary.Drawings != 1 || stage.Summary.Programs != 1 || stage.Summary.Versions != 2 || stage.Summary.Files != 2 || stage.Summary.Tools != 1 {
					t.Fatalf("preview lost records: %+v", stage.Summary)
				}
				if _, err := dest.Repo.UserBySession(ctx, oldToken); err != nil {
					t.Fatal("inspection changed destination", err)
				}
				if _, err := dest.Apply(ctx, stage); err != nil {
					t.Fatal(err)
				}
				if _, err := dest.Repo.UserBySession(ctx, oldToken); err == nil {
					t.Fatal("destination session survived import")
				}
				if _, _, err := dest.Repo.Login(ctx, "sourceadmin", "password123", time.Hour, false); err != nil {
					t.Fatal("imported account cannot log in", err)
				}
				for path, want := range map[string]string{rel: sampleNC, blob.RelPath: utf8NC} {
					got, err := dest.Files.ReadAll(path)
					if err != nil || string(got) != want {
						t.Fatalf("NC bytes changed: %q %v", got, err)
					}
				}
				var current, price, coord, toolVersion, comp int
				for query, target := range map[string]*int{
					`SELECT current_version_id FROM nc_program WHERE id=9`:   &current,
					`SELECT price_cents FROM drawing WHERE id=7`:             &price,
					`SELECT x_coordinate_milli FROM operation WHERE id=8`:    &coord,
					`SELECT version_id FROM program_tool WHERE id=11`:        &toolVersion,
					`SELECT comp_amount_milli FROM program_tool WHERE id=11`: &comp,
				} {
					if err := dstDB.Get(target, query); err != nil {
						t.Fatal(err)
					}
				}
				if current != 12 || price != 12345 || coord != 1250 || toolVersion != 10 || comp != -125 {
					t.Fatal("business data changed", current, price, coord, toolVersion, comp)
				}
				var name string
				if err := dstDB.Get(&name, `SELECT file_name FROM nc_version WHERE id=12`); err != nil || name != "精铣程序.NC" {
					t.Fatal("original filename changed", name, err)
				}
				if schema >= 9 {
					var got []byte
					if err := dstDB.Get(&got, `SELECT jpeg FROM operation_photo WHERE operation_id=8 AND digest=?`, digest); err != nil || !bytes.Equal(got, photo.Bytes()) {
						t.Fatal("photo changed", err)
					}
				}
				if schema >= 10 {
					var got string
					if err := dstDB.Get(&got, `SELECT marks FROM photo_annotation WHERE operation_id=8 AND digest=?`, digest); err != nil || got != marks {
						t.Fatal("annotations changed", got, err)
					}
				}
				keyAfter, err := os.ReadFile(dest.Layout.KeyPath)
				if err != nil || !bytes.Equal(keyBefore, keyAfter) {
					t.Fatal("destination encryption key changed", err)
				}
			})
		}
	}
}
