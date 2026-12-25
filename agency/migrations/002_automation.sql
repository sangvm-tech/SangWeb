-- Per-owner checkpoints. No tokens in the database.
CREATE TABLE IF NOT EXISTS exchanges (
 space TEXT PRIMARY KEY,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 position INTEGER NOT NULL DEFAULT 0 CHECK(position>=0),
 next_run INTEGER NOT NULL DEFAULT 0,
 failures INTEGER NOT NULL DEFAULT 0,
 last_success TEXT, last_error TEXT, sent_hash TEXT,
 lease TEXT, expires INTEGER, target TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shop_events (
 space TEXT NOT NULL, seq INTEGER NOT NULL,
 source_type TEXT NOT NULL, order_id TEXT NOT NULL, received TEXT NOT NULL,
 PRIMARY KEY(space,seq)
);
CREATE INDEX IF NOT EXISTS task_history ON changes(space,kind,id,stamp);
CREATE INDEX IF NOT EXISTS stock_sku_history ON stock_movements(space,sku,stamp);
