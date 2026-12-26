package com.indoorpath.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.RequestTraceFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class AdminAccess {
    public enum Role {
        VIEWER("map:read"), EDITOR("map:read","map:edit"),
        HR("campus:manage"), ADMIN("map:read","map:edit","map:admin","account:manage","campus:manage");
        final List<SimpleGrantedAuthority> grants;
        Role(String... scopes) {
            grants = java.util.Arrays.stream(scopes).map(s -> new SimpleGrantedAuthority("SCOPE_" + s)).toList();
        }
    }
    static final String NAME = "[a-z][a-z0-9_-]{2,39}";
    record Member(@NotNull @Pattern(regexp=NAME) String username, @NotNull Role role) {}
    public record User(String username, Role role, boolean enabled) {}
    public record Identity(String username, Role role, String csrf, Instant expiresAt) {
        // A browser's wall clock may differ from the server's.
        @JsonProperty
        public long expiresInMs() {
            return Math.max(0, Duration.between(Instant.now(), expiresAt).toMillis());
        }
    }
    record Login(String token, Identity identity) {}
    private record Account(User user, String hash, int failures, Timestamp lockedUntil) {}
    static final Duration IDLE_TIMEOUT = Duration.ofHours(8);
    private static final SecureRandom RANDOM = new SecureRandom();
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    private final String dummyHash = passwords.encode(random());
    private final JdbcClient db;
    private final String setupCode;

    AdminAccess(JdbcClient db, @Value("${indoorpath.admin.setup-code:}") String setupCode) {
        this.db = db;
        this.setupCode = setupCode;
    }

    private static String random() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    public boolean needsSetup() {
        return !db.sql("SELECT completed FROM admin_setup WHERE singleton_id=1").query(Boolean.class).single();
    }

    private void lockAccounts() {
        db.sql("SELECT singleton_id FROM admin_setup WHERE singleton_id=1 FOR UPDATE").query(Integer.class).single();
    }

    public Login setup(String code, String username, String password) {
        lockAccounts();
        if (!needsSetup()) throw new ApiException(ApiError.CONFLICT);
        if (setupCode.length() < 32 || !MessageDigest.isEqual(setupCode.getBytes(StandardCharsets.UTF_8),
                code.getBytes(StandardCharsets.UTF_8))) throw new ApiException(ApiError.SETUP_CODE);
        create(username, username, password, Role.ADMIN);
        db.sql("UPDATE admin_setup SET completed=TRUE WHERE singleton_id=1").update();
        return issue(new User(username, Role.ADMIN, true));
    }

    private Account account(String name) {
        return db.sql("""
                SELECT username,role_name,enabled,password_hash,failed_attempts,locked_until
                FROM admin_account WHERE username=? FOR UPDATE
                """).param(name).query((r,i) -> new Account(
                new User(r.getString(1), Role.valueOf(r.getString(2)), r.getBoolean(3)),
                r.getString(4), r.getInt(5), r.getTimestamp(6))).optional().orElse(null);
    }

    private Account verify(String username, String password) {
        var a = account(username);
        Instant now = Instant.now();
        if (a != null && a.lockedUntil != null && now.isBefore(a.lockedUntil.toInstant()))
            throw new ApiException(ApiError.RATE_LIMITED);
        boolean valid = password.getBytes(StandardCharsets.UTF_8).length <= 72
                && passwords.matches(password, a == null ? dummyHash : a.hash);
        if (a == null || !a.user.enabled || !valid) {
            if (a != null && a.user.enabled) {
                int failed = a.failures + 1;
                db.sql("UPDATE admin_account SET failed_attempts=?,locked_until=? WHERE username=?")
                        .params(failed >= 5 ? 0 : failed, failed >= 5 ? Timestamp.from(now.plusSeconds(300)) : null,
                                username).update();
            }
            return null;
        }
        db.sql("UPDATE admin_account SET failed_attempts=0,locked_until=NULL WHERE username=?").param(username).update();
        return a;
    }

    // Report a bad password after the transaction so the failure counter is committed.
    public Login login(String username, String password) {
        var a = verify(username, password);
        return a == null ? null : issue(a.user);
    }

    private Login issue(User user) {
        String token = random(), csrf = random();
        Instant expires = Instant.now().plus(IDLE_TIMEOUT);
        db.sql("DELETE FROM admin_session WHERE expires_at<=CURRENT_TIMESTAMP").update();
        db.sql("INSERT INTO admin_session (session_hash,username,csrf_value,expires_at) VALUES (?,?,?,?)")
                .params(digest(token), user.username, csrf, Timestamp.from(expires)).update();
        return new Login(token, new Identity(user.username, user.role, csrf, expires));
    }

    @Transactional(readOnly = true)
    public Identity identify(String token) {
        if (token == null || !token.matches("[a-zA-Z0-9_-]{43}")) return null;
        return db.sql("""
                SELECT a.username,a.role_name,s.csrf_value,s.expires_at
                FROM admin_session s JOIN admin_account a ON a.username=s.username
                WHERE a.enabled=TRUE AND s.session_hash=? AND s.expires_at>?
                """).params(digest(token), Timestamp.from(Instant.now())).query((r,i) ->
                new Identity(r.getString(1), Role.valueOf(r.getString(2)), r.getString(3),
                        r.getTimestamp(4).toInstant())).optional().orElse(null);
    }

    public Login refresh(String token, Identity current) {
        String next = random();
        Instant now = Instant.now(), expires = now.plus(IDLE_TIMEOUT);
        // Rotate in place. A concurrent refresh, logout or revocation must never
        // create a second session or reinsert a removed one.
        int updated = db.sql("""
                UPDATE admin_session SET session_hash=?,expires_at=?
                WHERE session_hash=? AND username=? AND csrf_value=? AND expires_at>?
                """).params(digest(next), Timestamp.from(expires), digest(token), current.username(),
                        current.csrf(), Timestamp.from(now)).update();
        if (updated != 1) throw new ApiException(ApiError.UNAUTHORIZED);
        return new Login(next, new Identity(current.username(), current.role(), current.csrf(), expires));
    }

    public void logout(Identity current) {
        // The CSRF value is unique to this sign-in and survives token rotation.
        db.sql("DELETE FROM admin_session WHERE username=? AND csrf_value=?")
                .params(current.username(), current.csrf()).update();
    }

    private String encode(String password) {
        if (password.length() < 12 || password.isBlank() || password.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ApiException(ApiError.PASSWORD_RULE);
        return passwords.encode(password);
    }

    public boolean password(String username, String old, String next) {
        if (old.equals(next)) throw new ApiException(ApiError.PASSWORD_RULE);
        if (verify(username, old) == null) return false;
        db.sql("UPDATE admin_account SET password_hash=? WHERE username=?").params(encode(next), username).update();
        revoke(username);
        log(username, "PASSWORD", username, "self");
        return true;
    }

    private void revoke(String username) {
        db.sql("DELETE FROM admin_session WHERE username=?").param(username).update();
    }

    public List<User> users() {
        return db.sql("SELECT username,role_name,enabled FROM admin_account ORDER BY username")
                .query((r,i) -> new User(r.getString(1), Role.valueOf(r.getString(2)), r.getBoolean(3))).list();
    }

    public User create(String actor, String username, String password, Role role) {
        db.sql("INSERT INTO admin_account (username,password_hash,role_name) VALUES (?,?,?)")
                .params(username, encode(password), role.name()).update();
        log(actor, "CREATE_USER", username, role.name());
        return new User(username, role, true);
    }

    public void setEnabled(String actor, List<Member> members, boolean enabled) {
        lockAccounts();
        for (var member : members) {
            changeAccount(actor, member.username(), member.role(), enabled, true);
        }
    }

    public User update(String actor, String username, Role role, boolean enabled) {
        lockAccounts();
        return changeAccount(actor, username, role, enabled, false);
    }

    private User changeAccount(String actor, String username, Role role, boolean enabled, boolean statusOnly) {
        if (actor.equals(username)) throw new ApiException(ApiError.FORBIDDEN);
        var other = account(username);
        if (other == null) throw new ApiException(ApiError.NOT_FOUND);
        if (statusOnly && (other.user.role != role || other.user.enabled == enabled))
            throw new ApiException(ApiError.CONFLICT);
        if (other.user.role == Role.ADMIN && other.user.enabled && (!enabled || role != Role.ADMIN)
                && db.sql("SELECT COUNT(*) FROM admin_account WHERE role_name='ADMIN' AND enabled=TRUE")
                    .query(Integer.class).single() <= 1) throw new ApiException(ApiError.CONFLICT);
        db.sql("UPDATE admin_account SET role_name=?,enabled=? WHERE username=?")
                .params(role.name(), enabled, username).update();
        revoke(username);
        log(actor, "UPDATE_USER", username, role.name() + (enabled ? " enabled" : " disabled"));
        return new User(username, role, enabled);
    }

    private void log(String actor, String action, String target, String detail) {
        db.sql("""
                INSERT INTO change_audit (request_id,actor_id,action_code,resource_key,revision,evidence_ref)
                VALUES (?,?,?,?,1,?)
                """).params(RequestTraceFilter.currentId(), actor, action, "account:" + target, detail).update();
    }
}
