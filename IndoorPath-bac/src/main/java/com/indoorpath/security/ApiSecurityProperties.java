package com.indoorpath.security;

import java.net.URI;
import java.util.List;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.core.io.Resource;
import org.springframework.util.StringUtils;
import org.springframework.validation.annotation.Validated;

@Validated
@ConfigurationProperties("indoorpath.security")
record ApiSecurityProperties(Resource publicKey, String issuer, @NotBlank String audience,
                             List<String> allowedOrigins) {

    @AssertTrue(message = "请同时配置 JWT 公钥和签发方")
    public boolean isKeyPairConfigured() {
        return publicKey == null ? issuer == null : StringUtils.hasText(issuer);
    }

    @AssertTrue(message = "请填写完整的网页来源，只包含协议、主机和可选端口")
    public boolean isOriginListValid() {
        return allowedOrigins != null && allowedOrigins.stream().allMatch(ApiSecurityProperties::validOrigin);
    }

    private static boolean validOrigin(String value) {
        try {
            URI uri = URI.create(value);
            return ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                    && uri.getHost() != null && uri.getUserInfo() == null && uri.getRawPath().isEmpty()
                    && uri.getRawQuery() == null && uri.getRawFragment() == null;
        } catch (IllegalArgumentException ignored) {
            return false;
        }
    }
}
