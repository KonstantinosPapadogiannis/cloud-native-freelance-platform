package dit.hua.gr.backend.voice;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * A local stand-in for ElevenLabs, so no test ever reaches the real service. It records every request and answers
 * the balance, token and speech paths with whatever the test sets; anything else is a 404.
 */
final class ElevenLabsStub {

    static final String TOKEN = "stt-single-use-test-token";
    static final String REQUEST_ID = "req-stub-1";
    static final long DEFAULT_BALANCE = 40_000;

    record Call(String method, String path, String query, Headers headers, byte[] body) {
        String bodyText() {
            return new String(body, UTF_8);
        }
    }

    @FunctionalInterface
    interface Responder {
        void respond(HttpExchange exchange) throws IOException, InterruptedException;
    }

    private final HttpServer server;
    private final List<Call> calls = new CopyOnWriteArrayList<>();
    private volatile CountDownLatch release = new CountDownLatch(1);

    volatile Responder balance;
    volatile Responder token;
    volatile Responder speech;

    private ElevenLabsStub(HttpServer server) {
        this.server = server;
        reset();
    }

    static ElevenLabsStub start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.setExecutor(Executors.newCachedThreadPool(task -> {
                Thread thread = new Thread(task, "elevenlabs-stub");
                thread.setDaemon(true);
                return thread;
            }));
            ElevenLabsStub stub = new ElevenLabsStub(server);
            server.createContext("/", stub::handle);
            server.start();
            return stub;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    /** Forgets the calls and goes back to a healthy account with 40,000 credits left. */
    void reset() {
        calls.clear();
        release = new CountDownLatch(1);
        balance = exchange -> json(exchange, 200, balanceJson(DEFAULT_BALANCE));
        token = exchange -> json(exchange, 200, "{\"token\":\"" + TOKEN + "\"}");
        speech = exchange -> audio(exchange, REQUEST_ID, pcm(4_800));
    }

    /** Lets responders that wait for the test to end finish. */
    void release() {
        release.countDown();
    }

    void awaitRelease() throws InterruptedException {
        release.await(15, TimeUnit.SECONDS);
    }

    List<Call> calls() {
        return List.copyOf(calls);
    }

    List<Call> calls(String pathPrefix) {
        return calls.stream().filter(c -> c.path().startsWith(pathPrefix)).toList();
    }

    private void handle(HttpExchange exchange) {
        try {
            byte[] body = exchange.getRequestBody().readAllBytes();
            String path = exchange.getRequestURI().getPath();
            calls.add(new Call(
                    exchange.getRequestMethod(),
                    path,
                    exchange.getRequestURI().getRawQuery(),
                    exchange.getRequestHeaders(),
                    body));
            Responder responder;
            if (path.equals("/v1/user/subscription")) {
                responder = balance;
            } else if (path.equals("/v1/single-use-token/realtime_scribe")) {
                responder = token;
            } else if (path.startsWith("/v1/text-to-speech/")) {
                responder = speech;
            } else {
                responder = exchange1 -> json(exchange1, 404, "{\"detail\":{\"status\":\"not_found\"}}");
            }
            responder.respond(exchange);
        } catch (IOException | InterruptedException e) {
            // A responder that cuts the stream ends here on purpose.
        } finally {
            try {
                exchange.close();
            } catch (RuntimeException e) {
                // Closing a cut fixed-length body fails; the connection is dropped, which is the point.
            }
        }
    }

    static String balanceJson(long left) {
        return "{\"character_count\":" + (100_000 - left) + ",\"character_limit\":100000}";
    }

    static void json(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    /** Streams the audio in two chunks, as ElevenLabs does with a chunked body. */
    static void audio(HttpExchange exchange, String requestId, byte[] pcm) throws IOException {
        exchange.getResponseHeaders().add("Content-Type", "application/octet-stream");
        exchange.getResponseHeaders().add("request-id", requestId);
        exchange.sendResponseHeaders(200, 0);
        try (OutputStream out = exchange.getResponseBody()) {
            int half = pcm.length / 2;
            out.write(pcm, 0, half);
            out.flush();
            out.write(pcm, half, pcm.length - half);
        }
    }

    /** Sends the first part of a longer audio body and drops the connection. */
    static void cutAudio(HttpExchange exchange, byte[] firstPart, int announcedLength) throws IOException {
        exchange.getResponseHeaders().add("Content-Type", "application/octet-stream");
        exchange.getResponseHeaders().add("request-id", REQUEST_ID);
        exchange.sendResponseHeaders(200, announcedLength);
        OutputStream out = exchange.getResponseBody();
        out.write(firstPart);
        out.flush();
        out.close();
    }

    /** Recognisable non-silent PCM, so a test can tell it from the dry-run silence. */
    static byte[] pcm(int length) {
        byte[] pcm = new byte[length];
        for (int i = 0; i < length; i++) {
            pcm[i] = (byte) (i % 251 + 1);
        }
        return pcm;
    }
}
