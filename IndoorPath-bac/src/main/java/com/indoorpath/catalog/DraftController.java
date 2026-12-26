package com.indoorpath.catalog;

import com.indoorpath.audit.ChangeAudit.Action;
import com.indoorpath.catalog.PublicationService.Draft;
import com.indoorpath.web.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping(PublicationController.DRAFT)
@SecurityRequirement(name = "bearerAuth")
@Tag(name = "楼层、房间与通道维护")
class DraftController {
    private final PublicationService service;
    private final DraftEditor editor;

    DraftController(PublicationService service, DraftEditor editor) {
        this.service = service;
        this.editor = editor;
    }

    @PostMapping("/floors/{floor}/rooms")
    ApiResponse<Draft> addRoom(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor, @Valid @RequestBody DraftEditor.NewRoom body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.ADD_ROOM, floor + ":" + body.id(),
                key -> editor.addRoom(key, floor, body)));
    }

    @PatchMapping("/floors/{floor}/rooms")
    ApiResponse<PublicationService.SavedRooms> saveRooms(@PathVariable String building, @PathVariable String id,
            @RequestParam long edit, @PathVariable int floor, @Valid @RequestBody DraftEditor.RoomBatch changes) {
        return ApiResponse.ok(service.saveRooms(building, id, edit, floor, changes));
    }

    @PatchMapping("/floors/{floor}/rooms/{room}")
    ApiResponse<Draft> changeRoom(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor, @PathVariable String room, @Valid @RequestBody DraftEditor.RoomPatch body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.EDIT_ROOM, floor + ":" + room,
                key -> editor.changeRoom(key, floor, room, body)));
    }

    @DeleteMapping("/floors/{floor}/rooms/{room}")
    ApiResponse<Draft> removeRoom(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor, @PathVariable String room) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.DELETE_ROOM, floor + ":" + room,
                key -> editor.removeRoom(key, floor, room)));
    }

    @PostMapping("/floors")
    ApiResponse<Draft> addFloor(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @Valid @RequestBody DraftEditor.NewFloor body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.ADD_FLOOR, Integer.toString(body.floor()),
                key -> editor.addFloor(key, body)));
    }

    @PatchMapping("/floors/{floor}")
    ApiResponse<Draft> changeFloor(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor, @Valid @RequestBody DraftEditor.FloorPatch body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.EDIT_FLOOR, Integer.toString(floor),
                key -> editor.changeFloor(key, floor, body)));
    }

    @DeleteMapping("/floors/{floor}")
    ApiResponse<Draft> removeFloor(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.DELETE_FLOOR, Integer.toString(floor),
                key -> editor.removeFloor(key, floor)));
    }

    @PostMapping("/floors/{floor}/model")
    ApiResponse<Draft> addModel(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor, @Valid @RequestBody FloorModel body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.FLOOR_MODEL, Integer.toString(floor),
                key -> editor.addModel(key, floor, body)));
    }

    @PutMapping("/passages")
    ApiResponse<Draft> passages(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
                                @Valid @RequestBody DraftEditor.PassageBatch batch) {
        return ApiResponse.ok(service.savePassages(building, id, edit, batch));
    }

    @PutMapping("/floors/{floor}/passages/{edge}")
    ApiResponse<Draft> passage(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable int floor, @PathVariable int edge, @Valid @RequestBody DraftEditor.Closure body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.PASSAGE, floor + ":" + edge,
                key -> editor.passage(key, floor, edge, body)));
    }

    @PostMapping("/connectors")
    ApiResponse<Draft> addConnector(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @Valid @RequestBody DraftEditor.Connector body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.ADD_CONNECTOR, body.id(),
                key -> editor.addConnector(key, body)));
    }

    @PutMapping("/connectors/{connector}")
    ApiResponse<Draft> connector(@PathVariable String building, @PathVariable String id, @RequestParam long edit,
            @PathVariable String connector, @Valid @RequestBody DraftEditor.Closure body) {
        return ApiResponse.ok(service.edit(building, id, edit, Action.CONNECTOR, connector,
                key -> editor.connector(key, connector, body)));
    }
}
