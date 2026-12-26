package com.indoorpath.system;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "服务状态")
class HealthController {
    private final JdbcClient jdbc;

    HealthController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    record Health(String status) {}

    @GetMapping(ApiPaths.HEALTH)
    @Operation(summary = "检查 API 和数据库连接", description = "数据库不可用时返回 HTTP 503。")
    ApiResponse<Health> health() {
        try {
            jdbc.sql("SELECT 1").query(Integer.class).single();
            return ApiResponse.ok(new Health("UP"));
        } catch (DataAccessException ignored) {
            throw new ApiException(ApiError.UNAVAILABLE);
        }
    }
}
