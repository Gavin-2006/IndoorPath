package com.indoorpath;

import com.indoorpath.web.ApiPaths;
import jakarta.servlet.http.Cookie;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:personnel;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "indoorpath.admin.setup-code=personnel-test-only-0000000000000000",
        "indoorpath.campus.roster="
})
@ActiveProfiles({"local", "captcha-test"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
class PersonnelTest {
    private static final String ADMIN = ApiPaths.ADMIN;
    private static final String PEOPLE = ADMIN + "/personnel";
    private static final String BATCH = """
            {"entries":[{"kind":"STUDENT","number":"00123123"},{"kind":"STAFF","number":"t120045"},
                        {"kind":"STAFF","number":"T120045"}]}
            """;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcClient db;
    private final String password = UUID.randomUUID().toString();

    record Session(Cookie cookie, String csrf) {
        MockHttpServletRequestBuilder with(MockHttpServletRequestBuilder b) {
            return b.cookie(cookie).header("X-Admin-CSRF",csrf).contentType(MediaType.APPLICATION_JSON);
        }
    }

    private Session enter(String action, Map<String,String> body) throws Exception {
        var result = mvc.perform(post(ADMIN+"/auth/"+action).header("X-Admin-Request","1")
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsBytes(
                        CaptchaInput.form(mvc, ADMIN + "/auth", body))))
                .andExpect(status().isOk()).andReturn().getResponse();
        return new Session(result.getCookie("indoorpath_admin"),
                mapper.readTree(result.getContentAsByteArray()).at("/data/csrf").asString());
    }

    private Session create(Session admin, String name, String role) throws Exception {
        mvc.perform(admin.with(post(ADMIN+"/accounts")).content(mapper.writeValueAsBytes(Map.of(
                "username",name,"role",role,"password",password)))).andExpect(status().isOk());
        return enter("login",Map.of("username",name,"password",password));
    }

    private ResultActions campus(String pwd, String token) throws Exception {
        String id = "00123123";
        return mvc.perform(post(ApiPaths.CAMPUS + (token==null ? "/login" : "/first-password"))
                .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsBytes(token==null
                        ? CaptchaInput.form(mvc, ApiPaths.CAMPUS, Map.of("number",id,"password",pwd))
                        : Map.of("number",id,"password",pwd,"challenge",token))));
    }
    private JsonNode data(ResultActions actions) throws Exception {
        return mapper.readTree(actions.andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()).get("data");
    }

    @Test
    void restrictedDirectoryAndResetLifecycle() throws Exception {
        Session admin=enter("setup",Map.of("code","personnel-test-only-0000000000000000","username","owner","password",password));
        Session hr=create(admin,"office","HR");
        mvc.perform(get(PEOPLE)).andExpect(status().isUnauthorized());
        for (String role : new String[]{"EDITOR","VIEWER"}) {
            Session other=create(admin,role.toLowerCase(),role);
            mvc.perform(other.with(get(PEOPLE))).andExpect(status().isForbidden());
            mvc.perform(other.with(post(PEOPLE+"/import")).content(BATCH)).andExpect(status().isForbidden());
            mvc.perform(other.with(post(PEOPLE+"/reset"))).andExpect(status().isForbidden());
            mvc.perform(other.with(get(PEOPLE+"/numbers"))).andExpect(status().isForbidden());
            mvc.perform(other.with(post(PEOPLE+"/match"))).andExpect(status().isForbidden());
            mvc.perform(other.with(post(PEOPLE+"/reset-batch"))).andExpect(status().isForbidden());
        }
        for (String path : new String[]{ADMIN+"/buildings",ADMIN+"/accounts",ApiPaths.PUBLICATIONS+"/shuangli/draft"})
            mvc.perform(hr.with(get(path))).andExpect(status().isForbidden());
        mvc.perform(post(PEOPLE+"/import").cookie(hr.cookie)).andExpect(status().isForbidden());
        mvc.perform(hr.with(post(PEOPLE+"/import")).content(BATCH.replace("t120045","bad")))
                .andExpect(status().isBadRequest());
        mvc.perform(hr.with(post(PEOPLE+"/import")).content(BATCH.replace("t120045","00123123")))
                .andExpect(status().isBadRequest());
        campus("123123",null).andExpect(status().isUnauthorized());
        mvc.perform(hr.with(post(PEOPLE+"/import")).content(BATCH))
                .andExpect(jsonPath("$.data.added").value(2)).andExpect(jsonPath("$.data.skipped").value(1));
        var page=data(mvc.perform(admin.with(get(PEOPLE+"?kind=STAFF&q=t120"))));
        assertThat(page.get("total").asInt()).isOne();
        assertThat(page.at("/items/0/number").asString()).isEqualTo("T120045");
        assertThat(page.toString()).doesNotContain("storageKey","password","challenge");
        String initial = data(campus("123123",null)).get("challenge").asString();
        String old = UUID.randomUUID().toString(), next = UUID.randomUUID().toString();
        JsonNode unlocked = data(campus(old, initial));
        var repeated = data(mvc.perform(admin.with(post(PEOPLE+"/import")).content(BATCH)));
        assertThat(repeated.get("added").asInt()).isZero();
        assertThat(repeated.get("existing").size()).isEqualTo(2);
        assertThat(data(campus(old,null)).get("storageId")).isEqualTo(unlocked.get("storageId"));
        mvc.perform(hr.with(get(PEOPLE+"/numbers?kind=STUDENT&status=ACTIVE&q=001")))
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0]").value("00123123"));
        mvc.perform(hr.with(post(PEOPLE+"/match")).content("""
                {"numbers":["t120045","T120045","UNKNOWN","00123123"]}
                """)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(org.hamcrest.Matchers.containsInAnyOrder("T120045","00123123")));
        mvc.perform(hr.with(get(PEOPLE+"?status=RESET"))).andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(hr.with(post(PEOPLE+"/reset-batch")).content("""
                {"numbers":["00123123","unknown"]}
                """)).andExpect(status().isNotFound());
        mvc.perform(hr.with(post(PEOPLE+"/reset-batch")).content("""
                {"numbers":["00123123","bad"]}
                """)).andExpect(status().isBadRequest());
        assertThat(data(campus(old,null)).get("storageId")).isEqualTo(unlocked.get("storageId"));
        String reset = "{\"number\":\"00123123\"}";
        mvc.perform(hr.with(post(PEOPLE+"/reset-batch")).content("""
                {"numbers":["00123123","t120045","T120045"]}
                """)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(2));
        mvc.perform(hr.with(get(PEOPLE+"?status=RESET"))).andExpect(jsonPath("$.data.total").value(2));
        campus(old,null).andExpect(status().isUnauthorized());
        JsonNode gate = data(campus("123123",null));
        assertThat(gate.get("afterReset").asBoolean()).isTrue();
        assertThat(gate.has("storageKey")).isFalse();
        mvc.perform(admin.with(post(PEOPLE+"/reset")).content(reset)).andExpect(status().isOk());
        campus(next,gate.get("challenge").asString()).andExpect(status().isUnauthorized());
        String fresh = data(campus("123123",null)).get("challenge").asString();
        JsonNode changed = data(campus(next,fresh));
        assertThat(changed.get("firstLogin").asBoolean()).isFalse();
        assertThat(changed.get("storageId")).isEqualTo(unlocked.get("storageId"));
        assertThat(changed.get("storageKey")).isEqualTo(unlocked.get("storageKey"));
        campus("123123",null).andExpect(status().isUnauthorized());
        campus(next,null).andExpect(status().isOk());
        assertThat(db.sql("SELECT COUNT(*) FROM change_audit WHERE action_code LIKE 'CAMPUS%' AND actor_id='office'")
                .query(Integer.class).single()).isEqualTo(3);
    }
}
