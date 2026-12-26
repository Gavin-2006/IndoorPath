package com.indoorpath.catalog;

import java.math.BigDecimal;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import com.indoorpath.catalog.RoomOutline.Point;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
class DraftEditor {
    static final String ID = "[\\p{L}\\p{N}_-]+";
    private final JdbcClient db;
    private final ObjectMapper json;
    private final ReleaseChecks checks;
    private final FloorObjects objects;
    private final RoutePoints points;

    DraftEditor(JdbcClient db, ObjectMapper json, ReleaseChecks checks, FloorObjects objects, RoutePoints points) {
        this.points = points;
        this.db = db;
        this.json = json;
        this.checks = checks;
        this.objects = objects;
    }

    record Door(@NotBlank @Size(max=48) String zone, @NotBlank @Size(max=96) String anchor,
                @NotNull Double doorX, @NotNull Double doorZ, @NotNull Double x, @NotNull Double z,
                @Positive @NotNull Double width, @Positive @NotNull Double depth,
                @NotNull @Pattern(regexp="north|south|east|west") String doorSide,
                @Size(min=4,max=48) List<@Valid @NotNull Point> outline) {}
    record NewRoom(@NotBlank @Size(max=96) @Pattern(regexp=ID) String id,
                   @NotBlank @Size(max=64) String code, @NotBlank @Size(max=160) String name,
                   @NotBlank @Size(max=255) String source, @NotNull @Valid Door location,
                   @NotNull Boolean numbered, Boolean verified, Boolean purposeUncertain, @Size(max=160) String purpose,
                   @Positive @Digits(integer=8,fraction=4) BigDecimal area,
                   @Size(max=32) List<@NotBlank @Size(max=64) String> tags) {}
    record RoomPatch(@Size(max=64) String code, @Size(max=160) String name, @Size(max=255) String source,
                     @Valid Door location, Boolean numbered, Boolean verified, Boolean purposeUncertain, @Size(max=160) String purpose,
                     @Positive @Digits(integer=8,fraction=4) BigDecimal area,
                     @Size(max=32) List<@NotBlank @Size(max=64) String> tags) {}
    record RoomChange(@NotBlank @Size(max=96) @Pattern(regexp=ID) String id, @NotNull @Valid RoomPatch patch) {}
    record RoomBatch(@NotNull @Size(max=500) List<@Valid @NotNull NewRoom> add,
                     @NotNull @Size(max=500) List<@Valid @NotNull RoomChange> update,
                     @NotNull @Size(max=500) List<@NotBlank @Size(max=96) @Pattern(regexp=ID) String> remove,
                     @Valid FloorObjects.Changes objects) {}
    record NewFloor(@Min(2) @Max(200) int floor, @NotBlank @Size(max=32) String label) {}
    record FloorPatch(@Size(max=32) String label, Boolean navigable, @Size(max=96) String defaultStartId,
                      @Size(max=96) String defaultRoomId) {}
    record Closure(@NotNull Boolean closed, @Size(max=255) String reason) {}
    record Edge(@Positive int floor, @NotNull @PositiveOrZero Integer edge) {}
    record PassageBatch(@NotNull @Valid Closure change,
                        @NotNull @Size(max=500) List<@Valid @NotNull Edge> edges,
                        @NotNull @Size(max=500) List<@NotBlank @Size(max=96) @Pattern(regexp=ID) String> connectors) {}
    record Stop(@Positive int floor, @NotBlank @Size(max=96) String nodeId) {}
    record Connector(@NotBlank @Size(max=96) @Pattern(regexp=ID) String id,
                     @NotBlank @Size(max=128) String name, @NotNull @Pattern(regexp="stairs|lift") String kind,
                     @Positive @NotNull Double weight, @NotNull @Valid Stop from, @NotNull @Valid Stop to) {}

    private static void require(boolean ok) {
        if (!ok) throw new ApiException(ApiError.INVALID_REQUEST);
    }

    private static void found(boolean ok) {
        if (!ok) throw new ApiException(ApiError.NOT_FOUND);
    }

    private static void finite(double... values) {
        for (double n : values) require(Double.isFinite(n));
    }

    private static void verifyText(String... fields) {
        for (var value : fields) if (value != null) require(!value.isBlank() && value.equals(value.strip()));
    }

    private boolean exists(String sql, Object... args) {
        return !db.sql(sql).params(args).query(Integer.class).list().isEmpty();
    }

    private void checkRoom(String key, int floor, String id, String code, boolean adding) {
        verifyText(code);
        if (exists("""
                SELECT 1 FROM room WHERE snapshot_id=? AND floor_no=? AND (? OR room_id<>?)
                    AND (room_id=? OR room_code=? OR room_id=? OR room_code=?)
                """, key, floor, adding, id, id, code, code, id)) throw new ApiException(ApiError.ROOM_CONFLICT);
    }

    private String shape(String key, int floor, Door d) {
        finite(d.x, d.z, d.width, d.depth, d.doorX, d.doorZ);
        var bounds = db.sql("""
                SELECT f.layout_json FROM floor_zone z JOIN route_node n ON z.snapshot_id=n.snapshot_id AND z.floor_no=n.floor_no
                JOIN floor_plan f ON f.snapshot_id=z.snapshot_id AND f.floor_no=z.floor_no
                WHERE z.snapshot_id=? AND z.floor_no=? AND z.zone_id=? AND n.node_id=? AND n.navigation_disabled=FALSE
                """).params(key, floor, d.zone, d.anchor).query(String.class).optional()
                .map(layout -> json.readTree(layout).path("bounds"))
                .orElseThrow(() -> new ApiException(ApiError.INVALID_ANCHOR));
        require(d.x - d.width / 2 >= bounds.path("minX").asDouble() - 1e-7
                && d.x + d.width / 2 <= bounds.path("maxX").asDouble() + 1e-7
                && d.z - d.depth / 2 >= bounds.path("minZ").asDouble() - 1e-7
                && d.z + d.depth / 2 <= bounds.path("maxZ").asDouble() + 1e-7);
        var shape = json.createObjectNode().put("x", d.x).put("z", d.z).put("width", d.width)
                .put("depth", d.depth).put("doorSide", d.doorSide);
        RoomOutline.append(json, shape, d);
        return shape.toString();
    }

    void saveRooms(String key, int floor, RoomBatch changes) {
        Set<String> ids = new HashSet<>();
        for (var id : changes.remove) require(ids.add(id));
        for (var r : changes.update) require(ids.add(r.id));
        for (var r : changes.add) require(ids.add(r.id));
        int count = ids.size() + (changes.objects == null ? 0 : changes.objects.size());
        require(count > 0 && count <= 500);
        var graph = changes.objects == null ? null : changes.objects.graph();
        if (graph != null) {
            require(changes.objects.nodes().isEmpty());
            points.put(key, floor, graph);
        }
        for (var id : changes.remove) removeRoom(key, floor, id);
        // Release changed codes inside this transaction so two rooms can trade door numbers.
        for (var r : changes.update) if (r.patch.code != null) {
            found(db.sql("UPDATE room SET room_code=? WHERE snapshot_id=? AND floor_no=? AND room_id=?")
                    .params(java.util.UUID.randomUUID().toString(), key, floor, r.id).update() == 1);
        }
        for (var r : changes.update) changeRoom(key, floor, r.id, r.patch);
        for (var r : changes.add) addRoom(key, floor, r);
        if (changes.objects != null) objects.save(key, floor, changes.objects);
        if (graph != null) points.finish(key, floor, graph);
    }

    private static void checkPurpose(Boolean uncertain, String purpose) {
        verifyText(purpose);
        if (Boolean.TRUE.equals(uncertain)) require(purpose == null);
        if (Boolean.FALSE.equals(uncertain)) require(purpose != null);
    }

    void addRoom(String key, int floor, NewRoom r) {
        checkPurpose(r.purposeUncertain, r.purpose);
        checkRoom(key, floor, r.id, r.code, true);
        Door d = r.location;
        String shape = shape(key, floor, d);
        int order = db.sql("SELECT COALESCE(MAX(sort_no),-1)+1 FROM room WHERE snapshot_id=? AND floor_no=?")
                .params(key, floor).query(Integer.class).single();
        db.sql("""
                INSERT INTO room (snapshot_id,floor_no,room_id,room_code,room_name,source_ref,numbered,
                  verified,purpose_uncertain,room_purpose,area_sqm,tags_json,zone_id,anchor_id,door_x,door_z,shape_json,sort_no)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """).params(key, floor, r.id, r.code, r.name, r.source, r.numbered, Boolean.TRUE.equals(r.verified), r.purpose == null, r.purpose,
                r.area, json.writeValueAsString(r.tags == null ? List.of() : r.tags),
                d.zone, d.anchor, d.doorX, d.doorZ, shape, order).update();
    }

    void changeRoom(String key, int floor, String id, RoomPatch p) {
        require(p.code != null || p.name != null || p.source != null || p.location != null
                || p.numbered != null || p.verified != null || p.purposeUncertain != null || p.purpose != null
                || p.area != null || p.tags != null);
        verifyText(p.name, p.source);
        checkPurpose(p.purposeUncertain, p.purpose);
        boolean updatePurpose = p.purposeUncertain != null || p.purpose != null;
        // Legacy maps sometimes stored the pending status as part of the name.
        String name = p.name;
        if (p.purpose != null) {
            String code = p.code;
            if (name == null || code == null) {
                record Label(String name, String code) {}
                var old = db.sql("SELECT room_name,room_code FROM room WHERE snapshot_id=? AND floor_no=? AND room_id=?")
                        .params(key, floor, id).query((rs, i) -> new Label(rs.getString(1), rs.getString(2)))
                        .optional().orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
                if (name == null) name = old.name();
                if (code == null) code = old.code();
            }
            name = name.replaceFirst("（具体用途待核实）$", "").strip();
            if (name.isEmpty() || "用途待核实".equals(name)) name = code;
        }
        if (p.code != null) checkRoom(key, floor, id, p.code, false);
        Door d = p.location;
        // Metadata-only edits leave the original polygon and multipart geometry intact.
        found(db.sql("""
                UPDATE room SET room_code=COALESCE(?,room_code),room_name=COALESCE(?,room_name),
                    source_ref=COALESCE(?,source_ref),numbered=COALESCE(?,numbered),verified=COALESCE(?,verified),
                    purpose_uncertain=CASE WHEN ? THEN ? ELSE purpose_uncertain END,
                    room_purpose=CASE WHEN ? THEN ? ELSE room_purpose END,area_sqm=COALESCE(?,area_sqm),
                    tags_json=COALESCE(?,tags_json),zone_id=COALESCE(?,zone_id),anchor_id=COALESCE(?,anchor_id),
                    door_x=COALESCE(?,door_x),door_z=COALESCE(?,door_z),shape_json=COALESCE(?,shape_json)
                WHERE snapshot_id=? AND floor_no=? AND room_id=?
                """).params(p.code, name, p.source, p.numbered, p.verified,
                updatePurpose, p.purpose == null, updatePurpose, p.purpose, p.area,
                p.tags == null ? null : json.writeValueAsString(p.tags), d == null ? null : d.zone,
                d == null ? null : d.anchor, d == null ? null : d.doorX, d == null ? null : d.doorZ,
                d == null ? null : shape(key, floor, d), key, floor, id).update() == 1);
    }

    void removeRoom(String key, int floor, String id) {
        found(db.sql("DELETE FROM room WHERE snapshot_id=? AND floor_no=? AND room_id=?")
                .params(key, floor, id).update() == 1);
    }

    private int lastFloor(String key) {
        return db.sql("SELECT MAX(floor_no) FROM floor_plan WHERE snapshot_id=?").param(key).query(Integer.class).single();
    }

    void addFloor(String key, NewFloor f) {
        if (f.floor != lastFloor(key) + 1) ReleaseChecks.invalidFloor();
        db.sql("INSERT INTO floor_plan (snapshot_id,floor_no,floor_label,navigable) VALUES (?,?,?,FALSE)")
                .params(key, f.floor, f.label).update();
    }

    void changeFloor(String key, int floor, FloorPatch f) {
        require(f.label != null || f.navigable != null || f.defaultStartId != null || f.defaultRoomId != null);
        verifyText(f.label, f.defaultStartId, f.defaultRoomId);
        if (floor == 1 && Boolean.FALSE.equals(f.navigable)) ReleaseChecks.invalidFloor();
        if (Boolean.TRUE.equals(f.navigable) && !exists("""
                SELECT 1 FROM floor_plan WHERE snapshot_id=? AND floor_no=? AND layout_json IS NOT NULL
                """, key, floor)) ReleaseChecks.invalidFloor();
        found(db.sql("""
                UPDATE floor_plan SET floor_label=COALESCE(?,floor_label),navigable=COALESCE(?,navigable),
                    default_start_id=COALESCE(?,default_start_id),default_room_id=COALESCE(?,default_room_id)
                WHERE snapshot_id=? AND floor_no=?
                """).params(f.label, f.navigable, f.defaultStartId, f.defaultRoomId, key, floor).update() == 1);
    }

    void removeFloor(String key, int floor) {
        if (floor <= 1 || floor != lastFloor(key) || exists("""
                SELECT 1 FROM floor_plan WHERE snapshot_id=? AND floor_no=? AND (navigable OR model_id IS NOT NULL)
                """, key, floor)) ReleaseChecks.invalidFloor();
        found(db.sql("DELETE FROM floor_plan WHERE snapshot_id=? AND floor_no=?").params(key, floor).update() == 1);
    }

    void addModel(String key, int floor, FloorModel model) {
        var bounds = model.bounds();
        finite(bounds.minX(), bounds.minZ(), bounds.maxX(), bounds.maxZ());
        require(bounds.minX() < bounds.maxX() && bounds.minZ() < bounds.maxZ());
        for (var c : model.corridors()) finite(c.x(), c.z(), c.width(), c.depth());
        var layout = json.createObjectNode().put("isDemo", false);
        layout.set("bounds", json.valueToTree(bounds));
        layout.set("corridors", json.valueToTree(model.corridors()));
        layout.putArray("labels");
        if (db.sql("""
                UPDATE floor_plan SET model_id=?,layout_json=?
                WHERE snapshot_id=? AND floor_no=? AND model_id IS NULL
                """).params(model.modelId(), layout.toString(), key, floor).update() != 1)
            ReleaseChecks.invalidFloor();
        Set<String> zones = new HashSet<>(), nodes = new HashSet<>();
        for (var z : model.zones()) {
            finite(z.x(), z.z());
            require(zones.add(z.id()));
            db.sql("INSERT INTO floor_zone (snapshot_id,floor_no,zone_id,zone_name,label_json) VALUES (?,?,?,?,?)")
                    .params(key, floor, z.id(), z.name(), json.writeValueAsString(z)).update();
        }
        int start = 0;
        for (var n : model.nodes()) {
            require(nodes.add(n.id()) && zones.contains(n.zone()));
            finite(n.x(), n.z());
            boolean disabled = n.disabled() || n.id().equals("east-stair-start")
                    || (floor == 1 && n.id().equals("central-stair-start"));
            if (disabled && n.start()) throw new ApiException(ApiError.RESTRICTED_PASSAGE);
            db.sql("""
                    INSERT INTO route_node (snapshot_id,floor_no,node_id,zone_id,node_name,kind,pos_x,pos_z,
                        sort_no,start_order,navigation_disabled) VALUES (?,?,?,?,?,?,?,?,?,?,?)
                    """).params(key, floor, n.id(), n.zone(), n.name(), n.kind(), n.x(), n.z(),
                    nodes.size()-1, n.start() ? start++ : null, disabled).update();
        }
        require(start > 0);
        var adjacency = new HashMap<String,Set<String>>();
        for (var node : nodes) adjacency.put(node, new HashSet<>());
        int index = 0;
        for (var e : model.edges()) {
            require(nodes.contains(e.from()) && nodes.contains(e.to()) && !e.from().equals(e.to())
                    && adjacency.get(e.from()).add(e.to()));
            adjacency.get(e.to()).add(e.from());
            if (e.weight() != null) finite(e.weight());
            db.sql("""
                    INSERT INTO route_edge (snapshot_id,floor_no,edge_no,from_id,to_id,weight_override)
                    VALUES (?,?,?,?,?,?)
                    """).params(key, floor, index++, e.from(), e.to(), e.weight()).update();
        }
        // Validate the surveyed graph before applying any temporary closures.
        var queue = new ArrayDeque<String>();
        queue.add(model.nodes().getFirst().id());
        while (!queue.isEmpty()) {
            var next = adjacency.remove(queue.removeFirst());
            if (next != null) queue.addAll(next);
        }
        require(adjacency.isEmpty());
    }

    void passage(String key, int floor, int edge, Closure c) {
        require(!c.closed || (c.reason != null && !c.reason.isBlank()));
        found(exists("SELECT 1 FROM route_edge WHERE snapshot_id=? AND floor_no=? AND edge_no=?", key, floor, edge));
        db.sql("DELETE FROM closed_passage WHERE snapshot_id=? AND floor_no=? AND edge_no=?")
                .params(key, floor, edge).update();
        if (c.closed) db.sql("INSERT INTO closed_passage (snapshot_id,floor_no,edge_no,reason) VALUES (?,?,?,?)")
                .params(key, floor, edge, c.reason).update();
    }

    void connector(String key, String id, Closure c) {
        if (LiftCars.IDS.contains(id)) LiftCars.separate(db, key);
        require(!c.closed || (c.reason != null && !c.reason.isBlank()));
        found(exists("SELECT 1 FROM floor_connector WHERE snapshot_id=? AND connector_id=?", key, id));
        if (!c.closed) checks.checkConnector(key, id);
        db.sql("UPDATE floor_connector SET is_locked=?,disabled_reason=? WHERE snapshot_id=? AND connector_id=?")
                .params(c.closed, c.closed ? c.reason : null, key, id).update();
    }

    void addConnector(String key, Connector c) {
        require(!LiftCars.IDS.contains(c.id) && !LiftCars.GROUP.equals(c.id));
        finite(c.weight);
        require(c.from.floor < c.to.floor && (!"stairs".equals(c.kind) || c.from.floor + 1 == c.to.floor));
        if (exists("""
                SELECT 1 FROM connector_stop a JOIN connector_stop b
                ON a.snapshot_id=b.snapshot_id AND a.connector_id=b.connector_id
                WHERE a.snapshot_id=? AND a.floor_no=? AND a.node_id=? AND b.floor_no=? AND b.node_id=?
                """, key, c.from.floor, c.from.nodeId, c.to.floor, c.to.nodeId))
            throw new ApiException(ApiError.CONFLICT);
        int order = db.sql("SELECT COALESCE(MAX(sort_no),-1)+1 FROM floor_connector WHERE snapshot_id=?")
                .param(key).query(Integer.class).single();
        db.sql("""
                INSERT INTO floor_connector (snapshot_id,connector_id,connector_name,kind,route_weight,is_locked,sort_no)
                VALUES (?,?,?,?,?,FALSE,?)
                """).params(key, c.id, c.name, c.kind, c.weight, order).update();
        int index = 0;
        for (var s : List.of(c.from, c.to)) {
            if (!exists("SELECT 1 FROM route_node WHERE snapshot_id=? AND floor_no=? AND node_id=?",
                    key, s.floor, s.nodeId)) throw new ApiException(ApiError.RESTRICTED_PASSAGE);
            db.sql("""
                    INSERT INTO connector_stop (snapshot_id,connector_id,floor_no,node_id,stop_order)
                    VALUES (?,?,?,?,?)
                    """).params(key, c.id, s.floor, s.nodeId, index++).update();
        }
        checks.checkConnector(key, c.id);
    }
}
