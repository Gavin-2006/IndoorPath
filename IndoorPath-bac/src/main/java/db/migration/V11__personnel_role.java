package db.migration;

import java.sql.SQLException;
import java.util.ArrayList;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

/** V5's anonymous role check has a different generated name on H2 and MySQL. */
public class V11__personnel_role extends BaseJavaMigration {
    @Override
    public void migrate(Context context) throws SQLException {
        var connection = context.getConnection();
        boolean mysql = connection.getMetaData().getDatabaseProductName().equals("MySQL");
        String schema = mysql ? "DATABASE()" : "CURRENT_SCHEMA";
        var old = new ArrayList<String>();
        try (var query = connection.createStatement();
             var rows = query.executeQuery("""
                     SELECT constraint_name FROM information_schema.table_constraints
                     WHERE table_name='admin_account' AND constraint_type='CHECK' AND table_schema=
                     """ + schema)) {
            while (rows.next()) {
                String name = rows.getString(1);
                if (!name.matches("[A-Za-z0-9_]+")) throw new SQLException("Unexpected check name");
                old.add(name);
            }
        }
        if (old.size() != 2 || !old.contains("ck_admin_account_role"))
            throw new SQLException("Expected V5 and V8 admin role checks");
        String add = """
                ALTER TABLE admin_account ADD CONSTRAINT ck_admin_role_personnel
                CHECK (role_name IN ('ADMIN','EDITOR','VIEWER','HR'))
                """;
        try (var statement = connection.createStatement()) {
            // MySQL commits each DDL statement. Replace both checks atomically.
            if (mysql) {
                statement.executeUpdate(add + ", DROP CHECK " + String.join(", DROP CHECK ", old));
                return;
            }
            statement.executeUpdate(add);
            for (String name : old)
                statement.executeUpdate("ALTER TABLE admin_account DROP CONSTRAINT "
                        + statement.enquoteIdentifier(name, true));
        }
    }
}
