package com.indoorpath;

import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

final class CaptchaInput {
    private static final ObjectMapper JSON = new ObjectMapper();

    static String issue(MockMvc mvc, String path) throws Exception {
        var response = mvc.perform(get(path + "/captcha")).andExpect(status().isOk()).andReturn().getResponse();
        return JSON.readTree(response.getContentAsByteArray()).at("/data/captchaId").asString();
    }

    static Map<String,String> form(MockMvc mvc, String path, Map<String,String> body) throws Exception {
        var data = new LinkedHashMap<>(body);
        data.put("captchaId", issue(mvc, path));
        data.put("captcha", "0372");
        return data;
    }

    static String json(MockMvc mvc, String path, String body) throws Exception {
        var data = (tools.jackson.databind.node.ObjectNode) JSON.readTree(body);
        data.put("captchaId", issue(mvc, path));
        data.put("captcha", "0372");
        return data.toString();
    }
}
