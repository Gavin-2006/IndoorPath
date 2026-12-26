CREATE TABLE campus_account (
    account_id VARCHAR(40) PRIMARY KEY,
    password_hash VARCHAR(100) NULL,
    storage_id CHAR(32) NULL,
    storage_key CHAR(64) NULL,
    challenge_hash CHAR(64) NULL,
    challenge_expires TIMESTAMP(6) NULL,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMP(6) NULL,
    CHECK ((password_hash IS NULL AND storage_id IS NULL AND storage_key IS NULL)
        OR (password_hash IS NOT NULL AND storage_id IS NOT NULL AND storage_key IS NOT NULL))
);
