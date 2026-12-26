package com.indoorpath.web;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiResponse<T>(String requestId, T data, String error, String message, List<Violation> violations) {

    public record Violation(String field, String message) {}

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(RequestTraceFilter.currentId(), data, null, null, null);
    }

    public static ApiResponse<Void> failure(ApiError error) {
        return failure(error, List.of());
    }

    static ApiResponse<Void> failure(ApiError error, List<Violation> violations) {
        RequestTraceFilter.rejected(error);
        return new ApiResponse<>(RequestTraceFilter.currentId(), null, error.code(), error.message(),
                violations.isEmpty() ? null : List.copyOf(violations));
    }
}
