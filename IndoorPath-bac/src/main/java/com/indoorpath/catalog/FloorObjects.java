package com.indoorpath.catalog;

import com.indoorpath.catalog.RoomOutline.Point;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

// Structural facilities have their own table. Furniture and slabs live in the floor layout.
// Only the submitted objects are changed, retaining surveyed metadata and passage restrictions.
@Component
final class FloorObjects {
    private final JdbcClient db;
    private final ObjectMapper json;

    FloorObjects(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    private static final String TYPES = "lift|stairs|curved-stairs|exit|water-dispenser|bin|table|equipment|corridor";
    record Key(@NotBlank @Pattern(regexp=TYPES) String kind,
               @NotBlank @Size(max=96) @Pattern(regexp=DraftEditor.ID) String id) {}
    record Item(@Valid @NotNull Key key, @NotBlank @Size(max=160) String name,
                @NotNull Double x, @NotNull Double z, @NotNull @Positive Double width, @NotNull @Positive Double depth,
                @Size(max=48) String zone, @Pattern(regexp="north|east|south|west") String facing,
                @Size(max=96) String nodeId, @Size(min=4,max=4) List<@Valid @NotNull Point> curve,
                @Positive Double treadWidth, @Pattern(regexp="lower|upper") String landing) {}
    record NodeMove(@NotBlank @Size(max=96) String id, @NotNull Double x, @NotNull Double z) {}
    record Changes(@NotNull @Size(max=500) List<@Valid @NotNull Item> put,
                   @NotNull @Size(max=500) List<@Valid @NotNull Key> remove,
                   @Size(max=500) List<@Valid @NotNull NodeMove> nodes,
                   @Valid RoutePoints.Changes graph) {
        Changes {
            if (nodes == null) nodes = List.of();
        }
        int size() { return put.size() + remove.size() + nodes.size() + (graph == null ? 0 : graph.size()); }
    }

    private static void check(boolean allowed) {
        if (!allowed) throw new ApiException(ApiError.INVALID_REQUEST);
    }

    private Map<String,ObjectNode> entries(ObjectNode layout, String field) {
        var result = new LinkedHashMap<String,ObjectNode>();
        for (var element : layout.path(field)) {
            var value = (ObjectNode) element;
            String id = value.path("id").asString("slab-" + result.size());
            check(result.put(id, value) == null);
        }
        return result;
    }

    void save(String snapshot, int floor, Changes changes) {
        var layout = db.sql("SELECT layout_json FROM floor_plan WHERE snapshot_id=? AND floor_no=? AND layout_json IS NOT NULL")
                .params(snapshot, floor).query(String.class).optional().map(text -> (ObjectNode) json.readTree(text))
                .orElseThrow(() -> new ApiException(ApiError.INVALID_FLOOR));
        var moved = new HashSet<String>();
        for (var node : changes.nodes) {
            var bounds = layout.path("bounds");
            check(moved.add(node.id) && node.x >= bounds.path("minX").asDouble()
                    && node.x <= bounds.path("maxX").asDouble()
                    && node.z >= bounds.path("minZ").asDouble()
                    && node.z <= bounds.path("maxZ").asDouble());
            check(db.sql("""
                    UPDATE route_node SET pos_x=?, pos_z=?
                    WHERE snapshot_id=? AND floor_no=? AND node_id=? AND navigation_disabled=FALSE
                      AND start_order IS NOT NULL AND kind IN ('lift','stairs')
                    """).params(node.x, node.z, snapshot, floor, node.id).update() == 1);
        }
        if (changes.remove.isEmpty() && changes.put.isEmpty()) return;
        var furniture = entries(layout, "furniture");
        var slabs = entries(layout, "corridors");
        var touched = new HashSet<String>();
        var refLabels = new HashSet<String>();
        for (var key : changes.remove) {
            check(touched.add(key.id));
            if (isFacility(key.kind)) {
                check(db.sql("DELETE FROM facility WHERE snapshot_id=? AND floor_no=? AND facility_id=? AND kind=?")
                        .params(snapshot, floor, key.id, key.kind).update() == 1);
                if ("lift".equals(key.kind)) LiftCars.bind(db, snapshot, floor, key.id, "");
            } else if ("corridor".equals(key.kind)) {
                check(slabs.remove(key.id) != null);
            } else {
                var previous = furniture.remove(key.id);
                check(previous != null && key.kind.equals(previous.path("kind").asString()));
                refLabels.add(key.id + "-label");
            }
        }
        boolean facilityMoved = false;
        boolean slabChange = changes.remove.stream().anyMatch(k -> "corridor".equals(k.kind));
        for (var item : changes.put) {
            var key = item.key;
            check(touched.add(key.id) && item.name.equals(item.name.strip()));
            var bounds = layout.path("bounds");
            check(Double.isFinite(item.width) && Double.isFinite(item.depth)
                    && item.x - item.width / 2 >= bounds.path("minX").asDouble() - 1e-7
                    && item.x + item.width / 2 <= bounds.path("maxX").asDouble() + 1e-7
                    && item.z - item.depth / 2 >= bounds.path("minZ").asDouble() - 1e-7
                    && item.z + item.depth / 2 <= bounds.path("maxZ").asDouble() + 1e-7);
            if (isFacility(key.kind)) {
                facilityMoved |= saveFacility(snapshot, floor, item);
            } else if ("corridor".equals(key.kind)) {
                var rect = rectangle(slabs.computeIfAbsent(key.id, unused -> json.createObjectNode()), item);
                rect.put("name", item.name);
                slabChange = true;
            } else {
                var old = furniture.get(key.id);
                check(old == null || key.kind.equals(old.path("kind").asString()));
                var body = rectangle(old == null ? json.createObjectNode() : old, item);
                body.put("id", key.id).put("kind", key.kind).put("name", item.name);
                if ("water-dispenser".equals(key.kind) && !body.has("height")) body.put("height", 1.6);
                if (item.facing != null) body.put("facing", item.facing);
                furniture.put(key.id, body);
                refLabels.add(key.id + "-label");
            }
        }
        if (slabChange) {
            check(!slabs.isEmpty() && slabs.size() <= 500);
            slabs.forEach((id, value) -> value.put("id", id));
            layout.set("corridors", json.valueToTree(slabs.values()));
        }
        if (!refLabels.isEmpty()) {
            // Older maps pinned the water dispenser twice, once as a separate static label.
            var labels = json.createArrayNode();
            for (var label : layout.path("labels"))
                if (!refLabels.contains(label.path("id").asString())) labels.add(label);
            layout.set("labels", labels);
            layout.set("furniture", json.valueToTree(furniture.values()));
        }
        // Only structural changes invalidate the surveyed walls and lift doors.
        // Movable equipment is rendered in both versions of the walk-through.
        if (floor == 1 && (slabChange || changes.remove.stream().anyMatch(k -> isFacility(k.kind))
                || facilityMoved)) {
            layout.put("customLayout", true);
        }
        db.sql("UPDATE floor_plan SET layout_json=? WHERE snapshot_id=? AND floor_no=?")
                .params(layout.toString(), snapshot, floor).update();
    }

    private static boolean isFacility(String kind) {
        return "lift".equals(kind) || "stairs".equals(kind) || "curved-stairs".equals(kind) || "exit".equals(kind);
    }

    private static ObjectNode rectangle(ObjectNode shape, Item item) {
        return shape.put("x", item.x).put("z", item.z).put("width", item.width).put("depth", item.depth);
    }

    private boolean saveFacility(String snapshot, int floor, Item item) {
        String id = item.key.id;
        String kind = item.key.kind;
        record Previous(String kind, String name, boolean locked, ObjectNode shape) {}
        var previous = db.sql("SELECT * FROM facility WHERE snapshot_id=? AND floor_no=? AND facility_id=?")
                .params(snapshot, floor, id).query((r,i) -> new Previous(r.getString("kind"), r.getString("facility_name"),
                        r.getBoolean("navigation_disabled"), (ObjectNode)json.readTree(r.getString("shape_json"))))
                .optional().orElse(null);
        check(previous == null || previous.kind.equals(kind));
        check(item.zone != null && db.sql("SELECT 1 FROM floor_zone WHERE snapshot_id=? AND floor_no=? AND zone_id=?")
                .params(snapshot, floor, item.zone).query(Integer.class).optional().isPresent());
        String node = item.nodeId == null ? "" : item.nodeId;
        if (!node.isEmpty()) {
            check(!kind.equals("exit") && (previous == null || !previous.locked));
            String nodeKind = kind.equals("lift") ? "lift" : "stairs";
            boolean available = db.sql("""
                    SELECT 1 FROM route_node WHERE snapshot_id=? AND floor_no=? AND node_id=? AND kind=?
                      AND navigation_disabled=FALSE AND start_order IS NOT NULL
                    """).params(snapshot, floor, node, nodeKind).query(Integer.class).optional().isPresent();
            if (!available) throw new ApiException(ApiError.INVALID_ANCHOR);
        }
        if (kind.equals("lift") && (previous == null || !node.equals(previous.shape.path("nodeId").asString("lift-start")))) {
            LiftCars.bind(db, snapshot, floor, id, node);
        }
        check(item.facing != null);
        boolean moved = previous == null
                || previous.shape.path("x").asDouble() != item.x
                || previous.shape.path("z").asDouble() != item.z
                || previous.shape.path("width").asDouble() != item.width
                || previous.shape.path("depth").asDouble() != item.depth
                || !previous.shape.path("facing").asString(item.facing).equals(item.facing)
                || (item.curve != null && !json.valueToTree(item.curve).equals(previous.shape.path("curve")));
        var shape = rectangle(previous == null ? json.createObjectNode() : previous.shape, item);
        shape.put("facing", item.facing).put("nodeId", node);
        if (previous != null && !previous.locked && !previous.name.equals(item.name)) shape.remove("label");
        if (kind.equals("stairs"))
            shape.put("axis", Set.of("east", "west").contains(item.facing) ? "x" : "z");
        if (kind.equals("curved-stairs")) {
            check(item.curve != null && item.landing != null && item.treadWidth != null
                    && item.treadWidth <= Math.max(item.width, item.depth));
            for (Point p : item.curve)
                check(Math.abs(p.x()-item.x) <= item.width/2 + 1e-6 && Math.abs(p.z()-item.z) <= item.depth/2 + 1e-6);
            check(!item.curve.getFirst().equals(item.curve.getLast()));
            shape.set("curve", json.valueToTree(item.curve));
            shape.put("landing", item.landing).put("treadWidth", item.treadWidth);
        }
        if (previous == null) {
            int order = db.sql("SELECT COALESCE(MAX(sort_no),-1)+1 FROM facility WHERE snapshot_id=? AND floor_no=?")
                    .params(snapshot, floor).query(Integer.class).single();
            db.sql("""
                    INSERT INTO facility(snapshot_id,floor_no,facility_id,zone_id,facility_name,kind,navigation_disabled,shape_json,sort_no)
                    VALUES (?,?,?,?,?,?,FALSE,?,?)
                    """).params(snapshot, floor, id, item.zone, item.name, kind, shape.toString(), order).update();
        } else {
            db.sql("UPDATE facility SET zone_id=?,facility_name=?,shape_json=? WHERE snapshot_id=? AND floor_no=? AND facility_id=?")
                    .params(item.zone, item.name, shape.toString(), snapshot, floor, id).update();
        }
        return moved;
    }
}
