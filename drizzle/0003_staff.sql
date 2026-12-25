-- Existing invitations stay valid until the CEO explicitly switches them to a local login.
ALTER TABLE team_accounts ADD COLUMN username TEXT COLLATE NOCASE;
--> statement-breakpoint
ALTER TABLE team_accounts ADD COLUMN password_salt TEXT;
--> statement-breakpoint
ALTER TABLE team_accounts ADD COLUMN password_hash TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX team_unique_login ON team_accounts(username);
--> statement-breakpoint
CREATE TABLE staff_sessions (
 token_hash TEXT PRIMARY KEY,
 member TEXT NOT NULL REFERENCES team_accounts(id),
 account_revision INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX staff_session_expiry ON staff_sessions(expires);
--> statement-breakpoint
CREATE TABLE staff_limits (
 bucket TEXT PRIMARY KEY,
 attempts INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX staff_limit_expiry ON staff_limits(expires);
