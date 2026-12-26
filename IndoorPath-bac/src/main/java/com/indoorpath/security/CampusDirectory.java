package com.indoorpath.security;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.RequestTraceFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.DependsOn;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

@Service
@DependsOn("flyway")
@Transactional
public class CampusDirectory {
    enum Kind { STUDENT, STAFF }
    enum State { NEW, ACTIVE, RESET, LOCKED }
    static final int RESET_LIMIT = 5000;
    record Entry(@NotNull
                 @Pattern(regexp=CampusAccess.ID) String number,
                 @NotNull Kind kind) {}
    record Person(String number, String kind, String origin, String status) {}
    record Page(List<Person> items, long total, int size) {}
    record Imported(int added, int skipped, List<String> existing) {}
    private final JdbcClient db;
    private final JdbcTemplate batch;
    private final Set<String> configured;
    private final boolean demo;

    CampusDirectory(JdbcClient db, JdbcTemplate batch, TransactionTemplate transaction,
                    Environment env, @Value("${indoorpath.campus.roster:}") String file) throws IOException {
        this.db = db;
        this.batch = batch;
        demo = file.isBlank() && env.matchesProfiles("local & !prod");
        configured = new HashSet<>();
        if (demo) configured.addAll(List.of("20260001", "T100001"));
        else if (!file.isBlank()) {
            try (var lines = Files.lines(Path.of(file))) {
                lines.map(String::strip).filter(s -> !s.isEmpty()).forEach(id -> {
                    if (!id.matches(CampusAccess.ID)) throw new IllegalArgumentException("名册编号格式错误");
                    configured.add(id.toUpperCase(Locale.ROOT));
                });
            }
        }
        transaction.executeWithoutResult(tx -> syncConfigured());
    }

    private void lockDirectory() {
        db.sql("SELECT singleton_id FROM admin_setup WHERE singleton_id=1 FOR UPDATE").query(Integer.class).single();
    }

    // Only refresh the file/demo projection. Never remove imports or credentials.
    private void syncConfigured() {
        lockDirectory();
        String origin = demo ? "DEMO" : "FILE";
        var missing = new HashSet<>(configured);
        var obsolete = new ArrayList<Object[]>();
        db.sql("SELECT campus_number,origin FROM campus_person").query((r,i) -> {
            String number = r.getString(1), source = r.getString(2);
            if (source.equals("IMPORT") || source.equals(origin) && configured.contains(number)) missing.remove(number);
            else obsolete.add(new Object[]{number});
            return number;
        }).list();
        if (!obsolete.isEmpty()) batch.batchUpdate("DELETE FROM campus_person WHERE campus_number=? AND origin<>'IMPORT'",obsolete);
        if (!missing.isEmpty()) batch.batchUpdate("""
                INSERT INTO campus_person(campus_number,account_id,person_kind,origin) VALUES (?,?,?,?)
                """, missing.stream().map(n -> new Object[]{n, demo ? "demo:" + n : n,
                !demo ? "UNKNOWN" : n.startsWith("T") ? "STAFF" : "STUDENT", origin}).toList());
    }

    String identifier(String number) {
        String id = number.toUpperCase(Locale.ROOT);
        return db.sql("SELECT account_id,origin FROM campus_person WHERE campus_number=?")
                .param(id).query((r,i) -> available(id, r.getString(2)) ? r.getString(1) : null)
                .optional().orElse(null);
    }

    private boolean available(String number, String origin) {
        return origin.equals("IMPORT") || configured.contains(number) && origin.equals(demo ? "DEMO" : "FILE");
    }

    private static final String STATE = """
            CASE WHEN a.locked_until>CURRENT_TIMESTAMP THEN 'LOCKED'
                 WHEN a.reset_required THEN 'RESET'
                 WHEN a.password_hash IS NULL THEN 'NEW' ELSE 'ACTIVE' END
            """;
    private record Filter(String sql, List<Object> args) {}

    private Filter filter(String query, Kind kind, State status) {
        if (query.length() > 32) throw new ApiException(ApiError.INVALID_REQUEST);
        String sql = " FROM campus_person p LEFT JOIN campus_account a ON a.account_id=p.account_id"
                + " WHERE LOCATE(?,p.campus_number)>0";
        var args = new ArrayList<Object>();
        args.add(query.strip().toUpperCase(Locale.ROOT));
        if (kind != null) {
            sql += " AND p.person_kind=?";
            args.add(kind.name());
        }
        if (status != null) {
            sql += " AND " + STATE + "=?";
            args.add(status.name());
        }
        return new Filter(sql,args);
    }

    @Transactional(readOnly = true)
    public Page list(String query, Kind kind, State status, int page) {
        int size = 20;
        if (page < 1) throw new ApiException(ApiError.INVALID_REQUEST);
        var filter = filter(query,kind,status);
        long total = db.sql("SELECT COUNT(*)" + filter.sql).params(filter.args).query(Long.class).single();
        var args = new ArrayList<>(filter.args);
        args.add(size);
        args.add((long)(page - 1) * size);
        var items = db.sql("SELECT p.campus_number,p.person_kind,p.origin," + STATE + filter.sql
                + " ORDER BY p.campus_number LIMIT ? OFFSET ?")
                .params(args).query((r,i) -> new Person(r.getString(1),r.getString(2),r.getString(3),r.getString(4))).list();
        return new Page(items,total,size);
    }

    // Resolve the filter before confirmation. A later import must not expand a confirmed reset.
    @Transactional(readOnly = true)
    public List<String> numbers(String query, Kind kind, State status) {
        var filter = filter(query,kind,status);
        var ids = db.sql("SELECT p.campus_number" + filter.sql + " ORDER BY p.campus_number LIMIT " + (RESET_LIMIT + 1))
                .params(filter.args).query(String.class).list();
        if (ids.size() > RESET_LIMIT) throw new ApiException(ApiError.PAYLOAD_TOO_LARGE);
        return ids;
    }

    public Imported add(String actor, List<Entry> entries) {
        lockDirectory();
        var incoming = new LinkedHashMap<String,Kind>();
        for (Entry entry : entries) {
            Kind before = incoming.putIfAbsent(entry.number.toUpperCase(Locale.ROOT), entry.kind);
            if (before != null && before != entry.kind) throw new ApiException(ApiError.INVALID_REQUEST);
        }
        var ids = incoming.keySet();
        var existing = db.sql("SELECT campus_number FROM campus_person WHERE campus_number IN (:ids)")
                .param("ids",ids).query(String.class).list();
        ids.removeAll(existing);
        if (!ids.isEmpty()) batch.batchUpdate("""
                INSERT INTO campus_person(campus_number,account_id,person_kind,origin) VALUES (?,?,?,'IMPORT')
                """, ids.stream().map(n -> new Object[]{n,n,incoming.get(n).name()}).toList());
        int skipped = entries.size() - ids.size();
        audit(actor,"CAMPUS_IMPORT","directory","added=" + ids.size() + " skipped=" + skipped);
        return new Imported(ids.size(),skipped,existing);
    }

    private List<String> normalized(List<String> numbers) {
        return numbers.stream().map(n -> n.toUpperCase(Locale.ROOT)).distinct().toList();
    }

    @Transactional(readOnly = true)
    public List<String> match(List<String> numbers) {
        return db.sql("SELECT campus_number,origin FROM campus_person WHERE campus_number IN (:ids)")
                .param("ids",normalized(numbers))
                .query((r,i) -> available(r.getString(1),r.getString(2)) ? r.getString(1) : null)
                .list().stream().filter(java.util.Objects::nonNull).toList();
    }

    public int reset(String actor, List<String> numbers) {
        var ids = normalized(numbers);
        var accounts = db.sql("""
                SELECT campus_number,account_id,origin FROM campus_person
                WHERE campus_number IN (:ids) ORDER BY campus_number FOR UPDATE
                """).param("ids",ids).query((r,i) -> {
                    if (!available(r.getString(1),r.getString(3))) throw new ApiException(ApiError.NOT_FOUND);
                    return r.getString(2);
                }).list();
        if (accounts.size() != ids.size()) throw new ApiException(ApiError.NOT_FOUND);
        batch.batchUpdate("""
                INSERT INTO campus_account(account_id,reset_required) VALUES (?,TRUE)
                ON DUPLICATE KEY UPDATE reset_required=TRUE,failed_attempts=0,locked_until=NULL,
                                        challenge_hash=NULL,challenge_expires=NULL
                """, accounts.stream().map(id -> new Object[]{id}).toList());
        String requestId = RequestTraceFilter.currentId();
        batch.batchUpdate("""
                INSERT INTO change_audit (request_id,actor_id,action_code,resource_key,revision,evidence_ref)
                VALUES (?,?,'CAMPUS_RESET',?,1,'require password change')
                """, accounts.stream().map(id -> new Object[]{requestId,actor,"campus:"+id}).toList());
        return accounts.size();
    }

    private void audit(String actor, String action, String target, String detail) {
        db.sql("""
                INSERT INTO change_audit (request_id,actor_id,action_code,resource_key,revision,evidence_ref)
                VALUES (?,?,?,?,1,?)
                """).params(RequestTraceFilter.currentId(),actor,action,"campus:"+target,detail).update();
    }
}
