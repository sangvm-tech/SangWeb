-- Human collaborators are independent of AI agent IDs, old offices and demo data.
CREATE TABLE team_accounts (
 id TEXT PRIMARY KEY,
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 principal TEXT UNIQUE,
 name TEXT NOT NULL,
 agency INTEGER NOT NULL CHECK(agency BETWEEN 0 AND 2),
 tiny INTEGER NOT NULL CHECK(tiny BETWEEN 0 AND 2),
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)),
 revision INTEGER NOT NULL DEFAULT 1,
 created INTEGER NOT NULL, joined INTEGER
);
--> statement-breakpoint
CREATE TABLE team_work (
 id TEXT PRIMARY KEY,
 scope TEXT NOT NULL CHECK(scope IN ('agency','tiny')),
 author TEXT NOT NULL,
 assignee TEXT NOT NULL REFERENCES team_accounts(id),
 title TEXT NOT NULL, brief TEXT NOT NULL, due TEXT NOT NULL, priority TEXT NOT NULL,
 project TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'assigned',
 revision INTEGER NOT NULL DEFAULT 1, since_revision INTEGER NOT NULL DEFAULT 1,
 created INTEGER NOT NULL, updated INTEGER NOT NULL, event_key TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX team_work_board ON team_work(scope,updated DESC);
--> statement-breakpoint
CREATE INDEX team_work_receiver ON team_work(assignee,scope);
--> statement-breakpoint
CREATE INDEX team_work_sender ON team_work(author,scope);
--> statement-breakpoint
CREATE TABLE team_events (
 work_id TEXT NOT NULL REFERENCES team_work(id),
 revision INTEGER NOT NULL,
 actor TEXT NOT NULL, name TEXT NOT NULL,
 verb TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL,
 PRIMARY KEY(work_id,revision)
);
