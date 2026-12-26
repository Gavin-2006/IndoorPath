-- All graph references include a snapshot and a floor. IDs are opaque strings.
CREATE TABLE building (
    building_id VARCHAR(64) PRIMARY KEY,
    building_name VARCHAR(128) NOT NULL
);

CREATE TABLE catalog_revision (
    snapshot_id VARCHAR(96) PRIMARY KEY,
    building_id VARCHAR(64) NOT NULL,
    revision BIGINT NOT NULL CHECK (revision > 0),
    source_ref VARCHAR(255) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (building_id, revision),
    UNIQUE (building_id, snapshot_id),
    FOREIGN KEY (building_id) REFERENCES building(building_id)
);

CREATE TABLE active_catalog (
    building_id VARCHAR(64) PRIMARY KEY,
    snapshot_id VARCHAR(96) NOT NULL,
    FOREIGN KEY (building_id, snapshot_id) REFERENCES catalog_revision(building_id, snapshot_id)
);

CREATE TABLE floor_plan (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    model_id VARCHAR(96),
    floor_label VARCHAR(32) NOT NULL,
    navigable BOOLEAN NOT NULL,
    default_start_id VARCHAR(96),
    default_room_id VARCHAR(96),
    layout_json LONGTEXT,
    PRIMARY KEY (snapshot_id, floor_no),
    UNIQUE (snapshot_id, model_id),
    FOREIGN KEY (snapshot_id) REFERENCES catalog_revision(snapshot_id),
    CHECK (NOT navigable OR (model_id IS NOT NULL AND layout_json IS NOT NULL))
);

CREATE TABLE floor_zone (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    zone_id VARCHAR(48) NOT NULL,
    zone_name VARCHAR(80) NOT NULL,
    label_json TEXT,
    PRIMARY KEY (snapshot_id, floor_no, zone_id),
    FOREIGN KEY (snapshot_id, floor_no) REFERENCES floor_plan(snapshot_id, floor_no)
);

-- A disabled stair entrance can still be a corridor waypoint.
CREATE TABLE route_node (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    node_id VARCHAR(96) NOT NULL,
    zone_id VARCHAR(48) NOT NULL,
    node_name VARCHAR(160) NOT NULL,
    kind VARCHAR(48),
    pos_x DOUBLE NOT NULL,
    pos_z DOUBLE NOT NULL,
    sort_no INT NOT NULL,
    start_order INT,
    navigation_disabled BOOLEAN NOT NULL,
    PRIMARY KEY (snapshot_id, floor_no, node_id),
    UNIQUE (snapshot_id, floor_no, start_order),
    FOREIGN KEY (snapshot_id, floor_no, zone_id) REFERENCES floor_zone(snapshot_id, floor_no, zone_id),
    CHECK (NOT navigation_disabled OR start_order IS NULL)
);

-- Undirected. NULL weight means Euclidean length in plan units, never metres.
CREATE TABLE route_edge (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    edge_no INT NOT NULL,
    from_id VARCHAR(96) NOT NULL,
    to_id VARCHAR(96) NOT NULL,
    weight_override DOUBLE,
    PRIMARY KEY (snapshot_id, floor_no, edge_no),
    FOREIGN KEY (snapshot_id, floor_no, from_id) REFERENCES route_node(snapshot_id, floor_no, node_id),
    FOREIGN KEY (snapshot_id, floor_no, to_id) REFERENCES route_node(snapshot_id, floor_no, node_id),
    CHECK (from_id <> to_id),
    CHECK (weight_override IS NULL OR weight_override > 0)
);

CREATE TABLE room (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    room_id VARCHAR(96) NOT NULL,
    zone_id VARCHAR(48) NOT NULL,
    room_code VARCHAR(64) NOT NULL,
    original_code VARCHAR(64),
    room_name VARCHAR(160) NOT NULL,
    numbered BOOLEAN NOT NULL,
    anchor_id VARCHAR(96) NOT NULL,
    door_x DOUBLE NOT NULL,
    door_z DOUBLE NOT NULL,
    area_sqm DECIMAL(12,4),
    verified BOOLEAN NOT NULL,
    purpose_uncertain BOOLEAN NOT NULL,
    source_ref VARCHAR(255) NOT NULL,
    tags_json TEXT NOT NULL,
    shape_json TEXT NOT NULL,
    sort_no INT NOT NULL,
    PRIMARY KEY (snapshot_id, floor_no, room_id),
    FOREIGN KEY (snapshot_id, floor_no, zone_id) REFERENCES floor_zone(snapshot_id, floor_no, zone_id),
    FOREIGN KEY (snapshot_id, floor_no, anchor_id) REFERENCES route_node(snapshot_id, floor_no, node_id)
);
CREATE INDEX idx_room_code ON room(snapshot_id, room_code);
CREATE INDEX idx_room_name ON room(snapshot_id, room_name);

CREATE TABLE facility (
    snapshot_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    facility_id VARCHAR(96) NOT NULL,
    zone_id VARCHAR(48) NOT NULL,
    facility_name VARCHAR(160) NOT NULL,
    kind VARCHAR(48) NOT NULL,
    navigation_disabled BOOLEAN NOT NULL,
    shape_json TEXT NOT NULL,
    sort_no INT NOT NULL,
    PRIMARY KEY (snapshot_id, floor_no, facility_id),
    FOREIGN KEY (snapshot_id, floor_no, zone_id) REFERENCES floor_zone(snapshot_id, floor_no, zone_id)
);

CREATE TABLE floor_connector (
    snapshot_id VARCHAR(96) NOT NULL,
    connector_id VARCHAR(96) NOT NULL,
    connector_name VARCHAR(128) NOT NULL,
    kind VARCHAR(32) NOT NULL,
    route_weight DOUBLE NOT NULL CHECK (route_weight > 0),
    is_locked BOOLEAN NOT NULL,
    disabled_reason VARCHAR(255),
    sort_no INT NOT NULL,
    PRIMARY KEY (snapshot_id, connector_id),
    FOREIGN KEY (snapshot_id) REFERENCES catalog_revision(snapshot_id)
);

CREATE TABLE connector_stop (
    snapshot_id VARCHAR(96) NOT NULL,
    connector_id VARCHAR(96) NOT NULL,
    floor_no INT NOT NULL,
    node_id VARCHAR(96) NOT NULL,
    stop_order INT NOT NULL,
    PRIMARY KEY (snapshot_id, connector_id, floor_no),
    FOREIGN KEY (snapshot_id, connector_id) REFERENCES floor_connector(snapshot_id, connector_id),
    FOREIGN KEY (snapshot_id, floor_no, node_id) REFERENCES route_node(snapshot_id, floor_no, node_id)
);

CREATE TABLE place_change (
    snapshot_id VARCHAR(96) NOT NULL,
    old_floor INT NOT NULL,
    old_room_id VARCHAR(96) NOT NULL,
    change_kind VARCHAR(16) NOT NULL,
    new_floor INT,
    new_room_id VARCHAR(96),
    note VARCHAR(512) NOT NULL,
    PRIMARY KEY (snapshot_id, old_floor, old_room_id),
    FOREIGN KEY (snapshot_id) REFERENCES catalog_revision(snapshot_id),
    FOREIGN KEY (snapshot_id, new_floor, new_room_id) REFERENCES room(snapshot_id, floor_no, room_id),
    CHECK ((change_kind = 'deleted' AND new_floor IS NULL AND new_room_id IS NULL)
        OR (change_kind IN ('updated', 'moved') AND new_floor IS NOT NULL AND new_room_id IS NOT NULL))
);

CREATE TABLE static_asset (
    asset_path VARCHAR(255) PRIMARY KEY,
    mime_type VARCHAR(100) NOT NULL,
    byte_count BIGINT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    oss_key VARCHAR(512) NOT NULL,
    oss_bucket VARCHAR(128),
    oss_region VARCHAR(64),
    uploaded_at TIMESTAMP(6),
    CHECK ((uploaded_at IS NULL AND oss_bucket IS NULL AND oss_region IS NULL)
        OR (uploaded_at IS NOT NULL AND oss_bucket IS NOT NULL AND oss_region IS NOT NULL))
);
