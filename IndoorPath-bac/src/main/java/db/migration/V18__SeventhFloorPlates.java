package db.migration;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import com.indoorpath.catalog.RoamSettings.Config;
import com.indoorpath.catalog.RoamSettings.Door;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import tools.jackson.databind.json.JsonMapper;

public class V18__SeventhFloorPlates extends BaseJavaMigration {
    private static final Map<String,String> PLATES = Map.of(
            "6712","6710", "6712-2","6710-2", "6714","6712", "6714-2","6712-2",
            "6716","6714", "6716-2","6714-2");

    @Override
    public void migrate(Context context) throws Exception {
        var db = context.getConnection();
        // A draft or an active closure on an edge of the old plan requires
        // its owner's review. Keep staff publications and historical v2 intact.
        try (var check = db.prepareStatement("""
                SELECT 1 FROM active_catalog WHERE building_id='shuangli'
                  AND snapshot_id='shuangli-8f-v2'
                  AND NOT EXISTS (SELECT 1 FROM catalog_revision WHERE building_id='shuangli' AND revision>2)
                  AND NOT EXISTS (SELECT 1 FROM map_draft WHERE building_id='shuangli')
                  AND NOT EXISTS (SELECT 1 FROM passage_event p WHERE p.building_id='shuangli'
                    AND p.closed=TRUE AND p.target_key LIKE 'edge:7:%'
                    AND p.revision=(SELECT MAX(q.revision) FROM passage_event q
                      WHERE q.building_id=p.building_id AND q.target_key=p.target_key))
                """); var rows = check.executeQuery()) {
            if (!rows.next()) return;
        }
        var json = new JsonMapper();
        Config before = null;
        try (var read = db.prepareStatement("SELECT settings_json FROM roam_settings WHERE building_id='shuangli'");
             var row = read.executeQuery()) {
            if (row.next()) before = json.readValue(row.getString(1), Config.class);
        }
        if (before != null) {
            // A user-defined door at the old second office opening must not disappear.
            if (before.doors().containsKey("7/6713-2")) return;
            var after = remap(before);
            if (!before.equals(after)) {
                try (var update = db.prepareStatement("""
                        UPDATE roam_settings SET settings_json=?,revision=?,changed_at=CURRENT_TIMESTAMP(6)
                        WHERE building_id='shuangli' AND revision=?
                        """)) {
                    update.setString(1, json.writeValueAsString(after));
                    update.setLong(2, after.revision());
                    update.setLong(3, before.revision());
                    if (update.executeUpdate() != 1) throw new IllegalStateException("Roam settings changed during migration");
                }
            }
        }
        ScriptUtils.executeSqlScript(db, new EncodedResource(
                new ClassPathResource("db/survey/shuangli-8f-v3.sql"), StandardCharsets.UTF_8));
    }

    public static Config remap(Config before) {
        var doors = new LinkedHashMap<String,Door>();
        before.doors().forEach((key, door) -> {
            if (!key.startsWith("7/")) {
                doors.put(key,door);
                return;
            }
            String old = key.substring(2);
            String target = door.target();
            if (target != null) target = PLATES.getOrDefault(target, target);
            doors.put("7/" + PLATES.getOrDefault(old, old), new Door(door.mode(),door.name(),target));
        });
        if (doors.equals(before.doors())) return before;
        return new Config(before.revision()+1,before.closedFloors(),before.closedLinks(),doors);
    }
}
