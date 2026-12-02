package com.kurzyrio.skweladabaw;

import android.app.Activity;
import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.content.ContentValues;
import android.content.ContentResolver;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.List;

import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Looper;
import androidx.core.app.ActivityCompat;

import com.google.android.gms.common.api.ResolvableApiException;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.LocationSettingsRequest;
import com.google.android.gms.location.Priority;
import com.google.android.gms.tasks.CancellationTokenSource;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "WidgetBridge",
    permissions = {
        @Permission(
            alias = "location",
            strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }
        )
    }
)
public class WidgetBridgePlugin extends Plugin {
    private static WidgetBridgePlugin instance;
    private FusedLocationProviderClient fusedLocationClient;
    private LocationCallback activeLocationCallback;

    @Override
    public void load() {
        super.load();
        instance = this;
        try {
            Context ctx = getContext();
            if (ctx != null) {
                fusedLocationClient = LocationServices.getFusedLocationProviderClient(ctx);
            }
        } catch (Exception ignored) {}
    }

    @Override
    protected void handleOnDestroy() {
        stopNativeLocationWatchInternal();
        super.handleOnDestroy();
    }

    public static void notifyLaunchTarget(String tab, String action) {
        notifyLaunchTarget(tab, action, null);
    }

    public static void notifyLaunchTarget(String tab, String action, String url) {
        if (instance != null) {
            JSObject data = new JSObject();
            data.put("tab", tab != null ? tab : "");
            data.put("action", action != null ? action : "");
            data.put("url", url != null ? url : "");
            instance.notifyListeners("launchTarget", data);
        }
    }

    @PluginMethod
    public void getLaunchTarget(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("tab", MainActivity.lastLaunchTab != null ? MainActivity.lastLaunchTab : "");
        ret.put("action", MainActivity.lastLaunchAction != null ? MainActivity.lastLaunchAction : "");
        ret.put("url", MainActivity.lastLaunchUrl != null ? MainActivity.lastLaunchUrl : "");
        MainActivity.lastLaunchTab = null;
        MainActivity.lastLaunchAction = null;
        MainActivity.lastLaunchUrl = null;
        call.resolve(ret);
    }

    @PluginMethod
    public void setWidgetData(PluginCall call) {
        try {
            String key = call.getString("key");
            String value = call.getString("value");
            if (key != null && value != null) {
                Context context = getContext();
                SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
                prefs.edit().putString(key, value).apply();

                SharedPreferences customPrefs = context.getSharedPreferences("SkwelaDabawWidgets", Context.MODE_PRIVATE);
                customPrefs.edit().putString(key, value).apply();

                SharedPreferences widgetPrefs = context.getSharedPreferences("SkwelaWidgetPrefs", Context.MODE_PRIVATE);
                SharedPreferences.Editor editor = widgetPrefs.edit();
                editor.putString(key, value);

                if ("widget_schedule_data".equals(key)) {
                    try {
                        org.json.JSONObject json = new org.json.JSONObject(value);
                        String mediumSubject = json.optString("mediumSubject", "");
                        String mediumUpcoming = json.optString("mediumUpcoming", "");
                        String activeText = !mediumSubject.isEmpty() ? mediumSubject : "SkwelaDabaw • No Active Classes Today";
                        String nextText = !mediumUpcoming.isEmpty() ? mediumUpcoming : "Up Next • Free Time";

                        editor.putString("active_class_text", activeText);
                        editor.putString("next_class_text", nextText);
                        editor.putString("active_subject", mediumSubject);
                        editor.putString("active_room", json.optString("smallRoom", ""));
                        editor.putString("active_time", json.optString("smallTime", ""));
                        editor.putString("next_subject", mediumUpcoming);
                    } catch (Exception ignored) {}
                }
                editor.apply();

                // Dispatch explicit update broadcasts to all widget providers
                broadcastUpdateToAllProviders(context);

                if ("all_schedules_json".equals(key) || "widget_schedule_data".equals(key)) {
                    WidgetScheduleHelper.evaluateAndUpdateAllWidgets(context);
                    SkwelaOngoingService.refreshNotificationFromBackground(context);
                } else if ("widget_tasks_data".equals(key)) {
                    WidgetScheduleHelper.updateWidgetProvidersDirectly(context);
                } else if ("app_theme_id".equals(key) || "theme_colors_json".equals(key)) {
                    WidgetScheduleHelper.evaluateAndUpdateAllWidgets(context);
                    WidgetScheduleHelper.updateWidgetProvidersDirectly(context);
                } else if ("skweladabaw_weather_alerts_enabled".equals(key)) {
                    if ("true".equalsIgnoreCase(value) || "1".equals(value)) {
                        WeatherBackgroundReceiver.scheduleWeatherWork(context);
                    } else {
                        WeatherBackgroundReceiver.cancelWeatherWork(context);
                    }
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to set widget data", e);
        }
    }

    private void broadcastUpdateToAllProviders(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            Class<?>[] providers = new Class<?>[]{
                SkwelaWidgetProvider.class,
                ScheduleSmallWidgetProvider.class,
                ScheduleMediumWidgetProvider.class,
                ScheduleLargeWidgetProvider.class,
                TasksWidgetProvider.class,
                TasksLargeWidgetProvider.class,
                RoutinesWidgetProvider.class
            };

            for (Class<?> cls : providers) {
                int[] ids = manager.getAppWidgetIds(new ComponentName(context, cls));
                if (ids != null && ids.length > 0) {
                    Intent intent = new Intent(context, cls);
                    intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
                    intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
                    context.sendBroadcast(intent);
                }
            }

            Intent broadIntent = new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
            context.sendBroadcast(broadIntent);
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void updateWidgets(PluginCall call) {
        try {
            Context context = getContext();
            WidgetScheduleHelper.evaluateAndUpdateAllWidgets(context);
            WidgetScheduleHelper.updateWidgetProvidersDirectly(context);
            broadcastUpdateToAllProviders(context);

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to update widgets", e);
        }
    }

    @PluginMethod
    public void isBatteryOptimized(PluginCall call) {
        try {
            Context context = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                boolean isIgnoring = pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
                JSObject ret = new JSObject();
                ret.put("isIgnoringBatteryOptimizations", isIgnoring);
                call.resolve(ret);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("isIgnoringBatteryOptimizations", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error checking battery optimization", e);
        }
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        try {
            Context context = getContext();
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity is unavailable");
                return;
            }

            activity.runOnUiThread(() -> {
                try {
                    String packageName = context.getPackageName();
                    boolean opened = false;

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                        boolean isIgnoring = pm != null && pm.isIgnoringBatteryOptimizations(packageName);

                        if (!isIgnoring) {
                            // Launch System Battery Optimization Settings directly (Google Play compliant, zero permissions required)
                            try {
                                Intent listIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                                listIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                activity.startActivity(listIntent);
                                opened = true;
                            } catch (Exception ex) {
                                try {
                                    Intent appIntent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                                    appIntent.setData(Uri.parse("package:" + packageName));
                                    appIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                    activity.startActivity(appIntent);
                                    opened = true;
                                } catch (Exception ignored) {}
                            }
                        } else {
                            // Already exempted, open list if user wants to review
                            try {
                                Intent listIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                                listIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                activity.startActivity(listIntent);
                                opened = true;
                            } catch (Exception ignored) {}
                        }
                    }

                    if (!opened) {
                        // Tier 3: OEM Auto-Start & Background Managers (Xiaomi/HyperOS, Samsung, Oppo, Vivo, Huawei)
                        opened = launchOemBatterySettings(activity, packageName);
                    }

                    if (!opened) {
                        // Tier 4: Direct App Info settings (user can toggle Battery -> Unrestricted)
                        try {
                            Intent appSettingsIntent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                            appSettingsIntent.setData(Uri.parse("package:" + packageName));
                            appSettingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            activity.startActivity(appSettingsIntent);
                            opened = true;
                        } catch (Exception ignored) {}
                    }

                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    ret.put("opened", opened);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("Failed to request battery exemption", e);
                }
            });
        } catch (Exception e) {
            call.reject("Failed to request battery exemption", e);
        }
    }

    private boolean launchOemBatterySettings(Activity activity, String packageName) {
        Intent[] oemIntents = new Intent[] {
            // Xiaomi / HyperOS / MIUI
            new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
            new Intent().setComponent(new ComponentName("com.miui.powerkeeper", "com.miui.powerkeeper.ui.PowerHideActivity")),
            // Samsung Device Care / Battery
            new Intent().setComponent(new ComponentName("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity")),
            new Intent().setComponent(new ComponentName("com.samsung.android.sm", "com.samsung.android.sm.battery.ui.BatteryActivity")),
            // Huawei Startup / Protected Apps
            new Intent().setComponent(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity")),
            new Intent().setComponent(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity")),
            // Oppo / Realme Startup
            new Intent().setComponent(new ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity")),
            new Intent().setComponent(new ComponentName("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity")),
            // Vivo Auto-Start / Whitelist
            new Intent().setComponent(new ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity")),
            new Intent().setComponent(new ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.PurviewTabActivity"))
        };

        for (Intent intent : oemIntents) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (activity.getPackageManager().resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY) != null) {
                    activity.startActivity(intent);
                    return true;
                }
            } catch (Exception ignored) {}
        }
        return false;
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        try {
            Context context = getContext();
            boolean granted = true;
            boolean openedSettings = false;

            if (Build.VERSION.SDK_INT >= 33) {
                granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
                if (!granted) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                        openedSettings = true;
                    } catch (Exception e) {
                        Intent appSettingsIntent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        appSettingsIntent.setData(Uri.parse("package:" + context.getPackageName()));
                        appSettingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(appSettingsIntent);
                        openedSettings = true;
                    }
                }
            }

            JSObject ret = new JSObject();
            ret.put("granted", granted);
            ret.put("openedSettings", openedSettings);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to request notification permission", e);
        }
    }

    @PluginMethod
    public void postUnremovableNotification(PluginCall call) {
        try {
            Context context = getContext();
            String title = call.getString("title", "SkwelaDabaw Class Status");
            String body = call.getString("body", "Student Timetable");
            String subText = call.getString("subText", "Timetable");

            String currentClass = call.getString("currentClass", "");
            String currentRoom = call.getString("currentRoom", "");
            String currentTime = call.getString("currentTime", "");
            String nextClass = call.getString("nextClass", "");
            String nextRoom = call.getString("nextRoom", "");
            String nextTime = call.getString("nextTime", "");
            String statusState = call.getString("statusState", "");
            String themeKey = call.getString("themeKey", "midnight");
            String themeBg = call.getString("themeBg", "#141416");
            String themeAccent = call.getString("themeAccent", "#3B82F6");
            String themeBorder = call.getString("themeBorder", "#2C2C2E");
            String themeText = call.getString("themeText", "#FFFFFF");

            Intent serviceIntent = new Intent(context, SkwelaOngoingService.class);
            serviceIntent.setAction(SkwelaOngoingService.ACTION_START);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_TITLE, title);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_BODY, body);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_SUBTEXT, subText);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_CURRENT_CLASS, currentClass);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_CURRENT_ROOM, currentRoom);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_CURRENT_TIME, currentTime);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_NEXT_CLASS, nextClass);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_NEXT_ROOM, nextRoom);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_NEXT_TIME, nextTime);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_STATUS_STATE, statusState);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_THEME_KEY, themeKey);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_THEME_BG, themeBg);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_THEME_ACCENT, themeAccent);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_THEME_BORDER, themeBorder);
            serviceIntent.putExtra(SkwelaOngoingService.EXTRA_THEME_TEXT, themeText);

            ContextCompat.startForegroundService(context, serviceIntent);

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to post unremovable notification", e);
        }
    }

    @PluginMethod
    public void cancelUnremovableNotification(PluginCall call) {
        try {
            Context context = getContext();
            context.getSharedPreferences("skweladabaw_ongoing_service_prefs", Context.MODE_PRIVATE)
                .edit()
                .putBoolean("pref_is_active", false)
                .apply();

            Intent serviceIntent = new Intent(context, SkwelaOngoingService.class);
            context.stopService(serviceIntent);

            NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager != null) {
                notificationManager.cancel(SkwelaOngoingService.ONGOING_NOTIFICATION_ID);
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to cancel unremovable notification", e);
        }
    }

    @PluginMethod
    public void saveImageToGallery(PluginCall call) {
        try {
            String dataUrl = call.getString("dataUrl");
            String fileName = call.getString("fileName", "SkwelaDabaw_Timetable.png");
            if (dataUrl == null || !dataUrl.contains(",")) {
                call.reject("Invalid image data");
                return;
            }

            String base64Data = dataUrl.substring(dataUrl.indexOf(",") + 1);
            byte[] imageBytes = Base64.decode(base64Data, Base64.DEFAULT);

            Context context = getContext();
            ContentResolver resolver = context.getContentResolver();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/SkwelaDabaw");
                values.put(MediaStore.Images.Media.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out != null) {
                            out.write(imageBytes);
                            out.flush();
                        }
                    }
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                }
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "SkwelaDabaw");
                if (!dir.exists()) {
                    dir.mkdirs();
                }
                File imageFile = new File(dir, fileName);
                try (FileOutputStream fos = new FileOutputStream(imageFile)) {
                    fos.write(imageBytes);
                    fos.flush();
                }
                android.media.MediaScannerConnection.scanFile(context, new String[]{imageFile.getAbsolutePath()}, new String[]{"image/png"}, null);
            }

            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("message", "Wallpaper saved to Photos/SkwelaDabaw album");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to save image to gallery", e);
        }
    }

    private boolean isLocationMasterEnabled(Context context) {
        if (context == null) return false;
        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                return lm.isLocationEnabled();
            } catch (Exception ignored) {}
        }
        boolean gps = false;
        boolean net = false;
        try { gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
        try { net = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) {}
        return gps || net;
    }

    private boolean hasLocationPermission(Context context) {
        if (context == null) return false;
        boolean hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        return hasFine || hasCoarse;
    }

    private boolean canAskLocationPermissionAgain() {
        Activity activity = getActivity();
        Context context = getContext();
        if (activity == null || context == null) return true;
        if (hasLocationPermission(context)) return true;
        SharedPreferences prefs = context.getSharedPreferences("SkwelaLocationPrefs", Context.MODE_PRIVATE);
        boolean askedBefore = prefs.getBoolean("asked_location_perm", false);
        if (!askedBefore) return true;
        return ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.ACCESS_FINE_LOCATION)
            || ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private FusedLocationProviderClient ensureFusedClient(Context context) {
        if (fusedLocationClient == null && context != null) {
            try {
                fusedLocationClient = LocationServices.getFusedLocationProviderClient(context);
            } catch (Exception ignored) {}
        }
        return fusedLocationClient;
    }

    @PluginMethod
    public void requestLocationPermission(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context is not available");
            return;
        }
        if (hasLocationPermission(context)) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            ret.put("canAskAgain", true);
            call.resolve(ret);
            return;
        }
        context.getSharedPreferences("SkwelaLocationPrefs", Context.MODE_PRIVATE)
            .edit().putBoolean("asked_location_perm", true).apply();
        requestPermissionForAlias("location", call, "explicitLocationPermsCallback");
    }

    @PermissionCallback
    public void explicitLocationPermsCallback(PluginCall call) {
        Context context = getContext();
        boolean granted = hasLocationPermission(context);
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        ret.put("canAskAgain", granted || canAskLocationPermissionAgain());
        call.resolve(ret);
    }

    @PluginMethod
    public void promptEnableLocation(PluginCall call) {
        Activity activity = getActivity();
        Context context = activity != null ? activity : getContext();
        if (context == null) {
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            ret.put("method", "unavailable");
            call.resolve(ret);
            return;
        }

        if (isLocationMasterEnabled(context)) {
            JSObject ret = new JSObject();
            ret.put("enabled", true);
            ret.put("method", "already_on");
            call.resolve(ret);
            return;
        }

        if (!(activity instanceof MainActivity)) {
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            ret.put("method", "unavailable");
            call.resolve(ret);
            return;
        }

        final MainActivity mainActivity = (MainActivity) activity;
        mainActivity.runOnUiThread(() -> {
            try {
                LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 3000L)
                    .setMinUpdateIntervalMillis(1500L)
                    .build();
                LocationSettingsRequest settingsRequest = new LocationSettingsRequest.Builder()
                    .addLocationRequest(req)
                    .setAlwaysShow(true)
                    .build();

                LocationServices.getSettingsClient(mainActivity)
                    .checkLocationSettings(settingsRequest)
                    .addOnSuccessListener(response -> {
                        JSObject ret = new JSObject();
                        ret.put("enabled", true);
                        ret.put("method", "already_on");
                        call.resolve(ret);
                    })
                    .addOnFailureListener(exception -> {
                        if (exception instanceof ResolvableApiException) {
                            mainActivity.launchLocationResolution((ResolvableApiException) exception, enabled -> {
                                JSObject ret = new JSObject();
                                ret.put("enabled", enabled || isLocationMasterEnabled(mainActivity));
                                ret.put("method", "gms_dialog");
                                call.resolve(ret);
                            });
                        } else {
                            JSObject ret = new JSObject();
                            ret.put("enabled", isLocationMasterEnabled(mainActivity));
                            ret.put("method", "unavailable");
                            call.resolve(ret);
                        }
                    });
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("enabled", isLocationMasterEnabled(mainActivity));
                ret.put("method", "unavailable");
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void getCurrentLocation(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context is not available");
            return;
        }

        if (!hasLocationPermission(context)) {
            context.getSharedPreferences("SkwelaLocationPrefs", Context.MODE_PRIVATE)
                .edit().putBoolean("asked_location_perm", true).apply();
            requestPermissionForAlias("location", call, "locationPermsCallback");
            return;
        }

        fetchNativeLocation(call);
    }

    @PermissionCallback
    public void locationPermsCallback(PluginCall call) {
        Context context = getContext();
        if (hasLocationPermission(context)) {
            fetchNativeLocation(call);
        } else {
            boolean canAsk = canAskLocationPermissionAgain();
            call.reject(canAsk ? "PERMISSION_DENIED" : "PERMISSION_PERMANENTLY_DENIED");
        }
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        Activity activity = getActivity();
        Context context = activity != null ? activity : getContext();
        if (context == null) {
            call.reject("Unable to open device settings");
            return;
        }

        final String type = call.getString("type", "location");
        Runnable openTask = () -> {
            try {
                Intent intent;
                if ("permission".equalsIgnoreCase(type)) {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.fromParts("package", context.getPackageName(), null));
                } else {
                    intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
                }
                if (activity != null) {
                    activity.startActivity(intent);
                } else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
                JSObject ret = new JSObject();
                ret.put("success", true);
                call.resolve(ret);
            } catch (Exception e) {
                try {
                    Intent fallbackIntent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
                    if (activity != null) {
                        activity.startActivity(fallbackIntent);
                    } else {
                        fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(fallbackIntent);
                    }
                    JSObject ret = new JSObject();
                    ret.put("success", true);
                    call.resolve(ret);
                } catch (Exception ignored) {
                    call.reject("Unable to open device settings");
                }
            }
        };

        if (activity != null) {
            activity.runOnUiThread(openTask);
        } else {
            openTask.run();
        }
    }

    @PluginMethod
    public void checkLocationStatus(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context is not available");
            return;
        }
        boolean hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean isPermitted = hasFine || hasCoarse;
        boolean isGpsEnabled = isLocationMasterEnabled(context);

        JSObject ret = new JSObject();
        ret.put("isPermitted", isPermitted);
        ret.put("isGpsEnabled", isGpsEnabled);
        ret.put("hasFine", hasFine);
        ret.put("hasCoarse", hasCoarse);
        ret.put("canAskAgain", isPermitted || canAskLocationPermissionAgain());
        call.resolve(ret);
    }

    @PluginMethod
    public void startLocationWatch(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context is not available");
            return;
        }
        if (!hasLocationPermission(context)) {
            call.reject(canAskLocationPermissionAgain() ? "PERMISSION_DENIED" : "PERMISSION_PERMANENTLY_DENIED");
            return;
        }
        if (!isLocationMasterEnabled(context)) {
            call.reject("GPS_DISABLED");
            return;
        }

        FusedLocationProviderClient client = ensureFusedClient(context);
        if (client == null) {
            call.reject("FUSED_UNAVAILABLE");
            return;
        }

        stopNativeLocationWatchInternal();
        try {
            LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 2500L)
                .setMinUpdateIntervalMillis(1500L)
                .setMinUpdateDistanceMeters(3.0f)
                .build();

            activeLocationCallback = new LocationCallback() {
                @Override
                public void onLocationResult(LocationResult result) {
                    if (result == null) return;
                    Location loc = result.getLastLocation();
                    if (loc != null) {
                        JSObject data = new JSObject();
                        data.put("lat", loc.getLatitude());
                        data.put("lng", loc.getLongitude());
                        data.put("accuracy", (double) loc.getAccuracy());
                        data.put("timestamp", loc.getTime());
                        notifyListeners("locationUpdate", data);
                    }
                }
            };

            client.requestLocationUpdates(req, activeLocationCallback, Looper.getMainLooper());
            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (SecurityException se) {
            call.reject("PERMISSION_DENIED");
        } catch (Exception e) {
            call.reject("WATCH_FAILED: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopLocationWatch(PluginCall call) {
        stopNativeLocationWatchInternal();
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    private void stopNativeLocationWatchInternal() {
        try {
            if (fusedLocationClient != null && activeLocationCallback != null) {
                fusedLocationClient.removeLocationUpdates(activeLocationCallback);
            }
        } catch (Exception ignored) {}
        activeLocationCallback = null;
    }

    private boolean isBetterLocation(Location candidate, Location currentBest) {
        if (candidate == null) return false;
        if (currentBest == null) return true;
        long timeDelta = candidate.getTime() - currentBest.getTime();
        boolean isSignificantlyNewer = timeDelta > 60000L;
        boolean isSignificantlyOlder = timeDelta < -60000L;
        if (isSignificantlyNewer) return true;
        if (isSignificantlyOlder) return false;

        int accuracyDelta = (int) (candidate.getAccuracy() - currentBest.getAccuracy());
        if (accuracyDelta < 0) return true;
        return timeDelta > 0 && accuracyDelta <= 25;
    }

    private void fetchNativeLocation(PluginCall call) {
        Context context = getContext();
        if (context == null) {
            call.reject("Context is not available");
            return;
        }

        if (!isLocationMasterEnabled(context)) {
            call.reject("GPS_DISABLED");
            return;
        }

        final android.os.Handler handler = new android.os.Handler(Looper.getMainLooper());
        final boolean[] resolved = {false};

        // 1. Primary path: Google Play Services FusedLocationProviderClient (sub-second indoor & outdoor lock)
        FusedLocationProviderClient client = ensureFusedClient(context);
        if (client != null) {
            final CancellationTokenSource cts = new CancellationTokenSource();
            final Runnable gmsTimeout = () -> {
                if (resolved[0]) return;
                try { cts.cancel(); } catch (Exception ignored) {}
                // Try last known Fused location before falling back to LocationManager
                try {
                    client.getLastLocation().addOnSuccessListener(lastLoc -> {
                        if (resolved[0]) return;
                        if (lastLoc != null && (System.currentTimeMillis() - lastLoc.getTime()) < 180000L) {
                            resolved[0] = true;
                            JSObject res = new JSObject();
                            res.put("lat", lastLoc.getLatitude());
                            res.put("lng", lastLoc.getLongitude());
                            res.put("accuracy", (double) lastLoc.getAccuracy());
                            call.resolve(res);
                        } else {
                            fetchWithLocationManager(context, call, resolved);
                        }
                    }).addOnFailureListener(e -> {
                        if (!resolved[0]) fetchWithLocationManager(context, call, resolved);
                    });
                } catch (SecurityException se) {
                    if (!resolved[0]) {
                        resolved[0] = true;
                        call.reject("PERMISSION_DENIED");
                    }
                } catch (Exception e) {
                    if (!resolved[0]) fetchWithLocationManager(context, call, resolved);
                }
            };

            handler.postDelayed(gmsTimeout, 6000L);

            try {
                // Fast-path: check fresh high-accuracy cached Fused fix (< 20s and <= 35m)
                client.getLastLocation().addOnSuccessListener(lastLoc -> {
                    if (resolved[0]) return;
                    long now = System.currentTimeMillis();
                    if (lastLoc != null && (now - lastLoc.getTime()) < 20000L && lastLoc.getAccuracy() <= 35.0f) {
                        resolved[0] = true;
                        handler.removeCallbacks(gmsTimeout);
                        try { cts.cancel(); } catch (Exception ignored) {}
                        JSObject res = new JSObject();
                        res.put("lat", lastLoc.getLatitude());
                        res.put("lng", lastLoc.getLongitude());
                        res.put("accuracy", (double) lastLoc.getAccuracy());
                        call.resolve(res);
                    }
                });

                client.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, cts.getToken())
                    .addOnSuccessListener(loc -> {
                        if (resolved[0]) return;
                        if (loc != null) {
                            resolved[0] = true;
                            handler.removeCallbacks(gmsTimeout);
                            JSObject res = new JSObject();
                            res.put("lat", loc.getLatitude());
                            res.put("lng", loc.getLongitude());
                            res.put("accuracy", (double) loc.getAccuracy());
                            call.resolve(res);
                        }
                    })
                    .addOnFailureListener(err -> {
                        if (resolved[0]) return;
                        handler.removeCallbacks(gmsTimeout);
                        fetchWithLocationManager(context, call, resolved);
                    });
                return;
            } catch (SecurityException se) {
                handler.removeCallbacks(gmsTimeout);
                resolved[0] = true;
                call.reject("PERMISSION_DENIED");
                return;
            } catch (Exception ignored) {
                handler.removeCallbacks(gmsTimeout);
            }
        }

        fetchWithLocationManager(context, call, resolved);
    }

    private void fetchWithLocationManager(Context context, PluginCall call, final boolean[] resolved) {
        if (resolved[0]) return;

        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            resolved[0] = true;
            call.reject("TIMEOUT");
            return;
        }

        if (!isLocationMasterEnabled(context)) {
            resolved[0] = true;
            call.reject("GPS_DISABLED");
            return;
        }

        // Check best recent cached location across all providers using proper accuracy/recency ranking
        Location bestLocation = null;
        try {
            List<String> providers = lm.getAllProviders();
            if (providers != null) {
                for (String provider : providers) {
                    if (provider == null) continue;
                    try {
                        Location l = lm.getLastKnownLocation(provider);
                        if (l != null && isBetterLocation(l, bestLocation)) {
                            bestLocation = l;
                        }
                    } catch (SecurityException ignored) {}
                }
            }
        } catch (Exception ignored) {}

        long now = System.currentTimeMillis();
        if (bestLocation != null && (now - bestLocation.getTime()) < 20000L && bestLocation.getAccuracy() <= 35.0f) {
            resolved[0] = true;
            JSObject res = new JSObject();
            res.put("lat", bestLocation.getLatitude());
            res.put("lng", bestLocation.getLongitude());
            res.put("accuracy", (double) bestLocation.getAccuracy());
            call.resolve(res);
            return;
        }

        final Location[] currentBest = { bestLocation };
        final android.os.Handler handler = new android.os.Handler(Looper.getMainLooper());
        final Runnable[] timeoutRunnableHolder = new Runnable[1];

        final LocationListener commonListener = new LocationListener() {
            @Override
            public void onLocationChanged(Location location) {
                if (resolved[0] || location == null) return;
                if (isBetterLocation(location, currentBest[0])) {
                    currentBest[0] = location;
                }
                if (location.getAccuracy() <= 45.0f) {
                    resolved[0] = true;
                    if (timeoutRunnableHolder[0] != null) {
                        handler.removeCallbacks(timeoutRunnableHolder[0]);
                    }
                    try { lm.removeUpdates(this); } catch (Exception ignored) {}
                    JSObject res = new JSObject();
                    res.put("lat", location.getLatitude());
                    res.put("lng", location.getLongitude());
                    res.put("accuracy", (double) location.getAccuracy());
                    call.resolve(res);
                }
            }

            @Override public void onStatusChanged(String provider, int status, android.os.Bundle extras) {}
            @Override public void onProviderEnabled(String provider) {}
            @Override public void onProviderDisabled(String provider) {}
        };

        Runnable timeoutRunnable = () -> {
            if (resolved[0]) return;
            resolved[0] = true;
            try { lm.removeUpdates(commonListener); } catch (Exception ignored) {}
            Location fallback = currentBest[0];
            if (fallback != null && (System.currentTimeMillis() - fallback.getTime()) < 600000L) {
                JSObject res = new JSObject();
                res.put("lat", fallback.getLatitude());
                res.put("lng", fallback.getLongitude());
                res.put("accuracy", (double) fallback.getAccuracy());
                call.resolve(res);
            } else {
                call.reject("TIMEOUT");
            }
        };
        timeoutRunnableHolder[0] = timeoutRunnable;
        handler.postDelayed(timeoutRunnable, 6500L);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                String provider = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && lm.hasProvider(LocationManager.FUSED_PROVIDER)
                    ? LocationManager.FUSED_PROVIDER
                    : (lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ? LocationManager.GPS_PROVIDER : LocationManager.NETWORK_PROVIDER);
                lm.getCurrentLocation(provider, null, ContextCompat.getMainExecutor(context), loc -> {
                    if (resolved[0]) return;
                    if (loc != null) {
                        resolved[0] = true;
                        handler.removeCallbacks(timeoutRunnable);
                        JSObject res = new JSObject();
                        res.put("lat", loc.getLatitude());
                        res.put("lng", loc.getLongitude());
                        res.put("accuracy", (double) loc.getAccuracy());
                        call.resolve(res);
                    }
                });
            } else {
                boolean isGpsEnabled = false;
                boolean isNetworkEnabled = false;
                try { isGpsEnabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
                try { isNetworkEnabled = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) {}
                if (isNetworkEnabled) {
                    lm.requestSingleUpdate(LocationManager.NETWORK_PROVIDER, commonListener, Looper.getMainLooper());
                }
                if (isGpsEnabled) {
                    lm.requestSingleUpdate(LocationManager.GPS_PROVIDER, commonListener, Looper.getMainLooper());
                }
            }
        } catch (SecurityException e) {
            if (!resolved[0]) {
                resolved[0] = true;
                handler.removeCallbacks(timeoutRunnable);
                try { lm.removeUpdates(commonListener); } catch (Exception ignored) {}
                call.reject("PERMISSION_DENIED");
            }
        } catch (Exception e) {
            if (!resolved[0]) {
                resolved[0] = true;
                handler.removeCallbacks(timeoutRunnable);
                try { lm.removeUpdates(commonListener); } catch (Exception ignored) {}
                call.reject("TIMEOUT");
            }
        }
    }

    @PluginMethod
    public void getNetworkStatus(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) {
                ret.put("connected", false);
                ret.put("connectionType", "none");
                call.resolve(ret);
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network activeNetwork = cm.getActiveNetwork();
                if (activeNetwork != null) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(activeNetwork);
                    if (caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
                        boolean validated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                        String type = "unknown";
                        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            type = "wifi";
                        } else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) {
                            type = "cellular";
                        } else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
                            type = "ethernet";
                        }

                        ret.put("connected", true);
                        ret.put("validated", validated);
                        ret.put("connectionType", type);
                        call.resolve(ret);
                        return;
                    }
                }
            } else {
                @SuppressWarnings("deprecation")
                NetworkInfo activeNetworkInfo = cm.getActiveNetworkInfo();
                if (activeNetworkInfo != null && activeNetworkInfo.isConnected()) {
                    String type = "unknown";
                    if (activeNetworkInfo.getType() == ConnectivityManager.TYPE_WIFI) {
                        type = "wifi";
                    } else if (activeNetworkInfo.getType() == ConnectivityManager.TYPE_MOBILE) {
                        type = "cellular";
                    }
                    ret.put("connected", true);
                    ret.put("validated", true);
                    ret.put("connectionType", type);
                    call.resolve(ret);
                    return;
                }
            }

            ret.put("connected", false);
            ret.put("validated", false);
            ret.put("connectionType", "none");
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("connected", false);
            ret.put("error", e.getMessage());
            ret.put("connectionType", "none");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void getCoachMarkPrefs(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences("SkwelaCoachMarks", Context.MODE_PRIVATE);
            JSObject entries = new JSObject();
            java.util.Map<String, ?> all = prefs.getAll();
            if (all != null) {
                for (java.util.Map.Entry<String, ?> entry : all.entrySet()) {
                    Object val = entry.getValue();
                    if (val != null) {
                        entries.put(entry.getKey(), String.valueOf(val));
                    }
                }
            }
            long versionCode = 0;
            try {
                android.content.pm.PackageInfo pInfo = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    versionCode = pInfo.getLongVersionCode();
                } else {
                    @SuppressWarnings("deprecation")
                    long legacyCode = pInfo.versionCode;
                    versionCode = legacyCode;
                }
            } catch (Exception ignored) {}

            ret.put("entries", entries);
            ret.put("versionCode", versionCode);
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("success", false);
            ret.put("error", e.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void setCoachMarkPrefs(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            JSObject entries = call.getObject("entries");
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences("SkwelaCoachMarks", Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            if (entries != null) {
                java.util.Iterator<String> keys = entries.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String v = entries.optString(k, null);
                    if (v == null || v.isEmpty()) {
                        editor.remove(k);
                    } else {
                        editor.putString(k, v);
                    }
                }
            }
            editor.apply();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("success", false);
            ret.put("error", e.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void clearCoachMarkPrefs(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            String prefix = call.getString("prefix");
            Context context = getContext();
            SharedPreferences prefs = context.getSharedPreferences("SkwelaCoachMarks", Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            if (prefix == null || prefix.isEmpty()) {
                editor.clear();
            } else {
                java.util.Map<String, ?> all = prefs.getAll();
                if (all != null) {
                    for (String k : all.keySet()) {
                        if (k.startsWith(prefix)) {
                            editor.remove(k);
                        }
                    }
                }
            }
            editor.apply();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("success", false);
            ret.put("error", e.getMessage());
            call.resolve(ret);
        }
    }
}
