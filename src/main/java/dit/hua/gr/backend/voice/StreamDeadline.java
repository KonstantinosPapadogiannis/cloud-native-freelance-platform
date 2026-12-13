package dit.hua.gr.backend.voice;

import java.io.Closeable;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Closes a response body once its time runs out, so a read blocked on a stalled upstream ends instead of holding a
 * thread. The limit can be replaced once, after the first byte, with the limit for the rest of the stream.
 */
final class StreamDeadline implements AutoCloseable {

    private Closeable body;
    private boolean expired;
    private boolean finished;
    private int generation;
    private CompletableFuture<Void> timer;

    StreamDeadline(Duration limit) {
        timer = schedule(limit);
    }

    /** The body to close when the time runs out; closed at once if it already has. */
    synchronized void attach(Closeable body) {
        this.body = body;
        if (expired) {
            closeQuietly(body);
        }
    }

    synchronized boolean expired() {
        return expired;
    }

    /** Starts a new limit from now, unless the current one already ran out. */
    synchronized boolean extend(Duration limit) {
        if (expired || finished) {
            return false;
        }
        timer.cancel(false);
        timer = schedule(limit);
        return true;
    }

    /** The stream ended or was given up: no limit applies any more. */
    @Override
    public synchronized void close() {
        finished = true;
        timer.cancel(false);
    }

    private CompletableFuture<Void> schedule(Duration limit) {
        int current = ++generation;
        return CompletableFuture.runAsync(
                () -> expire(current), CompletableFuture.delayedExecutor(limit.toNanos(), TimeUnit.NANOSECONDS));
    }

    private synchronized void expire(int ofGeneration) {
        if (finished || expired || ofGeneration != generation) {
            return;
        }
        expired = true;
        if (body != null) {
            closeQuietly(body);
        }
    }

    static void closeQuietly(Closeable closeable) {
        try {
            closeable.close();
        } catch (IOException | RuntimeException e) {
            // Nothing left to do with a body that will not close.
        }
    }
}
