//go:build !ios

package store

import _ "modernc.org/sqlite"

const driverName = "sqlite"
const connectionOptions = "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)&_pragma=synchronous(NORMAL)"
