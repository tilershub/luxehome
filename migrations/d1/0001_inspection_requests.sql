CREATE TABLE IF NOT EXISTS inspection_requests (
 id TEXT PRIMARY KEY,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 name TEXT NOT NULL,
 phone TEXT NOT NULL,
 location TEXT NOT NULL,
 bathroom_count INTEGER NOT NULL CHECK(bathroom_count BETWEEN 1 AND 99),
 source_project TEXT,
 attribution_json TEXT,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','closed'))
);
CREATE INDEX IF NOT EXISTS inspection_requests_status_created ON inspection_requests(status,created_at);
