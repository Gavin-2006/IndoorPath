package com.indoorpath.catalog;

import com.indoorpath.web.ApiPaths;
import com.indoorpath.web.ApiResponse;
import org.springframework.web.bind.annotation.*;

@RestController
class RoamController {
    private static final String ADMIN = ApiPaths.PUBLICATIONS + "/{id}/roam";
    private final RoamSettings settings;

    RoamController(RoamSettings settings) {
        this.settings = settings;
    }

    @GetMapping({ApiPaths.PUBLIC + "/buildings/{id}/roam", ADMIN})
    ApiResponse<RoamSettings.Config> current(@PathVariable String id) {
        return ApiResponse.ok(settings.current(id));
    }

    @PutMapping(ADMIN)
    ApiResponse<RoamSettings.Config> save(@PathVariable String id, @RequestBody RoamSettings.Config config) {
        return ApiResponse.ok(settings.save(id, config));
    }
}
