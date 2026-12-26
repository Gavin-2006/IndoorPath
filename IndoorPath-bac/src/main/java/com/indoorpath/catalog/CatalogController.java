package com.indoorpath.catalog;

import java.util.List;
import java.util.Locale;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.node.ObjectNode;

@RestController
@RequestMapping(ApiPaths.PUBLIC + "/buildings")
@Tag(name = "已发布的楼宇与导航数据")
class CatalogController {
    private final CatalogService catalog;

    private final Operations operations;

    CatalogController(CatalogService catalog,Operations operations) {
        this.operations=operations;
        this.catalog = catalog;
    }

    @GetMapping
    ApiResponse<List<CatalogService.Building>> buildings() {
        return ApiResponse.ok(catalog.buildings());
    }

    @GetMapping("/{id}/manifest")
    ApiResponse<CatalogService.Manifest> manifest(@PathVariable String id) {
        return ApiResponse.ok(catalog.manifest(id));
    }

    @GetMapping("/{id}/snapshot")
    ApiResponse<CatalogService.Snapshot> snapshot(@PathVariable String id,
            @RequestParam(required = false) String snapshotId) {
        return ApiResponse.ok(catalog.snapshot(id, snapshotId));
    }

    @GetMapping("/{id}/rooms")
    ApiResponse<List<ObjectNode>> rooms(@PathVariable String id, @RequestParam(required = false) Integer floor,
            @RequestParam(defaultValue = "all") @Size(max = 48) String zone,
            @RequestParam(defaultValue = "") @Size(max = 180) String q) {
        String term = normalize(q);
        var data=operations.current(id);
        var scoped = data.rooms().values().stream().map(ObjectNode.class::cast)
                .filter(r -> floor==null || floor==r.get("floor").asInt())
                .filter(r -> zone.equals("all") || zone.equals(r.get("zone").asString()))
                .toList();
        if (term.matches("[东西]?[0-9]{3}")) {
            var signs = scoped.stream().filter(r -> r.hasNonNull("plateCode"))
                    .filter(r -> term.equals(r.get("plateCode").asString()) ||
                            term.equals(r.get("code").asString().substring(0, 1) + r.get("plateCode").asString()))
                    .toList();
            if (!signs.isEmpty()) return ApiResponse.ok(signs);
        }
        var rooms = scoped.stream()
                .filter(r -> normalize(r.get("code").asString() + r.get("name").asString()
                        + r.get("zoneName").asString() + r.path("purpose").asString("")).contains(term)
                        || data.status().aliases().getOrDefault(r.get("floor").asInt()+":"+r.get("id").asString(),List.of())
                            .stream().anyMatch(alias->normalize(alias).contains(term)))
                .toList();
        return ApiResponse.ok(rooms);
    }

    private static String normalize(String text) {
        return text.replaceAll("(?U)\\s+", "").toLowerCase(Locale.ROOT);
    }

    @GetMapping("/{id}/floors/{floor}/rooms/{roomId}")
    ApiResponse<ObjectNode> room(@PathVariable String id, @PathVariable int floor, @PathVariable String roomId) {
        return ApiResponse.ok(catalog.rooms(id, floor).stream()
                .filter(r -> roomId.equals(r.get("id").asString())).findFirst()
                .orElseThrow(() -> new ApiException(ApiError.NOT_FOUND)));
    }
}
