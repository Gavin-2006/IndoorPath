package com.indoorpath;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;

import com.indoorpath.audit.ChangeAudit;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import com.indoorpath.web.RequestTraceFilter;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

// Exercise the production security settings. Use a dedicated in-memory database, never production data.
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:access;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "indoorpath.campus.roster=",
        "indoorpath.security.issuer=https://test.example",
        "indoorpath.security.allowed-origins="
})
@ActiveProfiles({"prod", "captcha-test"})
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@Import(AccessAndAuditTest.Probes.class)
@ExtendWith(OutputCaptureExtension.class)
class AccessAndAuditTest {
    private static final String SURVEY = ApiPaths.SURVEYS + "/test";
    private static final String PUBLISH = ApiPaths.PUBLICATIONS + "/test/drafts/fixture/publish";
    private static KeyPair key;
    private static Path publicKey;

    @Autowired MockMvc mvc;
    @Autowired JdbcClient jdbc;

    @DynamicPropertySource
    static void publicKey(DynamicPropertyRegistry properties) throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        key = generator.generateKeyPair();
        publicKey = Files.createTempFile("indoorpath-test-", ".pem");
        String pem = Base64.getMimeEncoder().encodeToString(key.getPublic().getEncoded());
        Files.writeString(publicKey, "-----BEGIN PUBLIC KEY-----\n" + pem + "\n-----END PUBLIC KEY-----\n");
        properties.add("indoorpath.security.public-key", () -> publicKey.toUri().toString());
    }

    @AfterAll
    static void cleanup() throws Exception {
        if (publicKey != null) Files.deleteIfExists(publicKey);
    }

    private static String bearer(String scope, String audience, Instant expires) throws Exception {
        var claims = new JWTClaimsSet.Builder().issuer("https://test.example").subject("test-operator")
                .audience(audience).expirationTime(expires == null ? null : Date.from(expires))
                .claim("scope", scope).build();
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.RS256), claims);
        jwt.sign(new RSASSASigner((RSAPrivateKey) key.getPrivate()));
        return "Bearer " + jwt.serialize();
    }

    private static String bearer(String scope) throws Exception {
        return bearer(scope, "indoorpath-api", Instant.now().plusSeconds(120));
    }

    @Test
    void prodDisablesDocsAndStillAllowsHealth() throws Exception {
        mvc.perform(get(ApiPaths.HEALTH)).andExpect(status().isOk());
        mvc.perform(get("/v3/api-docs")).andExpect(status().isUnauthorized());
        mvc.perform(get("/swagger-ui/index.html")).andExpect(status().isUnauthorized());
    }

    @Test
    void productionWithoutRosterDoesNotAcceptLocalCampusExamples() throws Exception {
        for (String id : new String[]{"20260001", "T100001"}) {
            String input = "{\"number\":\"" + id + "\",\"password\":\"" + id.substring(id.length() - 6) + "\"}";
            mvc.perform(post(ApiPaths.CAMPUS + "/login").contentType(MediaType.APPLICATION_JSON)
                    .content(CaptchaInput.json(mvc, ApiPaths.CAMPUS, input)))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error").value("bad_login"));
        }
        assertThat(jdbc.sql("SELECT COUNT(*) FROM campus_account").query(Integer.class).single()).isZero();
    }

    @Test
    void validIdentityIsRequiredBeforeReadingTheBody(CapturedOutput output) throws Exception {
        String expired = bearer("survey:write", "indoorpath-api", Instant.now().minusSeconds(30));
        String wrongAudience = bearer("survey:write", "other", Instant.now().plusSeconds(60));
        for (String token : new String[]{expired, wrongAudience, bearer("survey:write", "indoorpath-api", null)}) {
            mvc.perform(post(SURVEY).header(HttpHeaders.AUTHORIZATION, token)
                            .contentType(MediaType.APPLICATION_JSON).content("private-data"))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error").value("unauthorized"));
            assertThat(output.getAll()).doesNotContain(token.substring(7), "private-data");
        }
    }

    @Test
    void collectionPermissionDoesNotGrantAccessToOriginalsOrPublication() throws Exception {
        String writer = bearer("survey:write");
        mvc.perform(get(SURVEY).header(HttpHeaders.AUTHORIZATION, writer))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("forbidden"));
        mvc.perform(post(PUBLISH).header(HttpHeaders.AUTHORIZATION, writer)).andExpect(status().isForbidden());
        mvc.perform(get(SURVEY).header(HttpHeaders.AUTHORIZATION, bearer("survey:read")))
                .andExpect(status().isOk());
        mvc.perform(post(SURVEY).header(HttpHeaders.AUTHORIZATION, writer)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"label\":\"东6207\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void malformedUnknownAndInvalidFieldsAreNeverEchoed(CapturedOutput output) throws Exception {
        String writer = bearer("survey:write");
        for (String payload : new String[]{"{", "{\"label\":\"test\",\"extra\":\"private-data\"}",
                "{\"label\":\"private-data\"}", "{\"label\":\"test\"}{}"}) {
            var response = mvc.perform(post(SURVEY).header(HttpHeaders.AUTHORIZATION, writer)
                            .contentType(MediaType.APPLICATION_JSON).content(payload))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("invalid_request"))
                    .andReturn().getResponse();
            assertThat(response.getContentAsString()).doesNotContain("private-data");
        }
        mvc.perform(post(SURVEY).header(HttpHeaders.AUTHORIZATION, writer)
                        .contentType(MediaType.TEXT_PLAIN).content("private-data"))
                .andExpect(status().isUnsupportedMediaType());
        assertThat(output.getAll()).doesNotContain("private-data", writer.substring(7));
    }

    @Test
    void auditUsesTheVerifiedActorAndRollsBackWithTheChange() throws Exception {
        String admin = bearer("map:admin");
        mvc.perform(post(PUBLISH).header(HttpHeaders.AUTHORIZATION, bearer("map:publish")))
                .andExpect(status().isForbidden());
        var response = mvc.perform(post(PUBLISH).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk()).andReturn().getResponse();
        String id = response.getHeader(RequestTraceFilter.HEADER);
        assertThat(jdbc.sql("SELECT actor_id FROM change_audit WHERE request_id = ?").param(id)
                .query(String.class).single()).isEqualTo("test-operator");

        var failed = mvc.perform(post(PUBLISH).param("cancel", "true").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict()).andReturn().getResponse();
        assertThat(jdbc.sql("SELECT COUNT(*) FROM change_audit WHERE request_id = ?")
                .param(failed.getHeader(RequestTraceFilter.HEADER)).query(Integer.class).single()).isZero();
    }

    @Autowired tools.jackson.databind.ObjectMapper mapper;

    @Test
    @DirtiesContext
    void pointsAndEdgesShareTheDraftTransaction() throws Exception {
        String root = ApiPaths.PUBLICATIONS + "/shuangli";
        String editor = bearer("map:edit");
        String base = jdbc.sql("SELECT snapshot_id FROM active_catalog WHERE building_id='shuangli'").query(String.class).single();
        var created = mvc.perform(post(root + "/drafts").header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(java.util.Map.of("baseId", base))))
                .andExpect(status().isOk()).andReturn().getResponse();
        String id = mapper.readTree(created.getContentAsByteArray()).at("/data/snapshotId").asString();
        String url = root + "/drafts/" + id + "/floors/8/rooms?edit=";
        String batch = """
                {"remove":[],"add":[],"update":[],"objects":{"put":[],"remove":[],"graph":{
                "put":[%s],"remove":[%s],"connect":[%s],"disconnect":[%s]}}}
                """;
        String node = """
                {"id":"point-test","name":"电梯等候区","kind":"junction","start":true,"create":true,"zone":"link","x":-3,"z":1}
                """;
        String edge = """
                {"from":"point-test","to":"lift-start"}
                """;
        for (String invalid : java.util.List.of(batch.formatted(node,"","",""),batch.formatted(node,"",edge.replace("lift-start","absent"),""),
                batch.formatted(node.replace("-3","-9999"),"",edge,""),batch.formatted(node,"",edge+","+edge,""),
                batch.formatted("","\"lift-start\"","",""))) {
            mvc.perform(patch(url+0).header(HttpHeaders.AUTHORIZATION,editor).contentType(MediaType.APPLICATION_JSON)
                    .content(invalid)).andExpect(status().is4xxClientError());
        }
        mvc.perform(patch(url+0).header(HttpHeaders.AUTHORIZATION,bearer("map:read")).contentType(MediaType.APPLICATION_JSON)
                .content(batch.formatted(node,"",edge,""))).andExpect(status().isForbidden());
        mvc.perform(patch(url+0).header(HttpHeaders.AUTHORIZATION,editor).contentType(MediaType.APPLICATION_JSON)
                .content(batch.formatted(node,"",edge,""))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.floor.nodes[?(@.id=='point-test')].name").value("电梯等候区"))
                .andExpect(jsonPath("$.data.passages[?(@.from=='point-test')]").isNotEmpty());
        mvc.perform(patch(url+1).header(HttpHeaders.AUTHORIZATION,editor).contentType(MediaType.APPLICATION_JSON)
                .content(batch.formatted(node.replace("\"create\":true","\"create\":false").replace("等候区","前厅"),"","","")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.floor.nodes[?(@.id=='point-test')].name").value("电梯前厅"));
        mvc.perform(patch(url+2).header(HttpHeaders.AUTHORIZATION,editor).contentType(MediaType.APPLICATION_JSON)
                .content(batch.formatted("","\"point-test\"","",edge))).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.floor.nodes[?(@.id=='point-test')]").isEmpty());

        String binding = """
                "put":[{"key":{"kind":"lift","id":"lift-b"},"name":"电梯","x":2.5,"z":2,"width":5,"depth":3.4,
                    "facing":"west","zone":"link","nodeId":"%s"}],"remove":[],"graph"
                """;
        String rebind = batch.replace("\"put\":[],\"remove\":[],\"graph\"", binding);
        mvc.perform(patch(url+3).header(HttpHeaders.AUTHORIZATION,editor).contentType(MediaType.APPLICATION_JSON)
                .content(rebind.formatted("point-test", node.replace("junction","lift"), "", edge, "")))
                .andExpect(status().isOk());
        String stops = "SELECT node_id FROM connector_stop WHERE snapshot_id=? AND floor_no=8 ORDER BY connector_id";
        assertThat(jdbc.sql(stops).param(id).query(String.class).list()).contains("lift-start","point-test");
        mvc.perform(patch(url+4).header(HttpHeaders.AUTHORIZATION,editor).contentType(MediaType.APPLICATION_JSON)
                .content(rebind.formatted("lift-start", "", "\"point-test\"", "", edge)))
                .andExpect(status().isOk());
        assertThat(jdbc.sql(stops).param(id).query(String.class).list()).doesNotContain("point-test");
    }

    @Test
    @DirtiesContext
    void modelEditsAreAtomicAndKeepSurveyedRestrictions() throws Exception {
        String root = ApiPaths.PUBLICATIONS + "/shuangli";
        String editor = bearer("map:edit");
        String base = jdbc.sql("SELECT snapshot_id FROM active_catalog WHERE building_id='shuangli'")
                .query(String.class).single();
        var created = mvc.perform(post(root + "/drafts").header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(java.util.Map.of("baseId", base))))
                .andExpect(status().isOk()).andReturn().getResponse();
        String id = mapper.readTree(created.getContentAsByteArray()).at("/data/snapshotId").asString();
        String url = root + "/drafts/" + id + "/floors/2/rooms?edit=0";
        String batch = """
                {"remove":[],"add":[],"update":[{"id":"6207","patch":{"name":"调整后报告厅"}}],
                 "objects":{"nodes":[{"id":"lift-start","x":-2.75,"z":0}],"remove":[{"kind":"lift","id":"lift-b"}],"put":[
                 {"key":{"kind":"stairs","id":"east-stair"},"name":"原封闭楼梯","x":60,"z":6,"width":4,"depth":5,"facing":"east","zone":"east"},
                 {"key":{"kind":"lift","id":"lift-a"},"name":"电梯一","x":5,"z":-2,"width":3,"depth":4,"facing":"south","nodeId":"lift-start","zone":"link"},
                 {"key":{"kind":"bin","id":"bin-2"},"name":"垃圾桶","x":8,"z":-4,"width":1,"depth":1},
                 {"key":{"kind":"corridor","id":"slab-0"},"name":"西区走廊","x":-34,"z":-8,"width":68,"depth":4}
                 ]}}
                """;
        for (String invalid : java.util.List.of(batch.replace("lift-start", "west-stair-start"),
                batch.replace("-2.75", "-9999"),
                batch.replaceFirst("lift-start", "east-stair-start"),
                batch.replaceFirst("lift-start", "missing"),
                batch.replace("68,", "999,"), batch.replace("east-stair", "lift-a"),
                batch.replace("south", "up"))) {
            mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                    .contentType(MediaType.APPLICATION_JSON).content(invalid)).andExpect(status().is4xxClientError());
        }
        assertThat(jdbc.sql("SELECT room_name FROM room WHERE snapshot_id=? AND floor_no=2 AND room_id='6207'")
                .param(id).query(String.class).single()).isEqualTo("报告厅");
        var saved = mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content(batch)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.draft.edit").value(1))
                .andExpect(jsonPath("$.data.floor.nodes[?(@.id=='lift-start')].x").value(-2.75))
                .andExpect(jsonPath("$.data.floor.facilities.length()").value(5))
                .andExpect(jsonPath("$.data.floor.building.corridors[0].name").value("西区走廊"))
                .andExpect(jsonPath("$.data.floor.building.corridors.length()").value(15))
                .andExpect(jsonPath("$.data.floor.facilities[?(@.id=='east-stair')].navigationDisabled").value(true))
                .andExpect(jsonPath("$.data.floor.facilities[?(@.id=='lift-a')].facing").value("south"))
                .andExpect(jsonPath("$.data.floor.building.furniture[?(@.id=='bin-2')].kind").value("bin"))
                .andReturn().getResponse();
        assertThat(jdbc.sql("SELECT COUNT(*) FROM change_audit WHERE request_id=?")
                .param(saved.getHeader(RequestTraceFilter.HEADER)).query(Integer.class).single()).isEqualTo(7);
        mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                .contentType(MediaType.APPLICATION_JSON).content(batch)).andExpect(status().isConflict());

        String lobby = root + "/drafts/" + id + "/floors/1/rooms?edit=";
        String equipment = """
                {"add":[],"update":[],"remove":[],"objects":{"remove":[],"put":[
                  {"key":{"kind":"water-dispenser","id":"hall-water"},"name":"门厅饮水机",
                   "x":-10,"z":3,"width":2,"depth":1,"facing":"west"}]}}
                """;
        mvc.perform(patch(lobby + 1).header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content(equipment)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.floor.building.customLayout").value(true))
                .andExpect(jsonPath("$.data.floor.building.corridors[0].z").value(-8.1))
                .andExpect(jsonPath("$.data.floor.building.furniture[0].kind").value("bin"))
                .andExpect(jsonPath("$.data.floor.building.furniture[1].height").value(1.6));
        String removeStair = """
                {"add":[],"update":[],"remove":[],"objects":{"remove":[{"kind":"curved-stairs","id":"hall-stair"}],"put":[]}}
                """;
        mvc.perform(patch(lobby + 2).header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content(removeStair)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.floor.building.customLayout").value(true))
                .andExpect(jsonPath("$.data.floor.building.furniture[1].id").value("hall-water"));
    }

    @Test
    @DirtiesContext
    void floorDrawingIsAtomicAndKeepsTheSameFootprintForMapsAndNavigation() throws Exception {
        String root = ApiPaths.PUBLICATIONS + "/shuangli";
        String editor = bearer("map:edit");
        String base = jdbc.sql("SELECT snapshot_id FROM active_catalog WHERE building_id='shuangli'")
                .query(String.class).single();
        var created = mvc.perform(post(root + "/drafts").header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"baseId\":\"" + base + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse();
        String id = mapper.readTree(created.getContentAsByteArray()).at("/data/snapshotId").asString();
        String url = root + "/drafts/" + id + "/floors/2/rooms?edit=0";
        String batch = """
                {"remove":["6209"], "update":[{"id":"6207","patch":{"name":"新报告厅"}}],
                 "add":[{"id":"room-L","code":"东6298","source":"现场查看","name":"新教室","numbered":true,
                 "location":{"zone":"east","anchor":"hall-report","x":5,"z":26,"width":6,"depth":4,
                    "doorX":3,"doorZ":24,"doorSide":"north",
                    "outline":[{"x":2,"z":24},{"x":4,"z":24},{"x":4,"z":26},
                               {"x":8,"z":26},{"x":8,"z":28},{"x":2,"z":28}]}}]}
                """;
        mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, bearer("map:read"))
                .contentType(MediaType.APPLICATION_JSON).content(batch)).andExpect(status().isForbidden());
        mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                .contentType(MediaType.APPLICATION_JSON).content(batch.replace("东6298", "东6207")))
                .andExpect(status().isConflict());
        for (var bad : new String[] {batch.replace("doorX\":3", "doorX\":7"),
                batch.replace("\"x\":4,\"z\":26", "\"x\":3,\"z\":26"),
                batch.replace("\"6209\"", "\"6207\"")}) {
            mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                    .contentType(MediaType.APPLICATION_JSON).content(bad)).andExpect(status().isBadRequest());
        }
        assertThat(jdbc.sql("SELECT room_name FROM room WHERE snapshot_id=? AND floor_no=2 AND room_id='6207'")
                .param(id).query(String.class).single()).isEqualTo("报告厅");
        var response = mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                        .contentType(MediaType.APPLICATION_JSON).content(batch)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.draft.edit").value(1))
                .andExpect(jsonPath("$.data.rooms.length()").value(28))
                .andExpect(jsonPath("$.data.rooms[27].outline.length()").value(6))
                .andExpect(jsonPath("$.data.rooms[27].parts.length()").value(2))
                .andExpect(jsonPath("$.data.rooms[27].parts[1].z").value(27.0)).andReturn().getResponse();
        assertThat(jdbc.sql("SELECT COUNT(*) FROM change_audit WHERE request_id=?")
                .param(response.getHeader(RequestTraceFilter.HEADER)).query(Integer.class).single()).isEqualTo(3);
        mvc.perform(patch(url).header(HttpHeaders.AUTHORIZATION, editor)
                .contentType(MediaType.APPLICATION_JSON).content(batch)).andExpect(status().isConflict());
        mvc.perform(get(ApiPaths.PUBLIC + "/buildings/shuangli/floors/2/rooms/6207"))
                .andExpect(jsonPath("$.data.name").value("报告厅"));
    }

    @Test
    void publishAndRollbackRequireVerifiedAdminAndCurrentDraft() throws Exception {
        String base = ApiPaths.PUBLICATIONS + "/shuangli";
        String live = ApiPaths.PUBLIC + "/buildings/shuangli";
        String admin = bearer("map:admin");
        String initial = "{\"baseId\":\"shuangli-8f-v7\"}";
        mvc.perform(get(base + "/draft")).andExpect(status().isUnauthorized());
        mvc.perform(post(base + "/drafts").header(HttpHeaders.AUTHORIZATION, bearer("survey:write"))
                .contentType(MediaType.APPLICATION_JSON).content(initial)).andExpect(status().isForbidden());
        var response = mvc.perform(post(base + "/drafts").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content(initial)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.edit").value(0)).andReturn().getResponse();
        String id = mapper.readTree(response.getContentAsByteArray()).at("/data/snapshotId").asString();
        String draft = base + "/drafts/" + id;
        mvc.perform(get(base + "/draft").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.passages.length()").value(273));
        mvc.perform(get(base + "/versions/" + id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNotFound());
        mvc.perform(post(base + "/drafts").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content(initial)).andExpect(status().isConflict());
        mvc.perform(get(live + "/snapshot").param("snapshotId", id)).andExpect(status().isConflict());
        mvc.perform(patch(draft + "/floors/2/rooms/6207?edit=0").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"大报告厅\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.edit").value(1));
        mvc.perform(delete(draft + "/floors/2/rooms/6207?edit=0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict());
        mvc.perform(put(draft + "/connectors/east-stairs?edit=1").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"closed\":false}"))
                .andExpect(status().isNotFound());
        mvc.perform(put(draft + "/connectors/central-lift-b?edit=1").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"closed\":true,\"reason\":\"检修\"}"))
                .andExpect(status().isOk());
        mvc.perform(put(draft + "/floors/1/passages/0?edit=2").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"closed\":true,\"reason\":\"施工\"}"))
                .andExpect(status().isOk());
        mvc.perform(get(live + "/floors/2/rooms/6207")).andExpect(jsonPath("$.data.name").value("报告厅"));
        mvc.perform(get(live + "/snapshot")).andExpect(jsonPath("$.data.floors[0].edges.length()").value(46));
        String evidence = "{\"evidenceRef\":\"CHECK-01\"}";
        mvc.perform(post(draft + "/publish?edit=3").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content(evidence)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.revision").value(8));
        mvc.perform(get(live + "/snapshot")).andExpect(jsonPath("$.data.connections[?(@.id == 'central-lift-b' && @.locked == true)]").isNotEmpty())
                .andExpect(jsonPath("$.data.connections[?(@.id == 'central-lift-a' && @.locked == true)]").isEmpty())
                .andExpect(jsonPath("$.data.floors[0].edges.length()").value(45))
                .andExpect(jsonPath("$.data.changes[0].kind").value("updated"));
        mvc.perform(post(base + "/rollback").header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"baseId":"%s","targetId":"shuangli-8f-v7","evidenceRef":"CHECK-02"}
                    """.formatted(id))).andExpect(status().isOk()).andExpect(jsonPath("$.data.revision").value(9));
        mvc.perform(get(live + "/snapshot")).andExpect(jsonPath("$.data.connections[?(@.id == 'central-lift-b' && @.locked == true)]").isEmpty())
                .andExpect(jsonPath("$.data.connections[?(@.id == 'central-stairs')]").isNotEmpty())
                .andExpect(jsonPath("$.data.floors[0].edges.length()").value(46))
                .andExpect(jsonPath("$.data.changes[1].revision").value(9));
        mvc.perform(get(live + "/floors/2/rooms/6207")).andExpect(jsonPath("$.data.name").value("报告厅"));
        mvc.perform(get(base + "/versions?page=1&size=2").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(9))
                .andExpect(jsonPath("$.data.items[0].actor").value("test-operator"))
                .andExpect(jsonPath("$.data.items[0].restoredFrom").value("shuangli-8f-v7"))
                .andExpect(jsonPath("$.data.items[0].active").value(true));
    }

    @TestComponent
    @RestController
    static class Probes {
        private final ChangeAudit audit;

        Probes(ChangeAudit audit) {
            this.audit = audit;
        }

        record Input(@NotBlank @Size(max = 8) String label) {}

        @GetMapping(SURVEY)
        ApiResponse<Boolean> read() {
            return ApiResponse.ok(true);
        }

        @PostMapping(SURVEY)
        ApiResponse<Boolean> submit(@Valid @RequestBody Input input) {
            return ApiResponse.ok(true);
        }

        @PostMapping(PUBLISH)
        @Transactional
        public ApiResponse<Boolean> publish(@RequestParam(defaultValue = "false") boolean cancel) {
            audit.record(ChangeAudit.Action.PUBLISH, "test-catalog", 1, "TEST-001");
            if (cancel) throw new ApiException(ApiError.CONFLICT);
            return ApiResponse.ok(true);
        }
    }
}
