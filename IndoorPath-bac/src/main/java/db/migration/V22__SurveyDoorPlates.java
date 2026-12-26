package db.migration;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import com.indoorpath.catalog.RoamSettings.Config;
import com.indoorpath.catalog.RoamSettings.Door;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import tools.jackson.databind.json.JsonMapper;

public class V22__SurveyDoorPlates extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var db = context.getConnection();
        // Only replace the unedited seed. Staff maps have their own publication history.
        try (var check = db.prepareStatement("""
                SELECT 1 FROM active_catalog WHERE building_id='shuangli'
                  AND snapshot_id='shuangli-8f-v5'
                  AND NOT EXISTS (SELECT 1 FROM catalog_revision WHERE building_id='shuangli' AND revision>5)
                  AND NOT EXISTS (SELECT 1 FROM map_draft WHERE building_id='shuangli')
                  AND NOT EXISTS (SELECT 1 FROM passage_event p WHERE p.building_id='shuangli'
                    AND p.closed=TRUE AND (p.target_key LIKE 'edge:2:%' OR p.target_key LIKE 'edge:5:%'
                        OR p.target_key LIKE 'edge:8:%')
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
                new ClassPathResource("db/survey/shuangli-8f-v6.sql"), StandardCharsets.UTF_8));
    }

    // Keep user-defined names and links attached to the same physical openings.
    private static final java.util.Map<String,String> NEW_IDS = java.util.Map.of(
            "5/west-utility","西6510", "8/6814","6816", "8/6814-2","6816-2",
            "8/6816","6818", "8/6816-2","6818-2", "8/6815","6817", "8/6815-2","6817-2",
            "8/6817","6819", "8/6819","6821", "8/6819-2","6821-2");

    public static Config remap(Config before) {
        var doors = new LinkedHashMap<String,Door>();
        before.doors().forEach((key, door) -> {
            String prefix = key.substring(0, key.indexOf('/')+1);
            String id = prefix + NEW_IDS.getOrDefault(key,key.substring(prefix.length()));
            if (door.target()!=null) {
                String target = NEW_IDS.getOrDefault(prefix+door.target(),door.target());
                door = new Door(door.mode(), door.name(), target);
            }
            if (doors.putIfAbsent(id,door)!=null)
                throw new IllegalStateException("Conflicting door settings during survey update");
        });
        if (doors.equals(before.doors())) return before;
        return new Config(before.revision()+1,before.closedFloors(),before.closedLinks(),doors);
    }
}
