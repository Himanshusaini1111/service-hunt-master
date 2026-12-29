package com.servicehunt.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static final String ALERT_CHANNEL_ID = "service_hunt_alerts_v3";
    public static final String GENERAL_CHANNEL_ID = "service_hunt_general_v2";
    private static final int STATUS_BAR_BG_COLOR = 0xFFEFF2FF; // Matches .sh-navbar seamlessly

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureSystemBarsAndInsets();
        createBookingAlarmChannels();
    }

    @Override
    public void onResume() {
        super.onResume();
        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            ViewCompat.requestApplyInsets(contentView);
        }
    }

    /**
     * Prevents Android 15/16 edge-to-edge mode from overlapping the phone status bar
     * (clock, battery, notch) or bottom gesture/navigation bar with the app navbar/content.
     * Note: Capacitor 8 SystemBars plugin insetsHandling is set to "disable" in capacitor.config.json
     * so this listener is the single owner of system bar & keyboard insets.
     */
    @SuppressWarnings("deprecation")
    private void configureSystemBarsAndInsets() {
        Window window = getWindow();
        if (window != null) {
            window.setStatusBarColor(STATUS_BAR_BG_COLOR);
            window.setNavigationBarColor(0xFFFFFFFF);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                // Dark icons on light lavender status bar & light bottom bar
                controller.setAppearanceLightStatusBars(true);
                controller.setAppearanceLightNavigationBars(true);
            }
        }

        View contentView = findViewById(android.R.id.content);
        if (contentView != null) {
            contentView.setBackgroundColor(STATUS_BAR_BG_COLOR);
            ViewCompat.setOnApplyWindowInsetsListener(contentView, (view, windowInsets) -> {
                Insets systemInsets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets imeInsets = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomPadding = Math.max(systemInsets.bottom, imeInsets.bottom);
                view.setPadding(
                    systemInsets.left,
                    systemInsets.top,
                    systemInsets.right,
                    bottomPadding
                );
                return WindowInsetsCompat.CONSUMED;
            });
            contentView.post(() -> ViewCompat.requestApplyInsets(contentView));
        }
    }

    private void createBookingAlarmChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        // Remove older channels so devices switch cleanly to the new USAGE_ALARM channel
        try {
            manager.deleteNotificationChannel("service_hunt_alerts");
            manager.deleteNotificationChannel("service_hunt_alerts_v2");
        } catch (Exception ignored) {
        }

        // High-priority booking & helper work alarm channel using USAGE_ALARM audio stream
        NotificationChannel alarmChannel = new NotificationChannel(
            ALERT_CHANNEL_ID,
            "Booking & Work Alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        alarmChannel.setDescription("Loud alarms for new bookings and assigned helper jobs even when app is closed");
        alarmChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        alarmChannel.enableVibration(true);
        alarmChannel.setVibrationPattern(new long[] { 0, 500, 250, 500, 250, 500 });
        alarmChannel.enableLights(true);
        alarmChannel.setLightColor(0xFF1976D2);
        alarmChannel.setBypassDnd(true);
        alarmChannel.setShowBadge(true);

        AudioAttributes alarmAudio = new AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_ALARM)
            .build();
        Uri alarmSoundUri = Uri.parse(
            ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + getPackageName() + "/raw/booking_alarm"
        );
        alarmChannel.setSound(alarmSoundUri, alarmAudio);
        manager.createNotificationChannel(alarmChannel);

        // Standard updates channel
        NotificationChannel generalChannel = new NotificationChannel(
            GENERAL_CHANNEL_ID,
            "General Updates",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        generalChannel.setDescription("General Service Hunt notifications");
        generalChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(generalChannel);
    }
}
