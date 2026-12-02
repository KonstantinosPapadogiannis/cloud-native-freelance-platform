package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Chat instances talking through PostgreSQL: events go out with NOTIFY and arrive on one dedicated LISTEN
 * connection per instance (outside the pool, because it is held for the life of the process). Presence is a table.
 */
public class PostgresChatCluster implements ChatCluster {
    private static final Logger log = LoggerFactory.getLogger(PostgresChatCluster.class);
    private static final String CHANNEL = "chat_events";
    private static final int POLL_MS = 2_000;
    private static final int VALIDATION_TIMEOUT_SECONDS = 5;
    private static final long RECONNECT_DELAY_MS = 1_000;

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper mapper;
    private final String url;
    private final String username;
    private final String password;
    private final double staleSeconds;
    private final String instanceId = UUID.randomUUID().toString();

    private volatile Listener listener;
    private volatile boolean running;
    private Connection connection;
    private Thread thread;

    public PostgresChatCluster(
            DataSource dataSource,
            ObjectMapper mapper,
            String url,
            String username,
            String password,
            Duration staleAfter) {
        this.jdbc = new JdbcTemplate(dataSource);
        this.transaction = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        this.mapper = mapper;
        this.url = url;
        this.username = username;
        this.password = password;
        this.staleSeconds = staleAfter.toMillis() / 1000.0;
    }

    /** Returns only once this instance is listening, so no event sent afterwards is missed. */
    public void start() {
        try {
            connection = listen();
        } catch (SQLException e) {
            throw new IllegalStateException("Cannot listen for chat events", e);
        }
        running = true;
        thread = new Thread(this::receive, "chat-cluster-listener");
        thread.setDaemon(true);
        thread.start();
    }

    public void stop() {
        running = false;
        if (thread != null) {
            thread.interrupt();
            try {
                thread.join(POLL_MS * 2L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
        closeQuietly();
    }

    private Connection listen() throws SQLException {
        Connection c = DriverManager.getConnection(url, username, password);
        try (Statement s = c.createStatement()) {
            s.execute("LISTEN " + CHANNEL);
        } catch (SQLException e) {
            c.close();
            throw e;
        }
        return c;
    }

    private void receive() {
        while (running) {
            try {
                if (connection == null) {
                    connection = listen();
                    // Whatever was sent while nobody listened is gone.
                    listener.onGap();
                }
                PGNotification[] notifications =
                        connection.unwrap(PGConnection.class).getNotifications(POLL_MS);
                if (notifications == null || notifications.length == 0) {
                    // A silent connection and a dead one look the same without asking.
                    if (!connection.isValid(VALIDATION_TIMEOUT_SECONDS)) {
                        throw new SQLException("LISTEN connection is no longer valid");
                    }
                    continue;
                }
                for (PGNotification notification : notifications) {
                    deliver(notification.getParameter());
                }
            } catch (Exception e) {
                if (!running) {
                    return;
                }
                log.warn("Chat event listener failed, reconnecting: {}", e.getMessage());
                closeQuietly();
                try {
                    Thread.sleep(RECONNECT_DELAY_MS);
                } catch (InterruptedException interrupted) {
                    return;
                }
            }
        }
    }

    private void deliver(String payload) {
        try {
            listener.onEvent(mapper.readValue(payload, Envelope.class));
        } catch (Exception e) {
            log.warn("Could not deliver a chat event", e);
        }
    }

    private void closeQuietly() {
        if (connection != null) {
            try {
                connection.close();
            } catch (SQLException ignored) {
                // Already broken.
            }
            connection = null;
        }
    }

    @Override
    public void subscribe(Listener listener) {
        this.listener = listener;
    }

    @Override
    public void send(Envelope envelope) {
        try {
            String payload = mapper.writeValueAsString(envelope);
            jdbc.query("SELECT pg_notify(?, ?)", rs -> {}, CHANNEL, payload);
        } catch (JsonProcessingException | RuntimeException e) {
            // Live delivery is best effort: the message is stored and the REST endpoints return it.
            log.warn("Could not publish a chat event", e);
        }
    }

    @Override
    public boolean join(String user) {
        return locked(user, () -> {
            upsert(user);
            return !hasFreshRow(user, instanceId);
        });
    }

    @Override
    public boolean leave(String user) {
        return locked(user, () -> {
            jdbc.update("DELETE FROM chat_presence WHERE instance_id = ? AND username = ?", instanceId, user);
            return !hasFreshRow(user, instanceId);
        });
    }

    @Override
    public Set<String> onlineAmong(Collection<String> usernames) {
        if (usernames.isEmpty()) {
            return Set.of();
        }
        String placeholders = String.join(",", usernames.stream().map(u -> "?").toList());
        Object[] args = new Object[usernames.size() + 1];
        int i = 0;
        for (String u : usernames) {
            args[i++] = u;
        }
        args[i] = staleSeconds;
        return new HashSet<>(jdbc.queryForList(
                "SELECT DISTINCT username FROM chat_presence WHERE username IN (" + placeholders
                        + ") AND seen_at > now() - make_interval(secs => ?)",
                String.class,
                args));
    }

    @Override
    public Set<String> heartbeat(Set<String> localUsers) {
        localUsers.forEach(this::upsert);
        // DELETE ... RETURNING hands each expired row to exactly one instance.
        List<String> expired = jdbc.queryForList(
                "DELETE FROM chat_presence WHERE seen_at <= now() - make_interval(secs => ?) RETURNING username",
                String.class,
                staleSeconds);
        Set<String> offline = new HashSet<>(expired);
        offline.removeAll(onlineAmong(offline));
        return offline;
    }

    private void upsert(String user) {
        jdbc.update(
                "INSERT INTO chat_presence (instance_id, username, seen_at) VALUES (?, ?, now()) "
                        + "ON CONFLICT (instance_id, username) DO UPDATE SET seen_at = now()",
                instanceId,
                user);
    }

    private boolean hasFreshRow(String user, String exceptInstance) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM chat_presence WHERE username = ? AND instance_id <> ? "
                        + "AND seen_at > now() - make_interval(secs => ?))",
                Boolean.class,
                user,
                exceptInstance,
                staleSeconds));
    }

    /** Serialises presence changes of one user across instances, so exactly one sees the online/offline edge. */
    private boolean locked(String user, Supplier<Boolean> change) {
        return Boolean.TRUE.equals(transaction.execute(status -> {
            jdbc.query("SELECT pg_advisory_xact_lock(hashtext(?))", rs -> {}, "chat:" + user);
            return change.get();
        }));
    }
}
