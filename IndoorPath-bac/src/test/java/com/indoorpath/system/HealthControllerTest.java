package com.indoorpath.system;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class HealthControllerTest {

    @Test
    void reportsAnUnavailableDatabaseWithoutReturningConnectionDetails() {
        // IFEXISTS prevents H2 from silently creating a working empty database.
        var dataSource = new DriverManagerDataSource("jdbc:h2:mem:unavailable;IFEXISTS=TRUE");
        var controller = new HealthController(JdbcClient.create(dataSource));
        assertThatThrownBy(controller::health)
                .isInstanceOfSatisfying(ApiException.class, exception -> {
                    assertThat(exception.error()).isEqualTo(ApiError.UNAVAILABLE);
                    assertThat(exception.error().status().value()).isEqualTo(503);
                })
                .hasMessage("unavailable").hasNoCause();
    }
}
