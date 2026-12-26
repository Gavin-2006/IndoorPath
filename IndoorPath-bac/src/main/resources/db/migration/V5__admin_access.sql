CREATE TABLE admin_account (
    username VARCHAR(40) PRIMARY KEY,
    password_hash VARCHAR(100) NOT NULL,
    role_name VARCHAR(24) NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMP(6) NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CHECK (role_name IN ('ADMIN','PUBLISHER','EDITOR','VIEWER'))
);
CREATE TABLE admin_session (
    session_hash CHAR(64) PRIMARY KEY,
    username VARCHAR(40) NOT NULL,
    csrf_value CHAR(43) NOT NULL,
    expires_at TIMESTAMP(6) NOT NULL,
    FOREIGN KEY (username) REFERENCES admin_account(username)
);
CREATE INDEX idx_admin_expiry ON admin_session(expires_at);
CREATE TABLE admin_setup (
    singleton_id INT PRIMARY KEY,
    completed BOOLEAN NOT NULL
);
INSERT INTO admin_setup (singleton_id,completed) VALUES (1,FALSE);
