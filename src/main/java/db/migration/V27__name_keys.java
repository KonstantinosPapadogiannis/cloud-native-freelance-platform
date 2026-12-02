package db.migration;

import dit.hua.gr.backend.util.NameKeys;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

/**
 * Comparison keys of usernames, client display names and freelancer profile names (see {@link NameKeys}). The keys
 * come from ICU, so they are computed here in Java rather than in SQL. Names that already clash keep their keys
 * and stay as they are: the indexes are not unique.
 */
public class V27__name_keys extends BaseJavaMigration {

    private static final String KEY = "VARCHAR(" + NameKeys.MAX_LENGTH + ")";

    @Override
    public void migrate(Context context) throws SQLException {
        Connection connection = context.getConnection();
        try (Statement ddl = connection.createStatement()) {
            ddl.execute("ALTER TABLE users ADD COLUMN username_key " + KEY + ", ADD COLUMN display_name_key " + KEY);
            ddl.execute("ALTER TABLE freelancer_profiles ADD COLUMN display_name_key " + KEY);
        }
        try (Statement read = connection.createStatement();
                ResultSet rows = read.executeQuery("SELECT id, username, display_name FROM users");
                PreparedStatement write = connection.prepareStatement(
                        "UPDATE users SET username_key = ?, display_name_key = ? WHERE id = ?")) {
            while (rows.next()) {
                String displayName = rows.getString("display_name");
                write.setString(1, NameKeys.of(rows.getString("username")));
                write.setString(2, displayName == null ? null : NameKeys.of(displayName));
                write.setInt(3, rows.getInt("id"));
                write.addBatch();
            }
            write.executeBatch();
        }
        try (Statement read = connection.createStatement();
                ResultSet rows = read.executeQuery("SELECT id, display_name FROM freelancer_profiles");
                PreparedStatement write = connection.prepareStatement(
                        "UPDATE freelancer_profiles SET display_name_key = ? WHERE id = ?")) {
            while (rows.next()) {
                write.setString(1, NameKeys.of(rows.getString("display_name")));
                write.setInt(2, rows.getInt("id"));
                write.addBatch();
            }
            write.executeBatch();
        }
        try (Statement ddl = connection.createStatement()) {
            ddl.execute("ALTER TABLE users ALTER COLUMN username_key SET NOT NULL");
            ddl.execute("ALTER TABLE freelancer_profiles ALTER COLUMN display_name_key SET NOT NULL");
            ddl.execute("CREATE INDEX users_username_key_idx ON users (username_key)");
            ddl.execute("CREATE INDEX users_display_name_key_idx ON users (display_name_key)");
            ddl.execute(
                    "CREATE INDEX freelancer_profiles_display_name_key_idx ON freelancer_profiles (display_name_key)");
        }
    }
}
