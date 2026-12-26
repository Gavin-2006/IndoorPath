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

public class V20__ArchiveDoorPlates extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var db = context.getConnection();
        // Only replace the unedited seed. Staff maps have their own publication history.
        try (var check = db.prepareStatement("""
                SELECT 1 FROM active_catalog WHERE building_id='shuangli'
                  AND snapshot_id='shuangli-8f-v4'
                  AND NOT EXISTS (SELECT 1 FROM catalog_revision WHERE building_id='shuangli' AND revision>4)
                  AND NOT EXISTS (SELECT 1 FROM map_draft WHERE building_id='shuangli')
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
                new ClassPathResource("db/survey/shuangli-8f-v5.sql"), StandardCharsets.UTF_8));
    }

    public static Config remap(Config before) {
        var doors = new LinkedHashMap<String,Door>();
        before.doors().forEach((key, door) -> {
            if (key.startsWith("5/") && "西6502-2".equals(door.target()))
                door = new Door(door.mode(),door.name(),"西6504");
            String id = "5/西6502-2".equals(key) ? "5/西6504" : key;
            if (doors.putIfAbsent(id, door) != null)
                throw new IllegalStateException("Conflicting settings for " + id);
        });
        if (doors.equals(before.doors())) return before;
        return new Config(before.revision()+1,before.closedFloors(),before.closedLinks(),doors);
    }
}
