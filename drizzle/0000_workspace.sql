CREATE TABLE office_state (owner TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE assignments (id TEXT PRIMARY KEY, owner TEXT NOT NULL, created INTEGER NOT NULL, status TEXT NOT NULL, payload TEXT NOT NULL, lease TEXT, updated INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX assignments_by_status ON assignments(status,created);
--> statement-breakpoint
CREATE TABLE inference (id INTEGER PRIMARY KEY, seen INTEGER NOT NULL);
