package com.indoorpath;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AdminRoleMigrationTest {
    @Test
    void migrationPreservesAccountsAndOnlyEndsRetiredRoleSessions() {
        var source = new DriverManagerDataSource(
                "jdbc:h2:mem:role_migration;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1", "sa", "");
        Flyway.configure().dataSource(source).target("7").load().migrate();
        var db = new JdbcTemplate(source);
        for (String role : new String[]{"ADMIN", "PUBLISHER", "EDITOR", "VIEWER"}) {
            db.update("INSERT INTO admin_account (username,password_hash,role_name) VALUES (?,?,?)",
                    role, "unchanged", role);
            db.update("INSERT INTO admin_session (session_hash,username,csrf_value,expires_at) VALUES (?,?,?,CURRENT_TIMESTAMP)",
                    role, role, "fixture");
        }
        db.update("INSERT INTO admin_account (username,password_hash,role_name,enabled) VALUES ('inactive','unchanged','PUBLISHER',FALSE)");
        Flyway.configure().dataSource(source).load().migrate();
        assertThat(db.queryForList("SELECT username FROM admin_session", String.class))
                .containsExactlyInAnyOrder("ADMIN","EDITOR","VIEWER");
        assertThat(db.queryForList("SELECT username FROM admin_account WHERE role_name='EDITOR'", String.class))
                .containsExactlyInAnyOrder("PUBLISHER","EDITOR","inactive");
        assertThat(db.queryForObject("SELECT enabled FROM admin_account WHERE username='inactive'", Boolean.class)).isFalse();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM admin_account WHERE password_hash='unchanged'", Integer.class))
                .isEqualTo(5);
        assertThatThrownBy(() -> db.update("UPDATE admin_account SET role_name='PUBLISHER' WHERE username='EDITOR'"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
