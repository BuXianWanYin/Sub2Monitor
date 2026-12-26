package app.sub2monitor.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.content.res.Configuration;
import android.graphics.Color;
import android.util.TypedValue;
import android.util.SparseIntArray;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Locale;

/** Renders snapshots and forwards explicit taps. No polling or credentials here. */
public class MonitorWidgetProvider extends AppWidgetProvider {
    static final String REFRESH = "app.sub2monitor.mobile.WIDGET_REFRESH";
    static final String IN_PLACE = "app.sub2monitor.mobile.WIDGET_IN_PLACE";
    private static final String NEXT = "app.sub2monitor.mobile.WIDGET_NEXT_CODES";
    private static final int[] CELLS = {R.id.error_cell_0, R.id.error_cell_1,
            R.id.error_cell_2, R.id.error_cell_3};
    private static final int[] CODES = {R.id.code_429, R.id.code_529, R.id.error_code_2, R.id.error_code_3};
    private static final int[] VALUES = {R.id.widget_429, R.id.widget_529, R.id.error_value_2, R.id.error_value_3};
    private static final SparseIntArray pages = new SparseIntArray();
    private static final String[] RATE_UNITS = {"", "K", "M", "B", "T", "P"};
    private static WidgetSnapshot latest;
    private static final Handler expiry = new Handler(Looper.getMainLooper());
    private static Runnable clearExpired;
    private static final Class<?>[] PROVIDERS = {SmallMonitorWidgetProvider.class,
            MonitorWidgetProvider.class, LargeMonitorWidgetProvider.class, WideMonitorWidgetProvider.class};

    static synchronized void publish(Context context, WidgetSnapshot snapshot) {
        if (snapshot == null || !snapshot.sameOrder(latest)) pages.clear();
        latest = snapshot;
        // The launcher retains RemoteViews even when the sampler is idle.
        // A single non-waking timeout removes the last stale frame while this
        // process is alive. It never starts network work or opens the app.
        if (clearExpired != null) expiry.removeCallbacks(clearExpired);
        clearExpired = null;
        if (snapshot != null) {
            long now = System.currentTimeMillis();
            if (WidgetSnapshot.isFresh(now, snapshot.at)) {
                Context app = context.getApplicationContext();
                // Do not pin the full snapshot in the timeout after current() evicts it.
                clearExpired = new Runnable() {
                    @Override public void run() {
                        synchronized (MonitorWidgetProvider.class) {
                            if (clearExpired == this) rebind(app);
                        }
                    }
                };
                expiry.postDelayed(clearExpired, WidgetSnapshot.MAX_AGE_MS - (now - snapshot.at));
            } else {
                latest = null;
                pages.clear();
            }
        }
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        for (Class<?> provider : PROVIDERS)
            update(context, manager, manager.getAppWidgetIds(new ComponentName(context, provider)));
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (IN_PLACE.equals(intent.getAction())) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
            if (id == AppWidgetManager.INVALID_APPWIDGET_ID) {
                // Older launcher snapshots used one shared foreground-service action.
                // Never guess a station or start a network request from such a tap.
                if (!MonitorWidgetPlugin.refreshInPlace()) rebind(context);
            } else {
                WidgetManualRefresh.request(context, id, goAsync());
            }
            return;
        }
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

    static synchronized void rebind(Context context) {
        // A launcher may retain an old PendingIntent after process death.
        // Rebuild from memory only; never launch a service from a broadcast.
        try { publish(context, current()); }
        catch (RuntimeException ignored) { /* Retry at the next authorized publish. */ }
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
        while (value >= 999.995 && i + 1 < RATE_UNITS.length) { value /= 1000; i++; }
        return WidgetSnapshot.decimal(value, true) + RATE_UNITS[i];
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
        if (available) view.setImageViewBitmap(field, WidgetChart.draw(sample.points, color, width, height));
        else view.setImageViewResource(field, 0);
    }

    private static String cash(double value) {
        return value < 0 ? "" : String.format(Locale.US, "$%,.2f", value);
    }

    private static String percent(double value, boolean decimal) {
        if (value < 0) return "—";
        return String.format(Locale.US, decimal ? "%.2f%%" : "%.0f%%", value);
    }

    private static String latency(long ms) {
        if (ms < 0) return "—";
        if (ms < 1000) return ms + "ms";
        if (ms >= 1000000) return "999+s";
        return WidgetSnapshot.decimal(ms / 1000.0, ms < 100000) + "s";
    }

    private static void text(RemoteViews v, int field, String value) {
        v.setTextViewText(field, value);
        show(v, field, !value.isEmpty());
    }

    private static void ring(Context c, RemoteViews v, int field, double value) {
        int ink = c.getColor(value >= 90 ? R.color.widget_ring_hot
                : value >= 80 ? R.color.widget_ring_warn : R.color.widget_ring_ok);
        v.setImageViewBitmap(field, WidgetChart.ring(value, ink));
    }

    private static String stats(Context c, RemoteViews v, WidgetSnapshot sample, boolean single) {
        double cpu = sample.cpu, ram = sample.ram, sla = sample.sla;
        String cpuText = "CPU " + percent(cpu, false), ramText = "RAM " + percent(ram, false);
        String slaText = "SLA " + percent(sla, true);
        String ttft = "TTFT " + latency(sample.ttft);
        ring(c, v, single ? R.id.single_cpu_ring : R.id.row_cpu_ring, cpu);
        ring(c, v, single ? R.id.single_ram_ring : R.id.row_ram_ring, ram);
        v.setTextViewText(single ? R.id.single_cpu : R.id.row_cpu, cpuText);
        v.setTextViewText(single ? R.id.single_ram : R.id.row_ram, ramText);
        int slaId = single ? R.id.single_sla : R.id.row_sla;
        v.setTextViewText(slaId, slaText);
        v.setTextColor(slaId, c.getColor(sla < 0 || sla >= 95 ? R.color.widget_ink
                : sla < 90 ? R.color.widget_danger : R.color.widget_warn));
        v.setTextViewText(single ? R.id.single_ttft : R.id.row_ttft, ttft);
        return "，" + cpuText + "，" + ramText + "，" + slaText + "，" + ttft;
    }

    private static String flow(Context c, WidgetSnapshot sample) {
        return c.getString(R.string.widget_traffic, throughput(sample.rpm), throughput(sample.tpm));
    }

    private static RemoteViews row(Context context, WidgetSnapshot.Site site, int index,
                                   int width, int height, long now, boolean wide, boolean hidden, boolean columns) {
        RemoteViews row = new RemoteViews(context.getPackageName(),
                columns ? R.layout.widget_site_column : R.layout.widget_site_row);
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
        boolean details = s != null && (columns || height >= 44 && width >= 222);
        boolean finance = s != null && (columns || wide && height >= 56 && width >= 368);
        boolean rate = details && (height >= 53 || height >= 45 && width >= 250);
        boolean amounts = !columns && !finance && s != null && !hidden && width >= 250 &&
                height >= 69 && (s.today >= 0 || s.lifetime >= 0);
        size(row, R.id.row_name, height >= 60 ? 15 : details && height < 53 ? 10 : 11);
        show(row, R.id.row_capacity, height >= 34 && s != null);
        String stamp = s == null ? "" : WidgetSnapshot.time(s.at);
        String description = context.getString(R.string.widget_row_desc, site.name, users, available, stamp);
        show(row, R.id.row_stats, details);
        if (details) description += stats(context, row, s, false);
        String rateText = rate ? flow(context, s) : "";
        text(row, R.id.row_rate, rateText);
        if (rate) description += "，" + rateText;
        show(row, R.id.row_finance, finance);
        if (!columns) show(row, R.id.row_amounts, amounts);
        if (finance || amounts) {
            String today = money(context, s, hidden);
            String lifetime = hidden || s.lifetime < 0 ? "" : "累计 " + cash(s.lifetime);
            String tokens = s.tokens < 0 ? "" : "Token " + throughput(s.tokens);
            text(row, amounts ? R.id.row_today_compact : R.id.row_today, today);
            text(row, amounts ? R.id.row_lifetime_compact : R.id.row_lifetime, lifetime);
            if (finance) text(row, R.id.row_tokens, tokens);
            description += " " + today + " " + lifetime + (finance ? " " + tokens : "");
        }
        row.setContentDescription(R.id.row_root, description);
        chart(row, R.id.row_graph, s, color, columns ? width - 24 : (width - 24) * (finance ? 38 : 56) / 100,
                columns ? height - 169 : Math.min(90, height - 4 - (rate ? 14 : 0)
                        - (details ? 19 : 0) - (amounts ? 16 : 0)));
        row.setViewVisibility(R.id.row_graph, s == null || s.points.length == 0
                ? View.INVISIBLE : View.VISIBLE);
        return row;
    }

    static RemoteViews render(Context context, WidgetSnapshot root) {
        return render(context, root, AppWidgetManager.INVALID_APPWIDGET_ID, 280, 150);
    }

    static PendingIntent refreshAction(Context context, int id) {
        Intent action = new Intent(context, MonitorWidgetProvider.class)
                .setAction(IN_PLACE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        return PendingIntent.getBroadcast(context, id, action,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static RemoteViews render(Context context, WidgetSnapshot root, int id, int width, int height) {
        return render(context, root, id, width, height, WidgetManualRefresh.status(id));
    }

    static RemoteViews render(Context context, WidgetSnapshot root, int id, int width, int height, String statusText) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.monitor_widget);
        String key = WidgetConfigureActivity.site(context, id);
        boolean all = key.isEmpty();
        Intent open = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (!all) open.putExtra("widgetSite", key);
        // Extras do not participate in PendingIntent identity. Use one request code per instance.
        PendingIntent launch = PendingIntent.getActivity(context, id,
                open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        view.setOnClickPendingIntent(R.id.widget_root, launch);
        view.setOnClickPendingIntent(R.id.widget_refresh, refreshAction(context, id));
        Intent edit = new Intent(context, WidgetConfigureActivity.class)
                .setAction(AppWidgetManager.ACTION_APPWIDGET_CONFIGURE)
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        view.setOnClickPendingIntent(R.id.widget_configure, PendingIntent.getActivity(context, id,
                edit, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        long now = System.currentTimeMillis();
        if (root != null && !WidgetSnapshot.isFresh(now, root.at)) root = null;
        WidgetSnapshot.Site site = all ? null : WidgetManualRefresh.individual(key, root);
        WidgetSnapshot s = all ? root : site == null ? null : site.fresh(now);
        boolean small = width < 235;
        boolean large = !small && height >= 200;
        boolean wide = large && width >= 480;
        boolean list = s != null && all && !small && s.sites.size() > 1;
        boolean columns = wide && list && height >= 316
                && (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
        boolean hero = s != null && (!list || wide && !columns);
        boolean codes = s != null && height >= (small ? 186 : list ? 152 : 134);
        boolean hidden = WidgetConfigureActivity.hidden(context, id);
        String cost = money(context, s, hidden);
        String lifetime = hidden || s == null || s.lifetime < 0 ? "" : "累计 " + cash(s.lifetime);
        boolean footer = !small && (!wide || columns) && s != null && height >= (list ? 144 : 110);
        String token = s == null || s.tokens < 0 ? "" : "Token " + throughput(s.tokens);
        footer &= !token.isEmpty() || !cost.isEmpty() || !lifetime.isEmpty();
        WidgetSnapshot detail = all && root != null && root.total == 1 && root.sites.size() == 1
                ? root.sites.get(0).fresh(now) : all ? null : s;
        boolean single = !small && !list && detail != null && height >= 110;
        boolean summary = list && (!wide || columns) && (large || !cost.isEmpty() || height >= 128);

        boolean feedback = statusText != null && !statusText.isEmpty();
        boolean busy = context.getString(R.string.widget_refresh_busy).equals(statusText);
        boolean success = feedback && statusText.matches("[0-9]{2}:[0-9]{2}:[0-9]{2}");
        boolean logo = width >= 260;
        show(view, R.id.widget_refresh_icon, !busy);
        show(view, R.id.widget_progress, busy);
        boolean tiny = width < 146;
        text(view, R.id.widget_tiny_feedback, feedback && tiny ? statusText : "");
        text(view, R.id.widget_feedback, feedback && !tiny ? statusText : "");
        view.setTextColor(tiny ? R.id.widget_tiny_feedback : R.id.widget_feedback,
                context.getColor(busy ? R.color.widget_blue : success ? R.color.widget_good : R.color.widget_warn));
        view.setContentDescription(R.id.widget_refresh, feedback
                ? context.getString(R.string.widget_refresh_status, statusText)
                : context.getString(R.string.widget_refresh));
        // Reuse the header, not the graph or value rows, while a note is visible.
        show(view, R.id.widget_title, !small || !feedback);
        show(view, R.id.widget_logo, logo);
        view.setViewPadding(R.id.widget_title, logo ? Math.round(5 * context.getResources()
                .getDisplayMetrics().density) : 0, 0, 0, 0);
        view.setTextViewText(R.id.widget_title, all ? context.getString(R.string.widget_title)
                : site == null ? context.getString(R.string.widget_pending) : site.name);
        show(view, R.id.widget_body, s != null);
        show(view, R.id.widget_empty, s == null);
        view.setTextViewText(R.id.widget_empty, context.getString(site != null && s == null
                ? R.string.widget_offline : R.string.widget_launch));
        show(view, R.id.widget_online, all && !small && s != null && !feedback);
        text(view, R.id.widget_small_token, small && width >= 146 && !feedback ? token : "");
        show(view, R.id.widget_time, !small && s != null && !feedback);
        boolean smallStamp = small && s != null && cost.isEmpty() && lifetime.isEmpty() && height >= 136;
        show(view, R.id.widget_small_time, smallStamp);
        show(view, R.id.widget_summary, summary);
        show(view, R.id.widget_rows, list && !columns);
        show(view, R.id.widget_columns, columns);
        text(view, R.id.widget_summary_rate, summary && (columns || width >= 310 && footer) ? flow(context, s) : "");
        show(view, R.id.widget_single_stats, single);
        if (single) {
            stats(context, view, detail, true);
            view.setTextViewText(R.id.widget_single_rate, flow(context, detail));
        } else {
            view.setImageViewResource(R.id.single_cpu_ring, 0);
            view.setImageViewResource(R.id.single_ram_ring, 0);
            view.setTextViewText(R.id.single_cpu, "");
            view.setTextViewText(R.id.single_ram, "");
            view.setTextViewText(R.id.single_sla, "");
            view.setTextViewText(R.id.single_ttft, "");
            view.setTextViewText(R.id.widget_single_rate, "");
        }
        if (!summary) {
            view.setTextViewText(R.id.widget_total, "");
            view.setTextViewText(R.id.widget_available, "");
        }
        show(view, R.id.widget_finance, footer);
        text(view, R.id.widget_footer_today, footer ? cost : "");
        text(view, R.id.widget_footer_lifetime, footer ? lifetime : "");
        text(view, R.id.widget_footer_tokens, footer ? token : "");
        text(view, R.id.widget_lifetime, hero && !footer && height >= 110 ? lifetime : "");
        if (!hero) {
            // RemoteViews.reapply does not reset children hidden by a parent.
            view.setTextViewText(R.id.widget_users, "");
            view.setTextViewText(R.id.widget_capacity, "");
            view.setTextViewText(R.id.widget_label, "");
            text(view, R.id.widget_small_resources, "");
            text(view, R.id.widget_small_quality, "");
            text(view, R.id.widget_tokens, "");
            text(view, R.id.widget_traffic, "");
            view.setImageViewResource(R.id.widget_graph, 0);
        }
        show(view, R.id.widget_hero, hero);
        show(view, R.id.widget_codes, codes);
        view.removeAllViews(R.id.widget_rows);
        view.removeAllViews(R.id.widget_columns);
        if (s == null) {
            view.setTextViewText(R.id.widget_time, "");
            view.setTextViewText(R.id.widget_small_time, "");
            view.setTextViewText(R.id.widget_online, "");
        } else {
            String time = WidgetSnapshot.time(s.at);
            String stamp = context.getString(R.string.widget_stamp, time);
            view.setTextViewText(R.id.widget_time, width >= 300 ? stamp : time);
            view.setTextViewText(R.id.widget_small_time, stamp);
            view.setTextViewText(R.id.widget_online, context.getString(R.string.widget_ratio, s.online, s.total));
            view.setTextColor(R.id.widget_online, context.getColor(
                    s.online == s.total ? R.color.widget_good : R.color.widget_warn));
            String users = summary || hero ? WidgetSnapshot.compact(s.users) : "";
            String available = summary || hero ? capacity(context, s) : "";
            int status = context.getColor(s.shortage() ? R.color.widget_danger : R.color.widget_ink);
            if (summary) {
                view.setTextViewText(R.id.widget_total, context.getString(R.string.widget_summary, users));
                size(view, R.id.widget_total, large ? (width < 400 && footer || width < 300 ? 13 : 16) : 11);
                size(view, R.id.widget_available, large && width >= 400 ? 13 : 11);
                size(view, R.id.widget_total_cost, width < 310 ? 10 : 11);
                view.setTextViewText(R.id.widget_available, available);
                view.setTextColor(R.id.widget_available, status);
                view.setViewPadding(R.id.widget_summary, 0, large ? 5 : 0, 0, large ? 5 : 0);
            }
            int bodyHeight = height - 36 - (footer ? 20 : 0) - (codes ? 30 : 0) - (summary ? (large ? 26 : 14) : 0);
            if (hero) {
                size(view, R.id.widget_users, small ? 16 : large ? 30 : height < 160 ? 20 : 26);
                size(view, R.id.widget_capacity, large ? 14 : 11);
                view.setTextViewText(R.id.widget_users, users);
                size(view, R.id.widget_cost, large ? 15 : small ? 13 : 11);
                view.setTextViewText(R.id.widget_capacity, available);
                view.setTextColor(R.id.widget_capacity, status);
                view.setTextViewText(R.id.widget_label, small ? available : context.getString(R.string.widget_users_label));
                view.setTextColor(R.id.widget_label, small ? status : context.getColor(R.color.widget_dim));
                show(view, R.id.widget_capacity, !small);
                boolean traffic = !single && (large || height >= 118) && (s.rpm >= 0 || s.tpm >= 0);
                boolean compactStats = !single && !wide && detail != null && height >= 132;
                boolean compactQuality = compactStats && height >= 148;
                text(view, R.id.widget_small_resources, compactStats
                        ? "CPU " + percent(detail.cpu,false) + "　RAM " + percent(detail.ram,false) : "");
                text(view, R.id.widget_small_quality, compactQuality
                        ? "SLA " + percent(detail.sla,true) + "　TTFT " + latency(detail.ttft) : "");
                if (compactQuality) view.setTextColor(R.id.widget_small_quality,
                        context.getColor(detail.sla < 0 || detail.sla >= 95 ? R.color.widget_ink
                                : detail.sla < 90 ? R.color.widget_danger : R.color.widget_warn));
                boolean tokens = !footer && (large || small && width < 146 && height >= 164) && s.tokens >= 0;
                text(view, R.id.widget_traffic, traffic ? flow(context, s) : "");
                text(view, R.id.widget_tokens, tokens ? context.getString(R.string.widget_tokens,
                        throughput(s.tokens)) : "");
                show(view, R.id.widget_wait, s.points.length == 0);
                int chartHeight = bodyHeight - (small ? 20 : large ? 55 : 39) - (smallStamp ? 13 : 0)
                        - (cost.isEmpty() || footer ? 0 : 16) - (traffic ? 14 : 0) - (tokens ? 14 : 0)
                        - (lifetime.isEmpty() || footer ? 0 : 16)
                        - (compactStats ? 14 : 0) - (compactQuality ? 14 : 0);
                WidgetSnapshot seriesColor = all && s.sites.size() == 1 ? s.sites.get(0).sample : s;
                chart(view, R.id.widget_graph, s, accent(context, seriesColor, 0),
                        list ? width / 4 : single ? (width - 30) * 46 / 100 : width - 24, chartHeight);
            }
            if (list) {
                int count = Math.min(3, s.sites.size());
                int rowWidth = columns ? (width - 24) / count : wide ? (width - 24) * 3 / 4 - 10 : width - 24;
                int gap = wide ? Math.round(10 * context.getResources().getDisplayMetrics().density) : 0;
                view.setViewPadding(R.id.widget_rows, gap, 0, 0, 0);
                for (int i = 0; i < count; i++)
                    view.addView(columns ? R.id.widget_columns : R.id.widget_rows,
                            row(context, s.sites.get(i), i, rowWidth, columns ? bodyHeight : bodyHeight / count,
                                    now, wide, hidden, columns));
            }
        }
        // Also clear hidden TextViews, as launchers may reapply into an old hierarchy.
        show(view, R.id.widget_cost, hero && !footer && !cost.isEmpty());
        show(view, R.id.widget_total_cost, summary && !footer && !cost.isEmpty());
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
                    ? context.getString(R.string.widget_reading, code, exact, s.covered(i), s.errorOnline) : "");
        }
        return view;
    }
}
