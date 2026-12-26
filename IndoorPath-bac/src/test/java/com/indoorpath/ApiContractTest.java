package com.indoorpath;

import java.util.List;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import com.indoorpath.web.PageQuery;
import com.indoorpath.web.PageResult;
import com.indoorpath.web.RequestTraceFilter;
import jakarta.validation.Valid;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.RestController;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:contracts;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@ActiveProfiles("local")
@AutoConfigureMockMvc
@Import(ApiContractTest.Probes.class)
@ExtendWith(OutputCaptureExtension.class)
class ApiContractTest {
    private static final String SAMPLE = ApiPaths.PUBLIC + "/test";
    @Autowired MockMvc mvc;
    @Autowired Flyway flyway;

    @Test
    void healthChecksTheMigratedDatabaseAndReturnsUniqueRequestIds() throws Exception {
        assertThat(flyway.validateWithResult().validationSuccessful).isTrue();
        assertThat(flyway.migrate().migrationsExecuted).isZero();
        var response = mvc.perform(get(ApiPaths.HEALTH)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("UP"))
                .andExpect(jsonPath("$.error").doesNotExist())
                .andReturn().getResponse();
        String id = response.getHeader(RequestTraceFilter.HEADER);
        assertThat(id).isNotBlank();
        assertThat(response.getContentAsString()).contains(id);
        mvc.perform(get(ApiPaths.HEALTH).header(RequestTraceFilter.HEADER, id))
                .andExpect(status().isOk())
                .andExpect(result -> assertThat(result.getResponse().getHeader(RequestTraceFilter.HEADER))
                        .isNotBlank().isNotEqualTo(id));
        assertThat(RequestTraceFilter.currentId()).isNull();
    }

    @Test
    void openApiDescribesHealthAndTheSpringAssistant() throws Exception {
        mvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['" + ApiPaths.HEALTH + "'].get").exists())
                .andExpect(jsonPath("$.paths['/api/indoorpath/assistant'].post").exists());
        mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isOk());
    }

    @Test
    void localModeHasNoImplicitPublisherOrCollector() throws Exception {
        for (String path : List.of(ApiPaths.PUBLICATIONS, ApiPaths.SURVEYS, "/actuator/env", "/h2-console/")) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized())
                    .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                    .andExpect(jsonPath("$.error").value("unauthorized"));
        }
        mvc.perform(post(SAMPLE)).andExpect(status().isUnauthorized());
    }

    @Test
    void onlyConfiguredOriginsMayCallFromBrowsers() throws Exception {
        String allowed = "http://127.0.0.1:26120";
        mvc.perform(options(ApiPaths.HEALTH).header(HttpHeaders.ORIGIN, allowed)
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, allowed));
        mvc.perform(get(ApiPaths.HEALTH).header(HttpHeaders.ORIGIN, "https://other.example"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("forbidden"))
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    @Test
    void paginationHasDefaultsAndBounds() throws Exception {
        mvc.perform(get(SAMPLE)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.page").value(1))
                .andExpect(jsonPath("$.data.size").value(20));
        mvc.perform(get(SAMPLE).param("page", "0").param("size", "101"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.violations.length()").value(2));
        assertThat(new PageQuery(Integer.MAX_VALUE, 100).offset()).isEqualTo(214748364600L);
    }

    @Test
    void missingResourcesAndDomainErrorsKeepTheirHttpStatus() throws Exception {
        mvc.perform(get(SAMPLE + "/missing")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("not_found"));
        mvc.perform(get(SAMPLE + "/conflict")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("conflict"));
        mvc.perform(get(SAMPLE + "/busy")).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("rate_limited"));
    }

    @Test
    void failuresAreTraceableWithoutLoggingInputOrExceptionText(CapturedOutput output) throws Exception {
        var response = mvc.perform(get(SAMPLE + "/failure").queryParam("q", "private-question"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.error").value("internal_error"))
                .andReturn().getResponse();
        assertThat(response.getContentAsString()).doesNotContain("private-", "IllegalStateException");
        assertThat(output.getAll()).contains(response.getHeader(RequestTraceFilter.HEADER), "reason=internal_error")
                .doesNotContain("private-question", "private-exception-details");
    }

    // These routes live only on the test classpath.
    @TestComponent
    @RestController
    static class Probes {
        @GetMapping(SAMPLE)
        ApiResponse<PageResult<String>> page(@Valid @ModelAttribute PageQuery query) {
            return ApiResponse.ok(PageResult.of(query, List.of(), 0));
        }

        @GetMapping(SAMPLE + "/conflict")
        void conflict() {
            throw new ApiException(ApiError.CONFLICT);
        }

        @GetMapping(SAMPLE + "/busy")
        void busy() {
            throw new ApiException(ApiError.RATE_LIMITED);
        }

        @GetMapping(SAMPLE + "/failure")
        void failure() {
            throw new IllegalStateException("private-exception-details");
        }
    }
}
