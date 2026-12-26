package com.indoorpath.catalog;

import com.indoorpath.web.*;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
class OperationsController {
    private static final String ROOT=ApiPaths.PUBLICATIONS+"/{id}";
    private final Operations service;
    OperationsController(Operations service) { this.service=service; }

    @GetMapping(ApiPaths.PUBLIC+"/buildings/{id}/passages")
    ApiResponse<Operations.Status> state(@PathVariable String id) {
        return ApiResponse.ok(service.current(id).status());
    }

    @GetMapping(ROOT+"/operations")
    ApiResponse<?> manage(@PathVariable String id) {
        var data=service.current(id);
        return ApiResponse.ok(Map.of("status",data.status(),"places",data.places(),
                "knowledge",service.knowledge(id),"history",service.history(id)));
    }

    @PutMapping(ROOT+"/passages")
    ApiResponse<?> toggle(@PathVariable String id,@Valid @RequestBody Operations.Toggle change) {
        return ApiResponse.ok(service.toggle(id,change));
    }

    @PutMapping(ROOT+"/passages/batch")
    ApiResponse<Operations.Status> toggleBatch(@PathVariable String id,@Valid @RequestBody Operations.BatchToggle change) {
        return ApiResponse.ok(service.toggleBatch(id,change));
    }

    @PostMapping(ROOT+"/knowledge/batch-delete")
    ApiResponse<Integer> removeBatch(@PathVariable String id,@Valid @RequestBody Operations.Removals body) {
        service.deleteBatch(id,body.entries());
        return ApiResponse.ok(body.entries().size());
    }

    @PostMapping(ROOT+"/knowledge")
    ApiResponse<?> create(@PathVariable String id,@Valid @RequestBody Operations.Entry body) {
        service.save(id,null,body);
        return ApiResponse.ok(true);
    }

    @PutMapping(ROOT+"/knowledge/{key}")
    ApiResponse<?> save(@PathVariable String id,@PathVariable long key,@Valid @RequestBody Operations.Entry body) {
        service.save(id,key,body);
        return ApiResponse.ok(true);
    }

    @DeleteMapping(ROOT+"/knowledge/{key}")
    ApiResponse<?> delete(@PathVariable String id,@PathVariable long key,@RequestParam long edit) {
        service.delete(id,key,edit);
        return ApiResponse.ok(true);
    }
}
