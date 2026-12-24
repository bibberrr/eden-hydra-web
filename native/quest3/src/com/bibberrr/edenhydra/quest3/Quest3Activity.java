package com.bibberrr.edenhydra.quest3;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

/**
 * Meta Quest 2 / Pro / 3 / 3S Spatial Panel Activity.
 *
 * Hosts the offline app in a hardware-accelerated 2D WebView backed by
 * LocalWebServerService (127.0.0.1:41877) and displays a floating obsidian-glass
 * WebXR Launch Bar so users can jump straight into full 6DoF WebXR immersive-vr
 * / immersive-ar inside Meta Quest Browser while offline assets stay served.
 */
public class Quest3Activity extends Activity {
    private static final String TAG = "EdenQuest3Activity";
    private static final String QUEST_BROWSER_PKG = "com.oculus.browser";
    private static final String ONLINE_WEBXR_URL = "https://bibberrr.github.io/eden-hydra-web/?quest3=1";
    private static final int SERVER_WAIT_TIMEOUT_MS = 3000;
    private static final int SERVER_POLL_INTERVAL_MS = 25;
    private static final long BACK_EXIT_WINDOW_MS = 2000;
    private static final int REQ_RECORD_AUDIO = 1001;

    private static final int COLOR_BG = 0xFF070B11;
    private static final int COLOR_PILL_BG = 0xCC070B11;
    private static final int COLOR_ACCENT = 0xFF38D9C0;
    private static final int COLOR_BTN_PRIMARY_BG = 0xFF143C3A;
    private static final int COLOR_BTN_SECONDARY_BG = 0xAA111926;
    private static final int COLOR_BTN_DISMISS_BG = 0x661C2432;
    private static final int COLOR_TEXT = 0xFFF2F7FA;
    private static final int COLOR_TEXT_MUTED = 0xFFBFD0DC;

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout launchBar;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private PermissionRequest pendingPermissionRequest;
    private long lastBackPressMs = 0L;
    private volatile int activePort = -1;
    private volatile boolean pageLoaded = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(COLOR_BG);

        // Start sticky offline HTTP loopback server before loading WebView
        try {
            startService(new Intent(this, LocalWebServerService.class));
        } catch (RuntimeException e) {
            Log.e(TAG, "Unable to start LocalWebServerService", e);
        }

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(COLOR_BG);

        webView = createWebView();
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        launchBar = buildWebXrLaunchBar();
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        barParams.topMargin = dp(12);
        barParams.leftMargin = dp(12);
        barParams.rightMargin = dp(12);
        rootLayout.addView(launchBar, barParams);

        setContentView(rootLayout);
        applyImmersiveMode();

        waitForServerAndLoad();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createWebView() {
        WebView wv = new WebView(this);
        wv.setBackgroundColor(COLOR_BG);
        wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setVerticalScrollBarEnabled(false);
        wv.setHorizontalScrollBarEnabled(false);
        wv.setFocusable(true);
        wv.setFocusableInTouchMode(true);

        WebSettings settings = wv.getSettings();
        String baseUa = settings.getUserAgentString();
        settings.setUserAgentString((baseUa != null ? baseUa : "") + " Quest3Panel");
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if ("http".equalsIgnoreCase(scheme) && "127.0.0.1".equals(host)) {
                    return false;
                }
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    openInQuestBrowser(uri.toString());
                    return true;
                }
                return false;
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> handleWebPermissionRequest(request));
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                if (isFinishing() || isDestroyed()) {
                    result.cancel();
                    return true;
                }
                new AlertDialog.Builder(Quest3Activity.this)
                        .setTitle("EDEN // HYDRA VR")
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                if (isFinishing() || isDestroyed()) {
                    result.cancel();
                    return true;
                }
                new AlertDialog.Builder(Quest3Activity.this)
                        .setTitle("EDEN // HYDRA VR")
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                if (launchBar != null) {
                    launchBar.setVisibility(View.GONE);
                }
                rootLayout.addView(customView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                applyImmersiveMode();
            }

            @Override
            public void onHideCustomView() {
                exitCustomView();
            }
        });

        return wv;
    }

    private LinearLayout buildWebXrLaunchBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(8), dp(6), dp(8), dp(6));

        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setShape(GradientDrawable.RECTANGLE);
        pillBg.setColor(COLOR_PILL_BG);
        pillBg.setCornerRadius(dp(22));
        pillBg.setStroke(dp(1), COLOR_ACCENT);
        bar.setBackground(pillBg);
        bar.setElevation(dp(8));

        TextView offlineBtn = createPillButton(
                "\uD83E\uDD7D Launch 6DoF WebXR VR (Offline)",
                COLOR_BTN_PRIMARY_BG,
                COLOR_ACCENT,
                COLOR_TEXT,
                true);
        offlineBtn.setOnClickListener(v -> {
            int port = activePort > 0 ? activePort : LocalWebServerService.getActivePort();
            if (port <= 0) {
                Toast.makeText(this, "Offline server starting — please try again in a moment",
                        Toast.LENGTH_SHORT).show();
                return;
            }
            openInQuestBrowser("http://127.0.0.1:" + port + "/?quest3=1");
        });

        TextView onlineBtn = createPillButton(
                "\uD83C\uDF10 Online WebXR",
                COLOR_BTN_SECONDARY_BG,
                0x6638D9C0,
                COLOR_TEXT,
                false);
        onlineBtn.setOnClickListener(v -> openInQuestBrowser(ONLINE_WEBXR_URL));

        TextView dismissBtn = createPillButton(
                "\u2715 2D Panel",
                COLOR_BTN_DISMISS_BG,
                0x44FFFFFF,
                COLOR_TEXT_MUTED,
                false);
        dismissBtn.setOnClickListener(v -> bar.setVisibility(View.GONE));

        LinearLayout.LayoutParams btnLp1 = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        btnLp1.rightMargin = dp(6);
        bar.addView(offlineBtn, btnLp1);

        LinearLayout.LayoutParams btnLp2 = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        btnLp2.rightMargin = dp(6);
        bar.addView(onlineBtn, btnLp2);

        bar.addView(dismissBtn, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        return bar;
    }

    private TextView createPillButton(String label, int fillColor, int strokeColor,
                                      int textColor, boolean bold) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextColor(textColor);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        btn.setTypeface(Typeface.SANS_SERIF, bold ? Typeface.BOLD : Typeface.NORMAL);
        btn.setSingleLine(true);
        btn.setGravity(Gravity.CENTER);
        btn.setPadding(dp(12), dp(7), dp(12), dp(7));
        btn.setClickable(true);
        btn.setFocusable(true);

        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.RECTANGLE);
        bg.setColor(fillColor);
        bg.setCornerRadius(dp(16));
        bg.setStroke(dp(1), strokeColor);
        btn.setBackground(bg);
        return btn;
    }

    private void waitForServerAndLoad() {
        Thread waiter = new Thread(() -> {
            long deadline = SystemClock.elapsedRealtime() + SERVER_WAIT_TIMEOUT_MS;
            int port = LocalWebServerService.getActivePort();
            while (port <= 0 && SystemClock.elapsedRealtime() < deadline) {
                try {
                    Thread.sleep(SERVER_POLL_INTERVAL_MS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
                port = LocalWebServerService.getActivePort();
            }

            final int resolvedPort = port;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed() || webView == null) {
                    return;
                }
                if (resolvedPort > 0) {
                    activePort = resolvedPort;
                    String localUrl = "http://127.0.0.1:" + resolvedPort + "/?quest3=1";
                    Log.i(TAG, "Loading Quest 3 panel from " + localUrl);
                    pageLoaded = true;
                    webView.loadUrl(localUrl);
                } else {
                    Log.w(TAG, "Timed out waiting for LocalWebServerService");
                    Toast.makeText(Quest3Activity.this,
                            "Offline server did not start yet — tap Online WebXR or reopen",
                            Toast.LENGTH_LONG).show();
                }
            });
        }, "eden-server-wait");
        waiter.setDaemon(true);
        waiter.start();
    }

    private void openInQuestBrowser(String url) {
        Uri uri = Uri.parse(url);
        Intent questIntent = new Intent(Intent.ACTION_VIEW, uri);
        questIntent.setPackage(QUEST_BROWSER_PKG);
        questIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(questIntent);
            return;
        } catch (ActivityNotFoundException | SecurityException e) {
            Log.w(TAG, "Meta Quest Browser unavailable, falling back to default browser", e);
        }

        Intent fallbackIntent = new Intent(Intent.ACTION_VIEW, uri);
        fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(fallbackIntent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No browser available to open " + url, Toast.LENGTH_LONG).show();
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        Uri origin = request.getOrigin();
        boolean isLocal = origin != null
                && ("127.0.0.1".equals(origin.getHost()) || "localhost".equals(origin.getHost()));
        if (!isLocal) {
            request.deny();
            return;
        }

        String[] resources = request.getResources();
        List<String> grantList = new ArrayList<>();
        boolean needsMic = false;
        for (String res : resources) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                    grantList.add(res);
                } else {
                    needsMic = true;
                }
            } else if (PermissionRequest.RESOURCE_MIDI_SYSEX.equals(res)) {
                grantList.add(res);
            }
        }

        if (needsMic) {
            pendingPermissionRequest = request;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_RECORD_AUDIO);
            return;
        }

        if (!grantList.isEmpty()) {
            request.grant(grantList.toArray(new String[0]));
        } else {
            request.deny();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_RECORD_AUDIO && pendingPermissionRequest != null) {
            PermissionRequest req = pendingPermissionRequest;
            pendingPermissionRequest = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                req.grant(req.getResources());
            } else {
                req.deny();
            }
        }
    }

    private void exitCustomView() {
        if (customView == null) return;
        rootLayout.removeView(customView);
        customView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        applyImmersiveMode();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (customView != null) {
            exitCustomView();
            return;
        }

        if (webView != null) {
            webView.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE));
            webView.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE));
        }

        long now = SystemClock.elapsedRealtime();
        if (now - lastBackPressMs < BACK_EXIT_WINDOW_MS) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Press Back again to exit", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyImmersiveMode();
        if (webView != null) {
            webView.onResume();
        }
        int runningPort = LocalWebServerService.getActivePort();
        if (runningPort > 0) {
            activePort = runningPort;
            if (!pageLoaded && webView != null) {
                pageLoaded = true;
                webView.loadUrl("http://127.0.0.1:" + runningPort + "/?quest3=1");
            }
        }
    }

    @Override
    protected void onPause() {
        // Deliberately do NOT stop LocalWebServerService so Meta Quest Browser
        // keeps reading offline assets cleanly during 6DoF WebXR sessions.
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (pendingPermissionRequest != null) {
            pendingPermissionRequest.deny();
            pendingPermissionRequest = null;
        }
        exitCustomView();
        if (webView != null) {
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) {
                parent.removeView(webView);
            }
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveMode() {
        Window window = getWindow();
        if (window == null) return;
        window.setStatusBarColor(COLOR_BG);
        window.setNavigationBarColor(COLOR_BG);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            View decor = window.getDecorView();
            decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }
}
