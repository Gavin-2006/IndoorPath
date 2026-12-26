ALTER TABLE campus_account ADD COLUMN reset_required BOOLEAN NOT NULL DEFAULT FALSE;

-- Credentials are still created lazily, independently of roster membership.
CREATE TABLE campus_person (
    campus_number VARCHAR(32) PRIMARY KEY,
    account_id VARCHAR(40) NOT NULL UNIQUE,
    person_kind VARCHAR(12) NOT NULL,
    origin VARCHAR(12) NOT NULL,
    CHECK (person_kind IN ('STUDENT','STAFF','UNKNOWN')),
    CHECK (origin IN ('IMPORT','FILE','DEMO'))
);
CREATE INDEX idx_person_kind ON campus_person(person_kind, campus_number);
