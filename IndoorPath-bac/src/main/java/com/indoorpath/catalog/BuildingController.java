package com.indoorpath.catalog;

import java.util.List;

import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;

@RestController
class BuildingController {
    private final PublicationService service;

    BuildingController(PublicationService service) {
        this.service = service;
    }

    record Create(@NotBlank @Size(max=64) @Pattern(regexp="[a-z][a-z0-9_-]*") String id,
                  @NotBlank @Size(max=128) String name, @Min(1) @Max(200) int floors) {}
    record Rename(@NotBlank @Size(max=128) String name, @NotBlank @Size(max=96) String snapshotId,
                  @NotNull @Min(0) Long edit) {}
    record Visibility(@NotBlank @Size(max=96) String snapshotId, @NotNull Boolean listed) {}

    @GetMapping(ApiPaths.ADMIN + "/buildings")
    ApiResponse<List<PublicationService.Entry>> buildings() {
        return ApiResponse.ok(service.buildings());
    }

    @PostMapping(ApiPaths.ADMIN + "/buildings")
    ApiResponse<PublicationService.Draft> add(@Valid @RequestBody Create body) {
        return ApiResponse.ok(service.register(body.id(), body.name().strip(), body.floors()));
    }

    @PatchMapping(ApiPaths.ADMIN + "/buildings/{id}/name")
    ApiResponse<PublicationService.Draft> rename(@PathVariable String id, @Valid @RequestBody Rename body) {
        return ApiResponse.ok(service.rename(id, body.name().strip(), body.snapshotId(), body.edit()));
    }

    @PatchMapping(ApiPaths.ADMIN + "/buildings/{id}/visibility")
    ApiResponse<Boolean> visibility(@PathVariable String id, @Valid @RequestBody Visibility body) {
        service.setListed(id, body.snapshotId(), body.listed());
        return ApiResponse.ok(true);
    }
}
