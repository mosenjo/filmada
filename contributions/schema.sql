CREATE TABLE IF NOT EXISTS submissions (
 id TEXT PRIMARY KEY, type TEXT NOT NULL, language TEXT NOT NULL, subject TEXT NOT NULL, details TEXT NOT NULL, sources TEXT NOT NULL, record TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','published')),
 review_note TEXT, reviewed_by TEXT, reviewed_at TEXT, publication_ref TEXT
);
CREATE INDEX IF NOT EXISTS submissions_queue ON submissions(status,id);
