package com.indoorpath.web;

import java.util.Objects;

/** Only a reviewed error code can reach the HTTP response. */
public final class ApiException extends RuntimeException {
    private final ApiError error;

    public ApiException(ApiError error) {
        super(Objects.requireNonNull(error).code());
        this.error = error;
    }

    public ApiError error() {
        return error;
    }
}
