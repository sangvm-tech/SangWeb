-- Founder identity is platform-bound and is never a team_accounts row.
ALTER TABLE team_accounts ADD COLUMN admin INTEGER NOT NULL DEFAULT 0 CHECK(admin IN(0,1));
--> statement-breakpoint
CREATE TABLE engineering_requests (
 id TEXT PRIMARY KEY, project TEXT NOT NULL, author TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL,
 revision INTEGER NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, data TEXT NOT NULL,
 fingerprint TEXT NOT NULL, lease TEXT, until_ms INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX engineering_queue ON engineering_requests(state,until_ms,created);
--> statement-breakpoint
CREATE INDEX engineering_history ON engineering_requests(author,updated);
--> statement-breakpoint
CREATE UNIQUE INDEX engineering_open ON engineering_requests(fingerprint) WHERE state NOT IN ('declined','released','closed');
--> statement-breakpoint
CREATE TABLE engineering_events (
 request_id TEXT NOT NULL, revision INTEGER NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL,
 PRIMARY KEY(request_id,revision)
);
--> statement-breakpoint
CREATE TABLE engineering_records (
 id TEXT PRIMARY KEY, kind TEXT NOT NULL, author TEXT NOT NULL, updated INTEGER NOT NULL, data TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX engineering_records_by_type ON engineering_records(kind,updated);
--> statement-breakpoint
CREATE TABLE engineering_files (id TEXT PRIMARY KEY, author TEXT NOT NULL, mime TEXT NOT NULL, created INTEGER NOT NULL);
