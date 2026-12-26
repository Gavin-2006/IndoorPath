package com.indoorpath.catalog;

import java.util.LinkedHashMap;
import java.util.Map;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
class ReleaseChecks {
    private final JdbcClient db;
    private final CatalogService catalog;

    ReleaseChecks(JdbcClient db, CatalogService catalog) {
        this.db = db;
        this.catalog = catalog;
    }

    void validate(CatalogService.Building version) {
        var preview = catalog.preview(version);
        var levels = preview.manifest().levels();
        if (levels.isEmpty() || !levels.getFirst().navigable()) invalidFloor();
        int expected = 1;
        for (var level : levels) {
            if (level.floor() != expected++) invalidFloor();
            if (!level.navigable()) continue;
            var f = preview.floors().stream().filter(x -> x.building().get("floor").asInt() == level.floor())
                    .findFirst().orElseThrow(() -> new ApiException(ApiError.INVALID_FLOOR));
            if (f.defaultStartId() == null || !f.startIds().contains(f.defaultStartId())
                    || f.rooms().stream().noneMatch(r -> r.get("id").asString().equals(f.defaultRoomId())))
                invalidFloor();
        }
        // Closing a passage can legitimately make a destination unreachable. Never invent a detour.
        for (String id : db.sql("SELECT connector_id FROM floor_connector WHERE snapshot_id=? AND is_locked=FALSE")
                .param(version.snapshotId()).query(String.class).list()) {
            checkConnector(version.snapshotId(), id);
        }
    }

    static void invalidFloor() {
        throw new ApiException(ApiError.INVALID_FLOOR);
    }

    void checkConnector(String key, String id) {
        var stairs = new java.util.HashSet<String>();
        var stops = db.sql("""
                SELECT s.floor_no,n.node_id,n.kind,n.start_order,n.navigation_disabled,c.kind
                FROM connector_stop s JOIN floor_connector c
                    ON s.snapshot_id=c.snapshot_id AND s.connector_id=c.connector_id
                JOIN route_node n ON s.snapshot_id=n.snapshot_id AND s.floor_no=n.floor_no AND s.node_id=n.node_id
                WHERE s.snapshot_id=? AND s.connector_id=?
                """).params(key, id).query((r,i) -> {
            String node = r.getString(2);
            if ("stairs".equals(r.getString(6))) stairs.add(node);
            return r.getObject(4) != null && !r.getBoolean(5) && r.getString(6).equals(r.getString(3))
                    && !node.equals("east-stair-start")
                    && !(r.getInt(1) == 1 && (node.equals("central-stair-start") || id.equals("central-stairs")))
                    && !(r.getInt(1) > 5 && (node.equals("west-stair-start") || id.equals("west-stairs")))
                    && !(r.getInt(1) > 2 && (node.equals("hall-stair-start") || id.equals("hall-stairs")));
        }).list();
        // A new connector ID cannot turn a west landing into a central one.
        boolean mixed = stairs.size() > 1 && (stairs.contains("west-stair-start")
                || stairs.contains("hall-stair-start") || stairs.contains("central-stair-start"));
        if (mixed || stops.size() < 2 || stops.contains(false))
            throw new ApiException(ApiError.RESTRICTED_PASSAGE);
    }

    private record Key(int floor, String id) {}
    private record Place(String code, String name, String zone, String anchor, double x, double z, String purpose) {
        String title() { return code.equals(name) ? code : code + " " + name; }
    }

    private Map<Key, Place> rooms(String key) {
        Map<Key, Place> result = new LinkedHashMap<>();
        db.sql("""
                SELECT floor_no,room_id,room_code,room_name,zone_id,anchor_id,door_x,door_z,room_purpose
                FROM room WHERE snapshot_id=? ORDER BY floor_no,sort_no
                """).param(key).query(r -> {
            result.put(new Key(r.getInt(1), r.getString(2)), new Place(r.getString(3), r.getString(4),
                    r.getString(5), r.getString(6), r.getDouble(7), r.getDouble(8), r.getString(9)));
        });
        return result;
    }

    // Compare complete inventories, including temporarily closed floors, to the last live map.
    // A rollback uses the very same comparison, never the target version's outdated change list.
    void recordRoomChanges(String base, String key) {
        var before = rooms(base);
        var after = rooms(key);
        for (var entry : before.entrySet()) {
            Key k = entry.getKey();
            Place old = entry.getValue(), now = after.remove(k);
            if (old.equals(now)) continue;
            String kind, note;
            if (now == null) {
                kind = "deleted";
                note = old.title() + " 已从房间目录移除。";
            } else if (old.x != now.x || old.z != now.z || !old.zone.equals(now.zone)) {
                kind = "moved";
                note = now.title() + " 的位置变了，请重新确认目的地。";
            } else {
                kind = "updated";
                if (!old.title().equals(now.title())) note = old.title() + " 现为 " + now.title() + "。";
                else if (!java.util.Objects.equals(old.purpose, now.purpose))
                    note = now.title() + (now.purpose == null ? " 的用途待确认。" : " 现在用于" + now.purpose + "。");
                else note = now.title() + " 的路线有调整。";
            }
            change(key, k, kind, note);
        }
        for (var entry : after.entrySet()) {
            change(key, entry.getKey(), "updated", "房间目录新增了 " + entry.getValue().title() + "。");
        }
    }

    private void change(String key, Key k, String kind, String note) {
        boolean deleted = "deleted".equals(kind);
        db.sql("""
                INSERT INTO place_change (snapshot_id,old_floor,old_room_id,change_kind,new_floor,new_room_id,note)
                VALUES (?,?,?,?,?,?,?)
                """).params(key, k.floor, k.id, kind, deleted ? null : k.floor, deleted ? null : k.id, note).update();
    }
}
