package com.indoorpath.catalog;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:catalog;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@ActiveProfiles("local")
class StairwellTest {
    @Autowired JdbcClient db;
    @Autowired ReleaseChecks checks;

    @Test
    @Transactional
    void alternateLinkCannotExtendWestStairsIntoCentralStairsOnSix() {
        String key = "shuangli-8f-v7";
        checks.checkConnector(key, "west-stairs");
        checks.checkConnector(key, "central-stairs");
        db.sql("""
                INSERT INTO floor_connector
                (snapshot_id, connector_id, connector_name, kind, route_weight, is_locked, sort_no)
                VALUES (?, 'test-link', '测试楼梯', 'stairs', 18, FALSE, 4)
                """).param(key).update();
        db.sql("""
                INSERT INTO connector_stop(snapshot_id, connector_id, floor_no, node_id, stop_order)
                VALUES (?, 'test-link', 5, 'west-stair-start', 0),
                       (?, 'test-link', 6, 'central-stair-start', 1)
                """).params(key, key).update();
        var failure = assertThrows(ApiException.class, () -> checks.checkConnector(key, "test-link"));
        assertThat(failure.error()).isEqualTo(ApiError.RESTRICTED_PASSAGE);
    }
}
