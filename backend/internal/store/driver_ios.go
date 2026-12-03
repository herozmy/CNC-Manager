package store

import _ "github.com/mattn/go-sqlite3"

// Device builds link the SQLite library provided by iOS.
const driverName = "sqlite3"
const connectionOptions = "?_journal_mode=WAL&_busy_timeout=5000&_foreign_keys=on&_synchronous=NORMAL"
