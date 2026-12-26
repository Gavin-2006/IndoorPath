package com.indoorpath.catalog;

import com.indoorpath.audit.ChangeAudit;
import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class RoamSettings {
    public record Door(String mode, String name, String target) {}
    public record Config(Long revision, List<Integer> closedFloors, List<String> closedLinks,
                         Map<String, Door> doors, Map<String, Integer> landingOffsetsCm) {
        // Older survey migrations and clients only know about doors and closures.
        public Config(Long revision, List<Integer> closedFloors, List<String> closedLinks, Map<String, Door> doors) {
            this(revision, closedFloors, closedLinks, doors, Map.of());
        }
    }
    private final JdbcClient db;
    private final ObjectMapper mapper;
    private final CatalogService catalog;
    private final ChangeAudit audit;
    private final Map<String, String> openings = new HashMap<>();
    private static final Set<String> LINKS = Set.of("west", "central", "hall", "lift", "lift-a", "lift-b");

    RoamSettings(JdbcClient db, ObjectMapper mapper, CatalogService catalog, ChangeAudit audit) throws IOException {
        this.db = db;
        this.mapper = mapper;
        this.catalog = catalog;
        this.audit = audit;
        var index = new ClassPathResource("roam-doors.txt").getContentAsString(StandardCharsets.UTF_8);
        index.lines().forEach(line -> {
            String[] fields = line.split(" ", 2);
            openings.put(fields[0], fields[1]);
        });
    }

    @Transactional(readOnly = true)
    public Config current(String id) {
        checkBuilding(id);
        String json = db.sql("SELECT settings_json FROM roam_settings WHERE building_id=?")
                .param(id).query(String.class).optional().orElseThrow(() -> new ApiException(ApiError.NOT_FOUND));
        var config = mapper.readValue(json, Config.class);
        return config.landingOffsetsCm() != null ? config :
                new Config(config.revision(), config.closedFloors(), config.closedLinks(), config.doors());
    }

    private void checkBuilding(String id) {
        if (!"shuangli".equals(id)) throw new ApiException(ApiError.NOT_FOUND);
        catalog.manifest(id);
    }

    private static void require(boolean condition) {
        if (!condition) throw new ApiException(ApiError.INVALID_REQUEST);
    }

    static void checkLanding(String key, Integer offset) {
        // Positive distances move away from the steps towards the corridor.
        require(key != null && key.matches("[12]/hall|[1-5]/west|[2-8]/central"));
        require(offset != null && offset >= -50 && offset <= 200);
    }

    private void validate(Config c) {
        require(c.revision() != null && c.revision() >= 0 && c.revision() < Long.MAX_VALUE);
        require(c.closedFloors() != null && c.closedFloors().size() <= 8 &&
                c.closedFloors().stream().allMatch(n -> n != null && n >= 1 && n <= 8));
        require(c.closedLinks() != null && c.closedLinks().size() <= LINKS.size() &&
                c.closedLinks().stream().allMatch(link -> link != null && LINKS.contains(link)));
        require(c.doors() != null && c.doors().size() <= openings.size());
        if (c.landingOffsetsCm() != null) c.landingOffsetsCm().forEach(RoamSettings::checkLanding);
        c.doors().forEach((key, d) -> {
            require(openings.containsKey(key) && d != null && d.mode() != null);
            switch (d.mode()) {
                case "named" -> require(d.target() == null && d.name() != null && !d.name().isBlank()
                        && d.name().length() <= 32 && d.name().chars().noneMatch(Character::isISOControl));
                case "unused" -> require(d.name() == null && d.target() == null);
                case "link" -> {
                    require(d.name() == null && d.target() != null);
                    String target = key.substring(0, 2) + d.target();
                    require(!key.equals(target) && openings.containsKey(target));
                    Door override = c.doors().get(target);
                    require(override == null ? "-".equals(openings.get(target)) : "named".equals(override.mode()));
                }
                default -> throw new ApiException(ApiError.INVALID_REQUEST);
            }
        });
        // A primary opening cannot be removed while another door still uses it.
        openings.forEach((key, original) -> {
            if (!"-".equals(original) && !c.doors().containsKey(key)) {
                Door change = c.doors().get(key.substring(0, 2) + original);
                require(change == null || "named".equals(change.mode()));
            }
        });
    }

    @Transactional
    public Config save(String id, Config config) {
        checkBuilding(id);
        validate(config);
        long next = config.revision() + 1;
        var offsets = config.landingOffsetsCm() == null ? current(id).landingOffsetsCm() : config.landingOffsetsCm();
        Config value = new Config(next, config.closedFloors(), config.closedLinks(), config.doors(), offsets);
        int count = db.sql("""
                UPDATE roam_settings SET settings_json=?,revision=?,changed_at=CURRENT_TIMESTAMP(6)
                WHERE building_id=? AND revision=?
                """).params(mapper.writeValueAsString(value), next, id, config.revision()).update();
        if (count != 1) throw new ApiException(ApiError.CONFLICT);
        audit.record(ChangeAudit.Action.ROAM_SAVE, id, next, "roam:" + next);
        return value;
    }
}
