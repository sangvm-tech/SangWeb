CREATE TABLE site_releases (
  build TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL UNIQUE CHECK (version > 0)
);
