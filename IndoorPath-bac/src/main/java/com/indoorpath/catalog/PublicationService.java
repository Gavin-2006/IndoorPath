package com.indoorpath.catalog;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import com.indoorpath.audit.ChangeAudit;
import com.indoorpath.audit.ChangeAudit.Action;
import com.indoorpath.catalog.CatalogService.Building;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.PageQuery;
import com.indoorpath.web.PageResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.node.ObjectNode;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
class PublicationService {
    record Draft(String snapshotId, String baseId, long edit) {}
    record SavedRooms(Draft draft, List<ObjectNode> rooms, CatalogService.Floor floor,
                      List<Passage> passages, List<ObjectNode> connections) {}
    record Release(String snapshotId, long revision, String previousId, String restoredFrom,
                   Instant releasedAt, String actor, String evidenceRef, boolean active) {}
    record Passage(int floor, int edge, String from, String to, String reason) {}
    record Zone(int floor, String id, String name) {}
    record Preview(Draft draft, CatalogService.Snapshot map, List<Zone> zones, List<Passage> passages) {}

    private final JdbcClient db;
    private final ChangeAudit audit;
    private final CatalogService catalog;
    private final ReleaseChecks checks;
    private final DraftEditor editor;

    PublicationService(JdbcClient db, ChangeAudit audit, CatalogService catalog, ReleaseChecks checks, DraftEditor editor) {
        this.db = db;
        this.audit = audit;
        this.catalog = catalog;
        this.checks = checks;
        this.editor = editor;
    }

    record Entry(String id, String name, String snapshotId, Long revision, boolean listed,
                 String draftId, String draftName, long edit, int floors, int rooms) {}

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<Entry> buildings() {
        return db.sql("""
                SELECT b.building_id, COALESCE(r.display_name,b.building_name), a.snapshot_id, r.revision,
                       b.listed, d.snapshot_id, dr.display_name, COALESCE(d.edit_no,0),
                       (SELECT COUNT(*) FROM floor_plan f WHERE f.snapshot_id=COALESCE(d.snapshot_id,a.snapshot_id)),
                       (SELECT COUNT(*) FROM room p WHERE p.snapshot_id=COALESCE(d.snapshot_id,a.snapshot_id))
                FROM building b
                LEFT JOIN active_catalog a ON a.building_id=b.building_id
                LEFT JOIN catalog_revision r ON r.snapshot_id=a.snapshot_id
                LEFT JOIN map_draft d ON d.building_id=b.building_id
                LEFT JOIN catalog_revision dr ON dr.snapshot_id=d.snapshot_id
                ORDER BY CASE WHEN a.snapshot_id IS NULL THEN 2 WHEN b.listed THEN 0 ELSE 1 END, b.building_id
                """).query((r,i) -> new Entry(r.getString(1), r.getString(2), r.getString(3),
                        r.getObject(4, Long.class), r.getBoolean(5), r.getString(6), r.getString(7),
                        r.getLong(8), r.getInt(9), r.getInt(10))).list();
    }

    public Draft register(String id, String name, int floors) {
        try {
            db.sql("INSERT INTO building(building_id,building_name) VALUES (?,?)").params(id,name).update();
        } catch (DuplicateKeyException e) {
            throw new ApiException(ApiError.CONFLICT);
        }
        audit.record(Action.ADD_BUILDING, id, 1, "building:" + id);
        return blank(id, name, floors, 1);
    }

    private Draft blank(String building, String name, int floors, long revision) {
        String id = UUID.randomUUID().toString();
        db.sql("INSERT INTO catalog_revision(snapshot_id,building_id,revision,source_ref,display_name) VALUES (?,?,?,?,?)")
                .params(id,building,revision,"building:" + building,name).update();
        for (int n = 1; n <= floors; n++) {
            db.sql("INSERT INTO floor_plan(snapshot_id,floor_no,floor_label,navigable) VALUES (?,?,?,FALSE)")
                    .params(id,n,n+"F").update();
        }
        // A first draft references itself until its first validated release. No public pointer exists.
        db.sql("INSERT INTO map_draft(building_id,snapshot_id,base_id) VALUES (?,?,?)")
                .params(building,id,id).update();
        audit.record(Action.DRAFT, id, revision, "building:" + building);
        return new Draft(id,id,0);
    }

    public Draft rename(String building, String name, String expected, long edit) {
        String active = lock(building);
        String target = expected;
        if (expected.equals(active)) {
            if (edit != 0) throw new ApiException(ApiError.CONFLICT);
            target = create(building, active).snapshotId();
        }
        return edit(building, target, edit, Action.RENAME_BUILDING, "building:" + building,
                id -> db.sql("UPDATE catalog_revision SET display_name=? WHERE snapshot_id=?").params(name,id).update());
    }

    public void setListed(String building, String snapshot, boolean listed) {
        if (!snapshot.equals(lock(building))) throw new ApiException(ApiError.CONFLICT);
        if (db.sql("UPDATE building SET listed=? WHERE building_id=? AND listed<>?")
                .params(listed,building,listed).update() != 1) throw new ApiException(ApiError.CONFLICT);
        audit.record(listed ? Action.LIST_BUILDING : Action.HIDE_BUILDING, building,
                version(building, snapshot).revision(), snapshot);
    }

    // Serialize writers for this building, then read the latest committed draft counter.
    private String lock(String building) {
        db.sql("SELECT building_id FROM building WHERE building_id=? FOR UPDATE")
                .param(building).query(String.class).optional()
                .orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
        return db.sql("SELECT snapshot_id FROM active_catalog WHERE building_id=? FOR UPDATE")
                .param(building).query(String.class).optional().orElse(null);
    }

    private Draft draft(String building) {
        return db.sql("SELECT snapshot_id,base_id,edit_no AS edit FROM map_draft WHERE building_id=?")
                .param(building).query(Draft.class).optional().orElse(null);
    }

    private Building version(String building, String id) {
        return db.sql("""
                SELECT b.building_id,COALESCE(r.display_name,b.building_name),r.snapshot_id,r.revision
                FROM catalog_revision r JOIN building b ON b.building_id=r.building_id
                WHERE b.building_id=? AND r.snapshot_id=?
                """).params(building, id).query((r,i) ->
                new Building(r.getString(1), r.getString(2), r.getString(3), r.getLong(4)))
                .optional().orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
    }

    private void requirePublished(String building, String snapshot) {
        if (db.sql("""
                SELECT r.snapshot_id FROM catalog_revision r JOIN map_release m ON r.snapshot_id=m.snapshot_id
                WHERE r.building_id=? AND r.snapshot_id=?
                """).params(building, snapshot).query(String.class).optional().filter(snapshot::equals).isEmpty())
            throw new ApiException(ApiError.NOT_FOUND);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResult<Release> releases(String building, PageQuery page) {
        String source = """
                FROM catalog_revision r JOIN map_release m ON r.snapshot_id=m.snapshot_id
                JOIN active_catalog a ON a.building_id=r.building_id
                JOIN change_audit c ON c.resource_key=r.building_id AND c.revision=r.revision
                    AND c.action_code IN ('PUBLISH','ROLLBACK')
                WHERE r.building_id=?
                """;
        long total = db.sql("SELECT COUNT(*) " + source).param(building).query(Long.class).single();
        if (total == 0) throw new ApiException(ApiError.NOT_FOUND);
        var items = db.sql("""
                SELECT r.snapshot_id,r.revision,m.previous_id,m.restored_from,m.released_at,
                       c.actor_id,c.evidence_ref,a.snapshot_id=r.snapshot_id
                """ + source + " ORDER BY r.revision DESC LIMIT ? OFFSET ?")
                .params(building, page.size(), page.offset()).query((r,i) ->
                        new Release(r.getString(1), r.getLong(2), r.getString(3), r.getString(4),
                                r.getTimestamp(5).toInstant(), r.getString(6), r.getString(7), r.getBoolean(8))).list();
        return PageResult.of(page, items, total);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Preview inspect(String building, String published) {
        Draft current = null;
        if (published == null) {
            current = draft(building);
            if (current == null) throw new ApiException(ApiError.NOT_FOUND);
            published = current.snapshotId();
        } else {
            requirePublished(building, published);
        }
        var zones = db.sql("""
                SELECT floor_no,zone_id,zone_name FROM floor_zone WHERE snapshot_id=? ORDER BY floor_no,zone_id
                """).param(published).query((r,i) -> new Zone(r.getInt(1), r.getString(2), r.getString(3))).list();
        var passages = db.sql("""
                SELECT e.floor_no,e.edge_no,e.from_id,e.to_id,c.reason FROM route_edge e
                LEFT JOIN closed_passage c ON c.snapshot_id=e.snapshot_id
                  AND c.floor_no=e.floor_no AND c.edge_no=e.edge_no
                WHERE e.snapshot_id=? ORDER BY e.floor_no,e.edge_no
                """).param(published).query((r,i) -> new Passage(r.getInt(1), r.getInt(2), r.getString(3),
                        r.getString(4), r.getString(5))).list();
        return new Preview(current, catalog.preview(version(building, published)), zones, passages);
    }

    private void checkBase(String building, String base) {
        if (!base.equals(lock(building))) throw new ApiException(ApiError.CONFLICT);
        if (draft(building) != null) throw new ApiException(ApiError.DRAFT_EXISTS);
    }

    public Draft create(String building, String base) {
        checkBase(building, base);
        var v = copy(building, base);
        db.sql("INSERT INTO map_draft (building_id,snapshot_id,base_id) VALUES (?,?,?)")
                .params(building, v.snapshotId(), base).update();
        audit.record(Action.DRAFT, v.snapshotId(), v.revision(), base);
        return new Draft(v.snapshotId(), base, 0);
    }

    private Draft expect(String building, String id, long edit) {
        String base = lock(building);
        Draft d = draft(building);
        if (d == null || !d.snapshotId().equals(id) || !d.baseId().equals(base == null ? id : base) || d.edit() != edit)
            throw new ApiException(ApiError.CONFLICT);
        return d;
    }

    public Draft edit(String building, String id, long edit, Action action, String resource,
                      Consumer<String> operation) {
        var d = expect(building, id, edit);
        operation.accept(id);
        db.sql("UPDATE map_draft SET edit_no=edit_no+1 WHERE snapshot_id=?").param(id).update();
        audit.record(action, id, edit + 1, resource);
        return new Draft(id, d.baseId(), edit + 1);
    }

    public Draft savePassages(String building, String id, long edit, DraftEditor.PassageBatch batch) {
        var draft = expect(building, id, edit);
        int size = batch.edges().size() + batch.connectors().size();
        if (size < 1 || size > 500 || batch.edges().stream().distinct().count() != batch.edges().size()
                || batch.connectors().stream().distinct().count() != batch.connectors().size())
            throw new ApiException(ApiError.INVALID_REQUEST);
        for (var edge : batch.edges()) {
            editor.passage(id, edge.floor(), edge.edge(), batch.change());
            audit.record(Action.PASSAGE, id, edit + 1, edge.floor() + ":" + edge.edge());
        }
        for (String connector : batch.connectors()) {
            editor.connector(id, connector, batch.change());
            audit.record(Action.CONNECTOR, id, edit + 1, connector);
        }
        db.sql("UPDATE map_draft SET edit_no=edit_no+1 WHERE snapshot_id=?").param(id).update();
        return new Draft(id, draft.baseId(), edit + 1);
    }

    // One revision and a consistent read-back for the entire floor. Keep per-room audit entries.
    public SavedRooms saveRooms(String building, String id, long edit, int floor, DraftEditor.RoomBatch changes) {
        var d = expect(building, id, edit);
        editor.saveRooms(id, floor, changes);
        db.sql("UPDATE map_draft SET edit_no=edit_no+1 WHERE snapshot_id=?").param(id).update();
        String prefix = floor + ":";
        changes.remove().forEach(r -> audit.record(Action.DELETE_ROOM, id, edit + 1, prefix + r));
        changes.update().forEach(r -> audit.record(Action.EDIT_ROOM, id, edit + 1, prefix + r.id()));
        changes.add().forEach(r -> audit.record(Action.ADD_ROOM, id, edit + 1, prefix + r.id()));
        var next = new Draft(id, d.baseId(), edit + 1);
        if (changes.objects() == null) return new SavedRooms(next, catalog.readRooms(id, floor, true), null, null, null);
        changes.objects().nodes().forEach(n -> audit.record(Action.SAVE_OBJECT, id, edit + 1, prefix + "node:" + n.id()));
        changes.objects().remove().forEach(k -> audit.record(Action.DELETE_OBJECT, id, edit + 1, prefix + k.kind() + ":" + k.id()));
        changes.objects().put().forEach(i -> audit.record(Action.SAVE_OBJECT, id, edit + 1, prefix + i.key().kind() + ":" + i.key().id()));
        var graph = changes.objects().graph();
        if (graph != null) {
            graph.put().forEach(n -> audit.record(Action.SAVE_OBJECT, id, edit + 1, prefix + "node:" + n.id()));
            graph.remove().forEach(n -> audit.record(Action.DELETE_OBJECT, id, edit + 1, prefix + "node:" + n));
            if (!graph.connect().isEmpty() || !graph.disconnect().isEmpty())
                audit.record(Action.SAVE_OBJECT, id, edit + 1, prefix + "links:+" + graph.connect().size() + "/-" + graph.disconnect().size());
        }
        var preview = inspect(building,null);
        var current = preview.map().floors().stream()
                .filter(f -> f.building().path("floor").asInt() == floor).findFirst().orElseThrow();
        return new SavedRooms(next, current.rooms(), current, preview.passages(), preview.map().connections());
    }

    public void discard(String building, String id, long edit) {
        var d = expect(building, id, edit);
        var previous = version(building, id);
        boolean first = d.baseId().equals(id);
        int floors = first ? db.sql("SELECT COUNT(*) FROM floor_plan WHERE snapshot_id=?")
                .param(id).query(Integer.class).single() : 0;
        audit.record(Action.DISCARD, id, previous.revision(), d.baseId());
        db.sql("DELETE FROM map_draft WHERE snapshot_id=?").param(id).update();
        for (var table : TABLES.reversed())
            db.sql("DELETE FROM " + table.name() + " WHERE snapshot_id=?").param(id).update();
        // An unpublished building must always have an editable first map.
        if (first) blank(building, previous.name(), floors, previous.revision() + 1);
    }

    public Building publish(String building, String id, long edit, String evidence) {
        var d = expect(building, id, edit);
        var v = version(building, id);
        db.sql("DELETE FROM map_draft WHERE snapshot_id=?").param(id).update();
        return activate(v, d.baseId().equals(id) ? null : d.baseId(), null, evidence);
    }

    public Building rollback(String building, String base, String target, String evidence) {
        checkBase(building, base);
        requirePublished(building, target);
        if (base.equals(target)) throw new ApiException(ApiError.CONFLICT);
        return activate(copy(building, target), base, target, evidence);
    }

    private Building activate(Building v, String base, String restored, String evidence) {
        checks.validate(v);
        if (base != null) checks.recordRoomChanges(base, v.snapshotId());
        db.sql("INSERT INTO map_release (snapshot_id,previous_id,restored_from) VALUES (?,?,?)")
                .params(v.snapshotId(), base, restored).update();
        audit.record(restored == null ? Action.PUBLISH : Action.ROLLBACK, v.id(), v.revision(), evidence);
        if (base == null) {
            db.sql("INSERT INTO active_catalog (building_id,snapshot_id) VALUES (?,?)")
                    .params(v.id(), v.snapshotId()).update();
        } else if (db.sql("UPDATE active_catalog SET snapshot_id=? WHERE building_id=? AND snapshot_id=?")
                .params(v.snapshotId(), v.id(), base).update() != 1) throw new ApiException(ApiError.CONFLICT);
        return v;
    }

    private record Table(String name, String columns) {}
    // Parent tables first. Deltas, the publication pointer and audit entries are never cloned.
    private static final List<Table> TABLES = List.of(
            new Table("floor_plan", "floor_no, model_id, floor_label, navigable, default_start_id, default_room_id, layout_json"),
            new Table("floor_zone", "floor_no, zone_id, zone_name, label_json"),
            new Table("route_node", "floor_no, node_id, zone_id, node_name, kind, pos_x, pos_z, sort_no, start_order, navigation_disabled"),
            new Table("route_edge", "floor_no, edge_no, from_id, to_id, weight_override"),
            new Table("room", "floor_no, room_id, zone_id, room_code, original_code, room_name, numbered, anchor_id, door_x, door_z, area_sqm, verified, purpose_uncertain, room_purpose, source_ref, tags_json, shape_json, sort_no"),
            new Table("facility", "floor_no, facility_id, zone_id, facility_name, kind, navigation_disabled, shape_json, sort_no"),
            new Table("floor_connector", "connector_id, connector_name, kind, route_weight, is_locked, disabled_reason, sort_no"),
            new Table("connector_stop", "connector_id, floor_no, node_id, stop_order"),
            new Table("closed_passage", "floor_no, edge_no, reason"));

    private Building copy(String building, String source) {
        String id = UUID.randomUUID().toString();
        long next = db.sql("SELECT MAX(revision) FROM catalog_revision WHERE building_id=?")
                .param(building).query(Long.class).single() + 1;
        db.sql("INSERT INTO catalog_revision (snapshot_id,building_id,revision,source_ref,display_name) VALUES (?,?,?,?,?)")
                .params(id, building, next, source, version(building, source).name()).update();
        for (var t : TABLES) {
            db.sql("INSERT INTO " + t.name() + " (snapshot_id," + t.columns() + ") SELECT ?,"
                    + t.columns() + " FROM " + t.name() + " WHERE snapshot_id=?").params(id, source).update();
        }
        return version(building, id);
    }
}
