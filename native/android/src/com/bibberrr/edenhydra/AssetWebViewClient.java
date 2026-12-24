package com.bibberrr.edenhydra;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Intercepts requests for https://eden-hydra.local/... and serves bundled files
 * directly from APK assets/www/... with strict path-traversal rejection and exact
 * MIME types for ES modules, WebAssembly, shaders, audio, and Portal assets.
 */
public final class AssetWebViewClient extends WebViewClient {
    public static final String APP_HOST = "eden-hydra.local";
    public static final String APP_ORIGIN = "https://" + APP_HOST;
    public static final String START_URL = APP_ORIGIN + "/index.html";
    private static final String ASSET_ROOT = "www/";

    private final Context appContext;
    private final AssetManager assetManager;

    public AssetWebViewClient(Context context) {
        this.appContext = context.getApplicationContext();
        this.assetManager = this.appContext.getAssets();
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (uri == null) {
            return null;
        }

        String host = uri.getHost();
        if (host == null || !APP_HOST.equalsIgnoreCase(host)) {
            return null;
        }

        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme)) {
            return errorResponse(403, "Forbidden", "HTTPS required");
        }

        String method = request.getMethod();
        if ("OPTIONS".equalsIgnoreCase(method)) {
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    204,
                    "No Content",
                    buildHeaders("text/plain", true),
                    new ByteArrayInputStream(new byte[0])
            );
        }

        if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
            return errorResponse(405, "Method Not Allowed", "Method not allowed");
        }

        String assetRelPath = resolveSafeAssetPath(uri);
        if (assetRelPath == null) {
            return errorResponse(404, "Not Found", "Invalid path");
        }

        String fullAssetPath = ASSET_ROOT + assetRelPath;
        MimeSpec mime = mimeForPath(assetRelPath);
        boolean isNoCache = assetRelPath.endsWith(".html")
                || assetRelPath.endsWith(".webmanifest")
                || assetRelPath.equals("index.html");

        try {
            InputStream stream = assetManager.open(fullAssetPath, AssetManager.ACCESS_STREAMING);
            return new WebResourceResponse(
                    mime.mimeType,
                    mime.encoding,
                    200,
                    "OK",
                    buildHeaders(mime.mimeType, isNoCache),
                    stream
            );
        } catch (IOException ex) {
            return errorResponse(404, "Not Found", "Asset not found: " + assetRelPath);
        }
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (uri == null) {
            return false;
        }

        String scheme = uri.getScheme();
        String host = uri.getHost();

        if ("https".equalsIgnoreCase(scheme) && host != null && APP_HOST.equalsIgnoreCase(host)) {
            return false;
        }

        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            openExternalUrl(uri);
            return true;
        }

        // Block unexpected custom schemes (file:, content:, javascript:, etc.)
        return true;
    }

    private void openExternalUrl(Uri uri) {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addCategory(Intent.CATEGORY_BROWSABLE);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            appContext.startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // No external browser available on device.
        }
    }

    static String resolveSafeAssetPath(Uri uri) {
        String encodedPath = uri.getEncodedPath();
        if (encodedPath == null || encodedPath.isEmpty()) {
            return "index.html";
        }

        // Reject encoded traversal / backslash / null byte attempts before decoding.
        String lowerEncoded = encodedPath.toLowerCase(Locale.ROOT);
        if (lowerEncoded.contains("%5c")
                || lowerEncoded.contains("%00")
                || lowerEncoded.contains("%2e%2e")
                || lowerEncoded.contains("%2f%2f")
                || lowerEncoded.contains("\\")
                || lowerEncoded.contains("\0")) {
            return null;
        }

        String decoded;
        try {
            // Decode path segments without turning '+' into space.
            decoded = URLDecoder.decode(encodedPath.replace("+", "%2B"), StandardCharsets.UTF_8.name());
        } catch (Exception ex) {
            return null;
        }

        if (decoded.contains("\\") || decoded.contains("\0") || decoded.contains("..")) {
            return null;
        }

        if (decoded.equals("/")) {
            return "index.html";
        }

        if (!decoded.startsWith("/")) {
            return null;
        }

        // Strip exactly one leading '/'. Reject paths that still begin with '/'.
        String rel = decoded.substring(1);
        if (rel.startsWith("/")) {
            return null;
        }

        if (rel.isEmpty()) {
            return "index.html";
        }

        if (rel.equals("portals") || rel.equals("portals/")) {
            return "portals/embed.html";
        }

        if (rel.endsWith("/")) {
            rel = rel + "index.html";
        }

        String[] segments = rel.split("/", -1);
        for (String seg : segments) {
            if (seg.isEmpty() || ".".equals(seg) || "..".equals(seg)) {
                return null;
            }
        }

        return rel;
    }

    private static Map<String, String> buildHeaders(String mimeType, boolean noCache) {
        Map<String, String> headers = new HashMap<>(6);
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        headers.put("Access-Control-Allow-Headers", "*");
        headers.put("Cross-Origin-Resource-Policy", "same-origin");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Cache-Control", noCache ? "no-cache" : "public, max-age=86400");
        return headers;
    }

    private static WebResourceResponse errorResponse(int statusCode, String reason, String message) {
        byte[] body = message.getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse(
                "text/plain",
                "UTF-8",
                statusCode,
                reason,
                buildHeaders("text/plain", true),
                new ByteArrayInputStream(body)
        );
    }

    private static MimeSpec mimeForPath(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) {
            return new MimeSpec("text/html", "UTF-8");
        }
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) {
            return new MimeSpec("application/javascript", "UTF-8");
        }
        if (lower.endsWith(".css")) {
            return new MimeSpec("text/css", "UTF-8");
        }
        if (lower.endsWith(".wasm")) {
            return new MimeSpec("application/wasm", null);
        }
        if (lower.endsWith(".json")) {
            return new MimeSpec("application/json", "UTF-8");
        }
        if (lower.endsWith(".webmanifest")) {
            return new MimeSpec("application/manifest+json", "UTF-8");
        }
        if (lower.endsWith(".svg")) {
            return new MimeSpec("image/svg+xml", "UTF-8");
        }
        if (lower.endsWith(".png")) {
            return new MimeSpec("image/png", null);
        }
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return new MimeSpec("image/jpeg", null);
        }
        if (lower.endsWith(".webp")) {
            return new MimeSpec("image/webp", null);
        }
        if (lower.endsWith(".ico")) {
            return new MimeSpec("image/x-icon", null);
        }
        if (lower.endsWith(".txt")) {
            return new MimeSpec("text/plain", "UTF-8");
        }
        return new MimeSpec("application/octet-stream", null);
    }

    private static final class MimeSpec {
        final String mimeType;
        final String encoding;

        MimeSpec(String mimeType, String encoding) {
            this.mimeType = mimeType;
            this.encoding = encoding;
        }
    }
}
