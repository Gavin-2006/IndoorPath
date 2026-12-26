package com.indoorpath.security;

import com.indoorpath.web.ApiPaths;
import com.indoorpath.security.CampusDirectory.Entry;
import com.indoorpath.web.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping(ApiPaths.ADMIN + "/personnel")
class CampusDirectoryController {
    record Batch(@NotNull @Size(min=1,max=5000) List<@NotNull @Valid Entry> entries) {}
    record Target(@NotNull @Pattern(regexp=CampusAccess.ID) String number) {}
    record Numbers(@NotNull @Size(min=1,max=CampusDirectory.RESET_LIMIT)
                   List<@NotNull @Pattern(regexp=CampusAccess.ID) String> numbers) {}
    private final CampusDirectory directory;

    CampusDirectoryController(CampusDirectory directory) {
        this.directory = directory;
    }

    @GetMapping
    ApiResponse<CampusDirectory.Page> list(@RequestParam(defaultValue="") String q,
                                          @RequestParam(required=false) CampusDirectory.Kind kind,
                                          @RequestParam(required=false) CampusDirectory.State status,
                                          @RequestParam(defaultValue="1") int page) {
        return ApiResponse.ok(directory.list(q,kind,status,page));
    }

    @GetMapping("/numbers")
    ApiResponse<List<String>> numbers(@RequestParam(defaultValue="") String q,
                                      @RequestParam(required=false) CampusDirectory.Kind kind,
                                      @RequestParam(required=false) CampusDirectory.State status) {
        return ApiResponse.ok(directory.numbers(q,kind,status));
    }

    @PostMapping(value="/match",consumes="application/json")
    ApiResponse<List<String>> match(@Valid @RequestBody Numbers input) {
        return ApiResponse.ok(directory.match(input.numbers()));
    }

    @PostMapping(value="/reset-batch",consumes="application/json")
    ApiResponse<Integer> resetBatch(@AuthenticationPrincipal AdminAccess.Identity actor,
                                    @Valid @RequestBody Numbers input) {
        return ApiResponse.ok(directory.reset(actor.username(),input.numbers()));
    }

    @PostMapping(value="/import",consumes="application/json")
    ApiResponse<CampusDirectory.Imported> add(@AuthenticationPrincipal AdminAccess.Identity actor,
                                             @Valid @RequestBody Batch input) {
        return ApiResponse.ok(directory.add(actor.username(),input.entries()));
    }

    @PostMapping(value="/reset",consumes="application/json")
    ApiResponse<Boolean> reset(@AuthenticationPrincipal AdminAccess.Identity actor, @Valid @RequestBody Target input) {
        directory.reset(actor.username(),List.of(input.number()));
        return ApiResponse.ok(true);
    }
}
