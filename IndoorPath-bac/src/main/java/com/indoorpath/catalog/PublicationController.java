package com.indoorpath.catalog;

import com.indoorpath.catalog.PublicationService.*;
import com.indoorpath.web.*;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(PublicationController.ROOT)
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "地图草稿、发布与回退")
class PublicationController {
    static final String ROOT = ApiPaths.PUBLICATIONS + "/{building}";
    static final String DRAFT = ROOT + "/drafts/{id}";
    private final PublicationService service;

    PublicationController(PublicationService service) {
        this.service = service;
    }

    record Base(@NotBlank @Size(max=96) String baseId) {}
    record Publish(@NotBlank @Size(max=160) String evidenceRef) {}
    record Rollback(@NotBlank @Size(max=96) String baseId, @NotBlank @Size(max=96) String targetId,
                    @NotBlank @Size(max=160) String evidenceRef) {}

    @GetMapping("/versions")
    ApiResponse<PageResult<Release>> versions(@PathVariable String building, @Valid @ModelAttribute PageQuery page) {
        return ApiResponse.ok(service.releases(building, page));
    }

    @GetMapping("/versions/{snapshot}")
    ApiResponse<Preview> version(@PathVariable String building, @PathVariable String snapshot) {
        return ApiResponse.ok(service.inspect(building, snapshot));
    }

    @GetMapping("/draft")
    ApiResponse<Preview> draft(@PathVariable String building) {
        return ApiResponse.ok(service.inspect(building, null));
    }

    @PostMapping("/drafts")
    ApiResponse<Draft> create(@PathVariable String building, @Valid @RequestBody Base body) {
        return ApiResponse.ok(service.create(building, body.baseId()));
    }

    @DeleteMapping("/drafts/{id}")
    ApiResponse<Boolean> discard(@PathVariable String building, @PathVariable String id, @RequestParam long edit) {
        service.discard(building, id, edit);
        return ApiResponse.ok(true);
    }

    @PostMapping("/drafts/{id}/publish")
    ApiResponse<CatalogService.Building> publish(@PathVariable String building, @PathVariable String id,
            @RequestParam long edit, @Valid @RequestBody Publish body) {
        return ApiResponse.ok(service.publish(building, id, edit, body.evidenceRef()));
    }

    @PostMapping("/rollback")
    ApiResponse<CatalogService.Building> rollback(@PathVariable String building, @Valid @RequestBody Rollback body) {
        return ApiResponse.ok(service.rollback(building, body.baseId(), body.targetId(), body.evidenceRef()));
    }
}
