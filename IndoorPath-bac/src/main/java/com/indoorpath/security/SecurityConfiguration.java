package com.indoorpath.security;

import java.io.IOException;
import java.security.interfaces.RSAPublicKey;
import java.time.Duration;
import java.util.List;
import java.util.Objects;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import com.indoorpath.web.RequestTraceFilter;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.converter.RsaKeyConverters;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.util.StringUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.DefaultCorsProcessor;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@EnableMethodSecurity
class SecurityConfiguration {

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http, ApiSecurityProperties properties,
                                    Environment environment, ObjectMapper mapper, AdminAccess admin) throws Exception {
        AuthenticationEntryPoint unauthorized = (request, response, reason) -> {
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            reject(response, mapper, ApiError.UNAUTHORIZED);
        };
        AccessDeniedHandler forbidden = (request, response, reason) -> reject(response, mapper, ApiError.FORBIDDEN);

        // Browser sessions have their own CSRF check. Bearer clients do not use cookies.
        http.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                .csrf(csrf -> csrf.disable())
                .addFilterBefore(new AdminSessionFilter(admin, mapper),
                        org.springframework.security.web.authentication.AnonymousAuthenticationFilter.class)
                .addFilterAt(corsFilter(properties.allowedOrigins(), mapper), CorsFilter.class)
                .exceptionHandling(errors -> errors.authenticationEntryPoint(unauthorized).accessDeniedHandler(forbidden))
                .authorizeHttpRequests(auth -> {
                    auth.dispatcherTypeMatchers(DispatcherType.ERROR).permitAll();
                    if (environment.matchesProfiles("local & !prod")) {
                        auth.requestMatchers(HttpMethod.GET, "/swagger-ui.html", "/swagger-ui/**",
                                "/v3/api-docs", "/v3/api-docs/**", "/v3/api-docs.yaml").permitAll();
                    }
                    auth.requestMatchers(HttpMethod.POST, ApiPaths.ASSISTANT).permitAll()
                            .requestMatchers(HttpMethod.POST, ApiPaths.CAMPUS + "/login",
                                    ApiPaths.CAMPUS + "/first-password").permitAll()
                            .requestMatchers(HttpMethod.GET, ApiPaths.HEALTH, ApiPaths.PUBLIC + "/**").permitAll()
                            .requestMatchers(HttpMethod.GET, ApiPaths.ADMIN + "/auth/status",
                                    ApiPaths.ADMIN + "/auth/captcha", ApiPaths.CAMPUS + "/captcha").permitAll()
                            .requestMatchers(HttpMethod.POST, ApiPaths.ADMIN + "/auth/login", ApiPaths.ADMIN + "/auth/setup").permitAll()
                            .requestMatchers(ApiPaths.ADMIN + "/auth/**", ApiPaths.ADMIN + "/xiaozhu/**").access((a,c) ->
                                    new org.springframework.security.authorization.AuthorizationDecision(
                                            a.get().getPrincipal() instanceof AdminAccess.Identity))
                            .requestMatchers(ApiPaths.ADMIN + "/personnel", ApiPaths.ADMIN + "/personnel/**")
                                .access((a,c) -> new org.springframework.security.authorization.AuthorizationDecision(
                                        a.get().getPrincipal() instanceof AdminAccess.Identity u &&
                                        (u.role() == AdminAccess.Role.ADMIN || u.role() == AdminAccess.Role.HR)))
                            .requestMatchers(HttpMethod.GET, ApiPaths.ADMIN + "/buildings")
                                .hasAnyAuthority("SCOPE_map:read","SCOPE_map:edit","SCOPE_map:admin")
                            .requestMatchers(ApiPaths.ADMIN + "/accounts", ApiPaths.ADMIN + "/accounts/**",
                                    ApiPaths.ADMIN + "/buildings", ApiPaths.ADMIN + "/buildings/**").access((a,c) ->
                                    new org.springframework.security.authorization.AuthorizationDecision(
                                            a.get().getPrincipal() instanceof AdminAccess.Identity u && u.role() == AdminAccess.Role.ADMIN))
                            .requestMatchers(HttpMethod.GET, ApiPaths.PUBLICATIONS + "/**")
                                .hasAnyAuthority("SCOPE_map:read","SCOPE_map:edit","SCOPE_map:admin")
                            .requestMatchers(HttpMethod.POST, ApiPaths.PUBLICATIONS + "/*/knowledge",
                                    ApiPaths.PUBLICATIONS + "/*/knowledge/batch-delete",
                                    ApiPaths.PUBLICATIONS + "/*/drafts",
                                    ApiPaths.PUBLICATIONS + "/*/drafts/*/floors",
                                    ApiPaths.PUBLICATIONS + "/*/drafts/*/floors/*/model",
                                    ApiPaths.PUBLICATIONS + "/*/drafts/*/floors/*/rooms",
                                    ApiPaths.PUBLICATIONS + "/*/drafts/*/connectors")
                                .hasAnyAuthority("SCOPE_map:edit","SCOPE_map:admin")
                            .requestMatchers(HttpMethod.PATCH, ApiPaths.PUBLICATIONS + "/*/drafts/*/**")
                                .hasAnyAuthority("SCOPE_map:edit","SCOPE_map:admin")
                            .requestMatchers(HttpMethod.PUT, ApiPaths.PUBLICATIONS + "/*/passages",
                                    ApiPaths.PUBLICATIONS + "/*/passages/batch", ApiPaths.PUBLICATIONS + "/*/roam",
                                    ApiPaths.PUBLICATIONS + "/*/knowledge/*", ApiPaths.PUBLICATIONS + "/*/drafts/*/**")
                                .hasAnyAuthority("SCOPE_map:edit","SCOPE_map:admin")
                            .requestMatchers(HttpMethod.DELETE, ApiPaths.PUBLICATIONS + "/*/knowledge/*",
                                    ApiPaths.PUBLICATIONS + "/*/drafts/*/floors/**")
                                .hasAnyAuthority("SCOPE_map:edit","SCOPE_map:admin")
                            .requestMatchers(HttpMethod.POST, ApiPaths.PUBLICATIONS + "/*/drafts/*/publish",
                                    ApiPaths.PUBLICATIONS + "/*/rollback").hasAuthority("SCOPE_map:admin")
                            .requestMatchers(HttpMethod.DELETE, ApiPaths.PUBLICATIONS + "/*/drafts/*")
                                .hasAuthority("SCOPE_map:admin")
                            .requestMatchers(HttpMethod.GET, ApiPaths.SURVEYS + "/**").hasAuthority("SCOPE_survey:read")
                            .requestMatchers(HttpMethod.POST, ApiPaths.SURVEYS + "/**").hasAuthority("SCOPE_survey:write")
                            .anyRequest().denyAll();
                });

        if (properties.publicKey() != null) {
            JwtDecoder decoder = jwtDecoder(properties);
            http.oauth2ResourceServer(oauth -> oauth.jwt(jwt -> jwt.decoder(decoder))
                    .authenticationEntryPoint(unauthorized).accessDeniedHandler(forbidden));
        } else if (environment.matchesProfiles("prod")) {
            throw new IllegalStateException("生产环境必须配置 JWT 公钥和签发方");
        }
        return http.build();
    }

    private static JwtDecoder jwtDecoder(ApiSecurityProperties properties) throws IOException {
        RSAPublicKey key;
        try (var input = properties.publicKey().getInputStream()) {
            key = Objects.requireNonNull(RsaKeyConverters.x509().convert(input));
        }
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withPublicKey(key).build();
        JwtTimestampValidator expiry = new JwtTimestampValidator(Duration.ZERO);
        expiry.setAllowEmptyExpiryClaim(false);
        decoder.setJwtValidator(JwtValidators.createDefaultWithValidators(List.of(
                expiry, new JwtIssuerValidator(properties.issuer()),
                new JwtClaimValidator<String>("sub", StringUtils::hasText),
                new JwtClaimValidator<List<String>>("aud", aud -> aud != null && aud.contains(properties.audience())))));
        return decoder;
    }

    private static CorsFilter corsFilter(List<String> origins, ObjectMapper mapper) {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(origins);
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
        cors.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE, HttpHeaders.IF_NONE_MATCH));
        cors.setExposedHeaders(List.of(RequestTraceFilter.HEADER, HttpHeaders.ETAG));
        cors.setMaxAge(600L);
        var source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration(ApiPaths.ASSISTANT, cors);
        source.registerCorsConfiguration(ApiPaths.V1 + "/**", cors);
        CorsFilter filter = new CorsFilter(source);
        filter.setCorsProcessor(new DefaultCorsProcessor() {
            @Override
            protected void rejectRequest(ServerHttpResponse response) throws IOException {
                response.setStatusCode(ApiError.FORBIDDEN.status());
                response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
                response.getBody().write(mapper.writeValueAsBytes(ApiResponse.failure(ApiError.FORBIDDEN)));
                response.flush();
            }
        });
        return filter;
    }

    static void reject(HttpServletResponse response, ObjectMapper mapper, ApiError error) throws IOException {
        response.setStatus(error.status().value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        mapper.writeValue(response.getOutputStream(), ApiResponse.failure(error));
    }
}
