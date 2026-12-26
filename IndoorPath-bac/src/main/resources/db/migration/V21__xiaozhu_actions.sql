-- Only server-derived inverse changes. No prompts, uploaded files or session keys.
CREATE TABLE xiaozhu_action (
    action_id CHAR(36) PRIMARY KEY,
    actor VARCHAR(40) NOT NULL,
    building_id VARCHAR(64) NOT NULL,
    request_id CHAR(36) NOT NULL,
    summary VARCHAR(255) NOT NULL,
    resource_key VARCHAR(128) NOT NULL,
    before_revision BIGINT NOT NULL,
    undo_revision BIGINT NOT NULL,
    undo_json MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    undone_by_request CHAR(36)
);
CREATE INDEX idx_xiaozhu_owner ON xiaozhu_action(actor, building_id, created_at);
CREATE INDEX idx_xiaozhu_chain ON xiaozhu_action(building_id, resource_key, undo_revision);
