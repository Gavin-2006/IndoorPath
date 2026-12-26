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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:campus;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "indoorpath.campus.roster="
})
@ActiveProfiles({"local", "captcha-test"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
class CampusAccessTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcClient db;

    private ResultActions request(String action, Map<String, String> input) throws Exception {
        return mvc.perform(post(ApiPaths.CAMPUS + "/" + action).contentType(MediaType.APPLICATION_JSON)
                .content(mapper.writeValueAsBytes(input)));
    }

    private ResultActions login(String id, String password) throws Exception {
        return request("login", CaptchaInput.form(mvc, ApiPaths.CAMPUS, Map.of("number", id, "password", password)));
    }

    private JsonNode data(ResultActions result) throws Exception {
        var res = result.andExpect(status().isOk()).andExpect(header().string("Cache-Control", containsString("no-store")))
                .andReturn().getResponse();
        assertThat(res.getCookies()).isEmpty();
        return mapper.readTree(res.getContentAsByteArray()).get("data");
    }

    @Test
    void initialPasswordOnlyPermitsOnePasswordChange() throws Exception {
        String id = "20260001", initial = "260001", password = UUID.randomUUID().toString();
        login("20260009", "260009").andExpect(status().isUnauthorized());
        assertThat(db.sql("SELECT COUNT(*) FROM campus_account WHERE account_id LIKE '%20260009'")
                .query(Integer.class).single()).isZero();
        login(id, "wrong").andExpect(status().isUnauthorized());
        JsonNode gate = data(login(id, initial));
        assertThat(gate.get("mustChangePassword").asBoolean()).isTrue();
        assertThat(gate.has("storageKey")).isFalse();
        String challenge = gate.get("challenge").asString();
        var change = Map.of("number", id, "challenge", challenge, "password", password);
        request("first-password", Map.of("number", id, "challenge", challenge, "password", initial))
                .andExpect(status().isBadRequest());
        request("first-password", Map.of("number", "T100001", "challenge", challenge, "password", password))
                .andExpect(status().isUnauthorized());
        JsonNode first = data(request("first-password", change));
        assertThat(first.get("firstLogin").asBoolean()).isTrue();
        assertThat(first.get("storageKey").asString()).hasSize(64);
        request("first-password", change).andExpect(status().isUnauthorized());
        login(id, initial).andExpect(status().isUnauthorized());
        JsonNode next = data(login(id, password));
        assertThat(next.get("firstLogin").asBoolean()).isFalse();
        assertThat(next.get("storageKey")).isEqualTo(first.get("storageKey"));
        assertThat(next.get("storageId")).isEqualTo(first.get("storageId"));
        assertThat(next.get("noncePrefix")).isNotEqualTo(first.get("noncePrefix"));
        assertThat(db.sql("SELECT password_hash FROM campus_account WHERE account_id='demo:20260001'")
                .query(String.class).single()).startsWith("$2").doesNotContain(password);
        mvc.perform(get(ApiPaths.ADMIN + "/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void staffLoginThrottlesFailuresAndExpiresChallenge() throws Exception {
        String id = "T100001";
        for (int i = 0; i < 5; i++) login(id, "wrong").andExpect(status().isUnauthorized());
        login(id, "100001").andExpect(status().isTooManyRequests());
        db.sql("UPDATE campus_account SET locked_until=NULL WHERE account_id='demo:T100001'").update();
        String previous = data(login("t100001", "100001")).get("challenge").asString();
        String token = data(login(id, "100001")).get("challenge").asString();
        request("first-password", Map.of("number", id, "challenge", previous, "password", UUID.randomUUID().toString()))
                .andExpect(status().isUnauthorized());
        db.sql("UPDATE campus_account SET challenge_expires=CURRENT_TIMESTAMP WHERE account_id='demo:T100001'").update();
        request("first-password", Map.of("number", id, "challenge", token, "password", UUID.randomUUID().toString()))
                .andExpect(status().isUnauthorized());
    }
}
