-- Keep the original building name for snapshots created before name versioning.
ALTER TABLE catalog_revision ADD COLUMN display_name VARCHAR(128);
ALTER TABLE building ADD COLUMN listed BOOLEAN NOT NULL DEFAULT TRUE;
