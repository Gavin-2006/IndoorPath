CREATE TABLE guide_knowledge (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    building_id VARCHAR(64) NOT NULL,
    place_key VARCHAR(200) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    detail VARCHAR(240) NOT NULL,
    edit_no BIGINT NOT NULL DEFAULT 1,
    FOREIGN KEY (building_id) REFERENCES building(building_id)
);

-- Append-only, independent of map snapshots. A reopened passage keeps its history.
CREATE TABLE passage_event (
    building_id VARCHAR(64) NOT NULL,
    revision BIGINT NOT NULL,
    target_key VARCHAR(320) NOT NULL,
    target_name VARCHAR(300) NOT NULL,
    closed BOOLEAN NOT NULL,
    reason VARCHAR(160) NOT NULL,
    request_id CHAR(36) NOT NULL,
    changed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (building_id,revision),
    FOREIGN KEY (building_id) REFERENCES building(building_id)
);
CREATE INDEX passage_target ON passage_event(building_id,target_key,revision);
