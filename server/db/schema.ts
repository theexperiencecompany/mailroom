/** Applied in order, once each. Never edit a released entry; add a new one. */
export const MIGRATIONS = [
  `
  CREATE TABLE connections (
    id          TEXT PRIMARY KEY,
    provider    TEXT NOT NULL,
    label       TEXT NOT NULL,
    credentials BLOB NOT NULL,
    created_at  INTEGER NOT NULL
  ) STRICT;

  -- One row per thing we read from a connection: messages, domains, suppressions, quota.
  CREATE TABLE streams (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    resume        TEXT,              -- set while a walk is unfinished
    walk_since    INTEGER,           -- the window that unfinished walk is covering
    walk_started  INTEGER,
    last_ok       INTEGER,           -- start time of the last finished walk
    last_full     INTEGER,           -- start time of the last finished walk with no window
    tried_at      INTEGER,           -- when we last asked, whether or not it worked
    error_kind    TEXT,
    error_message TEXT,
    warnings      TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (connection_id, name)
  ) STRICT;

  CREATE TABLE messages (
    id               INTEGER PRIMARY KEY,
    connection_id    TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    provider_id      TEXT NOT NULL,
    sender           TEXT NOT NULL,
    sender_domain    TEXT NOT NULL,
    recipient        TEXT NOT NULL,
    recipient_domain TEXT NOT NULL,
    test_recipient   INTEGER NOT NULL,
    addresses        TEXT NOT NULL,  -- JSON: every to, cc, bcc and reply-to
    subject          TEXT NOT NULL,
    tags             TEXT NOT NULL,
    sent_at          INTEGER NOT NULL,
    outcome          TEXT NOT NULL,
    status           TEXT NOT NULL,
    opened           INTEGER NOT NULL,
    clicked          INTEGER NOT NULL,
    complained       INTEGER NOT NULL,
    delayed          INTEGER NOT NULL,
    bounce_kind      TEXT,
    bounce_reason    TEXT,
    bounce_reply     TEXT,           -- the receiving server's own words
    checked_at       INTEGER NOT NULL,
    UNIQUE (connection_id, provider_id)
  ) STRICT;
  CREATE INDEX messages_by_time ON messages (sent_at DESC, id DESC);
  CREATE INDEX messages_by_outcome ON messages (outcome, sent_at DESC);

  CREATE TABLE events (
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    type       TEXT NOT NULL,
    timing     TEXT NOT NULL,        -- exact, window or noticed
    at         INTEGER NOT NULL,     -- exact: when it happened. Otherwise the latest it can have
    after      INTEGER,              -- window, noticed: the earliest it can have
    detail     TEXT,
    UNIQUE (message_id, type, at)
  ) STRICT;

  CREATE TABLE contents (
    message_id INTEGER PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
    html       TEXT,
    text       TEXT
  ) STRICT;

  CREATE TABLE domains (
    id             INTEGER PRIMARY KEY,
    connection_id  TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    provider_id    TEXT NOT NULL,
    name           TEXT NOT NULL,
    status         TEXT NOT NULL,
    status_detail  TEXT NOT NULL,
    region         TEXT,
    created_at     INTEGER,
    tracks_opens   INTEGER,
    tracks_clicks  INTEGER,
    records        TEXT NOT NULL,
    UNIQUE (connection_id, provider_id)
  ) STRICT;

  CREATE TABLE suppressions (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    provider_id   TEXT NOT NULL,
    address       TEXT NOT NULL,
    reason        TEXT NOT NULL,
    scope         TEXT,
    created_at    INTEGER NOT NULL,
    expires_at    INTEGER,
    PRIMARY KEY (connection_id, provider_id)
  ) STRICT;

  CREATE TABLE quotas (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    period        TEXT NOT NULL,
    used          INTEGER NOT NULL,
    allowed       INTEGER,
    resets_at     INTEGER,
    read_at       INTEGER NOT NULL,
    PRIMARY KEY (connection_id, period)
  ) STRICT;

  CREATE TABLE daily_counts (
    connection_id TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
    day           TEXT NOT NULL,
    domain        TEXT NOT NULL,
    metric        TEXT NOT NULL,
    count         INTEGER NOT NULL,
    PRIMARY KEY (connection_id, day, domain, metric)
  ) STRICT;
  `,
  `
  -- What an email is, such as "Welcome". The most exact rule that fits an email gives it its type.
  CREATE TABLE types (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
  ) STRICT;

  CREATE TABLE type_rules (
    type_id INTEGER NOT NULL REFERENCES types(id) ON DELETE CASCADE,
    field   TEXT NOT NULL,
    pattern TEXT NOT NULL,         -- as written, * for anything
    match   TEXT NOT NULL,         -- the same as a LIKE pattern
    PRIMARY KEY (type_id, field, pattern)
  ) STRICT;

  ALTER TABLE messages ADD COLUMN type_id INTEGER REFERENCES types(id) ON DELETE SET NULL;
  CREATE INDEX messages_by_type ON messages (type_id, sent_at DESC);
  `,
  `
  -- What proves a person pressed Send.
  CREATE TABLE passkeys (
    id         TEXT PRIMARY KEY,
    public_key BLOB NOT NULL,
    counter    INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;

  -- Broadcasts Mailroom paused by itself, and why. It does this once: after that a person decides.
  CREATE TABLE holds (
    broadcast_id TEXT PRIMARY KEY,
    reason       TEXT NOT NULL,
    held_at      INTEGER NOT NULL
  ) STRICT;
  `,
];
