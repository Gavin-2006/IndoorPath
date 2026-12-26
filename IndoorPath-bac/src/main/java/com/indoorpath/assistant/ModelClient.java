package com.indoorpath.assistant;

import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.*;

@Component
class ModelClient {
    private final ObjectMapper json;
    private final String key;
    private final URI endpoint;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build();

    ModelClient(ObjectMapper json, @Value("${DEEPSEEK_API_KEY:${INDOORPATH_MODEL_API_KEY:}}") String key,
                @Value("${indoorpath.assistant.endpoint:https://api.deepseek.com/chat/completions}") URI endpoint) {
        this.json = json;
        this.key = key;
        this.endpoint = endpoint;
        if (!"https".equals(endpoint.getScheme()) &&
            !("http".equals(endpoint.getScheme()) && "127.0.0.1".equals(endpoint.getHost())))
            throw new IllegalArgumentException("模型服务需要 HTTPS");
    }

    boolean ready() { return !key.isBlank(); }
    interface Pulse { void check() throws IOException; }

    JsonNode complete(String prompt, Map<String,Object> facts, String image, String effort, Pulse pulse)
            throws Exception {
        var text = json.writeValueAsString(facts);
        Object user = image == null ? text : List.of(Map.of("type","text","text",text),
                Map.of("type","image_url","image_url",Map.of("url",image)));
        var body = Map.of("model","deepseek-flash","stream",true,"thinking",Map.of("type","enabled"),
                "reasoning_effort",effort,"max_tokens",effort.equals("high") ? 4096 : 2048,
                "response_format",Map.of("type","json_object"),
                "messages",List.of(Map.of("role","system","content",prompt),Map.of("role","user","content",user)));
        var request = HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(75))
                .header("Authorization","Bearer " + key).header("Content-Type","application/json")
                .header("Accept","text/event-stream")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
        FutureTask<JsonNode> task = new FutureTask<>(() -> read(request));
        Thread.startVirtualThread(task);
        long deadline = System.nanoTime() + Duration.ofSeconds(75).toNanos();
        try {
            while (System.nanoTime() < deadline) {
                try { return task.get(1, TimeUnit.SECONDS); }
                catch (TimeoutException waiting) { pulse.check(); }
            }
            throw new IOException("timeout");
        } finally {
            task.cancel(true);
        }
    }

    private JsonNode read(HttpRequest request) throws Exception {
        var response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
        try (var input = new BufferedReader(new InputStreamReader(response.body(), StandardCharsets.UTF_8))) {
            if (response.statusCode() != 200) throw new IOException("model");
            var out = new StringBuilder();
            for (String line; (line = input.readLine()) != null;) {
                if (!line.startsWith("data:")) continue;
                String data = line.substring(5).trim();
                if (data.equals("[DONE]")) {
                    JsonNode answer = json.readTree(out.toString());
                    if (!answer.path("reply").isString() || answer.path("reply").asString().isBlank())
                        throw new IOException("empty");
                    return answer;
                }
                JsonNode chunk = json.readTree(data);
                var choice = chunk.path("choices").path(0);
                if (chunk.has("error") || (choice.hasNonNull("finish_reason")
                        && !"stop".equals(choice.path("finish_reason").asString()))) throw new IOException("incomplete");
                var delta = choice.path("delta").path("content");
                if (delta.isString()) out.append(delta.asString());
                if (out.length() > 32768) throw new IOException("length");
            }
            throw new EOFException();
        }
    }
}
