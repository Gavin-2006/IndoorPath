package com.indoorpath;

import java.util.UUID;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:admin;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
    "indoorpath.admin.setup-code=test-only-abcdefghijklmnopqrstuvwxyz123456"
})
@ActiveProfiles({"local", "captcha-test"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
class AdminAccessTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired JdbcClient db;
    private static final String ROOT = ApiPaths.ADMIN;
    private static final String AUTH = ROOT + "/auth";
    private static final String MAP = ApiPaths.PUBLICATIONS + "/shuangli";
    private final String password = UUID.randomUUID().toString();

    record Browser(Cookie cookie, String csrf) {
        MockHttpServletRequestBuilder request(MockHttpServletRequestBuilder builder) {
            return builder.cookie(cookie).header("X-Admin-CSRF",csrf).contentType(MediaType.APPLICATION_JSON);
        }
    }
    private Browser enter(String action, String input) throws Exception {
        var res = mvc.perform(post(AUTH + "/" + action).header("X-Admin-Request","1")
                .contentType(MediaType.APPLICATION_JSON).content(CaptchaInput.json(mvc, AUTH, input))).andExpect(status().isOk())
                .andReturn().getResponse();
        Cookie cookie = res.getCookie("indoorpath_admin");
        assertThat(cookie).isNotNull();
        assertThat(cookie.isHttpOnly()).isTrue();
        assertThat(res.getContentAsString()).doesNotContain(password, cookie.getValue());
        return new Browser(cookie, mapper.readTree(res.getContentAsByteArray()).at("/data/csrf").asString());
    }

    private Browser renew(Browser before) throws Exception {
        mvc.perform(post(AUTH+"/refresh").cookie(before.cookie)).andExpect(status().isForbidden());
        mvc.perform(post(AUTH+"/refresh").cookie(before.cookie).header("X-Admin-CSRF", "wrong"))
                .andExpect(status().isForbidden());
        var res = mvc.perform(before.request(post(AUTH+"/refresh")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.csrf").value(before.csrf))
                .andExpect(header().string("Set-Cookie", org.hamcrest.Matchers.containsString("SameSite=Strict")))
                .andReturn().getResponse();
        var cookie = res.getCookie("indoorpath_admin");
        assertThat(cookie).isNotNull();
        assertThat(cookie.getValue()).isNotEqualTo(before.cookie.getValue());
        assertThat(cookie.isHttpOnly()).isTrue();
        assertThat(cookie.getPath()).isEqualTo(ROOT);
        assertThat(cookie.getMaxAge()).isEqualTo(8 * 3600);
        assertThat(res.getContentAsString()).doesNotContain(cookie.getValue(), before.cookie.getValue());
        long remaining = mapper.readTree(res.getContentAsByteArray()).at("/data/expiresInMs").asLong();
        assertThat(remaining).isBetween(28_790_000L,28_800_000L);
        mvc.perform(before.request(post(AUTH+"/refresh"))).andExpect(status().isUnauthorized());
        mvc.perform(before.request(get(AUTH+"/me"))).andExpect(status().isUnauthorized());
        mvc.perform(get(AUTH+"/me").cookie(cookie)).andExpect(status().isOk());
        return new Browser(cookie, before.csrf);
    }

    @Test
    void firstUseRolesChangesAndRevocation() throws Exception {
        String setup = """
              {"code":"test-only-abcdefghijklmnopqrstuvwxyz123456","username":"owner","password":"%s"}
              """.formatted(password);
        mvc.perform(post(AUTH+"/setup").contentType(MediaType.APPLICATION_JSON).content(setup))
                .andExpect(status().isForbidden());
        mvc.perform(post(AUTH+"/setup").header("X-Admin-Request","1").contentType(MediaType.APPLICATION_JSON)
                .content(CaptchaInput.json(mvc, AUTH, setup.replace("test-only-", "incorrect-")))).andExpect(status().isForbidden());
        mvc.perform(get(AUTH+"/status")).andExpect(jsonPath("$.data.needsSetup").value(true));
        var owner = enter("setup", setup);
        db.sql("UPDATE admin_session SET expires_at=? WHERE username='owner'")
                .param(java.sql.Timestamp.from(java.time.Instant.now().plusSeconds(90))).update();
        mvc.perform(owner.request(get(AUTH+"/me"))).andExpect(status().isOk())
                .andExpect(header().doesNotExist("Set-Cookie"))
                .andExpect(jsonPath("$.data.expiresInMs").value(org.hamcrest.Matchers.lessThan(91000)));
        owner = renew(owner);
        assertThat(db.sql("SELECT COUNT(*) FROM admin_session WHERE username='owner'")
                .query(Integer.class).single()).isEqualTo(1);
        mvc.perform(get(AUTH+"/status")).andExpect(jsonPath("$.data.needsSetup").value(false));
        mvc.perform(owner.request(patch(ROOT+"/accounts/owner")).content("""
                {"role":"VIEWER","enabled":false}
                """)).andExpect(status().isForbidden());
        mvc.perform(post(AUTH+"/setup").header("X-Admin-Request","1").contentType(MediaType.APPLICATION_JSON)
                .content(CaptchaInput.json(mvc, AUTH, setup))).andExpect(status().isConflict());
        mvc.perform(get(AUTH+"/me").cookie(owner.cookie)).andExpect(jsonPath("$.data.role").value("ADMIN"));
        mvc.perform(post(ROOT+"/accounts").cookie(owner.cookie)).andExpect(status().isForbidden());
        String login = "{\"username\":\"editor\",\"password\":\"" + password + "\"}";
        mvc.perform(owner.request(post(ROOT+"/accounts")).content(login.replace("}",",\"role\":\"EDITOR\"}")))
                .andExpect(status().isOk());
        mvc.perform(post(AUTH + "/login").header("X-Admin-Request","1").contentType(MediaType.APPLICATION_JSON)
                .content(CaptchaInput.json(mvc, AUTH, login.replace(password, "楼".repeat(25))))).andExpect(status().isUnauthorized());
        mvc.perform(owner.request(post(ROOT+"/accounts")).content(
                login.replace("editor","retired").replace("}",",\"role\":\"PUBLISHER\"}")))
                .andExpect(status().isBadRequest());
        mvc.perform(owner.request(patch(ROOT+"/accounts/editor")).content("""
                {"role":"PUBLISHER","enabled":true}
                """)).andExpect(status().isBadRequest());
        String disable = """
                {"enabled":false,"accounts":[{"username":"editor","role":"EDITOR"}]}
                """;
        mvc.perform(owner.request(patch(ROOT+"/accounts")).content(disable.replace("]",",{\"username\":\"owner\",\"role\":\"ADMIN\"}]")))
                .andExpect(status().isForbidden());
        mvc.perform(owner.request(patch(ROOT+"/accounts")).content(disable.replace("EDITOR","ADMIN")))
                .andExpect(status().isConflict());
        var editor = renew(enter("login",login));
        mvc.perform(editor.request(patch(ROOT+"/accounts")).content(disable)).andExpect(status().isForbidden());
        mvc.perform(editor.request(get(ROOT+"/buildings"))).andExpect(status().isOk());
        mvc.perform(editor.request(post(ROOT+"/buildings"))).andExpect(status().isForbidden());
        mvc.perform(editor.request(patch(ROOT+"/buildings/shuangli/name"))).andExpect(status().isForbidden());
        mvc.perform(editor.request(patch(ROOT+"/buildings/shuangli/visibility"))).andExpect(status().isForbidden());
        String walk = """
                {"revision":0,"closedFloors":[4],"closedLinks":["west"],"doors":{
                    "7/6714":{"mode":"named","name":"工作室"},
                    "7/6714-2":{"mode":"link","target":"6714"},
                    "2/西6214":{"mode":"unused"}}}
                """;
        String publicWalk = ApiPaths.PUBLIC+"/buildings/shuangli/roam";
        mvc.perform(get(publicWalk)).andExpect(status().isOk()).andExpect(jsonPath("$.data.revision").value(0));
        mvc.perform(editor.request(put(MAP+"/roam")).content(walk.replace("west","east")))
                .andExpect(status().isBadRequest());
        mvc.perform(editor.request(put(MAP+"/roam")).content(walk.replace("6714-2","6816-2")))
                .andExpect(status().isBadRequest());
        mvc.perform(editor.request(put(MAP+"/roam")).content(walk))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.revision").value(1));
        mvc.perform(editor.request(put(MAP+"/roam")).content(walk)).andExpect(status().isConflict());
        mvc.perform(get(publicWalk)).andExpect(jsonPath("$.data.closedFloors[0]").value(4))
                .andExpect(jsonPath("$.data.doors['7/6714-2'].target").value("6714"));
        assertThat(db.sql("SELECT count(*) FROM change_audit WHERE action_code='ROAM_SAVE'")
                .query(Integer.class).single()).isEqualTo(1);
        String info = """
                {"place":"2:6207","kind":"alias","detail":"礼堂","edit":0}
                """;
        mvc.perform(editor.request(post(MAP+"/knowledge")).content(info)).andExpect(status().isOk());
        long item = db.sql("SELECT id FROM guide_knowledge WHERE building_id='shuangli' AND place_key='2:6207' AND kind='alias' AND detail='礼堂'").query(Long.class).single();
        mvc.perform(editor.request(put(MAP+"/knowledge/"+item)).content(info.replace("礼堂","大讲堂")
                .replace(":0}",":1}"))).andExpect(status().isOk());
        String removals = """
                {"entries":[{"id":%d,"edit":2},{"id":%d,"edit":1}]}
                """.formatted(item,item);
        mvc.perform(editor.request(post(MAP+"/knowledge/batch-delete")).content(removals))
                .andExpect(status().isConflict());
        mvc.perform(editor.request(delete(MAP+"/knowledge/"+item+"?edit=2"))).andExpect(status().isOk());
        String passage = """
                {"snapshotId":"shuangli-8f-v7","passageRevision":%d,"target":"connector:central-lift-b",
                 "closed":%s,"reason":"例行检修"}
                """;
        mvc.perform(editor.request(put(MAP+"/passages")).content(passage.formatted(0,true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.closed['connector:central-lift-b']").value("例行检修"))
                .andExpect(jsonPath("$.data.closed['connector:central-lift-a']").doesNotExist());
        mvc.perform(editor.request(put(MAP+"/passages")).content(passage.formatted(1,false)))
                .andExpect(status().isOk());
        String closures = """
                {"snapshotId":"shuangli-8f-v7","passageRevision":2,"targets":["floor:2","floor:3"],
                 "closed":true,"reason":"现场检修"}
                """;
        mvc.perform(editor.request(put(MAP+"/passages/batch")).content(closures.replace("floor:3","floor:999")))
                .andExpect(status().isConflict());
        mvc.perform(editor.request(put(MAP+"/passages/batch")).content(closures.replace("floor:3","floor:2")))
                .andExpect(status().isBadRequest());
        mvc.perform(editor.request(put(MAP+"/passages/batch")).content(closures))
                .andExpect(jsonPath("$.data.passageRevision").value(4))
                .andExpect(jsonPath("$.data.closed.length()").value(2));
        mvc.perform(editor.request(get(MAP+"/operations"))).andExpect(jsonPath("$.data.history.length()").value(4));
        mvc.perform(editor.request(put(MAP+"/passages/batch")).content(closures)).andExpect(status().isConflict());
        mvc.perform(editor.request(put(MAP+"/passages/batch")).content(closures.replace(":2,",":4,").replace("true","false")))
                .andExpect(jsonPath("$.data.closed").isEmpty());
        mvc.perform(editor.request(get(ROOT+"/accounts"))).andExpect(status().isForbidden());
        mvc.perform(editor.request(post(MAP+"/drafts")).content("{\"baseId\":\"shuangli-8f-v7\"}")).andExpect(status().isOk());
        String id = db.sql("SELECT snapshot_id FROM map_draft").query(String.class).single();
        String draft = MAP+"/drafts/"+id;
        String draftBatch = """
                {"edges":[{"floor":1,"edge":0}],"connectors":["missing"],"change":{"closed":true,"reason":"施工"}}
                """;
        mvc.perform(editor.request(put(draft+"/passages?edit=0")).content(draftBatch)).andExpect(status().isNotFound());
        assertThat(db.sql("SELECT COUNT(*) FROM closed_passage WHERE snapshot_id=? AND floor_no=1 AND edge_no=0")
                .param(id).query(Integer.class).single()).isZero();
        String room = draft+"/floors/2/rooms/6207?edit=0";
        for (String invalid : new String[]{"{\"purposeUncertain\":false}", "{\"purpose\":\"   \"}",
                "{\"purposeUncertain\":true,\"purpose\":\"会议\"}", "{\"purpose\":\""+"会".repeat(161)+"\"}"})
            mvc.perform(editor.request(patch(room)).content(invalid)).andExpect(status().isBadRequest());
        mvc.perform(editor.request(patch(room)).content("""
                {"name":"报告厅测试","purposeUncertain":false,"purpose":"举办学术讲座"}
                """)).andExpect(status().isOk());
        String directory = ApiPaths.PUBLIC+"/buildings/shuangli/rooms";
        mvc.perform(get(directory).param("q","学术讲座")).andExpect(jsonPath("$.data").isEmpty());
        mvc.perform(editor.request(post(draft+"/publish?edit=1")).content("{\"evidenceRef\":\"TEST\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(editor.request(delete(draft+"?edit=1"))).andExpect(status().isForbidden());
        mvc.perform(editor.request(post(MAP+"/rollback"))).andExpect(status().isForbidden());
        mvc.perform(owner.request(patch(ROOT+"/accounts/editor")).content("{\"role\":\"VIEWER\",\"enabled\":true}"))
                .andExpect(status().isOk());
        mvc.perform(editor.request(get(MAP+"/draft"))).andExpect(status().isUnauthorized());
        mvc.perform(editor.request(post(AUTH+"/refresh"))).andExpect(status().isUnauthorized());
        var viewer = enter("login",login);
        mvc.perform(viewer.request(get(ROOT+"/buildings"))).andExpect(status().isOk());
        mvc.perform(viewer.request(get(MAP+"/roam"))).andExpect(status().isOk());
        mvc.perform(viewer.request(put(MAP+"/roam")).content(walk)).andExpect(status().isForbidden());
        mvc.perform(viewer.request(get(MAP+"/operations"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.knowledge[?(@.place == '2:西6216' && @.kind == 'facility')].detail")
                        .value(org.hamcrest.Matchers.contains("饮水机在双理楼二楼西6216门外，贴墙放置。")));
        mvc.perform(viewer.request(get(ROOT+"/accounts"))).andExpect(status().isForbidden());
        mvc.perform(viewer.request(post(MAP+"/drafts"))).andExpect(status().isForbidden());
        mvc.perform(viewer.request(post(MAP+"/knowledge")).content(info)).andExpect(status().isForbidden());
        mvc.perform(viewer.request(put(MAP+"/knowledge/1"))).andExpect(status().isForbidden());
        mvc.perform(viewer.request(delete(MAP+"/knowledge/1"))).andExpect(status().isForbidden());
        mvc.perform(viewer.request(put(MAP+"/passages/batch")).content(closures)).andExpect(status().isForbidden());
        mvc.perform(viewer.request(put(draft+"/passages?edit=1")).content(draftBatch)).andExpect(status().isForbidden());
        mvc.perform(viewer.request(post(MAP+"/knowledge/batch-delete")).content(removals)).andExpect(status().isForbidden());
        mvc.perform(viewer.request(put(MAP+"/passages")).content(passage.formatted(2,true)))
                .andExpect(status().isForbidden());
        mvc.perform(viewer.request(get(MAP+"/draft"))).andExpect(status().isOk());
        mvc.perform(viewer.request(delete(draft+"/floors/8?edit=1"))).andExpect(status().isForbidden());
        mvc.perform(owner.request(patch(ROOT+"/accounts/editor")).content("{\"role\":\"VIEWER\",\"enabled\":false}"))
                .andExpect(status().isOk());
        mvc.perform(viewer.request(get(AUTH+"/me"))).andExpect(status().isUnauthorized());
        mvc.perform(post(AUTH + "/login").header("X-Admin-Request","1").contentType(MediaType.APPLICATION_JSON)
                .content(CaptchaInput.json(mvc, AUTH, login))).andExpect(status().isUnauthorized());
        mvc.perform(owner.request(post(draft+"/publish?edit=1")).content("{\"evidenceRef\":\"TEST\"}"))
                .andExpect(status().isOk());
        mvc.perform(get(directory).param("q","学术讲座")).andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].name").value("报告厅测试"))
                .andExpect(jsonPath("$.data[0].purpose").value("举办学术讲座"));
        assertThat(db.sql("SELECT actor_id FROM change_audit WHERE action_code='PUBLISH' AND revision=8")
                .query(String.class).single()).isEqualTo("admin:owner");
        String ownerLogin = login.replace("editor","owner");
        db.sql("UPDATE admin_session SET expires_at=? WHERE username='owner'")
                .param(java.sql.Timestamp.from(java.time.Instant.now().minusSeconds(20))).update();
        mvc.perform(owner.request(get(MAP+"/versions"))).andExpect(status().isUnauthorized());
        mvc.perform(owner.request(post(AUTH+"/refresh"))).andExpect(status().isUnauthorized());
        owner = enter("login",ownerLogin);
        String next = UUID.randomUUID().toString();
        mvc.perform(owner.request(post(AUTH+"/password")).content(
                "{\"current\":\"" + password + "\",\"next\":\"" + next + "\"}")).andExpect(status().isOk());
        mvc.perform(owner.request(get(AUTH+"/me"))).andExpect(status().isUnauthorized());
        mvc.perform(owner.request(post(AUTH+"/refresh"))).andExpect(status().isUnauthorized());
        var fresh = renew(enter("login", "{\"username\":\"owner\",\"password\":\"" + next + "\"}"));
        mvc.perform(fresh.request(post(AUTH+"/logout"))).andExpect(status().isOk());
        mvc.perform(fresh.request(get(AUTH+"/me"))).andExpect(status().isUnauthorized());
        mvc.perform(fresh.request(post(AUTH+"/refresh"))).andExpect(status().isUnauthorized());
    }
}
