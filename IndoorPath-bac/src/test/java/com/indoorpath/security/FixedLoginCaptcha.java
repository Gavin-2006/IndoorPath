package com.indoorpath.security;

import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

// Test classpath only. The browser tests use a disposable H2 instance and exercise the real
// renderer, expiry, single-use check and password verification with a known four-digit input.
@Service
@Primary
@Profile("captcha-test")
class FixedLoginCaptcha extends LoginCaptcha {
    FixedLoginCaptcha(JdbcClient db) {
        super(db);
    }

    @Override
    String digits() {
        return "0372";
    }
}
