BEGIN IMMEDIATE;
PRAGMA application_id = 1179796299;
PRAGMA user_version = 1;

CREATE TABLE meta (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL DEFAULT 0
) STRICT;
INSERT INTO meta(id) VALUES (lower(hex(randomblob(16))));

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) > 0),
  kind TEXT NOT NULL CHECK(kind IN ('checking','savings','credit')),
  opening INTEGER NOT NULL
) STRICT;

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE CHECK(length(trim(name)) > 0),
  parent TEXT REFERENCES categories(id),
  kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
  tax TEXT NOT NULL DEFAULT '',
  CHECK(parent IS NULL OR parent <> id)
) STRICT;
CREATE UNIQUE INDEX sibling_names ON categories(coalesce(parent,''),name);

CREATE TABLE properties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) > 0)
) STRICT;

CREATE TABLE reconciliations (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts(id),
  date TEXT NOT NULL,
  balance INTEGER NOT NULL
) STRICT;

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts(id),
  other TEXT REFERENCES accounts(id),
  date TEXT NOT NULL CHECK(length(date)=10 AND date(date,'+0 days') IS date),
  payee TEXT NOT NULL CHECK(length(trim(payee)) > 0),
  memo TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount <> 0),
  cleared INTEGER NOT NULL CHECK(cleared IN (0,1)),
  other_cleared INTEGER NOT NULL DEFAULT 0 CHECK(other_cleared IN (0,1)),
  reconciliation TEXT REFERENCES reconciliations(id),
  other_reconciliation TEXT REFERENCES reconciliations(id),
  CHECK(account <> other)
) STRICT;
CREATE INDEX register_order ON transactions(account,date);
CREATE INDEX receiving_order ON transactions(other,date);

CREATE TABLE splits (
  txn TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  category TEXT REFERENCES categories(id),
  property TEXT REFERENCES properties(id),
  amount INTEGER NOT NULL,
  PRIMARY KEY(txn,position)
) STRICT;

CREATE TABLE imports (
  account TEXT NOT NULL REFERENCES accounts(id),
  fingerprint TEXT NOT NULL,
  txn TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  PRIMARY KEY(account,fingerprint)
) STRICT;
CREATE INDEX imported_txn ON imports(txn);

CREATE TABLE mappings (
  account TEXT PRIMARY KEY REFERENCES accounts(id),
  config TEXT NOT NULL CHECK(json_valid(config))
) STRICT;

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) > 0),
  config TEXT NOT NULL CHECK(json_valid(config))
) STRICT;
COMMIT;
