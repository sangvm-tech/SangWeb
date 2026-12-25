-- Keep office_state, assignments and inference untouched. One isolated mailbox per signed-in owner.
CREATE TABLE lab17_requests(
 ticket TEXT PRIMARY KEY, owner TEXT NOT NULL, demo INTEGER NOT NULL, nonce TEXT NOT NULL,
 fingerprint TEXT NOT NULL, command TEXT NOT NULL, args TEXT NOT NULL,
 created INTEGER NOT NULL, finished INTEGER, code INTEGER, result TEXT,
 UNIQUE(owner,demo,nonce)
);
--> statement-breakpoint
CREATE INDEX lab17_pending ON lab17_requests(finished, created);
--> statement-breakpoint
CREATE TABLE lab17_runtime(id INTEGER PRIMARY KEY, pulse INTEGER NOT NULL, generation TEXT, previous TEXT, release TEXT);
--> statement-breakpoint
CREATE TABLE lab17_original(scope TEXT NOT NULL, ref TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(scope,ref));
--> statement-breakpoint
CREATE TABLE lab17_files(demo INTEGER NOT NULL, ref TEXT NOT NULL, name TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(demo,ref));
