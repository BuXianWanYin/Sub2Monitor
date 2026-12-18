package app.sub2monitor.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.SparseIntArray;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Numeric foreground snapshot only. No background polling or account data. */
public final class MonitorWidgetProvider extends AppWidgetProvider {
    private static final String NEXT = "app.sub2monitor.mobile.WIDGET_NEXT_CODES";
    private static final int[] CELLS = {R.id.error_cell_0, R.id.error_cell_1,
            R.id.error_cell_2, R.id.error_cell_3};
    private static final int[] CODES = {R.id.code_429, R.id.code_529, R.id.error_code_2, R.id.error_code_3};
    private static final int[] VALUES = {R.id.widget_429, R.id.widget_529, R.id.error_value_2, R.id.error_value_3};
    private static final SparseIntArray pages = new SparseIntArray();
    private static WidgetSnapshot latest;

    static synchronized void publish(Context context, WidgetSnapshot snapshot) {
        if (snapshot == null || !snapshot.sameOrder(latest)) pages.clear();
        latest = snapshot;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, MonitorWidgetProvider.class)));
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (!NEXT.equals(intent.getAction())) {
            super.onReceive(context, intent);
            return;
        }
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID || manager == null) return;
        synchronized (MonitorWidgetProvider.class) {
            if (latest != null && latest.pages() > 1) pages.put(id, (pages.get(id) + 1) % latest.pages());
            update(context, manager, new int[]{id});
        }
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }

    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager,
                                                     int id, Bundle options) {
        update(context, manager, new int[]{id});
    }

    @Override public void onDeleted(Context context, int[] ids) {
        synchronized (MonitorWidgetProvider.class) {
            for (int id : ids) pages.delete(id);
        }
    }

    @Override public void onDisabled(Context context) {
        synchronized (MonitorWidgetProvider.class) {
            latest = null;
            pages.clear();
        }
    }

    private static synchronized void update(Context context, AppWidgetManager manager, int[] ids) {
        if (ids == null || ids.length == 0) return;
        if (latest != null && !WidgetSnapshot.isFresh(System.currentTimeMillis(), latest.at)) {
            latest = null;
            pages.clear();
        }
        for (int id : ids) manager.updateAppWidget(id, render(context, latest, id, pages.get(id)));
    }

    static RemoteViews render(Context context, WidgetSnapshot s) {
        return render(context, s, AppWidgetManager.INVALID_APPWIDGET_ID, 0);
    }

    private static RemoteViews render(Context context, WidgetSnapshot s, int id, int page) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.monitor_widget);
        Intent open = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent launch = PendingIntent.getActivity(context, 112,
                open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        view.setOnClickPendingIntent(R.id.widget_root, launch);
        String period = s == null ? context.getString(R.string.widget_last_window)
                : context.getString(R.string.widget_period, s.minutes);
        view.setTextViewText(R.id.widget_window, period);
        boolean paged = s != null && s.pages() > 1;
        view.setViewVisibility(R.id.widget_page, paged ? View.VISIBLE : View.GONE);
        if (paged) {
            Intent next = new Intent(context, MonitorWidgetProvider.class).setAction(NEXT)
                    .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            view.setOnClickPendingIntent(R.id.widget_period_cell, PendingIntent.getBroadcast(context, id,
                    next, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
            view.setTextViewText(R.id.widget_page, context.getString(R.string.widget_next, page + 1, s.pages()));
            view.setContentDescription(R.id.widget_period_cell,
                    context.getString(R.string.widget_next_desc, period, page + 1, s.pages()));
        } else {
            // Launchers can reuse an existing view including its old click listeners.
            view.setOnClickPendingIntent(R.id.widget_period_cell, launch);
            view.setTextViewText(R.id.widget_page, "");
            view.setContentDescription(R.id.widget_period_cell, period);
        }

        for (int slot = 0; slot < CELLS.length; slot++) {
            int i = page * WidgetSnapshot.PAGE_SIZE + slot;
            boolean visible = s == null ? i < 2 : i < s.size();
            boolean valid = visible && s != null;
            String code = valid ? Integer.toString(s.code(i)) : s == null && visible ? (i == 0 ? "429" : "529") : "";
            long value = valid ? s.value(i) : -1;
            boolean alarm = valid && s.alarm(i);
            view.setViewVisibility(CELLS[slot], visible ? View.VISIBLE : View.GONE);
            view.setTextViewText(CODES[slot], code);
            view.setTextViewText(VALUES[slot], WidgetSnapshot.compact(value));
            view.setTextColor(CODES[slot], context.getColor(alarm ? R.color.widget_danger : R.color.widget_dim));
            view.setTextColor(VALUES[slot], context.getColor(alarm ? R.color.widget_danger : R.color.widget_ink));
            String exact = value < 0 ? context.getString(R.string.widget_missing) : Long.toString(value);
            view.setContentDescription(CELLS[slot], valid
                    ? context.getString(R.string.widget_reading, code, exact, s.covered(i), s.online) : "");
        }
        if (s == null) {
            view.setTextViewText(R.id.widget_time, context.getString(R.string.widget_launch));
            view.setTextViewText(R.id.widget_online, context.getString(R.string.widget_idle));
            view.setTextColor(R.id.widget_online, context.getColor(R.color.widget_dim));
            view.setTextColor(R.id.widget_capacity, context.getColor(R.color.widget_ink));
            for (int field : new int[]{R.id.widget_users, R.id.widget_capacity}) {
                view.setTextViewText(field, context.getString(R.string.widget_dash));
            }
            return view;
        }
        String time = new SimpleDateFormat("MM-dd HH:mm:ss", Locale.US).format(new Date(s.at));
        view.setTextViewText(R.id.widget_time, context.getString(R.string.widget_stamp, time));
        view.setTextViewText(R.id.widget_online,
                context.getString(R.string.widget_ratio, s.online, s.total));
        view.setTextColor(R.id.widget_online, context.getColor(
                s.online == s.total ? R.color.widget_good : R.color.widget_warn));
        view.setTextViewText(R.id.widget_users, WidgetSnapshot.compact(s.users));
        view.setTextViewText(R.id.widget_capacity, context.getString(R.string.widget_capacity_value,
                WidgetSnapshot.compact(s.available), WidgetSnapshot.compact(s.need)));
        view.setTextColor(R.id.widget_capacity, context.getColor(
                s.shortage() ? R.color.widget_danger : R.color.widget_ink));
        return view;
    }
}
