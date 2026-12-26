package com.indoorpath.security;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;

import static java.nio.charset.StandardCharsets.UTF_8;

/** Only a provisioned campus identity can unlock its on-device records. */
@Service
@Transactional
public class CampusAccess {
    static final String ID = "[A-Za-z0-9_-]{6,32}";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcClient db;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    private final String dummyHash = passwords.encode(random(32));
    private final CampusDirectory directory;

    CampusAccess(JdbcClient db, CampusDirectory directory) {
        this.db = db;
        this.directory = directory;
    }

    sealed interface LoginResult permits Challenge, Unlocked {}
    record Challenge(boolean mustChangePassword, String challenge, boolean afterReset) implements LoginResult {}
    record Unlocked(boolean firstLogin, String storageId, String storageKey, String noncePrefix) implements LoginResult {}
    private record Account(String hash, String storageId, String key, int failures,
                           Timestamp lockedUntil, String challengeHash, Timestamp expires, boolean reset) {}

    private static String random(int size) {
        byte[] bytes = new byte[size];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private Account lockedAccount(String id) {
        return db.sql("""
                SELECT password_hash,storage_id,storage_key,failed_attempts,locked_until,
                       challenge_hash,challenge_expires,reset_required
                FROM campus_account WHERE account_id=? FOR UPDATE
                """).param(id).query((r,i) -> new Account(r.getString(1), r.getString(2), r.getString(3),
                r.getInt(4), r.getTimestamp(5), r.getString(6), r.getTimestamp(7), r.getBoolean(8))).optional().orElse(null);
    }

    // Failure is returned to the controller so the failed-attempt counter commits.
    public LoginResult login(String number, String password) {
        String id = directory.identifier(number);
        if (id != null) {
            db.sql("""
                    INSERT INTO campus_account(account_id) VALUES (?)
                    ON DUPLICATE KEY UPDATE account_id=account_id
                    """).param(id).update();
        }
        Account account = id == null ? null : lockedAccount(id);
        Instant now = Instant.now();
        if (account != null && account.lockedUntil != null && now.isBefore(account.lockedUntil.toInstant()))
            throw new ApiException(ApiError.RATE_LIMITED);
        boolean initial = account != null && (account.hash == null || account.reset);
        boolean matches = password.getBytes(UTF_8).length <= 72 &&
                passwords.matches(password, account == null || initial ? dummyHash : account.hash);
        if (account == null) return null;
        if (initial) {
            String suffix = id.substring(id.length() - 6);
            // Only the initial suffix follows the identifier's case-insensitive format.
            matches = MessageDigest.isEqual(suffix.getBytes(UTF_8), password.toUpperCase(Locale.ROOT).getBytes(UTF_8));
        }
        if (!matches) {
            int failures = account.failures + 1;
            db.sql("UPDATE campus_account SET failed_attempts=?,locked_until=? WHERE account_id=?")
                    .params(failures >= 5 ? 0 : failures, failures >= 5 ? Timestamp.from(now.plusSeconds(300)) : null,
                            id).update();
            return null;
        }
        db.sql("UPDATE campus_account SET failed_attempts=0,locked_until=NULL WHERE account_id=?").param(id).update();
        if (!initial) return new Unlocked(false, account.storageId, account.key, random(16));
        String challenge = random(32);
        db.sql("UPDATE campus_account SET challenge_hash=?,challenge_expires=? WHERE account_id=?")
                .params(digest(challenge), Timestamp.from(now.plusSeconds(300)), id).update();
        return new Challenge(true, challenge, account.reset);
    }

    public Unlocked firstPassword(String number, String challenge, String next) {
        String id = directory.identifier(number);
        Account account = id == null ? null : lockedAccount(id);
        if (account == null || (account.hash != null && !account.reset) || account.expires == null
                || !Instant.now().isBefore(account.expires.toInstant())
                || account.challengeHash == null
                || !MessageDigest.isEqual(digest(challenge).getBytes(UTF_8), account.challengeHash.getBytes(UTF_8)))
            throw new ApiException(ApiError.UNAUTHORIZED);
        if (next.isBlank() || next.codePointCount(0, next.length()) < 12
                || next.getBytes(UTF_8).length > 72 || next.equalsIgnoreCase(number))
            throw new ApiException(ApiError.PASSWORD_RULE);
        // A reset must leave encrypted device data readable with the new password.
        boolean first = account.hash == null;
        String storageId = first ? random(16) : account.storageId;
        String key = first ? random(32) : account.key;
        db.sql("""
                UPDATE campus_account SET reset_required=FALSE,password_hash=?,storage_id=?,storage_key=?,
                    challenge_hash=NULL,challenge_expires=NULL,failed_attempts=0,locked_until=NULL
                WHERE account_id=?
                """).params(passwords.encode(next), storageId, key, id).update();
        return new Unlocked(first, storageId, key, random(16));
    }
}
