package app.sub2monitor.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.lang.ref.WeakReference;

/** One user-started, non-restarting data sync session, sharing the app's existing sampler. */
public final class WidgetMonitorService extends Service {
    static final String REQUEST = "requestId";
    private static final String STOP = "app.sub2monitor.mobile.STOP_MONITOR";
    private static final String CHANNEL = "widget_sync";
    private static final int NOTIFICATION = 114;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timer = this::schedule;
    private final BroadcastReceiver powerChanges = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { schedule(); }
    };
    private WeakReference<MonitorWidgetPlugin> owner = new WeakReference<>(null);
    private MonitorCadence cadence;
    private boolean listening;

    static boolean notificationsEnabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    private Notification notification(int interval) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,
                    getString(R.string.monitor_channel), NotificationManager.IMPORTANCE_LOW);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN)
                        .addCategory(Intent.CATEGORY_LAUNCHER), flags);
        PendingIntent stop = PendingIntent.getService(this, 0,
                new Intent(this, WidgetMonitorService.class).setAction(STOP), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.widget_refresh)
                .setContentTitle(getString(R.string.monitor_title))
                .setContentText(getString(R.string.monitor_message, interval))
                .setContentIntent(open).setDeleteIntent(stop)
                .setOnlyAlertOnce(true).setOngoing(true).setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .addAction(0, getString(R.string.monitor_stop), stop)
                .build();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || STOP.equals(intent.getAction())) {
            stopNow();
            return START_NOT_STICKY;
        }
        MonitorWidgetPlugin plugin = MonitorWidgetPlugin.starting(intent.getIntExtra(REQUEST, 0));
        if (plugin == null) {
            // Canceled before delivery, or the Activity was destroyed.
            if (cadence == null) stopSelf(startId);
            return START_NOT_STICKY;
        }
        try {
            int interval = plugin.requestedInterval();
            ServiceCompat.startForeground(this, NOTIFICATION, notification(interval),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            if (!listening) {
                IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
                filter.addAction(Intent.ACTION_SCREEN_OFF);
                filter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
                ContextCompat.registerReceiver(this, powerChanges, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
                listening = true;
            }
            owner = new WeakReference<>(plugin);
            cadence = new MonitorCadence(interval, SystemClock.elapsedRealtime());
            plugin.started(this);
            schedule();
        } catch (RuntimeException denied) {
            plugin.failStart("系统未允许桌面刷新，请检查通知权限和后台运行限制。");
            stopNow();
        }
        return START_NOT_STICKY;
    }

    // Handler does not wake a sleeping device. Re-evaluate the rate on every tick as
    // well as on screen/power changes, including a delayed broadcast after idle.
    private void schedule() {
        if (cadence == null) return;
        handler.removeCallbacks(timer);
        MonitorWidgetPlugin plugin = owner.get();
        if (plugin == null || !notificationsEnabled(this)) {
            stopNow();
            return;
        }
        PowerManager power = getSystemService(PowerManager.class);
        int seconds = cadence.seconds(power.isInteractive(), power.isPowerSaveMode());
        long now = SystemClock.elapsedRealtime();
        if (cadence.remaining(now, seconds) == 0) {
            plugin.tick(seconds);
            cadence.sampled(now);
        }
        handler.postDelayed(timer, cadence.remaining(now, seconds));
    }

    private void release() {
        handler.removeCallbacks(timer);
        cadence = null;
        if (listening) {
            unregisterReceiver(powerChanges);
            listening = false;
        }
        MonitorWidgetPlugin plugin = owner.get();
        owner.clear();
        if (plugin != null) plugin.stopped(this);
    }

    void stopNow() {
        release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onTimeout(int startId, int fgsType) { stopNow(); }

    @Override public void onDestroy() {
        release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
