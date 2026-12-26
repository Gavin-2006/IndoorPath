package com.indoorpath.catalog;

import java.util.List;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

record FloorModel(
        @NotBlank @Size(max=96) String modelId,
        @Valid @NotNull Bounds bounds,
        @NotEmpty @Size(max=100) List<@Valid @NotNull Zone> zones,
        @NotEmpty @Size(max=500) List<@Valid @NotNull Rectangle> corridors,
        @Size(min=2,max=2000) @NotNull List<@Valid @NotNull Node> nodes,
        @NotEmpty @Size(max=4000) List<@Valid @NotNull Edge> edges) {

    record Bounds(@NotNull Double minX, @NotNull Double maxX, @NotNull Double minZ, @NotNull Double maxZ) {}
    record Zone(@NotBlank @Size(max=48) String id, @NotBlank @Size(max=80) String name,
                @NotNull Double x, @NotNull Double z, @NotNull @Pattern(regexp="#[a-fA-F0-9]{6}") String color) {}
    record Rectangle(@NotNull Double x, @NotNull Double z,
                     @Positive @NotNull Double width, @Positive @NotNull Double depth) {}
    record Node(@NotBlank @Size(max=96) @Pattern(regexp=DraftEditor.ID) String id,
                @NotBlank @Size(max=48) String zone, @NotBlank @Size(max=160) String name,
                @NotNull Double x, @NotNull Double z, @NotBlank @Size(max=48) String kind,
                boolean start, boolean disabled) {}
    record Edge(@NotBlank @Size(max=96) String from, @NotBlank @Size(max=96) String to, @Positive Double weight) {}
}
