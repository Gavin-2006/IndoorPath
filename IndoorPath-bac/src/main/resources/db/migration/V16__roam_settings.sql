CREATE TABLE roam_settings (
    building_id VARCHAR(64) PRIMARY KEY,
    revision BIGINT NOT NULL,
    settings_json TEXT NOT NULL,
    changed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (building_id) REFERENCES building(building_id)
);
INSERT INTO roam_settings(building_id, revision, settings_json)
SELECT building_id, 0, '{"revision":0,"closedFloors":[],"closedLinks":[],"doors":{}}'
FROM building WHERE building_id='shuangli';
