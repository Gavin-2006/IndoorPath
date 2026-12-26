package com.indoorpath.security;

import java.io.IOException;
import java.util.Arrays;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiPaths;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

final class AdminSessionFilter extends OncePerRequestFilter {
    private final AdminAccess access;
    private final ObjectMapper json;

    AdminSessionFilter(AdminAccess access, ObjectMapper json) {
        this.access = access;
        this.json = json;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String path = req.getRequestURI().substring(req.getContextPath().length());
        if (path.startsWith(ApiPaths.ADMIN + "/")) {
            boolean entry = path.equals(ApiPaths.ADMIN + "/auth/login") || path.equals(ApiPaths.ADMIN + "/auth/setup");
            if (entry && !"1".equals(req.getHeader("X-Admin-Request"))) {
                SecurityConfiguration.reject(res, json, ApiError.FORBIDDEN);
                return;
            }
            if (!entry && req.getHeader("Authorization") == null && req.getCookies() != null) {
                String token = Arrays.stream(req.getCookies()).filter(c -> AdminController.COOKIE.equals(c.getName()))
                        .map(Cookie::getValue).findFirst().orElse(null);
                var user = access.identify(token);
                if (user != null) {
                    if (!"GET".equals(req.getMethod()) && !user.csrf().equals(req.getHeader("X-Admin-CSRF"))) {
                        SecurityConfiguration.reject(res, json, ApiError.FORBIDDEN);
                        return;
                    }
                    var auth = UsernamePasswordAuthenticationToken.authenticated(user, null, user.role().grants);
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            }
        }
        chain.doFilter(req,res);
    }
}
