package com.servicehunt.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static final String ALERT_CHANNEL_ID = "service_hunt_alerts_v3";
    public static final String GENERAL_CHANNEL_ID = "service_hunt_general_v2";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createBookingAlarmChannels();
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
