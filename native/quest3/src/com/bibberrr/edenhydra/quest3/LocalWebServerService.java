package com.bibberrr.edenhydra.quest3;

import android.app.Service;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.os.IBinder;
import android.util.Log;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Lightweight multi-threaded HTTP/1.1 loopback server bound strictly to
 * 127.0.0.1:41877 (with ephemeral port 0 fallback), streaming the bundled
 * web app directly from APK assets/www/ via AssetManager.
 *
 * Also exposes loopback-only diagnostic/scene-push endpoints:
 * - GET /api/logs (last 64 server log lines)
 * - GET / POST /api/scene-push (in-memory #build=v1: or JSON payload, max 256 KB)
 *
 * Returns START_STICKY so the offline server stays alive while Meta Quest
 * Browser runs full 6DoF WebXR immersive-vr / immersive-ar sessions.
 */
public class LocalWebServerService extends Service {
    private static final String TAG = "EdenQuest3Server";
    public static final int DEFAULT_PORT = 41877;
    private static final String ASSET_ROOT = "www";
    private static final int WORKER_THREADS = 16;
    private static final int IO_BUFFER_SIZE = 16384;
    private static final int SOCKET_TIMEOUT_MS = 15000;
    private static final int MAX_LOG_LINES = 64;
    private static final int MAX_SCENE_PUSH_BYTES = 262144; // 256 KB
    private static final int MAX_HEADER_BYTES = 16384;

    private static volatile int activePort = -1;
    private static final AtomicBoolean running = new AtomicBoolean(false);

    private static final Object LOG_LOCK = new Object();
    private static final ArrayDeque<String> LOG_RING = new ArrayDeque<>(MAX_LOG_LINES);

    private static final Object SCENE_LOCK = new Object();
    private static String scenePushPayload = null;
    private static int scenePushBytes = 0;
    private static long scenePushSeq = 0L;

    private ServerSocket serverSocket;
    private Thread acceptThread;
    private ExecutorService workerPool;
    private AssetManager assetManager;
    private final AtomicBoolean shuttingDown = new AtomicBoolean(false);

    static void recordLog(String message) {
        if (message == null || message.isEmpty()) {
            return;
        }
        String entry = System.currentTimeMillis() + " " + message;
        synchronized (LOG_LOCK) {
            if (LOG_RING.size() >= MAX_LOG_LINES) {
                LOG_RING.removeFirst();
            }
            LOG_RING.addLast(entry);
        }
    }

    public static int getActivePort() {
        return activePort;
    }

    public static boolean isRunning() {
        return running.get() && activePort > 0;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        assetManager = getApplicationContext().getAssets();
        ensureServerStarted();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureServerStarted();
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        stopServer();
        super.onDestroy();
    }

    private synchronized void ensureServerStarted() {
        if (acceptThread != null && acceptThread.isAlive() && running.get()) {
            return;
        }
        shuttingDown.set(false);
        final AtomicInteger threadIdx = new AtomicInteger(1);
        workerPool = Executors.newFixedThreadPool(WORKER_THREADS, new ThreadFactory() {
            @Override
            public Thread newThread(Runnable r) {
                Thread t = new Thread(r, "eden-http-" + threadIdx.getAndIncrement());
                t.setDaemon(true);
                return t;
            }
        });

        acceptThread = new Thread(this::runAcceptLoop, "eden-http-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    private void runAcceptLoop() {
        ServerSocket socket = null;
        try {
            InetAddress loopback = InetAddress.getByName("127.0.0.1");
            try {
                socket = new ServerSocket();
                socket.setReuseAddress(true);
                socket.bind(new java.net.InetSocketAddress(loopback, DEFAULT_PORT), 64);
            } catch (IOException busy) {
                Log.w(TAG, "Port " + DEFAULT_PORT + " busy, falling back to ephemeral port", busy);
                recordLog("port " + DEFAULT_PORT + " busy; falling back to ephemeral port");
                socket = new ServerSocket();
                socket.setReuseAddress(true);
                socket.bind(new java.net.InetSocketAddress(loopback, 0), 64);
            }

            synchronized (this) {
                if (shuttingDown.get()) {
                    closeQuietly(socket);
                    return;
                }
                serverSocket = socket;
                activePort = socket.getLocalPort();
                running.set(true);
            }
            String startMsg = "Offline Quest 3 WebXR server listening on http://127.0.0.1:" + activePort + "/";
            Log.i(TAG, startMsg);
            recordLog(startMsg);

            while (!shuttingDown.get()) {
                try {
                    final Socket client = socket.accept();
                    ExecutorService pool = workerPool;
                    if (pool != null && !pool.isShutdown()) {
                        pool.execute(() -> handleClient(client));
                    } else {
                        closeQuietly(client);
                    }
                } catch (SocketException se) {
                    if (!shuttingDown.get()) {
                        Log.w(TAG, "Accept socket exception", se);
                        recordLog("accept socket exception: " + se.getMessage());
                    }
                    break;
                }
            }
        } catch (IOException e) {
            Log.e(TAG, "Failed to start local HTTP server", e);
            recordLog("failed to start server: " + e.getMessage());
        } finally {
            synchronized (this) {
                if (serverSocket == socket) {
                    serverSocket = null;
                }
                running.set(false);
                activePort = -1;
            }
            closeQuietly(socket);
        }
    }

    private synchronized void stopServer() {
        shuttingDown.set(true);
        running.set(false);
        activePort = -1;
        closeQuietly(serverSocket);
        serverSocket = null;
        if (workerPool != null) {
            workerPool.shutdownNow();
            workerPool = null;
        }
        if (acceptThread != null) {
            acceptThread.interrupt();
            acceptThread = null;
        }
        Log.i(TAG, "Offline Quest 3 WebXR server stopped");
        recordLog("Offline Quest 3 WebXR server stopped");
    }

    private void handleClient(Socket client) {
        try {
            client.setSoTimeout(SOCKET_TIMEOUT_MS);
            client.setTcpNoDelay(true);

            InputStream rawIn = client.getInputStream();
            OutputStream rawOut = new BufferedOutputStream(client.getOutputStream(), IO_BUFFER_SIZE);

            String requestLine = readAsciiLine(rawIn, MAX_HEADER_BYTES);
            if (requestLine == null || requestLine.isEmpty()) {
                return;
            }

            // Read request headers cleanly without BufferedReader read-ahead losing POST body bytes
            String headerLine;
            int headerCount = 0;
            int contentLength = -1;
            while ((headerLine = readAsciiLine(rawIn, MAX_HEADER_BYTES)) != null && !headerLine.isEmpty()) {
                headerCount++;
                if (headerCount > 256) {
                    sendTextResponse(rawOut, 431, "Request Header Fields Too Large",
                            "Too many headers\n", false);
                    return;
                }
                int colon = headerLine.indexOf(':');
                if (colon > 0) {
                    String hName = headerLine.substring(0, colon).trim().toLowerCase(Locale.ROOT);
                    if ("content-length".equals(hName)) {
                        String hVal = headerLine.substring(colon + 1).trim();
                        try {
                            long parsed = Long.parseLong(hVal);
                            if (parsed < 0) {
                                sendJsonResponse(rawOut, 400, "Bad Request",
                                        "{\"ok\":false,\"error\":\"invalid content-length\"}", false);
                                return;
                            }
                            if (parsed > MAX_SCENE_PUSH_BYTES) {
                                sendJsonResponse(rawOut, 413, "Payload Too Large",
                                        "{\"ok\":false,\"error\":\"payload exceeds 256KB\"}", false);
                                recordLog("scene-push rejected: content-length " + parsed + " > " + MAX_SCENE_PUSH_BYTES);
                                return;
                            }
                            contentLength = (int) parsed;
                        } catch (NumberFormatException nfe) {
                            sendJsonResponse(rawOut, 400, "Bad Request",
                                    "{\"ok\":false,\"error\":\"invalid content-length\"}", false);
                            return;
                        }
                    }
                }
            }

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                sendTextResponse(rawOut, 400, "Bad Request", "Malformed request line\n", false);
                return;
            }

            String method = parts[0].toUpperCase(Locale.ROOT);
            String rawTarget = parts[1];
            String routePath = stripQueryAndFragment(rawTarget);

            if ("OPTIONS".equals(method)) {
                sendOptionsResponse(rawOut);
                return;
            }

            boolean isHead = "HEAD".equals(method);

            // Loopback diagnostic API: GET /api/logs
            if ("/api/logs".equals(routePath)) {
                if (!"GET".equals(method) && !isHead) {
                    sendTextResponse(rawOut, 405, "Method Not Allowed", "Only GET/HEAD supported\n", isHead);
                    return;
                }
                sendJsonResponse(rawOut, 200, "OK", buildLogsJson(), isHead);
                return;
            }

            // Loopback scene-push API: GET / POST /api/scene-push
            if ("/api/scene-push".equals(routePath)) {
                if ("GET".equals(method) || isHead) {
                    sendJsonResponse(rawOut, 200, "OK", buildScenePushJson(), isHead);
                    return;
                }
                if ("POST".equals(method)) {
                    handleScenePushPost(rawIn, rawOut, contentLength);
                    return;
                }
                sendTextResponse(rawOut, 405, "Method Not Allowed", "Only GET/POST/HEAD supported\n", false);
                return;
            }

            if (!"GET".equals(method) && !isHead) {
                sendTextResponse(rawOut, 405, "Method Not Allowed", "Only GET/HEAD supported\n", isHead);
                return;
            }

            String cleanRelPath = normalizeRequestPath(rawTarget);
            if (cleanRelPath == null) {
                sendTextResponse(rawOut, 404, "Not Found", "Not Found\n", isHead);
                return;
            }

            String assetPath = ASSET_ROOT + "/" + cleanRelPath;
            serveAsset(rawOut, assetPath, cleanRelPath, isHead);
        } catch (IOException ignored) {
            // Client closed connection early or timed out
        } finally {
            closeQuietly(client);
        }
    }

    private void handleScenePushPost(InputStream rawIn, OutputStream rawOut, int contentLength)
            throws IOException {
        if (contentLength <= 0) {
            sendJsonResponse(rawOut, 400, "Bad Request",
                    "{\"ok\":false,\"error\":\"empty payload\"}", false);
            return;
        }
        if (contentLength > MAX_SCENE_PUSH_BYTES) {
            sendJsonResponse(rawOut, 413, "Payload Too Large",
                    "{\"ok\":false,\"error\":\"payload exceeds 256KB\"}", false);
            recordLog("scene-push rejected: oversized (" + contentLength + " bytes)");
            return;
        }
        byte[] body = new byte[contentLength];
        int offset = 0;
        while (offset < contentLength) {
            int n = rawIn.read(body, offset, contentLength - offset);
            if (n == -1) break;
            offset += n;
        }
        if (offset == 0) {
            sendJsonResponse(rawOut, 400, "Bad Request",
                    "{\"ok\":false,\"error\":\"empty payload\"}", false);
            return;
        }
        String payload = new String(body, 0, offset, StandardCharsets.UTF_8);
        if (payload.trim().isEmpty()) {
            sendJsonResponse(rawOut, 400, "Bad Request",
                    "{\"ok\":false,\"error\":\"empty payload\"}", false);
            return;
        }
        long seq;
        synchronized (SCENE_LOCK) {
            scenePushPayload = payload;
            scenePushBytes = offset;
            scenePushSeq++;
            seq = scenePushSeq;
        }
        recordLog("scene-push stored (" + offset + " bytes, seq=" + seq + ")");
        sendJsonResponse(rawOut, 200, "OK",
                "{\"ok\":true,\"bytes\":" + offset + ",\"seq\":" + seq + "}", false);
    }

    private static String buildLogsJson() {
        StringBuilder sb = new StringBuilder(512);
        synchronized (LOG_LOCK) {
            sb.append("{\"ok\":true,\"count\":").append(LOG_RING.size()).append(",\"logs\":[");
            boolean first = true;
            for (String line : LOG_RING) {
                if (!first) sb.append(',');
                first = false;
                sb.append('"').append(jsonEscape(line)).append('"');
            }
            sb.append("]}");
        }
        return sb.toString();
    }

    private static String buildScenePushJson() {
        synchronized (SCENE_LOCK) {
            if (scenePushPayload == null) {
                return "{\"ok\":true,\"hasPayload\":false,\"bytes\":0,\"seq\":0,\"payload\":null}";
            }
            return "{\"ok\":true,\"hasPayload\":true,\"bytes\":" + scenePushBytes
                    + ",\"seq\":" + scenePushSeq
                    + ",\"payload\":\"" + jsonEscape(scenePushPayload) + "\"}";
        }
    }

    private static String stripQueryAndFragment(String rawTarget) {
        if (rawTarget == null) return "";
        String p = rawTarget;
        int hashIdx = p.indexOf('#');
        if (hashIdx >= 0) p = p.substring(0, hashIdx);
        int queryIdx = p.indexOf('?');
        if (queryIdx >= 0) p = p.substring(0, queryIdx);
        return p;
    }

    private static String readAsciiLine(InputStream in, int maxLen) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(128);
        while (true) {
            int b = in.read();
            if (b == -1) {
                return baos.size() == 0 ? null : new String(baos.toByteArray(), StandardCharsets.US_ASCII);
            }
            if (b == '\n') {
                byte[] arr = baos.toByteArray();
                int len = arr.length;
                if (len > 0 && arr[len - 1] == '\r') len--;
                return new String(arr, 0, len, StandardCharsets.US_ASCII);
            }
            if (baos.size() < maxLen) {
                baos.write(b);
            } else {
                throw new IOException("Header line too long");
            }
        }
    }

    private static String jsonEscape(String s) {
        StringBuilder out = new StringBuilder(s.length() + 16);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': out.append("\\\""); break;
                case '\\': out.append("\\\\"); break;
                case '\b': out.append("\\b"); break;
                case '\f': out.append("\\f"); break;
                case '\n': out.append("\\n"); break;
                case '\r': out.append("\\r"); break;
                case '\t': out.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        out.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
            }
        }
        return out.toString();
    }

    /**
     * Normalizes an HTTP request target into a safe relative path under assets/www/.
     * Returns null for any invalid or path-traversal attempt.
     */
    static String normalizeRequestPath(String rawTarget) {
        if (rawTarget == null || rawTarget.isEmpty()) {
            return "index.html";
        }

        // Strip fragment and query string first
        String path = rawTarget;
        int hashIdx = path.indexOf('#');
        if (hashIdx >= 0) {
            path = path.substring(0, hashIdx);
        }
        int queryIdx = path.indexOf('?');
        if (queryIdx >= 0) {
            path = path.substring(0, queryIdx);
        }

        // Reject raw null byte or backslash encodings immediately
        if (path.indexOf('\0') >= 0 || path.indexOf('\\') >= 0) {
            return null;
        }
        String lowerRaw = path.toLowerCase(Locale.ROOT);
        if (lowerRaw.contains("%00") || lowerRaw.contains("%5c")) {
            return null;
        }

        // Strict percent-decoding (preserves '+' unlike URLDecoder)
        String decoded = percentDecodeUtf8(path);
        if (decoded == null) {
            return null;
        }
        if (decoded.indexOf('\0') >= 0 || decoded.indexOf('\\') >= 0) {
            return null;
        }

        // Strip leading slashes
        while (decoded.startsWith("/")) {
            decoded = decoded.substring(1);
        }

        // Reject traversal segments and control chars
        for (int i = 0; i < decoded.length(); i++) {
            char c = decoded.charAt(i);
            if (c < 0x20 || c == 0x7F) {
                return null;
            }
        }

        if (decoded.isEmpty()) {
            return "index.html";
        }

        // Normalize duplicate slashes and reject any "." or ".." path traversal segment
        String[] segments = decoded.split("/", -1);
        StringBuilder normalized = new StringBuilder(decoded.length() + 16);
        boolean endsWithSlash = decoded.endsWith("/");
        for (String seg : segments) {
            if (seg.isEmpty()) {
                continue;
            }
            if (".".equals(seg) || "..".equals(seg)) {
                return null;
            }
            if (normalized.length() > 0) {
                normalized.append('/');
            }
            normalized.append(seg);
        }

        String result = normalized.toString();
        if (result.isEmpty()) {
            return "index.html";
        }
        if ("portals".equals(result)) {
            return "portals/embed.html";
        }
        if (endsWithSlash) {
            return result + "/index.html";
        }
        return result;
    }

    private static String percentDecodeUtf8(String input) {
        if (input.indexOf('%') < 0) {
            return input;
        }
        ByteArrayOutputStream bytes = new ByteArrayOutputStream(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            if (c == '%') {
                if (i + 2 >= input.length()) {
                    return null;
                }
                int hi = Character.digit(input.charAt(i + 1), 16);
                int lo = Character.digit(input.charAt(i + 2), 16);
                if (hi < 0 || lo < 0) {
                    return null;
                }
                bytes.write((hi << 4) | lo);
                i += 2;
            } else {
                byte[] utf8 = String.valueOf(c).getBytes(StandardCharsets.UTF_8);
                bytes.write(utf8, 0, utf8.length);
            }
        }
        return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
    }

    private void serveAsset(OutputStream out, String assetPath, String relPath, boolean isHead)
            throws IOException {
        String contentType = getMimeType(relPath);
        String cacheControl = getCacheControl(relPath);

        // Fast path: uncompressed (STORED) asset in APK allows direct length + streaming
        AssetFileDescriptor afd = null;
        try {
            afd = assetManager.openFd(assetPath);
            long length = afd.getLength();
            writeHeaders(out, 200, "OK", contentType, length, cacheControl);
            if (!isHead) {
                try (InputStream in = afd.createInputStream()) {
                    afd = null; // createInputStream takes ownership
                    copyStream(in, out);
                }
            } else {
                afd.close();
                afd = null;
            }
            out.flush();
            return;
        } catch (IOException notStoredOrMissing) {
            if (afd != null) {
                closeQuietly(afd);
            }
        }

        // Compressed (DEFLATED) asset fallback: buffer to determine exact Content-Length
        byte[] data;
        try (InputStream in = assetManager.open(assetPath, AssetManager.ACCESS_STREAMING)) {
            data = readAllBytes(in);
        } catch (IOException notFound) {
            sendTextResponse(out, 404, "Not Found", "Not Found: " + relPath + "\n", isHead);
            return;
        }

        writeHeaders(out, 200, "OK", contentType, data.length, cacheControl);
        if (!isHead) {
            out.write(data);
        }
        out.flush();
    }

    private void sendOptionsResponse(OutputStream out) throws IOException {
        String headers = "HTTP/1.1 204 No Content\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: *\r\n"
                + "Content-Length: 0\r\n"
                + "Connection: close\r\n"
                + "\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
        out.flush();
    }

    private void sendJsonResponse(OutputStream out, int code, String reason, String jsonBody, boolean isHead)
            throws IOException {
        byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
        writeHeaders(out, code, reason, "application/json; charset=utf-8", bytes.length, "no-store");
        if (!isHead) {
            out.write(bytes);
        }
        out.flush();
    }

    private void sendTextResponse(OutputStream out, int code, String reason, String body, boolean isHead)
            throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        writeHeaders(out, code, reason, "text/plain; charset=utf-8", bytes.length, "no-store");
        if (!isHead) {
            out.write(bytes);
        }
        out.flush();
    }

    private void writeHeaders(OutputStream out, int code, String reason, String contentType,
                              long contentLength, String cacheControl) throws IOException {
        String headers = "HTTP/1.1 " + code + " " + reason + "\r\n"
                + "Content-Type: " + contentType + "\r\n"
                + "Content-Length: " + contentLength + "\r\n"
                + "Access-Control-Allow-Origin: *\r\n"
                + "Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: *\r\n"
                + "Cache-Control: " + cacheControl + "\r\n"
                + "X-Content-Type-Options: nosniff\r\n"
                + "Connection: close\r\n"
                + "\r\n";
        out.write(headers.getBytes(StandardCharsets.US_ASCII));
    }

    private static String getMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }

    private static String getCacheControl(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm") || lower.endsWith(".webmanifest")) {
            return "no-cache";
        }
        return "public, max-age=3600";
    }

    private static byte[] readAllBytes(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(IO_BUFFER_SIZE);
        copyStream(in, baos);
        return baos.toByteArray();
    }

    private static void copyStream(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[IO_BUFFER_SIZE];
        int read;
        while ((read = in.read(buf)) != -1) {
            out.write(buf, 0, read);
        }
    }

    private static void closeQuietly(java.io.Closeable c) {
        if (c == null) return;
        try {
            c.close();
        } catch (IOException ignored) {
        }
    }
}
