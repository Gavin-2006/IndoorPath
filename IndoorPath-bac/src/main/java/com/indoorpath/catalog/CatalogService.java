package com.indoorpath.catalog;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
@Transactional(readOnly = true)
public class CatalogService {
    public record Building(String id, String name, String snapshotId, long revision) {}
    public record Level(int floor, String label, boolean navigable, int places) {}
    public record Asset(String path, String url, String sha256) {}
    public record Manifest(Building building, List<Level> levels, List<Asset> assets) {}
    public record Floor(ObjectNode building, String defaultStartId, String defaultRoomId,
                        List<ObjectNode> rooms, List<ObjectNode> nodes, List<List<Object>> edges,
                        List<String> startIds, List<ObjectNode> facilities) {}
    public record Closure(int floor, int edge, String from, String to, String reason) {}
    public record Snapshot(Manifest manifest, List<Floor> floors, List<ObjectNode> connections,
                           List<ObjectNode> changes, List<Closure> closedPassages) {}

    private final JdbcClient db;
    private final ObjectMapper json;

    CatalogService(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    private static final String ACTIVE = """
            SELECT b.building_id, COALESCE(r.display_name,b.building_name), a.snapshot_id, r.revision
            FROM building b JOIN active_catalog a ON a.building_id=b.building_id
            JOIN catalog_revision r ON r.snapshot_id=a.snapshot_id AND b.listed=TRUE
            """;

    private Building building(ResultSet r, int index) throws SQLException {
        return new Building(r.getString(1), r.getString(2), r.getString(3), r.getLong(4));
    }

    public List<Building> buildings() {
        return db.sql(ACTIVE + " ORDER BY b.building_id").query(this::building).list();
    }

    private Building active(String id) {
        return db.sql(ACTIVE + " WHERE b.building_id=?").param(id).query(this::building).optional()
                .orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
    }

    public Manifest manifest(String id) {
        return manifest(active(id));
    }

    private Manifest manifest(Building b) {
        var levels = db.sql("""
                SELECT f.floor_no, f.floor_label, f.navigable, COUNT(r.room_id)
                FROM floor_plan f LEFT JOIN room r ON f.snapshot_id=r.snapshot_id
                    AND f.floor_no=r.floor_no AND f.navigable=TRUE
                WHERE f.snapshot_id=? GROUP BY f.floor_no,f.floor_label,f.navigable ORDER BY f.floor_no
                """).param(b.snapshotId()).query((r, i) ->
                new Level(r.getInt(1), r.getString(2), r.getBoolean(3), r.getInt(4))).list();
        var assets = db.sql("""
                SELECT asset_path, oss_bucket, oss_region, oss_key, sha256 FROM static_asset
                WHERE uploaded_at IS NOT NULL AND asset_path LIKE '/static/guide/%' ORDER BY asset_path
                """).query((r, i) -> new Asset(r.getString(1), "https://" + r.getString(2)
                + ".oss-" + r.getString(3) + ".aliyuncs.com/" + r.getString(4), r.getString(5))).list();
        return new Manifest(b, levels, assets);
    }

    public List<ObjectNode> rooms(String id, Integer floor) {
        return readRooms(active(id).snapshotId(), floor, false);
    }

    List<ObjectNode> readRooms(String snapshotId, Integer floor, boolean includeClosed) {
        var stmt = db.sql("""
                SELECT r.*, z.zone_name FROM room r
                JOIN floor_plan f ON r.snapshot_id=f.snapshot_id AND r.floor_no=f.floor_no
                JOIN floor_zone z ON z.snapshot_id=r.snapshot_id AND z.floor_no=r.floor_no AND z.zone_id=r.zone_id
                WHERE (f.navigable=TRUE OR ?) AND r.snapshot_id=?
                """ + (floor == null ? "" : " AND r.floor_no=?") + " ORDER BY r.floor_no,r.sort_no")
                .param(includeClosed).param(snapshotId);
        if (floor != null) stmt.param(floor);
        return stmt.query((r, i) -> {
            ObjectNode room = shape(r, "shape_json")
                    .put("id", r.getString("room_id")).put("code", r.getString("room_code"))
                    .put("name", r.getString("room_name")).put("floor", r.getInt("floor_no"))
                    .put("zone", r.getString("zone_id")).put("zoneName", r.getString("zone_name"))
                    .put("doorX", r.getDouble("door_x")).put("doorZ", r.getDouble("door_z"))
                    .put("anchor", r.getString("anchor_id")).put("verified", r.getBoolean("verified"))
                    .put("numbered", r.getBoolean("numbered")).put("source", r.getString("source_ref"));
            room.set("tags", json.readTree(r.getString("tags_json")));
            if (r.getString("original_code") != null) room.put("originalCode", r.getString("original_code"));
            if (r.getBigDecimal("area_sqm") != null) room.put("area", r.getBigDecimal("area_sqm"));
            // Early maps included a "用途还不确定" display label in the shape.
            if (room.path("displayName").asString("").contains("用途还不确定")
                    && !r.getString("room_name").contains("用途待核实"))
                room.remove("displayName");
            if (r.getBoolean("purpose_uncertain")) room.put("purposeUncertain", true);
            else room.put("purpose", r.getString("room_purpose"));
            return room;
        }).list();
    }

    private ObjectNode shape(ResultSet r, String field) throws SQLException {
        return (ObjectNode) json.readTree(r.getString(field));
    }

    public Snapshot snapshot(String id, String expected) {
        var manifest = manifest(id);
        var building = manifest.building();
        String key = building.snapshotId();
        if (expected != null && !key.equals(expected)) throw new ApiException(ApiError.CONFLICT);
        // Pin every query to the same published revision. Never use the requested key to read drafts.
        return assemble(manifest, false);
    }

    // Only the management API supplies a revision. Closed floors remain editable.
    Snapshot preview(Building version) {
        return assemble(manifest(version), true);
    }

    private Snapshot assemble(Manifest manifest, boolean includeClosed) {
        var building = manifest.building();
        String key = building.snapshotId();
        Map<Integer, Floor> floors = new LinkedHashMap<>();
        db.sql("""
                SELECT * FROM floor_plan WHERE snapshot_id=? AND layout_json IS NOT NULL
                AND (navigable=TRUE OR ?) ORDER BY floor_no
                """).param(key).param(includeClosed).query(r -> {
            int n = r.getInt("floor_no");
            var layout = shape(r, "layout_json").put("floor", n).put("name", building.name())
                    .put("id", r.getString("model_id")).put("floorLabel", r.getString("floor_label"));
            layout.putArray("zones");
            floors.put(n, new Floor(layout, r.getString("default_start_id"), r.getString("default_room_id"),
                    new ArrayList<>(), new ArrayList<>(), new ArrayList<>(), new ArrayList<>(), new ArrayList<>()));
        });
        for (var room : readRooms(key, null, includeClosed)) floors.get(room.get("floor").asInt()).rooms().add(room);
        populateGeometry(floors, key);
        var links = connections(key, floors);
        if ("shuangli".equals(building.id())) links = LiftCars.expand(links, floors);
        return new Snapshot(manifest, List.copyOf(floors.values()), links,
                changes(building), closures(key, includeClosed));
    }

    private List<Closure> closures(String key, boolean includeClosed) {
        return db.sql("""
                SELECT p.floor_no,p.edge_no,a.node_name,b.node_name,p.reason
                FROM closed_passage p JOIN floor_plan f ON f.snapshot_id=p.snapshot_id AND f.floor_no=p.floor_no
                JOIN route_edge e ON e.snapshot_id=p.snapshot_id AND e.floor_no=p.floor_no AND e.edge_no=p.edge_no
                JOIN route_node a ON a.snapshot_id=e.snapshot_id AND a.floor_no=e.floor_no AND a.node_id=e.from_id
                JOIN route_node b ON b.snapshot_id=e.snapshot_id AND b.floor_no=e.floor_no AND b.node_id=e.to_id
                WHERE p.snapshot_id=? AND (f.navigable=TRUE OR ?) ORDER BY p.floor_no,p.edge_no
                """).params(key, includeClosed).query((r,i) ->
                new Closure(r.getInt(1), r.getInt(2), r.getString(3), r.getString(4), r.getString(5))).list();
    }

    private void populateGeometry(Map<Integer, Floor> floors, String key) {
        db.sql("""
                SELECT * FROM floor_zone WHERE snapshot_id=? AND label_json IS NOT NULL ORDER BY zone_id DESC
                """).param(key).query(r -> {
            Floor floor = floors.get(r.getInt("floor_no"));
            if (floor != null) floor.building().withArray("zones").add(shape(r, "label_json")
                    .put("id", r.getString("zone_id")).put("name", r.getString("zone_name")));
        });
        db.sql("SELECT * FROM route_node WHERE snapshot_id=? ORDER BY sort_no").param(key).query(r -> {
            Floor floor = floors.get(r.getInt("floor_no"));
            if (floor == null) return;
            var node = json.createObjectNode().put("id", r.getString("node_id")).put("name", r.getString("node_name"))
                    .put("zone", r.getString("zone_id")).put("x", r.getDouble("pos_x")).put("z", r.getDouble("pos_z"));
            if (r.getString("kind") != null) node.put("kind", r.getString("kind"));
            if (r.getBoolean("navigation_disabled")) node.put("navigationDisabled", true);
            floor.nodes().add(node);
        });
        db.sql("""
                SELECT floor_no,node_id FROM route_node WHERE snapshot_id=? AND start_order IS NOT NULL
                AND navigation_disabled=FALSE AND node_id<>'east-stair-start' ORDER BY start_order
                """).param(key).query(r -> {
            Floor floor = floors.get(r.getInt(1));
            if (floor != null) floor.startIds().add(r.getString(2));
        });
        db.sql("""
                SELECT e.* FROM route_edge e WHERE e.snapshot_id=? AND NOT EXISTS (
                    SELECT 1 FROM closed_passage p WHERE p.snapshot_id=e.snapshot_id
                    AND p.floor_no=e.floor_no AND p.edge_no=e.edge_no)
                ORDER BY e.edge_no
                """).param(key).query(r -> {
            Floor floor = floors.get(r.getInt("floor_no"));
            if (floor == null) return;
            String a = r.getString("from_id"), b = r.getString("to_id");
            Double weight = r.getObject("weight_override", Double.class);
            floor.edges().add(weight == null ? List.of(a, b) : List.of(a, b, weight));
        });
        db.sql("SELECT * FROM facility WHERE snapshot_id=? ORDER BY sort_no").param(key).query(r -> {
            Floor floor = floors.get(r.getInt("floor_no"));
            if (floor == null) return;
            var facility = shape(r, "shape_json").put("id", r.getString("facility_id"))
                    .put("kind", r.getString("kind")).put("name", r.getString("facility_name"))
                    .put("zone", r.getString("zone_id"));
            if (r.getBoolean("navigation_disabled")) facility.put("navigationDisabled", true);
            floor.facilities().add(facility);
        });
    }

    private List<ObjectNode> connections(String key, Map<Integer, Floor> floors) {
        Map<String, ObjectNode> result = new LinkedHashMap<>();
        db.sql("""
                SELECT c.*, s.floor_no, s.node_id FROM floor_connector c JOIN connector_stop s
                ON c.snapshot_id=s.snapshot_id AND c.connector_id=s.connector_id
                WHERE c.snapshot_id=? ORDER BY c.sort_no,c.connector_id,s.stop_order
                """).param(key).query(r -> {
            String id = r.getString("connector_id"), node = r.getString("node_id");
            int n = r.getInt("floor_no");
            var link = result.get(id);
            if (link == null) {
                link = json.createObjectNode().put("id", id).put("name", r.getString("connector_name"))
                        .put("weight", r.getDouble("route_weight")).put("kind", r.getString("kind"));
                link.putArray("stops");
                if (r.getBoolean("is_locked")) link.put("locked", true);
                if (r.getString("disabled_reason") != null) link.put("disabledReason", r.getString("disabled_reason"));
                result.put(id, link);
            }
            Floor floor = floors.get(n);
            if (floor != null && !floor.startIds().contains(node)) link.put("locked", true);
            if (floor != null) link.withArray("stops").addObject().put("floor", n).put("nodeId", node);
        });
        return result.values().stream().filter(c -> c.get("stops").size() >= 2).toList();
    }

    private List<ObjectNode> changes(Building b) {
        return db.sql("""
                SELECT p.*,r.revision FROM place_change p JOIN catalog_revision r ON r.snapshot_id=p.snapshot_id
                WHERE r.building_id=? AND r.revision<=? AND EXISTS (
                    SELECT 1 FROM map_release m WHERE m.snapshot_id=r.snapshot_id)
                ORDER BY r.revision,p.old_floor,p.old_room_id
                """).param(b.id()).param(b.revision()).query((r, i) -> {
            var change = json.createObjectNode().put("revision", r.getLong("revision"))
                    .put("from", r.getInt("old_floor") + ":" + r.getString("old_room_id"))
                    .put("kind", r.getString("change_kind")).put("note", r.getString("note"));
            if (r.getString("new_room_id") != null)
                change.put("to", r.getInt("new_floor") + ":" + r.getString("new_room_id"));
            return change;
        }).list();
    }
}
