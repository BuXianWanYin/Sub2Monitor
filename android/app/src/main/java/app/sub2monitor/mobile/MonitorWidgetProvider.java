package app.sub2monitor.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.content.res.Configuration;
import android.graphics.Color;
import android.util.TypedValue;
import android.util.SparseIntArray;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Renders in-process snapshots only. No polling or account data in the provider. */
public class MonitorWidgetProvider extends AppWidgetProvider {
    static final String REFRESH = "app.sub2monitor.mobile.WIDGET_REFRESH";
    private static final String NEXT = "app.sub2monitor.mobile.WIDGET_NEXT_CODES";
    private static final int[] CELLS = {R.id.error_cell_0, R.id.error_cell_1,
            R.id.error_cell_2, R.id.error_cell_3};
    private static final int[] CODES = {R.id.code_429, R.id.code_529, R.id.error_code_2, R.id.error_code_3};
    private static final int[] VALUES = {R.id.widget_429, R.id.widget_529, R.id.error_value_2, R.id.error_value_3};
    private static final SparseIntArray pages = new SparseIntArray();
    private static WidgetSnapshot latest;
    private static final Class<?>[] PROVIDERS = {SmallMonitorWidgetProvider.class,
            MonitorWidgetProvider.class, LargeMonitorWidgetProvider.class, WideMonitorWidgetProvider.class};

    static synchronized void publish(Context context, WidgetSnapshot snapshot) {
        if (snapshot == null || !snapshot.sameOrder(latest)) pages.clear();
        latest = snapshot;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        for (Class<?> provider : PROVIDERS)
            update(context, manager, manager.getAppWidgetIds(new ComponentName(context, provider)));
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
            pages.put(id, pages.get(id) + 1);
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
            for (int id : ids) {
                pages.delete(id);
                WidgetConfigureActivity.forget(context, id);
            }
        }
    }

    // Disabling one provider must not evict the other sizes' samples.
    static synchronized WidgetSnapshot current() {
        if (latest != null && !WidgetSnapshot.isFresh(System.currentTimeMillis(), latest.at)) {
            latest = null;
            pages.clear();
        }
        return latest;
    }

    static synchronized void refresh(Context context, AppWidgetManager manager, int id) {
        pages.delete(id);
        update(context, manager, new int[]{id});
    }

    private static synchronized void update(Context context, AppWidgetManager manager, int[] ids) {
        if (ids == null || ids.length == 0) return;
        WidgetSnapshot root = current();
        for (int id : ids) {
            android.appwidget.AppWidgetProviderInfo info = manager.getAppWidgetInfo(id);
            if (info == null) continue;
            Bundle options = manager.getAppWidgetOptions(id);
            String provider = info.provider.getClassName();
            boolean small = provider.equals(SmallMonitorWidgetProvider.class.getName());
            boolean wide = provider.equals(WideMonitorWidgetProvider.class.getName());
            boolean large = wide || provider.equals(LargeMonitorWidgetProvider.class.getName());
            boolean land = context.getResources().getConfiguration().orientation
                    == Configuration.ORIENTATION_LANDSCAPE;
            int width = options.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH
                    : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
            int height = options.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT
                    : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
            if (width <= 0) width = small ? 140 : wide ? 530 : 280;
            if (height <= 0) height = large ? 250 : 110;
            manager.updateAppWidget(id, render(context, root, id, width, height));
        }
    }

    private static void show(RemoteViews view, int field, boolean visible) {
        view.setViewVisibility(field, visible ? View.VISIBLE : View.GONE);
    }

    private static void size(RemoteViews view, int field, int sp) {
        view.setTextViewTextSize(field, TypedValue.COMPLEX_UNIT_SP, sp);
    }

    private static String money(Context c, WidgetSnapshot sample, boolean hidden) {
        if (hidden || sample == null || sample.today < 0) return "";
        String amount = String.format(Locale.US, "%,.2f", sample.today);
        return c.getString(R.string.widget_cost, amount);
    }

    private static String throughput(long n) {
        if (n < 1000) return WidgetSnapshot.compact(n);
        double value = n;
        int i = 0;
        String[] suffix = {"", "K", "M", "B", "T", "P"};
        while (value >= 999.995 && i + 1 < suffix.length) { value /= 1000; i++; }
        return new java.text.DecimalFormat("0.##", java.text.DecimalFormatSymbols.getInstance(Locale.US))
                .format(value) + suffix[i];
    }

    private static String capacity(Context c, WidgetSnapshot s) {
        return c.getString(R.string.widget_available,
                WidgetSnapshot.compact(s.available), WidgetSnapshot.compact(s.need));
    }

    private static int accent(Context c, WidgetSnapshot s, int position) {
        if (s != null && !s.color.isEmpty()) {
            int color = Color.parseColor(s.color);
            if ((c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES) {
                float[] hsv = new float[3];
                Color.colorToHSV(color, hsv);
                hsv[1] = Math.min(hsv[1], .75f);
                hsv[2] = Math.max(hsv[2], .97f);
                return Color.HSVToColor(hsv);
            }
            return color;
        }
        return c.getColor(position == 0 ? R.color.widget_green
                : position == 2 ? R.color.widget_violet : R.color.widget_blue);
    }

    private static void chart(RemoteViews view, int field, WidgetSnapshot sample, int color,
                              int width, int height) {
        boolean available = sample != null && sample.points.length > 0;
        show(view, field, available);
        view.setImageViewBitmap(field, available
                ? WidgetChart.draw(sample.points, color, width, height) : null);
    }

    private static RemoteViews row(Context context, WidgetSnapshot.Site site, int index,
                                   int width, int height, long now) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_site_row);
        WidgetSnapshot s = site.fresh(now);
        int color = accent(context, s, index);
        String users = s == null ? context.getString(R.string.widget_offline) : WidgetSnapshot.compact(s.users);
        String available = s == null ? "" : capacity(context, s);
        row.setTextViewText(R.id.row_name, site.name);
        row.setTextColor(R.id.row_marker, color);
        row.setTextViewText(R.id.row_users, users);
        row.setTextViewText(R.id.row_capacity, available);
        row.setTextColor(R.id.row_capacity, context.getColor(s != null && s.shortage()
                ? R.color.widget_danger : R.color.widget_dim));
        size(row, R.id.row_name, height >= 40 ? 16 : 12);
        show(row, R.id.row_capacity, height >= 34 && s != null);
        String stamp = s == null ? "" : new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date(s.at));
        row.setContentDescription(R.id.row_root, context.getString(R.string.widget_row_desc,
                site.name, users, available, stamp));
        chart(row, R.id.row_graph, s, color, width * 52 / 100, Math.min(68, height - 4));
        // Keep the numeric column aligned even without a sparkline.
        row.setViewVisibility(R.id.row_graph, s == null || s.points.length == 0
                ? View.INVISIBLE : View.VISIBLE);
        return row;
    }

    static RemoteViews render(Context context, WidgetSnapshot root) {
        return render(context, root, AppWidgetManager.INVALID_APPWIDGET_ID, 280, 150);
    }

    static RemoteViews render(Context context, WidgetSnapshot root, int id, int width, int height) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.monitor_widget);
        Intent open = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent launch = PendingIntent.getActivity(context, 112,
                open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        view.setOnClickPendingIntent(R.id.widget_root, launch);
        Intent refresh = new Intent(context, MainActivity.class).setAction(REFRESH)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        view.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getActivity(context, 113,
                refresh, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        Intent edit = new Intent(context, WidgetConfigureActivity.class)
                .setAction(AppWidgetManager.ACTION_APPWIDGET_CONFIGURE)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        view.setOnClickPendingIntent(R.id.widget_configure, PendingIntent.getActivity(context, id,
                edit, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        String key = WidgetConfigureActivity.site(context, id);
        boolean all = key.isEmpty();
        long now = System.currentTimeMillis();
        WidgetSnapshot.Site site = root == null || all ? null : root.find(key);
        WidgetSnapshot s = all ? root : site == null ? null : site.fresh(now);
        boolean small = width < 215;
        boolean large = !small && height >= 200;
        boolean wide = large && width >= 480;
        boolean list = s != null && all && !small && s.sites.size() > 1;
        boolean hero = s != null && (!list || wide);
        boolean codes = s != null && !small && height >= (list ? 152 : 134);
        String cost = money(context, s, WidgetConfigureActivity.hidden(context, id));
        boolean summary = list && !wide && (large || !cost.isEmpty() || height >= 128);

        boolean logo = width >= 260;
        show(view, R.id.widget_logo, logo);
        view.setViewPadding(R.id.widget_title, logo ? Math.round(5 * context.getResources()
                .getDisplayMetrics().density) : 0, 0, 0, 0);
        view.setTextViewText(R.id.widget_title, all ? context.getString(R.string.widget_title)
                : site == null ? context.getString(R.string.widget_pending) : site.name);
        show(view, R.id.widget_body, s != null);
        show(view, R.id.widget_empty, s == null);
        view.setTextViewText(R.id.widget_empty, context.getString(site != null && s == null
                ? R.string.widget_offline : R.string.widget_launch));
        show(view, R.id.widget_online, all && !small && s != null);
        show(view, R.id.widget_time, !small && s != null);
        show(view, R.id.widget_small_time, small && s != null);
        show(view, R.id.widget_summary, summary);
        show(view, R.id.widget_rows, list);
        show(view, R.id.widget_hero, hero);
        show(view, R.id.widget_codes, codes);
        view.removeAllViews(R.id.widget_rows);
        if (s != null) {
            String time = new SimpleDateFormat("HH:mm:ss",
                    Locale.US).format(new Date(s.at));
            String stamp = context.getString(R.string.widget_stamp, time);
            view.setTextViewText(R.id.widget_time, width >= 300 ? stamp : time);
            view.setTextViewText(R.id.widget_small_time, stamp);
            view.setTextViewText(R.id.widget_online, context.getString(R.string.widget_ratio, s.online, s.total));
            view.setTextColor(R.id.widget_online, context.getColor(
                    s.online == s.total ? R.color.widget_good : R.color.widget_warn));
            String users = WidgetSnapshot.compact(s.users);
            String available = capacity(context, s);
            int status = context.getColor(s.shortage() ? R.color.widget_danger : R.color.widget_ink);
            if (summary) {
                view.setTextViewText(R.id.widget_total, context.getString(R.string.widget_summary, users));
                size(view, R.id.widget_total, large ? 16 : 11);
                size(view, R.id.widget_available, large ? 13 : 11);
                size(view, R.id.widget_total_cost, width < 310 ? 10 : 11);
                view.setTextViewText(R.id.widget_available, available);
                view.setTextColor(R.id.widget_available, status);
                view.setViewPadding(R.id.widget_summary, 0, large ? 10 : 0, 0, large ? 10 : 0);
            }
            int bodyHeight = height - 36 - (codes ? 30 : 0) - (summary ? (large ? 31 : 14) : 0);
            if (hero) {
                size(view, R.id.widget_users, large ? 32 : height < 130 ? 18 : 26);
                size(view, R.id.widget_capacity, large ? 14 : 11);
                view.setTextViewText(R.id.widget_users, users);
                size(view, R.id.widget_cost, large ? 15 : 11);
                view.setTextViewText(R.id.widget_capacity, available);
                view.setTextColor(R.id.widget_capacity, status);
                boolean traffic = large && (s.rpm >= 0 || s.tpm >= 0);
                boolean tokens = large && s.tokens >= 0;
                show(view, R.id.widget_traffic, traffic);
                show(view, R.id.widget_tokens, tokens);
                view.setTextViewText(R.id.widget_traffic, context.getString(R.string.widget_traffic,
                        throughput(s.rpm), throughput(s.tpm)));
                view.setTextViewText(R.id.widget_tokens, context.getString(R.string.widget_tokens,
                        throughput(s.tokens)));
                show(view, R.id.widget_wait, s.points.length == 0);
                int chartHeight = bodyHeight - (large ? 55 : 39) - (small ? 13 : 0)
                        - (cost.isEmpty() ? 0 : 14) - (traffic ? 14 : 0) - (tokens ? 14 : 0);
                WidgetSnapshot seriesColor = all && s.sites.size() == 1 ? s.sites.get(0).sample : s;
                chart(view, R.id.widget_graph, s, accent(context, seriesColor, 0),
                        list ? width * 37 / 100 : width - 24, chartHeight);
            }
            if (list) {
                int count = Math.min(3, s.sites.size());
                int rowWidth = wide ? width * 60 / 100 : width - 24;
                int gap = wide ? Math.round(18 * context.getResources().getDisplayMetrics().density) : 0;
                view.setViewPadding(R.id.widget_rows, gap, 0, 0, 0);
                for (int i = 0; i < count; i++)
                    view.addView(R.id.widget_rows, row(context, s.sites.get(i), i, rowWidth, bodyHeight / count, now));
            }
        }
        // Also clear hidden TextViews, as launchers may reapply into an old hierarchy.
        show(view, R.id.widget_cost, hero && !cost.isEmpty());
        show(view, R.id.widget_total_cost, summary && !cost.isEmpty());
        view.setTextViewText(R.id.widget_cost, hero ? cost : "");
        view.setTextViewText(R.id.widget_total_cost, summary ? cost : "");

        int page = s == null ? 0 : pages.get(id) % s.pages();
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
        return view;
    }
}
