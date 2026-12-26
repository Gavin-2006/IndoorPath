package db.migration;

import java.nio.charset.StandardCharsets;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

public class V23__ShuangliEntranceSigns extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var db = context.getConnection();
        // Only replace the unedited seed. Staff maps have their own publication history.
        try (var check = db.prepareStatement("""
                SELECT 1 FROM active_catalog WHERE building_id='shuangli'
                  AND snapshot_id='shuangli-8f-v6'
                  AND NOT EXISTS (SELECT 1 FROM catalog_revision WHERE building_id='shuangli' AND revision>6)
                  AND NOT EXISTS (SELECT 1 FROM map_draft WHERE building_id='shuangli')
                """); var rows = check.executeQuery()) {
            if (!rows.next()) return;
        }
        ScriptUtils.executeSqlScript(db, new EncodedResource(
                new ClassPathResource("db/survey/shuangli-8f-v7.sql"), StandardCharsets.UTF_8));
    }
}
