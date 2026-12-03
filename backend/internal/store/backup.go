package store

import (
	"context"
	"fmt"
	"slices"

	"github.com/jmoiron/sqlx"
)

// UpgradeBackup upgrades a staged backup only after its complete schema and
// migration history match a database built from our own historical migrations.
// Never call this on the live database or an unextracted archive.
func UpgradeBackup(ctx context.Context, db *sqlx.DB) error {
	var versions []string
	const migrationsQuery = `SELECT version FROM schema_migration ORDER BY version`
	if err := db.SelectContext(ctx, &versions, migrationsQuery); err != nil {
		return err
	}
	if len(versions) == 0 {
		return fmt.Errorf("备份缺少数据库迁移记录")
	}
	reference, err := sqlx.ConnectContext(ctx, driverName, ":memory:")
	if err != nil {
		return err
	}
	defer reference.Close()
	reference.SetMaxOpenConns(1)
	if err := migrateThrough(ctx, reference, versions[len(versions)-1]); err != nil {
		return err
	}
	var expectedVersions []string
	if err := reference.SelectContext(ctx, &expectedVersions, migrationsQuery); err != nil {
		return err
	}
	if !slices.Equal(versions, expectedVersions) {
		return fmt.Errorf("备份的数据库迁移版本不兼容")
	}
	// Match constraints, indexes, triggers and views; only checkout line endings differ.
	const schemaQuery = `SELECT type || ':' || name || ':' || replace(COALESCE(sql, ''), char(13,10), char(10)) FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name`
	var expected, actual []string
	if err := reference.SelectContext(ctx, &expected, schemaQuery); err != nil {
		return err
	}
	if err := db.SelectContext(ctx, &actual, schemaQuery); err != nil {
		return err
	}
	if !slices.Equal(expected, actual) {
		return fmt.Errorf("备份与已知版本的数据库结构不兼容")
	}
	return Migrate(ctx, db)
}
