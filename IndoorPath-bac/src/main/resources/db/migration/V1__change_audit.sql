-- Administrative changes only. Keep a reference to the evidence, never the submitted content.
CREATE TABLE change_audit (
    audit_id      BIGINT AUTO_INCREMENT PRIMARY KEY,
    request_id    CHAR(36) NOT NULL,
    actor_id      VARCHAR(255) NOT NULL,
    action_code   VARCHAR(32) NOT NULL,
    resource_key  VARCHAR(160) NOT NULL,
    revision      BIGINT NOT NULL,
    evidence_ref  VARCHAR(160) NOT NULL,
    recorded_at   TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CONSTRAINT ck_change_revision CHECK (revision > 0)
);

CREATE INDEX idx_change_resource ON change_audit (resource_key, revision);
CREATE INDEX idx_change_request ON change_audit (request_id);
