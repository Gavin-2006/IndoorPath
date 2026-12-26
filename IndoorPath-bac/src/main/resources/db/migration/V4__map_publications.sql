-- A revision is private until it has a release record. Only one draft per building.
CREATE TABLE map_release (
    snapshot_id VARCHAR(96) PRIMARY KEY,
    previous_id VARCHAR(96),
    restored_from VARCHAR(96),
    released_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (snapshot_id) REFERENCES catalog_revision(snapshot_id),
    FOREIGN KEY (previous_id) REFERENCES catalog_revision(snapshot_id),
    FOREIGN KEY (restored_from) REFERENCES catalog_revision(snapshot_id)
);

INSERT INTO map_release (snapshot_id, released_at)
SELECT r.snapshot_id, r.created_at FROM catalog_revision r WHERE EXISTS (
    SELECT 1 FROM change_audit a WHERE a.resource_key=r.building_id
    AND a.revision=r.revision AND a.action_code='PUBLISH'
);

CREATE TABLE map_draft (
    building_id VARCHAR(64) PRIMARY KEY,
    snapshot_id VARCHAR(96) NOT NULL UNIQUE,
    base_id VARCHAR(96) NOT NULL,
    edit_no BIGINT NOT NULL DEFAULT 0,
    FOREIGN KEY (building_id, snapshot_id) REFERENCES catalog_revision(building_id, snapshot_id),
    FOREIGN KEY (building_id, base_id) REFERENCES catalog_revision(building_id, snapshot_id)
);

CREATE TABLE closed_passage (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    edge_no INT NOT NULL,
    reason VARCHAR(255) NOT NULL,
    PRIMARY KEY (snapshot_id, floor_no, edge_no),
    FOREIGN KEY (snapshot_id, floor_no, edge_no) REFERENCES route_edge(snapshot_id, floor_no, edge_no)
);
