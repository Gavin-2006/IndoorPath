package db.migration;

import java.nio.charset.StandardCharsets;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

public class V17__ShuangliSurvey extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var db = context.getConnection();
        // Never displace a staff publication or a draft based on another map.
        try (var check = db.prepareStatement("""
                SELECT 1 FROM active_catalog WHERE building_id='shuangli'
                  AND snapshot_id='shuangli-v1'
                  AND NOT EXISTS (SELECT 1 FROM catalog_revision WHERE building_id='shuangli' AND revision>1)
                  AND NOT EXISTS (SELECT 1 FROM map_draft WHERE building_id='shuangli')
                """); var rows = check.executeQuery()) {
            if (!rows.next()) return;
        }
        ScriptUtils.executeSqlScript(db, new EncodedResource(
                new ClassPathResource("db/survey/shuangli-8f-v2.sql"), StandardCharsets.UTF_8));
    }
}
