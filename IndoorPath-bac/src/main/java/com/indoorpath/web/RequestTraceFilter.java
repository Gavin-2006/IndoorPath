package com.indoorpath.web;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public final class RequestTraceFilter extends OncePerRequestFilter {
    private static final Logger log = LoggerFactory.getLogger(RequestTraceFilter.class);
    public static final String HEADER = "X-Request-Id";
    private static final String ID = "requestId";
    private static final String REASON = "errorCode";

    public static String currentId() {
        return MDC.get(ID);
    }

    static void rejected(ApiError error) {
        MDC.put(REASON, error.code());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        // Generate an opaque ID here. Never log caller-supplied headers, URL, query or body.
        String id = UUID.randomUUID().toString();
        long start = System.nanoTime();
        response.setHeader(HEADER, id);
        try (var ignored = MDC.putCloseable(ID, id)) {
            try {
                chain.doFilter(request, response);
            } finally {
                int status = response.getStatus();
                String reason = MDC.get(REASON);
                if (reason == null && status >= 400) {
                    reason = ApiError.forStatus(status).code();
                }
                log.info("requestId={} status={} reason={} durationMs={}", id, status,
                        reason == null ? "-" : reason, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
                MDC.remove(REASON);
            }
        }
    }
}
