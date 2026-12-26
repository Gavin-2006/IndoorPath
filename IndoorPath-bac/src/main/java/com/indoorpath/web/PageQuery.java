package com.indoorpath.web;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/** Bind with @Valid @ModelAttribute. Page numbers start at 1. */
public record PageQuery(@Min(1) Integer page, @Min(1) @Max(100) Integer size) {
    public PageQuery {
        page = page == null ? 1 : page;
        size = size == null ? 20 : size;
    }

    public long offset() {
        return (page - 1L) * size;
    }
}
