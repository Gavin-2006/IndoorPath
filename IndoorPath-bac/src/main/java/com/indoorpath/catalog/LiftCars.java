package com.indoorpath.catalog;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.node.ObjectNode;

// Keep old published snapshots immutable. Materialize independent rows only on a draft write.
final class LiftCars {
    static final String GROUP = "central-lifts";
    static final List<String> IDS = List.of("central-lift-a", "central-lift-b");

    static List<ObjectNode> expand(List<ObjectNode> links, Map<Integer, CatalogService.Floor> floors) {
        var result = new ArrayList<ObjectNode>();
        for (var link : links) {
            String key = link.path("id").asString();
            if (!GROUP.equals(key) && !IDS.contains(key)) {
                result.add(link);
                continue;
            }
            for (String id : GROUP.equals(key) ? IDS : List.of(key)) {
                var car = link.deepCopy().put("id", id).put("name", name(id));
                String facility = id.substring("central-".length());
                var stops = car.putArray("stops");
                for (var s : link.path("stops")) {
                    int level = s.path("floor").asInt();
                    var floor = floors.get(level);
                    var door = floor.facilities().stream()
                            .filter(f -> facility.equals(f.path("id").asString()) && "lift".equals(f.path("kind").asString()))
                            .findFirst().orElse(null);
                    if (door == null || door.path("navigationDisabled").asBoolean(false)) continue;
                    String node = door.path("nodeId").asString(s.path("nodeId").asString());
                    if (floor.startIds().contains(node) && floor.nodes().stream().anyMatch(n ->
                            node.equals(n.path("id").asString()) && "lift".equals(n.path("kind").asString(""))))
                        stops.addObject().put("floor",level).put("nodeId",node);
                }
                if (stops.size() >= 2) result.add(car);
            }
        }
        return result;
    }

    private static String name(String id) {
        return "中央电梯 " + (id.endsWith("-a") ? "A" : "B");
    }

    // The connector FK must follow the binding too. Otherwise an old lobby
    // point stays undeletable even after both cars have moved off it.
    static void bind(JdbcClient db, String snapshot, int floor, String facility, String node) {
        String id = "central-" + facility;
        if (!IDS.contains(id) || floor < 1 || floor > 8) return;
        separate(db, snapshot);
        boolean surveyed = db.sql("""
                SELECT 1 FROM floor_connector c JOIN catalog_revision r ON c.snapshot_id=r.snapshot_id
                WHERE c.snapshot_id=? AND c.connector_id=? AND r.building_id='shuangli' AND c.kind='lift'
                """).params(snapshot, id).query(Integer.class).optional().isPresent();
        if (!surveyed) return;
        db.sql("DELETE FROM connector_stop WHERE snapshot_id=? AND connector_id=? AND floor_no=?")
                .params(snapshot, id, floor).update();
        if (!node.isEmpty()) {
            db.sql("""
                    INSERT INTO connector_stop(snapshot_id,connector_id,floor_no,node_id,stop_order)
                    VALUES (?,?,?,?,?)
                    """).params(snapshot, id, floor, node, floor - 1).update();
        }
    }

    static void separate(JdbcClient db, String snapshot) {
        boolean legacy = db.sql("""
                SELECT 1 FROM floor_connector c JOIN catalog_revision r ON c.snapshot_id=r.snapshot_id
                WHERE c.snapshot_id=? AND c.connector_id=? AND r.building_id='shuangli' AND c.kind='lift'
                """).params(snapshot,GROUP).query(Integer.class).optional().isPresent();
        if (!legacy) return;
        for (String id : IDS) {
            db.sql("""
                    INSERT INTO floor_connector(snapshot_id,connector_id,connector_name,kind,route_weight,is_locked,disabled_reason,sort_no)
                    SELECT snapshot_id,?,?,kind,route_weight,is_locked,disabled_reason,sort_no
                    FROM floor_connector WHERE snapshot_id=? AND connector_id=?
                    """).params(id,name(id),snapshot,GROUP).update();
            db.sql("""
                    INSERT INTO connector_stop(snapshot_id,connector_id,floor_no,node_id,stop_order)
                    SELECT snapshot_id,?,floor_no,node_id,floor_no-1 FROM connector_stop WHERE snapshot_id=? AND connector_id=?
                    """).params(id,snapshot,GROUP).update();
        }
        db.sql("DELETE FROM connector_stop WHERE snapshot_id=? AND connector_id=?").params(snapshot,GROUP).update();
        db.sql("DELETE FROM floor_connector WHERE snapshot_id=? AND connector_id=?").params(snapshot,GROUP).update();
    }
}
