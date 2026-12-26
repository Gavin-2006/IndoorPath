package com.indoorpath.assistant;

import java.io.*;
import java.util.*;
import com.indoorpath.web.*;
import jakarta.servlet.http.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.*;

@RestController
class AssistantController {
    private static final int IMAGE = 2 * 1024 * 1024, BODY = 4 * ((IMAGE+2)/3) + 65536;
    static final DefaultRedisScript<Long> RATE = new DefaultRedisScript<>("""
            local n=redis.call('INCR',KEYS[1])
            if n==1 then redis.call('EXPIRE',KEYS[1],60) end
            return n
            """, Long.class);
    private final ObjectMapper json;
    private final ModelClient model;
    private final Guide guide;
    private final StringRedisTemplate redis;
    private final int limit;

    AssistantController(ObjectMapper json, ModelClient model, Guide guide, StringRedisTemplate redis,
                        @Value("${indoorpath.assistant.per-minute:30}") int limit) {
        this.json = json;
        this.model = model;
        this.guide = guide;
        this.redis = redis;
        this.limit = limit;
    }

    @io.swagger.v3.oas.annotations.Operation(summary="知楼向导",description="提交楼宇、地图版本和最多四轮问题。stream 为 true 时返回逐行 JSON。")
    @PostMapping(value=ApiPaths.ASSISTANT, consumes="application/json")
    void ask(HttpServletRequest req, HttpServletResponse res) throws IOException {
        res.setHeader("Cache-Control","no-store, no-transform");
        res.setHeader("X-Accel-Buffering","no");
        res.setContentType("application/json");
        if (req.getContentLengthLong() > BODY) { error(res,413,"image_too_large"); return; }
        byte[] bytes = req.getInputStream().readNBytes(BODY+1);
        if (bytes.length > BODY) { error(res,413,"image_too_large"); return; }
        JsonNode input;
        String image;
        try {
            input = json.readTree(bytes);
            var questions = input.path("questions");
            require(questions.isArray() && !questions.isEmpty() && questions.size()<=4);
            for (var q: questions) require(q.isString() && !q.asString().isBlank() && q.asString().length()<=180);
            require(List.of("low","high").contains(input.path("effort").asString("low")));
            require(input.path("buildingId").asString("shuangli").length()<=64);
            require(input.path("context").toString().length() < 32000);
            image = input.hasNonNull("image") ? input.get("image").asString() : null;
            if (image != null) {
                int comma = image.indexOf(',');
                require(comma > 0 && comma < 40 && image.substring(0,comma).matches("data:image/(jpeg|png|webp|gif);base64"));
                int size = Base64.getDecoder().decode(image.substring(comma+1)).length;
                if (size>IMAGE) { error(res,413,"image_too_large"); return; }
                require(size>0 && !input.path("context").path("sample").asBoolean(false));
            }
        } catch (RuntimeException invalid) { error(res,400,"invalid_request"); return; }
        if (!model.ready()) { error(res,503,"not_configured"); return; }
        try {
            Long count = redis.execute(RATE,List.of("indoorpath:assistant:minute:"+req.getRemoteAddr()));
            if (count==null || count>limit) { error(res,429,"rate_limited"); return; }
        } catch (RuntimeException unavailable) { error(res,503,"unavailable"); return; }

        var context = guide.prepare(input);
        boolean stream = input.path("stream").asBoolean(false);
        if (stream) res.setContentType("application/x-ndjson");
        try {
            if (stream) event(res, Map.of("type","thinking"));
            var answer = model.complete(Guide.PROMPT,context.facts(),image,input.path("effort").asString("low"),
                    () -> { if (stream) event(res,Map.of("type","thinking")); });
            // Never forward unverified model chunks or private reasoning.
            var done = guide.verify(context,answer);
            if (stream) {
                for (String part : done.get("reply").toString().split("(?<=\\n)|(?<=。)"))
                    event(res, Map.of("type","delta","text",part));
            }
            event(res,done);
        } catch (Exception failure) {
            if (failure instanceof InterruptedException) Thread.currentThread().interrupt();
            boolean changed = failure instanceof ApiException api && api.error() == ApiError.CONFLICT;
            String code = changed ? ApiError.CONFLICT.code() : "upstream_unavailable";
            if (stream) {
                try { event(res,Map.of("type","error","error",code)); }
                catch (IOException disconnected) { /* Client stopped the answer. */ }
            } else error(res,changed ? 409 : 502,code);
        }
    }

    private static void require(boolean ok) {
        if (!ok) throw new IllegalArgumentException();
    }
    private void error(HttpServletResponse res,int status,String code) throws IOException {
        res.setStatus(status);
        event(res, Map.of("error",code));
    }
    private void event(HttpServletResponse response, Object data) throws IOException {
        // WeChat's chunk callbacks may split a Unicode code point at any byte.
        String line = json.writeValueAsString(data);
        var out = response.getOutputStream();
        for (int i=0;i<line.length();i++) {
            char c=line.charAt(i);
            if (c<128) out.write(c);
            else out.print("\\u"+Integer.toHexString(0x10000+c).substring(1));
        }
        out.write('\n');
        out.flush();
    }
}
