CREATE TABLE login_captcha (
    captcha_id CHAR(36) PRIMARY KEY,
    audience VARCHAR(8) NOT NULL,
    answer_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP(6) NOT NULL
);
CREATE INDEX idx_login_captcha_expiry ON login_captcha(expires_at);
