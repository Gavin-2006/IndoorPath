package com.indoorpath.assistant;

import com.indoorpath.security.AdminAccess;
import com.indoorpath.web.ApiException;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.*;

class XiaozhuVisionTest {
    private final JsonMapper json = new JsonMapper();

    @Test
    void onlyAcceptAConfidentStairOnThisFloor() {
        var result = json.createObjectNode().put("stair", "hall").put("visibleFloor", 1)
                .put("confidence", "high").put("command", "ROAM_DOOR").put("suggestion", "关闭西区楼梯漫游");
        var choice = XiaozhuChat.identify(result, 1);
        assertThat(choice.stair()).isEqualTo("hall");
        assertThat(choice.suggestion()).isEmpty();
        assertThat(choice.tool()).isEmpty();
        assertThat(XiaozhuChat.identify(result, 2).stair()).isEmpty();
        result.put("visibleFloor", 0);
        assertThat(XiaozhuChat.identify(result, 3).stair()).isEmpty();
        assertThat(XiaozhuChat.identify(result.put("stair","central"), 1).stair()).isEmpty();
        assertThat(XiaozhuChat.identify(result.put("stair","west"), 6).stair()).isEmpty();
        assertThat(XiaozhuChat.identify(result.put("confidence","low"), 1).stair()).isEmpty();
        assertThat(XiaozhuChat.identify(json.createObjectNode(), 1).stair()).isEmpty();
    }

    @Test
    void modelReceivesImageAndCandidatesButNoChatOrActions() throws Exception {
        var body = new AtomicReference<JsonNode>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/model", exchange -> {
            body.set(json.readTree(exchange.getRequestBody()));
            var answer = """
                    {"reply":"西端折返梯","stair":"west","visibleFloor":1,"confidence":"high","offsetCm":-40}
                    """;
            var delta = Map.of("choices",List.of(Map.of("delta", Map.of("content",answer))));
            var bytes = ("data: " + json.writeValueAsString(delta) + "\n\ndata: [DONE]\n\n")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            try (var out = exchange.getResponseBody()) { out.write(bytes); }
        });
        server.start();
        try {
            var client = new ModelClient(json, "test-only",
                    URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/model"));
            var redis = new StringRedisTemplate() {
                @Override
                @SuppressWarnings("unchecked")
                public <T> T execute(RedisScript<T> script, List<String> keys, Object... args) {
                    return (T) Long.valueOf(1);
                }
            };
            var chat = new XiaozhuChat(client,redis,30);
            var editor = new AdminAccess.Identity("test",AdminAccess.Role.EDITOR,"private", Instant.MAX);
            var image = "data:image/jpeg;base64,/9j/2Q==";
            var question = new XiaozhuChat.Question("这个楼梯的落点往后挪一米","漫游管理","private",
                    List.of(new XiaozhuChat.Turn("private","private")),null,image,true,1,true);
            var selection = chat.ask(editor, question).data();
            assertThat(selection.stair()).isEqualTo("west");
            assertThat(body.get().at("/messages/1/content/1/image_url/url").asString()).isEqualTo(image);
            var facts = json.readTree(body.get().at("/messages/1/content/0/text").asString());
            assertThat(facts.at("/candidates/hall").isString()).isTrue();
            assertThat(facts.at("/candidates/west").isString()).isTrue();
            assertThat(facts.at("/candidates/central").isMissingNode()).isTrue();
            assertThat(facts.toString()).doesNotContain("private","offsetCm","往后挪");
            assertThat(json.writeValueAsString(selection)).doesNotContain("offsetCm");
            var hr = new AdminAccess.Identity("hr",AdminAccess.Role.HR,"private",Instant.MAX);
            assertThatThrownBy(() -> chat.ask(hr,question)).isInstanceOf(ApiException.class);
        } finally {
            server.stop(0);
        }
    }
}
