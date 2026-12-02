package com.kurzyrio.skweladabaw;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.google.android.gms.common.api.ResolvableApiException;

public class MainActivity extends BridgeActivity {
    public interface LocationResolutionCallback {
        void onResult(boolean enabled);
    }

    private PermissionRequest pendingPermissionRequest;
    private static final int CAMERA_PERMISSION_REQUEST_CODE = 1002;
    private static final int LOCATION_PERMISSION_REQUEST_CODE = 1003;
    private String pendingGeoOrigin = null;
    private GeolocationPermissions.Callback pendingGeoCallback = null;
    private LocationResolutionCallback pendingLocationResolutionCallback = null;
    public static volatile String lastLaunchTab = null;
    public static volatile String lastLaunchAction = null;
    public static volatile String lastLaunchUrl = null;

    private final ActivityResultLauncher<IntentSenderRequest> locationResolutionLauncher =
        registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                LocationResolutionCallback cb = pendingLocationResolutionCallback;
                pendingLocationResolutionCallback = null;
                if (cb != null) {
                    cb.onResult(result != null && result.getResultCode() == Activity.RESULT_OK);
                }
            }
        );

    public void launchLocationResolution(ResolvableApiException resolvable, LocationResolutionCallback callback) {
        runOnUiThread(() -> {
            try {
                if (pendingLocationResolutionCallback != null) {
                    LocationResolutionCallback old = pendingLocationResolutionCallback;
                    pendingLocationResolutionCallback = null;
                    old.onResult(false);
                }
                pendingLocationResolutionCallback = callback;
                IntentSenderRequest request = new IntentSenderRequest.Builder(resolvable.getResolution()).build();
                locationResolutionLauncher.launch(request);
            } catch (Exception e) {
                pendingLocationResolutionCallback = null;
                if (callback != null) {
                    callback.onResult(false);
                }
            }
        });
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(NativeGoogleAuthPlugin.class);
        registerPlugin(EagleOverlayPlugin.class);
        handleLaunchIntent(getIntent());
        super.onCreate(savedInstanceState);

        // Enforce edge-to-edge safely on Android 15+ (API 35+) while forwarding systemBar & cutout
        // insets unconsumed to the WebView so CSS env(safe-area-inset-*) works without double-padding older Android versions.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            View contentRoot = findViewById(android.R.id.content);
            if (contentRoot != null) {
                ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (v, windowInsets) -> {
                    Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                    Insets navInsets = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars());

                    // Resize container cleanly above soft keyboard on API 35+ edge-to-edge mode
                    v.setPadding(0, 0, 0, Math.max(0, imeInsets.bottom));

                    if (imeInsets.bottom > 0) {
                        // Consume IME and bottom nav inset while IME covers the gesture bar,
                        // leaving top status bar & camera cutout insets intact for WebView env().
                        return new WindowInsetsCompat.Builder(windowInsets)
                                .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                                .setInsets(
                                        WindowInsetsCompat.Type.navigationBars(),
                                        Insets.of(navInsets.left, navInsets.top, navInsets.right, 0)
                                )
                                .build();
                    }
                    return windowInsets;
                });
                ViewCompat.requestApplyInsets(contentRoot);
            }
        } else {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        }

        // Schedule battery-aware periodic background weather monitoring via WorkManager
        WeatherBackgroundReceiver.scheduleWeatherWork(this);

        // Configure WebView settings for WebRTC video playback and permissions
        if (bridge != null && bridge.getWebView() != null) {
            WebSettings settings = bridge.getWebView().getSettings();
            if (settings != null) {
                settings.setMediaPlaybackRequiresUserGesture(false);
                settings.setJavaScriptCanOpenWindowsAutomatically(true);
                settings.setAllowFileAccess(false);
                settings.setDomStorageEnabled(true);
                settings.setGeolocationEnabled(true);
            }

            // Route file downloads safely to Android system intent to avoid multi-download loops
            bridge.getWebView().setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
                try {
                    Intent downloadIntent = new Intent(Intent.ACTION_VIEW);
                    downloadIntent.setData(Uri.parse(url));
                    downloadIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(downloadIntent);
                } catch (Exception ignored) {}
            });

            bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> {
                        boolean hasCamera = false;
                        for (String r : request.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                                hasCamera = true;
                                break;
                            }
                        }

                        if (hasCamera) {
                            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                                request.grant(request.getResources());
                            } else {
                                pendingPermissionRequest = request;
                                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION_REQUEST_CODE);
                            }
                        } else {
                            super.onPermissionRequest(request);
                        }
                    });
                }

                @Override
                public void onGeolocationPermissionsShowPrompt(final String origin, final GeolocationPermissions.Callback callback) {
                    runOnUiThread(() -> {
                        boolean hasFine = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                        boolean hasCoarse = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                        if (hasFine || hasCoarse) {
                            callback.invoke(origin, true, true);
                        } else {
                            pendingGeoOrigin = origin;
                            pendingGeoCallback = callback;
                            requestPermissions(new String[]{
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            }, LOCATION_PERMISSION_REQUEST_CODE);
                        }
                    });
                }

                @Override
                public void onGeolocationPermissionsHidePrompt() {
                    pendingGeoCallback = null;
                    pendingGeoOrigin = null;
                }
            });
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_REQUEST_CODE) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                if (pendingPermissionRequest != null) {
                    runOnUiThread(() -> {
                        try {
                            pendingPermissionRequest.grant(pendingPermissionRequest.getResources());
                        } catch (Exception ignored) {}
                        pendingPermissionRequest = null;
                    });
                }
            } else {
                if (pendingPermissionRequest != null) {
                    runOnUiThread(() -> {
                        try {
                            pendingPermissionRequest.deny();
                        } catch (Exception ignored) {}
                        pendingPermissionRequest = null;
                    });
                }
            }
        } else if (requestCode == LOCATION_PERMISSION_REQUEST_CODE) {
            boolean granted = false;
            if (grantResults.length > 0) {
                for (int gr : grantResults) {
                    if (gr == PackageManager.PERMISSION_GRANTED) {
                        granted = true;
                        break;
                    }
                }
            }
            if (pendingGeoCallback != null) {
                final boolean finalGranted = granted;
                runOnUiThread(() -> {
                    try {
                        pendingGeoCallback.invoke(pendingGeoOrigin, finalGranted, true);
                    } catch (Exception ignored) {}
                    pendingGeoCallback = null;
                    pendingGeoOrigin = null;
                });
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleLaunchIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        checkAndResumeEagleOverlay();
    }

    @Override
    public void onPause() {
        // Do not tear down a pending runtime Camera permission request while the system dialog is on screen
        if (pendingPermissionRequest == null) {
            dispatchCameraPauseEvent();
        }
        super.onPause();
    }

    @Override
    public void onStop() {
        releaseWebViewCameraPrivacyGuard();
        super.onStop();
    }

    private void dispatchCameraPauseEvent() {
        try {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().evaluateJavascript(
                    "window.dispatchEvent(new Event('skwela:app-pause'));",
                    null
                );
            }
        } catch (Exception ignored) {}
    }

    private void releaseWebViewCameraPrivacyGuard() {
        if (pendingPermissionRequest != null) {
            try {
                pendingPermissionRequest.deny();
            } catch (Exception ignored) {}
            pendingPermissionRequest = null;
        }
        dispatchCameraPauseEvent();
    }

    private void checkAndResumeEagleOverlay() {
        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                if (android.provider.Settings.canDrawOverlays(this)) {
                    android.content.SharedPreferences prefs = getSharedPreferences(EagleOverlayService.PREFS_NAME, android.content.Context.MODE_PRIVATE);
                    if (prefs.getBoolean(EagleOverlayService.PREF_IS_ACTIVE, false)) {
                        if (!EagleOverlayService.isRunning()) {
                            Intent overlayIntent = new Intent(this, EagleOverlayService.class);
                            overlayIntent.setAction(EagleOverlayService.ACTION_START);
                            androidx.core.content.ContextCompat.startForegroundService(this, overlayIntent);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private void handleLaunchIntent(Intent intent) {
        if (intent == null) return;

        // 1. Handle Android Share Sheet (e.g., Google Maps -> Share -> SkwelaDabaw)
        String intentAction = intent.getAction();
        if (Intent.ACTION_SEND.equals(intentAction) && "text/plain".equals(intent.getType())) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            String sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (sharedText != null && !sharedText.trim().isEmpty()) {
                String payload = sharedText.trim();
                if (sharedSubject != null && !sharedSubject.trim().isEmpty() && !payload.contains(sharedSubject.trim())) {
                    payload = sharedSubject.trim() + "\n" + payload;
                }
                lastLaunchTab = "jeep";
                lastLaunchAction = "import_map_link";
                lastLaunchUrl = payload;
                WidgetBridgePlugin.notifyLaunchTarget("jeep", "import_map_link", payload);
                return;
            }
        }

        String tab = intent.getStringExtra("target_tab");
        String action = intent.getStringExtra("target_action");
        String fullUrl = null;
        Uri data = intent.getData();
        if (data != null) {
            fullUrl = data.toString();

            // 2. Handle geo: URI scheme (e.g., geo:7.0715,125.6128?q=Ateneo)
            if ("geo".equalsIgnoreCase(data.getScheme())) {
                lastLaunchTab = "jeep";
                lastLaunchAction = "import_map_link";
                lastLaunchUrl = fullUrl;
                WidgetBridgePlugin.notifyLaunchTarget("jeep", "import_map_link", fullUrl);
                return;
            }

            if (tab == null) {
                tab = data.getHost();
                if (tab == null || tab.isEmpty()) {
                    tab = data.getSchemeSpecificPart();
                    if (tab != null && tab.startsWith("//")) {
                        tab = tab.substring(2);
                    }
                    if (tab != null && tab.contains("?")) {
                        tab = tab.substring(0, tab.indexOf("?"));
                    }
                    if (tab != null && tab.contains("#")) {
                        tab = tab.substring(0, tab.indexOf("#"));
                    }
                }
            }
            if (action == null && data.getQueryParameter("action") != null) {
                action = data.getQueryParameter("action");
            }
        }
        if (tab != null || action != null || fullUrl != null) {
            lastLaunchTab = tab;
            lastLaunchAction = action;
            lastLaunchUrl = fullUrl;
            WidgetBridgePlugin.notifyLaunchTarget(tab, action, fullUrl);
        }
    }
}
