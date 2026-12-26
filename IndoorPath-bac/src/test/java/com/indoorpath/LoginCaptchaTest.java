package com.indoorpath;

import com.indoorpath.web.ApiPaths;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.ObjectMapper;

import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:captcha;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "indoorpath.campus.roster="
})
@ActiveProfiles({"local", "captcha-test"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
class LoginCaptchaTest {
    private static final String ADMIN = ApiPaths.ADMIN + "/auth";
    private static final String CAMPUS = ApiPaths.CAMPUS;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcClient db;

    private ResultActions submit(String path, String id, String answer) throws Exception {
        var body = mapper.createObjectNode().put("password", "not-a-real-password");
        if (path.startsWith(CAMPUS)) body.put("number", "20260001");
        else body.put("username", "example");
        if (path.endsWith("setup")) body.put("code", "fixture");
        if (id != null) body.put("captchaId", id).put("captcha", answer);
        return mvc.perform(post(path).header("X-Admin-Request", "1")
                .contentType(MediaType.APPLICATION_JSON).content(body.toString()));
    }

    @Test
    void bothFormsRequireACodeAndDoNotReturnItsValue() throws Exception {
        for (String root : new String[]{ADMIN, CAMPUS}) {
            var response = mvc.perform(get(root + "/captcha")).andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.data.expiresInSeconds").value(120))
                    .andReturn().getResponse();
            var data = mapper.readTree(response.getContentAsByteArray()).get("data");
            assertThat(data.size()).isEqualTo(3);
            assertThat(data.get("captchaId").asString()).hasSize(36);
            assertThat(data.get("image").asString()).startsWith("data:image/png;base64,iVBOR");
            submit(root + "/login", null, null).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("captcha_expired"));
        }
        submit(ADMIN + "/setup", null, null).andExpect(status().isBadRequest());
        assertThat(db.sql("SELECT COUNT(*) FROM campus_account").query(Integer.class).single()).isZero();
    }

    @Test
    void wrongExpiredAndCrossAudienceCodesCannotReachPasswordVerification() throws Exception {
        var id = CaptchaInput.issue(mvc, CAMPUS);
        submit(ADMIN + "/login", id, "0372").andExpect(jsonPath("$.error").value("captcha_expired"));
        submit(CAMPUS + "/login", id, "0000").andExpect(jsonPath("$.error").value("captcha_invalid"));
        submit(CAMPUS + "/login", id, "0372").andExpect(jsonPath("$.error").value("captcha_expired"));
        var stale = CaptchaInput.issue(mvc, ADMIN);
        db.sql("UPDATE login_captcha SET expires_at=CURRENT_TIMESTAMP WHERE captcha_id=?").param(stale).update();
        submit(ADMIN + "/login", stale, "0372").andExpect(jsonPath("$.error").value("captcha_expired"));
        assertThat(db.sql("SELECT COUNT(*) FROM campus_account").query(Integer.class).single()).isZero();
    }

    @Test
    void evenConcurrentSubmissionsOnlyConsumeOneCodeOnce() throws Exception {
        var id = CaptchaInput.issue(mvc, ADMIN);
        try (var pool = Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<String> login = () -> {
                var response = submit(ADMIN + "/login", id, "0372").andReturn().getResponse();
                return mapper.readTree(response.getContentAsByteArray()).get("error").asString();
            };
            var first = pool.submit(login);
            var second = pool.submit(login);
            assertThat(java.util.List.of(first.get(), second.get())).containsExactlyInAnyOrder("captcha_expired", "bad_login");
        }
    }
}
