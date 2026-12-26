package db.migration;

import java.nio.charset.StandardCharsets;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

public class V19__SurveyGallery extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws Exception {
        var db = context.getConnection();
        // A draft or an active closure on an edge of the old plan requires
        // its owner's review. Keep staff publications and historical v3 intact.
        try (var check = db.prepareStatement("""
                SELECT 1 FROM active_catalog WHERE building_id='shuangli'
                  AND snapshot_id='shuangli-8f-v3'
                  AND NOT EXISTS (SELECT 1 FROM catalog_revision WHERE building_id='shuangli' AND revision>3)
                  AND NOT EXISTS (SELECT 1 FROM map_draft WHERE building_id='shuangli')
                  AND NOT EXISTS (SELECT 1 FROM passage_event p WHERE p.building_id='shuangli'
                    AND p.closed=TRUE AND p.target_key LIKE 'edge:2:%'
                    AND p.revision=(SELECT MAX(q.revision) FROM passage_event q
                      WHERE q.building_id=p.building_id AND q.target_key=p.target_key))
                """); var rows = check.executeQuery()) {
            if (!rows.next()) return;
        }
        ScriptUtils.executeSqlScript(db, new EncodedResource(
                new ClassPathResource("db/survey/shuangli-8f-v4.sql"), StandardCharsets.UTF_8));
    }
}
