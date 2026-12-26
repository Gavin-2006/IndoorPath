package com.indoorpath.catalog;

import com.indoorpath.security.AdminAccess.Identity;
import com.indoorpath.security.AdminAccess.Role;
import com.indoorpath.web.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.ObjectMapper;

/** Explicit, reversible operations. No model response or client-supplied undo body is executed here. */
@RestController
@RequestMapping(ApiPaths.ADMIN + "/xiaozhu")
public class XiaozhuActions {
    private final PublicationService maps;
    private final Operations operations;
    private final RoamSettings roam;
    private final JdbcClient db;
    private final ObjectMapper json;

    public XiaozhuActions(PublicationService maps, Operations operations, RoamSettings roam,
                           JdbcClient db, ObjectMapper json) {
        this.maps = maps;
        this.operations = operations;
        this.roam = roam;
        this.db = db;
        this.json = json;
    }

    private record Permit(String account, String session, Role role, Instant until) {
        boolean active(Identity user) {
            return account.equals(user.username()) && session.equals(user.csrf()) && role == user.role()
                    && until.isAfter(Instant.now());
        }
    }
    private final Map<UUID, Permit> permits = new ConcurrentHashMap<>();
    record Grant(UUID permit, Instant until) {}
    record Token(@NotNull UUID permit) {}

    @PostMapping("/enable")
    ApiResponse<Grant> enable(@AuthenticationPrincipal Identity user) {
        editor(user);
        permits.values().removeIf(p -> !p.until().isAfter(Instant.now()));
        if (permits.size() >= 5000) throw new ApiException(ApiError.RATE_LIMITED);
        UUID key = UUID.randomUUID();
        var until = Instant.now().plusSeconds(1800);
        permits.put(key, new Permit(user.username(), user.csrf(), user.role(), until));
        return ApiResponse.ok(new Grant(key, until));
    }

    @PostMapping("/disable")
    ApiResponse<Boolean> disable(@AuthenticationPrincipal Identity user, @Valid @RequestBody Token body) {
        permits.computeIfPresent(body.permit(), (id, p) -> p.active(user) ? null : p);
        return ApiResponse.ok(true);
    }

    private static void editor(Identity user) {
        if (user.role() != Role.ADMIN && user.role() != Role.EDITOR)
            throw new ApiException(ApiError.FORBIDDEN);
    }

    private void authorize(Identity user, UUID key) {
        editor(user);
        var permit = permits.get(key);
        if (permit == null || !permit.active(user)) throw new ApiException(ApiError.FORBIDDEN);
    }

    enum Kind { ROOMS, DRAFT, PASSAGE, ROAM_FLOOR, ROAM_LINK, ROAM_DOOR, ROAM_LANDING }
    record Room(@Positive int floor, @NotBlank @Size(max=96) String id,
                @Size(max=64) String code, @Size(max=160) String name,
                Boolean verified, @Size(max=160) String purpose) {}
    record Command(@NotNull Kind kind, @NotBlank @Size(max=64) String building,
                   @NotBlank @Size(max=96) String snapshot, @NotNull @PositiveOrZero Long revision,
                   @Size(max=150) List<@NotNull @Valid Room> rooms,
                   @Size(max=250) String target, Boolean closed, @Size(max=160) String reason,
                   RoamSettings.Door door, Integer offsetCm) {
        String resourceKey() {
            return switch (kind) {
                case DRAFT, ROOMS -> "draft:" + snapshot;
                case PASSAGE -> "passage:" + snapshot;
                default -> "roam:" + snapshot;
            };
        }

        Command atRevision(long edit) {
            return new Command(kind, building, snapshot, edit, rooms, target, closed, reason, door, offsetCm);
        }
    }
    record Execute(@NotNull UUID permit, @NotNull UUID id, @Valid @NotNull Command command) {}
    record Receipt(String id, String summary, boolean undone, Instant created) {}
    record Result(String summary, Command reverse) {}
    private static void require(boolean valid) {
        if (!valid) throw new ApiException(ApiError.INVALID_REQUEST);
    }
    private static void check(boolean valid) {
        if (!valid) throw new ApiException(ApiError.CONFLICT);
    }

    @GetMapping("/actions")
    ApiResponse<List<Receipt>> history(@AuthenticationPrincipal Identity user, @RequestParam String building) {
        editor(user);
        return ApiResponse.ok(db.sql("""
                SELECT action_id, summary, undone_by_request, created_at FROM xiaozhu_action
                WHERE actor=? AND building_id=? ORDER BY created_at DESC LIMIT 50
                """).params(user.username(), building).query((rs, i) -> new Receipt(rs.getString(1), rs.getString(2),
                rs.getString(3) != null, rs.getTimestamp(4).toInstant())).list());
    }

    @PostMapping("/actions")
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ApiResponse<Receipt> execute(@AuthenticationPrincipal Identity user, @Valid @RequestBody Execute body) {
        authorize(user, body.permit());
        var command = body.command();
        String id = body.id().toString();
        var result = apply(user, command, false);
        authorize(user, body.permit());
        var reverse = result.reverse();
        db.sql("""
                INSERT INTO xiaozhu_action(action_id,actor,building_id,request_id,summary,undo_json,
                                          resource_key,before_revision,undo_revision)
                VALUES(?,?,?,?,?,?,?,?,?)
                """).params(id, user.username(), command.building(), RequestTraceFilter.currentId(),
                result.summary(), json.writeValueAsString(reverse), reverse.resourceKey(),
                command.revision(), reverse.revision()).update();
        return ApiResponse.ok(new Receipt(id, result.summary(), false, Instant.now()));
    }

    @PostMapping("/actions/{id}/undo")
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public ApiResponse<Receipt> undo(@AuthenticationPrincipal Identity user, @PathVariable UUID id,
                                   @Valid @RequestBody Token body) {
        authorize(user, body.permit());
        record Entry(Command command, long before) {}
        var entry = db.sql("""
                SELECT undo_json,undo_revision,before_revision FROM xiaozhu_action
                WHERE action_id=? AND actor=? AND undone_by_request IS NULL
                """).params(id.toString(), user.username()).query((rs,n) -> new Entry(
                    json.readValue(rs.getString(1), Command.class).atRevision(rs.getLong(2)), rs.getLong(3))).optional()
                .orElseThrow(() -> new ApiException(ApiError.CONFLICT));
        var inverse = entry.command();
        // apply locks the building and verifies the live revision for this resource.
        var reverted = apply(user, inverse, true);
        authorize(user, body.permit());
        check(db.sql("""
                UPDATE xiaozhu_action SET undone_by_request=?
                WHERE action_id=? AND undone_by_request IS NULL AND undo_revision=?
                """).params(RequestTraceFilter.currentId(), id.toString(), inverse.revision()).update() == 1);
        // Undo increments revisions too. Only reconnect the exact previous state in this
        // account's chain. A manual edit, another actor or another snapshot breaks it.
        if (reverted != null) {
            check(db.sql("""
                    UPDATE xiaozhu_action SET undo_revision=?
                    WHERE actor=? AND building_id=? AND resource_key=? AND undo_revision=?
                    AND undone_by_request IS NULL
                    """).params(reverted.reverse().revision(), user.username(), inverse.building(),
                       inverse.resourceKey(), entry.before()).update() <= 1);
        }
        return ApiResponse.ok(new Receipt(id.toString(), "已撤销", true, Instant.now()));
    }

    private Result apply(Identity user, Command cmd, boolean undo) {
        String b = cmd.building();
        // Same lock order and counters as the manual editors.
        db.sql("SELECT building_id FROM building WHERE building_id=? FOR UPDATE")
                .param(b).query(String.class).optional().orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
        if (cmd.kind() == Kind.DRAFT) {
            // Only administrators can undo creation by discarding a draft.
            if (user.role() != Role.ADMIN) throw new ApiException(ApiError.FORBIDDEN);
            if (undo) {
                maps.discard(b, cmd.snapshot(), cmd.revision());
                return null;
            }
            var draft = maps.create(b, cmd.snapshot());
            return new Result("已创建地图草稿", new Command(Kind.DRAFT, b, draft.snapshotId(), draft.edit(),
                    null, null, null, null, null, null));
        }
        if (cmd.kind() == Kind.ROOMS) return editRooms(cmd);
        if (cmd.kind() == Kind.PASSAGE) {
            require(cmd.target() != null && cmd.closed() != null && cmd.reason() != null && !cmd.reason().isBlank());
            var before = operations.current(b).status();
            var result = operations.toggle(b, new Operations.Toggle(cmd.snapshot(), cmd.revision(),
                    cmd.target(), cmd.closed(), cmd.reason()));
            var title = before.targets().getOrDefault(cmd.target(), cmd.target());
            return new Result((cmd.closed() ? "已临时封闭" : "已解除封闭 · ") + title,
                    new Command(Kind.PASSAGE, b, cmd.snapshot(), result.passageRevision(), null,
                        cmd.target(), !cmd.closed(), before.closed().getOrDefault(cmd.target(),"撤销小筑的封闭操作"), null, null));
        }
        return editRoam(cmd);
    }

    private Result editRooms(Command cmd) {
        require(cmd.rooms() != null && !cmd.rooms().isEmpty());
        var draft = maps.inspect(cmd.building(), null);
        check(cmd.snapshot().equals(draft.draft().snapshotId()) && cmd.revision() == draft.draft().edit());
        var reverse = new ArrayList<Room>();
        var batches = new LinkedHashMap<Integer, List<DraftEditor.RoomChange>>();
        for (var r : cmd.rooms()) {
            var old = draft.map().floors().stream().filter(f -> f.building().get("floor").asInt() == r.floor())
                    .flatMap(f -> f.rooms().stream()).filter(o -> r.id().equals(o.get("id").asString()))
                    .findFirst().orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
            boolean purpose = r.purpose() != null;
            boolean pending = purpose && r.purpose().isEmpty();
            reverse.add(new Room(r.floor(), r.id(), r.code() == null ? null : old.get("code").asString(),
                    r.name() == null && !purpose ? null : old.get("name").asString(),
                    r.verified() == null ? null : old.get("verified").asBoolean(),
                    purpose ? old.path("purpose").asString("") : null));
            var patch = new DraftEditor.RoomPatch(r.code(), r.name(), null, null, null, r.verified(),
                    purpose ? pending : null, pending ? null : r.purpose(), null, null);
            batches.computeIfAbsent(r.floor(), n -> new ArrayList<>()).add(new DraftEditor.RoomChange(r.id(),patch));
        }
        long edit = cmd.revision();
        for (var batch : batches.entrySet()) {
            var saved = maps.saveRooms(cmd.building(), cmd.snapshot(), edit, batch.getKey(),
                    new DraftEditor.RoomBatch(List.of(), batch.getValue(), List.of(), null));
            edit = saved.draft().edit();
        }
        return new Result("已更新草稿中的 " + reverse.size() + " 间房间",
                new Command(Kind.ROOMS, cmd.building(), cmd.snapshot(), edit, reverse, null,null,null,null,null));
    }

    private Result editRoam(Command cmd) {
        require(cmd.target() != null);
        check(db.sql("SELECT snapshot_id FROM active_catalog WHERE building_id=?")
                .param(cmd.building()).query(String.class).optional().filter(cmd.snapshot()::equals).isPresent());
        var data = roam.current(cmd.building());
        check(data.revision().equals(cmd.revision()));
        var floors = new ArrayList<>(data.closedFloors());
        var links = new ArrayList<>(data.closedLinks());
        var doors = new TreeMap<>(data.doors());
        var target = cmd.target();
        var offsets = new TreeMap<>(data.landingOffsetsCm());
        if (cmd.kind() == Kind.ROAM_LANDING) {
            RoamSettings.checkLanding(target, cmd.offsetCm());
            int previous = offsets.getOrDefault(target, 0);
            require(previous != cmd.offsetCm());
            if (cmd.offsetCm() == 0) offsets.remove(target);
            else offsets.put(target, cmd.offsetCm());
            var saved = roam.save(cmd.building(), new RoamSettings.Config(cmd.revision(), floors, links, doors, offsets));
            var stair = Map.of("west","西区楼梯","central","中部楼梯","hall","门厅弧梯").get(target.substring(2));
            String label = target.charAt(0) + "F " + stair + "落点";
            int cm = Math.abs(cmd.offsetCm() - previous);
            String summary = cmd.offsetCm() == 0 ? label + "已复位" : label +
                    (cmd.offsetCm() > previous ? "已后移 " : "已前移 ") + (cm % 100 == 0 ? cm / 100 + " 米" : cm + " 厘米");
            return new Result(summary, new Command(cmd.kind(), cmd.building(), cmd.snapshot(), saved.revision(),
                    null, target, null, null, null, previous));
        }
        require(cmd.kind() == Kind.ROAM_DOOR || cmd.closed() != null);
        var before = doors.get(target);
        if (cmd.kind() == Kind.ROAM_DOOR) {
            require(!Objects.equals(cmd.door(), before));
            if (cmd.door() == null) doors.remove(target);
            else doors.put(target,cmd.door());
        } else if (cmd.kind() == Kind.ROAM_FLOOR) {
            require(target.matches("[1-8]"));
            toggle(floors, Integer.valueOf(target), cmd.closed());
        } else {
            if (("lift-a".equals(target) || "lift-b".equals(target)) && links.remove("lift")) {
                if (!links.contains("lift-a")) links.add("lift-a");
                if (!links.contains("lift-b")) links.add("lift-b");
            }
            toggle(links, target, cmd.closed());
        }
        var saved = roam.save(cmd.building(), new RoamSettings.Config(cmd.revision(), floors, links, doors, offsets));
        String name = cmd.kind() == Kind.ROAM_FLOOR ? target + "F" :
                Map.of("lift","中央电梯","lift-a","中央电梯 A","lift-b","中央电梯 B","west","西区楼梯","central","中部楼梯","hall","门厅弧梯").getOrDefault(target,target);
        String label = cmd.kind() == Kind.ROAM_DOOR ? "已更新漫游门牌" : cmd.closed() ? "已关闭漫游" : "已开放漫游";
        return new Result(label + " · " + name, new Command(cmd.kind(), cmd.building(), cmd.snapshot(),
                saved.revision(), null, target, cmd.closed() == null ? null : !cmd.closed(), null, before, null));
    }

    private static <T> void toggle(List<T> items, T key, boolean closed) {
        check(items.contains(key) != closed);
        if (closed) items.add(key);
        else items.remove(key);
    }
}
