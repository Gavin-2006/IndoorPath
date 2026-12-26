package com.indoorpath.catalog;

import java.util.*;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class RoutePoints {
    record Point(@NotBlank @Size(max=96) @Pattern(regexp=DraftEditor.ID) String id,
                 @NotBlank @Size(max=160) String name, @NotBlank @Size(max=48) String zone,
                 @NotBlank @Pattern(regexp="entry|junction|stairs|lift|corridor") String kind,
                 @NotNull Double x, @NotNull Double z, @NotNull Boolean start, @NotNull Boolean create) {}
    record Edge(@NotBlank @Size(max=96) String from, @NotBlank @Size(max=96) String to) {
        String key() { return Operations.edge(0,from,to); }
    }
    record Changes(@NotNull @Size(max=500) List<@Valid @NotNull Point> put,
                   @NotNull @Size(max=500) List<@NotBlank @Size(max=96) String> remove,
                   @NotNull @Size(max=500) List<@Valid @NotNull Edge> connect,
                   @NotNull @Size(max=500) List<@Valid @NotNull Edge> disconnect) {
        int size() { return put.size()+remove.size()+connect.size()+disconnect.size(); }
    }

    private final JdbcClient db;
    private final ObjectMapper json;
    RoutePoints(JdbcClient db, ObjectMapper json) { this.db = db; this.json = json; }

    private static void require(boolean ok) {
        if (!ok) throw new ApiException(ApiError.INVALID_REQUEST);
    }
    private static void unreferenced(boolean ok) {
        if (!ok) throw new ApiException(ApiError.POINT_IN_USE);
    }

    // Install new anchors first so a single canvas save can also attach a door or a lift.
    void put(String snapshot, int floor, Changes changes) {
        var layout = db.sql("SELECT layout_json FROM floor_plan WHERE snapshot_id=? AND floor_no=?")
                .params(snapshot,floor).query(String.class).optional().orElseThrow(()->new ApiException(ApiError.INVALID_FLOOR));
        var bounds = json.readTree(layout).path("bounds");
        var zones = db.sql("SELECT zone_id FROM floor_zone WHERE snapshot_id=? AND floor_no=?")
                .params(snapshot,floor).query(String.class).list();
        var ids = new HashSet<>(changes.remove);
        require(ids.size()==changes.remove.size());
        int order = db.sql("SELECT COALESCE(MAX(sort_no),0) FROM route_node WHERE snapshot_id=? AND floor_no=?")
                .params(snapshot,floor).query(Integer.class).single();
        int start = db.sql("SELECT COALESCE(MAX(start_order),0) FROM route_node WHERE snapshot_id=? AND floor_no=?")
                .params(snapshot,floor).query(Integer.class).single();
        for (var p : changes.put) {
            require(ids.add(p.id) && p.name.equals(p.name.strip()) && zones.contains(p.zone)
                    && p.x >= bounds.path("minX").asDouble() && p.x <= bounds.path("maxX").asDouble()
                    && p.z >= bounds.path("minZ").asDouble() && p.z <= bounds.path("maxZ").asDouble());
            if (p.create) {
                // Clients issue opaque point IDs, never a reserved survey/room ID.
                require(p.id.startsWith("point-") && db.sql("""
                        SELECT 1 FROM route_node WHERE snapshot_id=? AND floor_no=? AND node_id=?
                        UNION ALL SELECT 1 FROM room WHERE snapshot_id=? AND floor_no=? AND room_id=?
                        """).params(snapshot,floor,p.id,snapshot,floor,p.id).query(Integer.class).list().isEmpty());
                db.sql("""
                        INSERT INTO route_node(snapshot_id,floor_no,node_id,zone_id,node_name,kind,pos_x,pos_z,
                        sort_no,start_order,navigation_disabled) VALUES (?,?,?,?,?,?,?,?,?,?,FALSE)
                        """).params(snapshot,floor,p.id,p.zone,p.name,p.kind,p.x,p.z,++order,p.start ? ++start : null).update();
            } else {
                require(db.sql("""
                        UPDATE route_node SET node_name=?,zone_id=?,kind=?,pos_x=?,pos_z=?,
                            start_order=CASE WHEN ? THEN COALESCE(start_order,?) ELSE NULL END
                        WHERE snapshot_id=? AND floor_no=? AND node_id=? AND navigation_disabled=FALSE
                        """).params(p.name,p.zone,p.kind,p.x,p.z,p.start,++start,snapshot,floor,p.id).update()==1);
            }
        }
    }

    void finish(String snapshot,int floor,Changes changes) {
        var remove = new HashSet<>(changes.remove);
        record Node(String id, boolean start, boolean locked, String kind) {}
        var nodes = new HashMap<String,Node>();
        db.sql("SELECT node_id,start_order,navigation_disabled,kind FROM route_node WHERE snapshot_id=? AND floor_no=?")
                .params(snapshot,floor).query(r -> {
                    var id = r.getString(1);
                    nodes.put(id,new Node(id,r.getObject(2)!=null,r.getBoolean(3),r.getString(4)));
                });
        require(remove.stream().allMatch(id -> nodes.containsKey(id) && !nodes.get(id).locked));
        remove.forEach(nodes::remove);
        require(nodes.size() >= 2 && nodes.size() <= 2000 && nodes.values().stream().anyMatch(Node::start));
        db.sql("SELECT default_start_id FROM floor_plan WHERE snapshot_id=? AND floor_no=?")
                .params(snapshot,floor).query(r -> {
                    var id = r.getString(1);
                    unreferenced(id==null || (nodes.containsKey(id) && nodes.get(id).start));
                });
        db.sql("SELECT anchor_id,shape_json FROM room WHERE snapshot_id=? AND floor_no=?").params(snapshot,floor).query(r->{
            unreferenced(!remove.contains(r.getString(1)));
            for (var door : json.readTree(r.getString(2)).path("otherDoors"))
                unreferenced(!remove.contains(door.path("anchor").asString("")));
        });
        db.sql("""
                SELECT s.node_id,c.kind FROM connector_stop s JOIN floor_connector c
                ON c.snapshot_id=s.snapshot_id AND c.connector_id=s.connector_id
                WHERE s.snapshot_id=? AND s.floor_no=?
                """).params(snapshot,floor).query(r->{
            Node point=nodes.get(r.getString(1));
            unreferenced(point!=null && (point.locked || point.start && r.getString(2).equals(point.kind)));
        });
        db.sql("SELECT facility_id,kind,shape_json FROM facility WHERE snapshot_id=? AND floor_no=? AND navigation_disabled=FALSE")
                .params(snapshot,floor).query(r->{
            String kind = r.getString(2);
            if (!Set.of("stairs","curved-stairs","lift").contains(kind)) return;
            String target = kind.equals("lift") ? "lift-start" : r.getString(1)+"-start";
            var shape = json.readTree(r.getString(3));
            String id=shape.path("nodeId").asString(target);
            if (id.isEmpty() || !shape.has("nodeId") && !nodes.containsKey(id) && !remove.contains(id)) return;
            Node point = nodes.get(id);
            unreferenced(point!=null && point.start && (kind.equals("lift") ? "lift" : "stairs").equals(point.kind));
        });

        record Segment(int number, Edge edge, boolean closed) {}
        var edges = new HashMap<String,Segment>();
        int next=0;
        for (var line : db.sql("""
                SELECT e.edge_no,e.from_id,e.to_id,c.edge_no FROM route_edge e LEFT JOIN closed_passage c
                ON e.snapshot_id=c.snapshot_id AND e.floor_no=c.floor_no AND e.edge_no=c.edge_no
                WHERE e.snapshot_id=? AND e.floor_no=?
                """).params(snapshot,floor).query((r,i)->new Segment(r.getInt(1),
                    new Edge(r.getString(2),r.getString(3)),r.getObject(4)!=null)).list()) {
            edges.put(line.edge.key(),line);
            next=Math.max(next,line.number+1);
        }
        var touched = new HashSet<String>();
        for (var e:changes.disconnect) {
            Segment line=edges.remove(e.key());
            require(touched.add(e.key()) && line!=null);
            unreferenced(!line.closed);
            db.sql("DELETE FROM route_edge WHERE snapshot_id=? AND floor_no=? AND edge_no=?")
                    .params(snapshot,floor,line.number).update();
        }
        for (var e:changes.connect) {
            require(touched.add(e.key()) && !edges.containsKey(e.key()) && !e.from.equals(e.to)
                    && nodes.containsKey(e.from) && nodes.containsKey(e.to)
                    && !nodes.get(e.from).locked && !nodes.get(e.to).locked);
            edges.put(e.key(),new Segment(next,e,false));
            db.sql("INSERT INTO route_edge(snapshot_id,floor_no,edge_no,from_id,to_id) VALUES(?,?,?,?,?)")
                    .params(snapshot,floor,next++,e.from,e.to).update();
        }
        require(edges.size()<=4000);
        var adjacent = new HashMap<String,Set<String>>();
        for (var segment:edges.values()) {
            var e=segment.edge;
            unreferenced(!remove.contains(e.from) && !remove.contains(e.to));
            adjacent.computeIfAbsent(e.from,k->new HashSet<>()).add(e.to);
            adjacent.computeIfAbsent(e.to,k->new HashSet<>()).add(e.from);
        }
        for (var id:remove)
            require(db.sql("DELETE FROM route_node WHERE snapshot_id=? AND floor_no=? AND node_id=?")
                    .params(snapshot,floor,id).update()==1);
        // New points must lead back into the existing graph, including when several are added together.
        var added = new HashSet<String>();
        for (var p:changes.put) if (p.create) added.add(p.id);
        var queue = new ArrayDeque<String>();
        for (var n:nodes.values()) if (!n.locked && !added.contains(n.id)) queue.add(n.id);
        while (!queue.isEmpty()) for (String to:adjacent.getOrDefault(queue.remove(),Set.of()))
            if (added.remove(to)) queue.add(to);
        if (!added.isEmpty()) throw new ApiException(ApiError.POINT_DISCONNECTED);
    }
}
