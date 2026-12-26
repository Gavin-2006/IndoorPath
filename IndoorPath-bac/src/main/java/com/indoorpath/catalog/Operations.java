package com.indoorpath.catalog;

import com.indoorpath.web.*;
import com.indoorpath.audit.ChangeAudit;
import com.indoorpath.audit.ChangeAudit.Action;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import tools.jackson.databind.JsonNode;

@Service
@Transactional(readOnly=true, isolation=Isolation.REPEATABLE_READ)
public class Operations {
    public record Knowledge(long id, String place, String kind, String detail, long edit) {}
    public record Entry(@NotBlank @Size(max=200) String place,
                        @NotBlank @Pattern(regexp="alias|facility|entrance") String kind,
                        @NotBlank @Size(max=240) String detail, long edit) {}
    public record Toggle(@NotBlank String snapshotId, long passageRevision, @NotBlank String target,
                         @NotNull Boolean closed, @NotBlank @Size(max=160) String reason) {}
    public record BatchToggle(@NotBlank String snapshotId, @NotNull @PositiveOrZero Long passageRevision,
                              @NotNull @Size(min=1,max=500) List<@NotBlank @Size(max=320) String> targets,
                              @NotNull Boolean closed, @NotBlank @Size(max=160) String reason) {}
    public record Removal(@Positive long id, @Positive long edit) {}
    public record Removals(@NotNull @Size(min=1,max=500) List<@Valid @NotNull Removal> entries) {}
    public record Status(String buildingId,String snapshotId,long passageRevision,
                         Map<String,String> closed, Map<String,String> targets, Map<String,List<String>> aliases) {}
    public record Data(String buildingName,Status status, Map<String,String> places, List<Knowledge> knowledge,
                       Map<String,JsonNode> rooms, Map<String,String> origins) {}
    public record Activity(long revision,String target,String name,boolean closed,String reason,String actor,String time) {}

    private final JdbcClient db;
    private final CatalogService catalog;
    private final ChangeAudit audit;

    Operations(JdbcClient db,CatalogService catalog,ChangeAudit audit) {
        this.db=db;
        this.catalog=catalog;
        this.audit=audit;
    }

    private void lock(String id) {
        db.sql("SELECT snapshot_id FROM active_catalog WHERE building_id=? FOR UPDATE").param(id)
                .query(String.class).optional().orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
    }

    public List<Activity> history(String id) {
        return db.sql("""
                SELECT p.revision,p.target_key,p.target_name,p.closed,p.reason,a.actor_id,p.changed_at
                FROM passage_event p JOIN change_audit a ON a.request_id=p.request_id
                    AND a.resource_key=p.building_id AND a.revision=p.revision AND a.action_code IN ('TEMP_CLOSE','TEMP_OPEN')
                WHERE p.building_id=? ORDER BY p.revision DESC LIMIT 50
                """).param(id).query((r,i)->new Activity(r.getLong(1),r.getString(2),r.getString(3),
                r.getBoolean(4),r.getString(5),r.getString(6),r.getTimestamp(7).toInstant().toString())).list();
    }

    public List<Knowledge> knowledge(String id) {
        return db.sql("SELECT id,place_key,kind,detail,edit_no FROM guide_knowledge WHERE building_id=? ORDER BY id")
                .param(id).query((r,i)->new Knowledge(r.getLong(1),r.getString(2),r.getString(3),
                        r.getString(4),r.getLong(5))).list();
    }

    public static String edge(int floor,String a,String b) {
        String first=a.compareTo(b)<0?a:b, second=first.equals(a)?b:a;
        return "edge:"+floor+":"+first.length()+":"+first+second;
    }

    public Data current(String id) {
        var map=catalog.snapshot(id,null);
        var version=map.manifest().building();
        var rooms=new LinkedHashMap<String,JsonNode>();
        var places=new LinkedHashMap<String,String>();
        var origins=new LinkedHashMap<String,String>();
        var targets=new LinkedHashMap<String,String>();
        for (var f:map.floors()) {
            int n=f.building().get("floor").asInt();
            targets.put("floor:"+n,n+" 楼");
            var names=new HashMap<String,String>();
            for (var node:f.nodes()) {
                String key=node.get("id").asString(), label=node.get("name").asString();
                names.put(key,label);
                if (f.startIds().contains(key)) {
                    origins.put(n+":@"+key,n+"F "+label);
                    places.put(n+":@"+key,n+"F "+label);
                }
            }
            for (var e:f.edges()) {
                String a=e.get(0).toString(), b=e.get(1).toString();
                targets.put(edge(n,a,b),n+"F "+names.get(a)+" — "+names.get(b));
            }
            for (var r:f.rooms()) {
                String k=n+":"+r.get("id").asString();
                // Keep the physical opening in the plan, but omit it from visitor
                // search, aliases and the assistant's destination directory.
                if (!"无用途".equals(r.path("name").asString("").strip())) rooms.put(k,r);
                places.put(k,n+"F "+r.get("code").asString()+" "+r.get("name").asString());
            }
        }
        for (var c:map.connections()) {
            if (!c.path("locked").asBoolean(false))
                targets.put("connector:"+c.get("id").asString(),c.get("name").asString());
        }
        var closed=new LinkedHashMap<String,String>();
        long revision=db.sql("SELECT COALESCE(MAX(revision),0) FROM passage_event WHERE building_id=?")
                .param(id).query(Long.class).single();
        db.sql("""
                SELECT p.target_key,p.reason FROM passage_event p
                JOIN (SELECT target_key,MAX(revision) rev FROM passage_event WHERE building_id=? GROUP BY target_key) last_event
                ON p.revision=last_event.rev WHERE p.building_id=? AND p.closed=TRUE
                AND (p.target_key<>'connector:central-lifts' OR p.building_id<>'shuangli')
                """).params(id,id).query(r->{ closed.put(r.getString(1),r.getString(2)); });
        // The last event for a car may be an old closure of the entire lift bank.
        if ("shuangli".equals(id)) {
            for (String car : LiftCars.IDS) {
                String key = "connector:" + car;
                db.sql("""
                        SELECT closed,reason FROM passage_event WHERE building_id=?
                        AND target_key IN (?, 'connector:central-lifts') ORDER BY revision DESC LIMIT 1
                        """).params(id,key).query(r -> {
                    if (r.getBoolean(1)) closed.put(key,r.getString(2));
                    else closed.remove(key);
                });
            }
        }
        var active=knowledge(id).stream().filter(k->places.containsKey(k.place())).toList();
        var aliases=new LinkedHashMap<String,List<String>>();
        for (var item:active) if ("alias".equals(item.kind()) && rooms.containsKey(item.place()))
            aliases.computeIfAbsent(item.place(),ignored->new ArrayList<>()).add(item.detail());
        var status=new Status(id,version.snapshotId(),revision,closed,targets,aliases);
        return new Data(version.name(),status,places,active,rooms,origins);
    }

    @Transactional
    public Status toggle(String id,Toggle change) {
        return toggleBatch(id, new BatchToggle(change.snapshotId(),change.passageRevision(),List.of(change.target()),
                change.closed(),change.reason()));
    }

    @Transactional
    public Status toggleBatch(String id, BatchToggle change) {
        lock(id);
        var s=current(id).status();
        if (!s.snapshotId().equals(change.snapshotId()) || s.passageRevision()!=change.passageRevision())
            throw new ApiException(ApiError.CONFLICT);
        if (new HashSet<>(change.targets()).size()!=change.targets().size())
            throw new ApiException(ApiError.INVALID_REQUEST);
        for (String key : change.targets()) {
            if (change.closed()==s.closed().containsKey(key)) throw new ApiException(ApiError.CONFLICT);
            if (change.closed() && !s.targets().containsKey(key)) throw new ApiException(ApiError.RESTRICTED_PASSAGE);
        }
        long next=s.passageRevision();
        for (String key : change.targets()) {
            next++;
            db.sql("""
                    INSERT INTO passage_event(building_id,revision,target_key,target_name,closed,reason,request_id)
                    VALUES (?,?,?,?,?,?,?)
                    """).params(id,next,key,s.targets().getOrDefault(key,key),change.closed(),change.reason().strip(),
                            RequestTraceFilter.currentId()).update();
            audit.record(change.closed()?Action.TEMP_CLOSE:Action.TEMP_OPEN,id,next,"passage:"+next);
        }
        return current(id).status();
    }

    @Transactional
    public void save(String id,Long key,Entry value) {
        lock(id);
        if (!current(id).places().containsKey(value.place())) throw new ApiException(ApiError.NOT_FOUND);
        if (key==null) {
            db.sql("INSERT INTO guide_knowledge(building_id,place_key,kind,detail) VALUES (?,?,?,?)")
                    .params(id,value.place(),value.kind(),value.detail().trim()).update();
            key=db.sql("SELECT MAX(id) FROM guide_knowledge WHERE building_id=?").param(id).query(Long.class).single();
        } else if (db.sql("""
                UPDATE guide_knowledge SET place_key=?,kind=?,detail=?,edit_no=edit_no+1
                WHERE building_id=? AND id=? AND edit_no=?
                """).params(value.place(),value.kind(),value.detail().trim(),id,key,value.edit()).update()!=1)
            throw new ApiException(ApiError.CONFLICT);
        audit.record(Action.KNOWLEDGE_SAVE,id,key,"knowledge:"+key);
    }

    @Transactional
    public void delete(String id,long key,long edit) {
        deleteBatch(id,List.of(new Removal(key,edit)));
    }

    @Transactional
    public void deleteBatch(String id, List<Removal> entries) {
        lock(id);
        for (var entry : entries) {
            if (db.sql("DELETE FROM guide_knowledge WHERE building_id=? AND id=? AND edit_no=?")
                    .params(id,entry.id(),entry.edit()).update()!=1) throw new ApiException(ApiError.CONFLICT);
            audit.record(Action.KNOWLEDGE_DELETE,id,entry.id(),"knowledge:"+entry.id());
        }
    }
}
