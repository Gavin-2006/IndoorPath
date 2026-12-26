package com.indoorpath;

import com.indoorpath.web.ApiPaths;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:contracts;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password="
})
@ActiveProfiles("local")
@AutoConfigureMockMvc
class CatalogApiTest {
    private static final String BASE = ApiPaths.PUBLIC + "/buildings";
    private static final String BUILDING = BASE + "/shuangli";
    @Autowired MockMvc mvc;

    @Test
    void publishedLevelsAreDistinctFromIllustrations() throws Exception {
        mvc.perform(get(BASE)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].name").value("双理楼"));
        mvc.perform(get(BUILDING + "/manifest")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.building.snapshotId").value("shuangli-8f-v7"))
                .andExpect(jsonPath("$.data.levels.length()").value(8))
                .andExpect(jsonPath("$.data.levels[0].places").value(33))
                .andExpect(jsonPath("$.data.levels[2].navigable").value(true))
                .andExpect(jsonPath("$.data.assets").isEmpty());
        mvc.perform(get(BASE + "/missing/manifest")).andExpect(status().isNotFound());
    }

    @Test
    void searchIncludesBothWingsAndUsesFloorScopedIds() throws Exception {
        for (String text : java.util.List.of("东6107", "107", "东107", "学术报告厅")) {
            mvc.perform(get(BUILDING + "/rooms").param("q", text).param("floor", "1"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
                    .andExpect(jsonPath("$.data[0].id").value("6107"))
                    .andExpect(jsonPath("$.data[0].plateCode").value("107"))
                    .andExpect(jsonPath("$.data[0].purpose").value("学术报告厅"));
        }
        mvc.perform(get(BUILDING + "/rooms").param("q", "6 102"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2));
        mvc.perform(get(BUILDING + "/rooms").param("q", "报告厅").param("zone", "east").param("floor","2"))
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].code").value("东6207"));
        mvc.perform(get(BUILDING + "/floors/1/rooms/{id}", "西6102"))
                .andExpect(jsonPath("$.data.name").value("心理咨询室"));
        mvc.perform(get(BUILDING + "/floors/2/rooms/6102")).andExpect(status().isNotFound());
        mvc.perform(get(BUILDING + "/floors/3/rooms/wc-east-men")).andExpect(status().isOk());
        mvc.perform(get(BUILDING + "/rooms").param("floor","bad")).andExpect(status().isBadRequest());
        mvc.perform(get(BUILDING + "/rooms").param("q","x".repeat(181))).andExpect(status().isBadRequest());
    }

    @Test
    void legacyUsesAreRetainedOnlyForKnownRooms() throws Exception {
        mvc.perform(get(BUILDING + "/floors/1/rooms/{id}", "西6102"))
                .andExpect(jsonPath("$.data.purpose").value("心理咨询室"));
        mvc.perform(get(BUILDING + "/floors/2/rooms/{id}", "西6214"))
                .andExpect(jsonPath("$.data.purpose").value("教务库房"))
                .andExpect(jsonPath("$.data.verified").value(true));
        mvc.perform(get(BUILDING + "/floors/2/rooms/{id}", "西6216"))
                .andExpect(jsonPath("$.data.purposeUncertain").value(true))
                .andExpect(jsonPath("$.data.purpose").doesNotExist());
    }

    @Test
    void graphIsVersionPinnedAndIncludesOnlyMappedFloors() throws Exception {
        mvc.perform(get(BUILDING + "/snapshot").param("snapshotId","draft")).andExpect(status().isConflict());
        mvc.perform(get(BUILDING + "/snapshot").param("snapshotId","shuangli-8f-v7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.floors.length()").value(8))
                .andExpect(jsonPath("$.data.floors[0].nodes.length()").value(46))
                .andExpect(jsonPath("$.data.floors[1].rooms.length()").value(28))
                .andExpect(jsonPath("$.data.floors[1].edges.length()").value(47))
                .andExpect(jsonPath("$.data.floors[1].building.corridors").isArray())
                .andExpect(jsonPath("$.data.connections.length()").value(5))
                .andExpect(jsonPath("$.data.connections[?(@.id == 'central-lift-a')]").isNotEmpty())
                .andExpect(jsonPath("$.data.connections[?(@.id == 'central-lift-b')]").isNotEmpty())
                .andExpect(jsonPath("$.data.connections[?(@.id == 'central-stairs')]").isNotEmpty())
                .andExpect(jsonPath("$.data.connections[?(@.kind == 'lift')]").isNotEmpty())
                .andExpect(jsonPath("$.data.floors[0].facilities[1].name").value("双理楼出口"))
                .andExpect(jsonPath("$.data.floors[0].facilities[1].kind").value("exit"))
                .andExpect(jsonPath("$.data.floors[0].facilities[1].navigationDisabled").value(true))
                .andExpect(jsonPath("$.data.floors[1].facilities[1].kind").value("stairs"));
    }
}
