package com.indoorpath.security;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class LoginCaptcha {
    enum Audience { ADMIN, CAMPUS }
    record Picture(String captchaId, String image, int expiresInSeconds) {}

    private static final int LIFETIME = 120;
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcClient db;
    private final Map<String, Integer> requests = new HashMap<>();
    private long minute;

    LoginCaptcha(JdbcClient db) {
        this.db = db;
    }

    // Limit rendering work before drawing or touching the database. Do not persist addresses.
    private synchronized void admit(String address) {
        long now = Instant.now().getEpochSecond() / 60;
        if (now != minute) {
            requests.clear();
            minute = now;
        }
        if ((requests.size() >= 10000 && !requests.containsKey(address))
                || requests.merge(address, 1, Integer::sum) > 120)
            throw new ApiException(ApiError.RATE_LIMITED);
    }

    String digits() {
        return String.format(Locale.ROOT, "%04d", RANDOM.nextInt(10000));
    }

    Picture issue(Audience audience, String address) {
        admit(address);
        String id = UUID.randomUUID().toString();
        String answer = digits();
        String image = CaptchaImage.render(answer);
        Instant now = Instant.now();
        db.sql("DELETE FROM login_captcha WHERE expires_at<=?").param(Timestamp.from(now)).update();
        db.sql("INSERT INTO login_captcha (captcha_id,audience,answer_hash,expires_at) VALUES (?,?,?,?)")
                .params(id, audience.name(), AdminAccess.digest(id + answer), Timestamp.from(now.plusSeconds(LIFETIME)))
                .update();
        return new Picture(id, image, LIFETIME);
    }

    // Commit consumption even for a wrong answer. Password verification runs in a separate transaction.
    @Transactional(noRollbackFor = ApiException.class)
    public void verify(Audience audience, String id, String value) {
        if (id == null || id.length() != 36)
            throw new ApiException(ApiError.CAPTCHA_EXPIRED);
        var expected = db.sql("""
                SELECT answer_hash FROM login_captcha
                WHERE captcha_id=? AND audience=? AND expires_at>CURRENT_TIMESTAMP(6) FOR UPDATE
                """).params(id, audience.name()).query(String.class).optional()
                .orElseThrow(() -> new ApiException(ApiError.CAPTCHA_EXPIRED));
        db.sql("DELETE FROM login_captcha WHERE captcha_id=?").param(id).update();
        if (value == null || !value.matches("[0-9]{4}") || !expected.equals(AdminAccess.digest(id + value)))
            throw new ApiException(ApiError.CAPTCHA_INVALID);
    }
}
