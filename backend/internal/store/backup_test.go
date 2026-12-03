package store

import (
	"context"
	"fmt"
	"path/filepath"
	"slices"
	"testing"
)

func TestUpgradeBackupKnownSchemas(t *testing.T) {
	ctx := context.Background()
	current, err := Open(filepath.Join(t.TempDir(), "current.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer current.Close()
	if err := Migrate(ctx, current); err != nil {
		t.Fatal(err)
	}
	const query = `SELECT version FROM schema_migration ORDER BY version`
	var versions []string
	if err := current.Select(&versions, query); err != nil {
		t.Fatal(err)
	}
	for _, version := range versions {
		t.Run(version, func(t *testing.T) {
			db, err := Open(filepath.Join(t.TempDir(), "backup.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			if err := migrateThrough(ctx, db, version); err != nil {
				t.Fatal(err)
			}
			if err := UpgradeBackup(ctx, db); err != nil {
				t.Fatal(err)
			}
			var got []string
			if err := db.Select(&got, query); err != nil || !slices.Equal(got, versions) {
				t.Fatal("migration history", got, err)
			}
			var broken int
			if err := db.Get(&broken, `SELECT COUNT(*) FROM pragma_foreign_key_check`); err != nil || broken != 0 {
				t.Fatal("foreign keys", broken, err)
			}
		})
	}
}

func TestUpgradeBackupRejectsUnknownSchemasBeforeWriting(t *testing.T) {
	ctx := context.Background()
	for i, query := range []string{
		`CREATE TRIGGER malicious AFTER INSERT ON drawing BEGIN DELETE FROM app_user; END`,
		`CREATE VIEW unexpected AS SELECT * FROM drawing`,
		`ALTER TABLE drawing ADD COLUMN unexpected TEXT`,
		`DROP INDEX ix_nc_version_sha`,
		`DELETE FROM schema_migration WHERE version='0006_personal_ownership'`,
		`INSERT INTO schema_migration VALUES ('9999_future', 'now')`,
		`DELETE FROM schema_migration`,
	} {
		t.Run(fmt.Sprint(i), func(t *testing.T) {
			db, err := Open(filepath.Join(t.TempDir(), "backup.db"))
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			if err := migrateThrough(ctx, db, "0008_program_machine"); err != nil {
				t.Fatal(err)
			}
			if _, err := db.Exec(query); err != nil {
				t.Fatal(err)
			}
			if err := UpgradeBackup(ctx, db); err == nil {
				t.Fatal("accepted modified backup schema")
			}
			var count int
			if err := db.Get(&count, `SELECT COUNT(*) FROM schema_migration WHERE version > '0008_program_machine' AND version < '9999_future'`); err != nil || count != 0 {
				t.Fatal("rejected backup was modified", count, err)
			}
		})
	}
}
