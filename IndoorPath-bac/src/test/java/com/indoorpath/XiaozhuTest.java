package com.indoorpath;

import com.indoorpath.web.ApiPaths;
import jakarta.servlet.http.Cookie;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcPrint;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:xiaozhu;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "indoorpath.admin.setup-code=test-only-abcdefghijklmnopqrstuvwxyz123456"})
@ActiveProfiles({"local","captcha-test"})
@AutoConfigureMockMvc(print=MockMvcPrint.NONE)
class XiaozhuTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    private final String password = UUID.randomUUID().toString();
    private static final String ROOT=ApiPaths.ADMIN+"/xiaozhu", AUTH=ApiPaths.ADMIN+"/auth";
    private static final String MAP=ApiPaths.PUBLICATIONS+"/shuangli";
    record Browser(Cookie cookie, String csrf) {}

    Browser login(String name, boolean setup) throws Exception {
        var body = json.createObjectNode().put("username",name).put("password",password);
        if (setup) body.put("code","test-only-abcdefghijklmnopqrstuvwxyz123456");
        var res = mvc.perform(post(AUTH+(setup?"/setup":"/login")).header("X-Admin-Request","1")
            .contentType(MediaType.APPLICATION_JSON).content(CaptchaInput.json(mvc,AUTH,body.toString())))
            .andExpect(status().isOk()).andReturn().getResponse();
        return new Browser(res.getCookie("indoorpath_admin"),json.readTree(res.getContentAsByteArray()).at("/data/csrf").asString());
    }

    JsonNode call(Browser user, MockHttpServletRequestBuilder req, Object body, int expected) throws Exception {
        var res = mvc.perform(req.cookie(user.cookie()).header("X-Admin-CSRF",user.csrf())
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body)))
            .andExpect(status().is(expected)).andReturn().getResponse();
        return json.readTree(res.getContentAsByteArray()).path("data");
    }

    String apply(Browser user, String token, Object cmd, int expected) throws Exception {
        String id = UUID.randomUUID().toString();
        call(user, post(ROOT+"/actions"), Map.of("id",id,"permit",token,"command",cmd), expected);
        return id;
    }

    @Test
    void onlyExplicitSessionBoundReversibleChanges() throws Exception {
        mvc.perform(post(ROOT+"/enable")).andExpect(status().isUnauthorized());
        var owner = login("owner", true);
        mvc.perform(post(ROOT+"/enable").cookie(owner.cookie())).andExpect(status().isForbidden());
        var draft = Map.of("building","shuangli","kind","DRAFT","snapshot","shuangli-8f-v7","revision",0);
        apply(owner,UUID.randomUUID().toString(),draft,403);
        String token = call(owner,post(ROOT+"/enable"),null,200).get("permit").asString();
        for (var role : List.of("VIEWER","HR","EDITOR")) {
            String account = "test"+role.toLowerCase();
            call(owner,post(ApiPaths.ADMIN+"/accounts"),Map.of("username",account,"role",role,"password",password),200);
            var browser = login(account,false);
            apply(browser,token,draft,403);
            if (!role.equals("EDITOR")) call(browser,post(ROOT+"/enable"),null,403);
        }
        var permit = Map.of("permit",token);
        var first = apply(owner,token,draft,200);
        var undoFirst = ROOT+"/actions/"+first+"/undo";
        var original = call(owner,get(MAP+"/draft"),null,200);
        var editor = login("testeditor",false);
        String other = call(editor,post(ROOT+"/enable"),null,200).get("permit").asString();
        call(editor,post(undoFirst),Map.of("permit",other),409);
        call(owner,post(undoFirst),permit,200);
        call(owner,post(undoFirst),permit,409);
        call(owner,get(MAP+"/draft"),null,404);
        apply(owner,token,draft,200);
        original = call(owner,get(MAP+"/draft"),null,200);
        var room = original.at("/map/floors/0/rooms/0");
        var cmd = Map.of("building","shuangli","kind","ROOMS","snapshot",original.at("/draft/snapshotId").asString(),
            "revision",0,"rooms",List.of(Map.of("floor",1,"id",room.get("id").asString(),"name","新名称","purpose","测试用途")));
        String change = apply(editor,other,cmd,200);
        apply(editor,other,cmd,409);
        assertThat(call(owner,get(MAP+"/draft"),null,200).at("/map/floors/0/rooms/0/name").asString()).isEqualTo("新名称");
        call(editor,post(ROOT+"/actions/"+change+"/undo"),Map.of("permit",other),200);
        assertThat(call(owner,get(MAP+"/draft"),null,200).at("/map/floors/0/rooms/0")).isEqualTo(room);
        var config=call(owner,get(MAP+"/roam"),null,200);
        var walk=Map.of("kind","ROAM_FLOOR","target","3","closed",true,"revision",config.get("revision"),
            "snapshot","shuangli-8f-v7","building","shuangli");
        String walkId=apply(owner,token,walk,200);
        var second=Map.of("kind","ROAM_LINK","target","west","closed",true,"revision",1,
            "snapshot","shuangli-8f-v7","building","shuangli");
        String linkId=apply(owner,token,second,200);
        call(owner,post(ROOT+"/actions/"+walkId+"/undo"),permit,409);
        call(owner,post(ROOT+"/actions/"+linkId+"/undo"),permit,200);
        call(owner,post(ROOT+"/actions/"+walkId+"/undo"),permit,200);
        assertThat(call(owner,get(MAP+"/roam"),null,200).get("closedFloors")).isEqualTo(config.get("closedFloors"));
        var landing = json.createObjectNode().put("kind","ROAM_LANDING").put("building","shuangli")
                .put("target","1/hall").put("revision",4).put("snapshot","shuangli-8f-v7").put("offsetCm",100);
        apply(editor,token,landing,403);
        for (var invalid : List.of("1/central","6/west","3/hall","2/lift","1/unknown"))
            apply(editor,other,landing.deepCopy().put("target",invalid),400);
        for (int invalid : List.of(-51, 201, 0))
            apply(editor,other,landing.deepCopy().put("offsetCm",invalid),400);
        apply(editor,other,landing.deepCopy().putNull("offsetCm"),400);
        apply(editor,other,landing.deepCopy().put("snapshot","older"),409);
        String moved = apply(editor,other,landing,200);
        apply(editor,other,landing,409);
        String publicWalk = ApiPaths.PUBLIC + "/buildings/shuangli/roam";
        assertThat(call(owner,get(publicWalk),null,200).get("landingOffsetsCm").get("1/hall").asInt()).isEqualTo(100);
        String again = apply(editor,other,landing.deepCopy().put("revision",5).put("offsetCm",150),200);
        call(editor,post(ROOT+"/actions/"+moved+"/undo"),Map.of("permit",other),409);
        call(editor,post(ROOT+"/actions/"+again+"/undo"),Map.of("permit",other),200);
        assertThat(call(owner,get(publicWalk),null,200).get("landingOffsetsCm").get("1/hall").asInt()).isEqualTo(100);
        call(editor,post(ROOT+"/actions/"+moved+"/undo"),Map.of("permit",other),200);
        assertThat(call(owner,get(publicWalk),null,200).get("landingOffsetsCm").size()).isZero();
        apply(editor,other,landing.deepCopy().put("revision",8),200);
        var oldClient = json.createObjectNode().put("revision",9);
        oldClient.putArray("closedFloors").add(8);
        oldClient.putArray("closedLinks");
        oldClient.putObject("doors");
        assertThat(call(editor,put(MAP+"/roam"),oldClient,200).get("landingOffsetsCm").get("1/hall").asInt()).isEqualTo(100);
        oldClient.put("revision",10).putObject("landingOffsetsCm").put("1/hall",201);
        call(editor,put(MAP+"/roam"),oldClient,400);
        var passage=Map.of("kind","PASSAGE","target","floor:4","closed",true,"revision",0,"reason","检查",
            "snapshot","shuangli-8f-v7","building","shuangli");
        String close=apply(owner,token,passage,200);
        call(owner,put(MAP+"/passages"),Map.of("target","floor:3","closed",true,"passageRevision",1,
            "reason","其他修改","snapshotId","shuangli-8f-v7"),200);
        call(owner,post(ROOT+"/actions/"+close+"/undo"),permit,409);
        call(owner,post(ROOT+"/disable"),permit,200);
        apply(owner,token,draft,403);
    }
}
