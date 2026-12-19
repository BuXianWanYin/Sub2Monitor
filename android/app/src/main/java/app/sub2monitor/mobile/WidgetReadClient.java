package app.sub2monitor.mobile;

import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;

import java.nio.charset.StandardCharsets;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import okhttp3.Call;
import okhttp3.CookieJar;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/** One foreground-service-independent sample. No WebView session or stored app login. */
final class WidgetReadClient {
    private static final int BODY_LIMIT = 4 * 1024 * 1024;
    private static final String OVERVIEW = "ops/dashboard/overview?";
    private WidgetReadClient() {}

    static WidgetSnapshot read(JSONObject config, String key, WidgetSnapshot previous,
                               long deadlineElapsedMs) throws Exception {
        String url = config.optString("url", "");
        if (!origin(url) || key == null || !key.matches("adm_sc_[A-Za-z0-9._~-]{8,505}")) return null;
        long end = Math.min(deadlineElapsedMs, SystemClock.elapsedRealtime() + 7200);
        return sample(config, previous, end, path -> get(url, key, path, end));
    }

    static boolean origin(String raw) {
        if (raw == null || raw.length() > 512 || !raw.matches("https://[a-zA-Z0-9.\\[\\]:-]+")
                || raw.endsWith(":")) return false;
        try {
            URI u = URI.create(raw);
            return u.getHost() != null && !u.getHost().isEmpty() && u.getUserInfo() == null
                    && (u.getPort() == -1 || (u.getPort() > 0 && u.getPort() <= 65535));
        } catch (IllegalArgumentException ignored) { return false; }
    }

    private static int remaining(long end) throws IOException {
        long left = end - SystemClock.elapsedRealtime();
        if (left < 1 || Thread.currentThread().isInterrupted()) throw new IOException();
        return (int)Math.min(left, 4000);
    }

    // The callback receives no grant. Its only inputs are paths constructed below.
    interface Source { Object load(String path) throws Exception; }

    // The platform URLConnection can inherit Capacitor's process-wide WebView
    // cookie handler. This dedicated client never imports or writes app cookies.
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .cookieJar(CookieJar.NO_COOKIES)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .connectTimeout(3500, TimeUnit.MILLISECONDS)
            .readTimeout(3500, TimeUnit.MILLISECONDS)
            .build();

    private static Object get(String origin, String key, String path, long end) throws Exception {
        Request request = new Request.Builder().url(origin + "/api/v1/admin/" + path)
                .get()
                .header("Accept", "application/json")
                .header("Cache-Control", "no-store")
                .header("x-api-key", key)
                .build();
        Call call = HTTP.newCall(request);
        call.timeout().timeout(remaining(end), TimeUnit.MILLISECONDS);
        try (Response response = call.execute()) {
            int status = response.code();
            if (status == 401 || status == 403) throw new SecurityException();
            if (status == 429) throw new Limited();
            ResponseBody body = response.body();
            if (status != 200 || body == null || body.contentLength() > BODY_LIMIT) return null;
            try (InputStream in = body.byteStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] chunk = new byte[16384];
                for (int len; (len = in.read(chunk)) != -1;) {
                    remaining(end);
                    if (len > BODY_LIMIT - bytes.size()) return null;
                    bytes.write(chunk, 0, len);
                }
                JSONObject reply = new JSONObject(bytes.toString(StandardCharsets.UTF_8.name()));
                long code = WidgetSnapshot.count(reply.opt("code"));
                if (code == 401 || code == 403) throw new SecurityException();
                if (code == 429) throw new Limited();
                return code == 0 ? reply.opt("data") : null;
            }
        }
    }
    private static final class Limited extends IOException {}

    private static Object result(Future<Object> job, long end, boolean required) throws Exception {
        if (job == null) return null;
        try {
            return job.get(Math.max(0, end - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS);
        } catch (TimeoutException ignored) {
            job.cancel(true);
        } catch (ExecutionException e) {
            // Never pass through a URL, a raw response, or an exception from the transport.
            if (required && e.getCause() instanceof SecurityException)
                throw new SecurityException("检查只读授权");
            if (required && e.getCause() instanceof Limited) throw new IOException("请求受限");
        }
        return null;
    }

    private static JSONObject object(Object value) {
        return value instanceof JSONObject ? (JSONObject)value : new JSONObject();
    }

    private static String rangePath(long minutes, long start) {
        if (minutes == 15) {
            SimpleDateFormat utc = new SimpleDateFormat("yyyy-MM-dd'T'HH'%3A'mm'%3A'ss.SSS'Z'", Locale.US);
            utc.setTimeZone(TimeZone.getTimeZone("UTC"));
            return OVERVIEW + "start_time=" + utc.format(new Date(start - 900000))
                    + "&end_time=" + utc.format(new Date(start));
        }
        return OVERVIEW + (minutes == 60 ? "time_range=1h" : "time_range=30m");
    }

    static WidgetSnapshot sample(JSONObject config, WidgetSnapshot previous, long end,
                                 Source source) throws Exception {
        long start = System.currentTimeMillis();
        long per = WidgetSnapshot.count(config.opt("per"));
        long minutes = WidgetSnapshot.count(config.opt("minutes"));
        if (per < 1 || per > 9999 || SystemClock.elapsedRealtime() >= end ||
                !(minutes == 5 || minutes == 15 || minutes == 30 || minutes == 60)) return null;
        boolean show = Boolean.TRUE.equals(config.opt("showAmounts"));
        boolean priced = config.has("billingGroup") || config.has("billingFactor");
        ExecutorService pool = Executors.newFixedThreadPool(3);
        try {
            Future<Object> first = pool.submit(() -> source.load("ops/user-concurrency"));
            JSONObject counters = object(result(first, end, true));
            if (!Boolean.TRUE.equals(counters.opt("enabled"))) return null;
            long users = sum(counters.optJSONObject("user"), "current_in_use", false);
            if (users < 0 || SystemClock.elapsedRealtime() >= end) return null;
            long at = System.currentTimeMillis();
            Future<Object> availability = pool.submit(() -> source.load("ops/account-availability"));
            Future<Object> dashboard = pool.submit(() -> source.load("dashboard/stats"));
            Future<Object> quality = pool.submit(() -> source.load(OVERVIEW + "time_range=5m"));
            Future<Object> groups = show && priced ? pool.submit(() -> source.load("groups/usage-summary")) : null;
            Future<Object> range = minutes == 5 ? null : pool.submit(() -> source.load(rangePath(minutes,start)));
            JSONObject accounts = object(result(availability, end, false));
            JSONObject stats = object(result(dashboard, end, false));
            JSONObject metrics = object(result(quality, end, false));
            JSONObject errors = range == null ? metrics : object(result(range, end, false));
            Object rates = result(groups, end, false);
            long now = System.currentTimeMillis();
            WidgetSnapshot row = WidgetSnapshot.make(now, at, 1, 1, minutes, users,
                    available(accounts), (users + per - 1) / per, errors.opt("upstream_429_count"),
                    errors.opt("upstream_529_count"));
            if (row == null || !select(row, config, errors)) return null;
            String color = config.optString("color", "");
            if (color.matches("#[0-9a-fA-F]{6}")) row.color = color;
            else if (previous != null) row.color = previous.color;
            int keep = previous != null && previous.minutes == minutes && previous.at < at &&
                    at - previous.at <= minutes * 60000 ? Math.min(previous.points.length, 71) : 0;
            row.points = new long[keep+1];
            if (keep > 0) System.arraycopy(previous.points, previous.points.length - keep, row.points, 0, keep);
            row.points[keep] = users;

            JSONObject system = object(metrics.opt("system_metrics"));
            row.cpu = WidgetSnapshot.percentage(system.opt("cpu_usage_percent"));
            row.ram = WidgetSnapshot.percentage(system.opt("memory_usage_percent"));
            row.ttft = Math.round(WidgetSnapshot.cost(object(metrics.opt("ttft")).opt("avg_ms")));
            double ratio = WidgetSnapshot.cost(metrics.opt("sla"));
            if (ratio >= 0 && ratio <= 1 && WidgetSnapshot.count(metrics.opt("request_count_sla")) != 0)
                row.sla = Math.round(ratio * 100000000) / 1000000.0;

            if (!Boolean.TRUE.equals(stats.opt("stats_stale"))) {
                row.rpm = Math.round(WidgetSnapshot.cost(stats.opt("rpm")));
                row.tpm = Math.round(WidgetSnapshot.cost(stats.opt("tpm")));
                if (fresh(stats.opt("stats_updated_at"), start, now)) {
                    row.tokens = WidgetSnapshot.count(stats.opt("today_tokens"));
                    if (show) applyPrice(row, stats, rates, priced ? config : null);
                }
            }
            return row;
        } finally { pool.shutdownNow(); }
    }

    private static boolean select(WidgetSnapshot row, JSONObject config, JSONObject errors) {
        JSONArray codes = config.optJSONArray("codes"), limits = config.optJSONArray("limits");
        if (codes == null) return true;
        int n = codes.length();
        if (n < 1 || n > WidgetSnapshot.MAX_CODES) return false;
        Object[] choices = new Object[n], counts = new Object[n], thresholds = new Object[n], coverage = new Object[n];
        for (int i = 0; i < n; i++) {
            long code = WidgetSnapshot.count(codes.opt(i));
            choices[i] = code;
            counts[i] = errors.opt("upstream_" + code + "_count");
            thresholds[i] = limits == null ? null : limits.opt(i);
            coverage[i] = WidgetSnapshot.count(counts[i]) < 0 ? 0 : 1;
        }
        return row.select(choices, counts, thresholds, coverage);
    }

    private static long sum(JSONObject map, String field, boolean flags) {
        if (map == null) return -1;
        long total = 0;
        for (Iterator<String> keys = map.keys(); keys.hasNext();) {
            JSONObject item = map.optJSONObject(keys.next());
            if (item == null) return -1;
            Object value = item.opt(field);
            if (flags && !(value instanceof Boolean)) return -1;
            long count = flags ? (Boolean.TRUE.equals(value) ? 1 : 0) : WidgetSnapshot.count(value);
            if (count < 0 || WidgetSnapshot.count(total + count) < 0) return -1;
            total += count;
        }
        return total;
    }

    private static long available(JSONObject accounts) {
        if (!Boolean.TRUE.equals(accounts.opt("enabled"))) return -1;
        JSONObject map = accounts.optJSONObject("account"), platforms = accounts.optJSONObject("platform");
        return map != null && (map.length() > 0 || platforms == null)
                ? sum(map, "is_available", true) : sum(platforms, "available_count", false);
    }

    private static long day(long at) { return (at + 28800000L) / 86400000L; }

    // java.time is unavailable on API 24/25. Normalize RFC3339 subsecond precision
    // to milliseconds before parsing; SimpleDateFormat otherwise treats it as an integer.
    static boolean fresh(Object value, long start, long now) {
        if (day(start) != day(now)) return false;
        if (value == null || value == JSONObject.NULL) return true;
        String text = value.toString();
        long at;
        if (text.matches("[0-9]{10}|[0-9]{13}")) {
            at = Long.parseLong(text) * (text.length() == 10 ? 1000L : 1L);
        } else {
            if (!text.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})")) return false;
            String suffix = text.endsWith("Z") ? "+0000" : text.substring(text.length()-6).replace(":", "");
            String millis = text.charAt(19)=='.' ? text.substring(20).split("[Z+-]",2)[0] : "";
            text = text.substring(0, 19) + "." + (millis+"000").substring(0,3) + suffix;
            SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US);
            format.setLenient(false);
            ParsePosition pos = new ParsePosition(0);
            Date parsed = format.parse(text,pos);
            if (parsed == null || pos.getIndex() != text.length()) return false;
            at = parsed.getTime();
        }
        return WidgetSnapshot.isFresh(now, at) && day(at) == day(now);
    }

    private static double money(Object raw) {
        if (raw instanceof String && ((String)raw).matches("[0-9]+(?:\\.[0-9]+)?")) {
            try { return WidgetSnapshot.cost(Double.parseDouble((String)raw)); }
            catch (NumberFormatException ignored) { return -1; }
        }
        return WidgetSnapshot.cost(raw);
    }

    // Reconstruct today's subtotal from complete group debits, discounting only
    // the selected group's actual spend. Missing/ambiguous groups never fall back to raw cost.
    static void applyPrice(WidgetSnapshot row, JSONObject stats, Object groups, JSONObject rule) {
        double today = WidgetSnapshot.cost(stats.opt("today_actual_cost"));
        double total = WidgetSnapshot.cost(stats.opt("total_actual_cost"));
        if (today < 0 || total < today) return;
        if (rule == null) {
            row.today = today;
            row.lifetime = total;
            return;
        }
        long target = WidgetSnapshot.count(rule.opt("billingGroup"));
        double factor = WidgetSnapshot.cost(rule.opt("billingFactor"));
        if (target <= 0 || factor <= 0 || factor > 1) return;
        JSONObject envelope = object(groups);
        JSONArray items = groups instanceof JSONArray ? (JSONArray)groups : envelope.optJSONArray("groups");
        if (items == null || items.length() < 1 || Boolean.TRUE.equals(envelope.opt("has_more"))
                || (!envelope.isNull("total") && money(envelope.opt("total")) != items.length())) return;
        Set<Long> seen = new HashSet<>();
        double other = 0, correction = 0, current = -1, all = -1;
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null || !item.has("group_id")) return;
            Object raw = item.opt("group_id");
            double id = raw == JSONObject.NULL ? 0 : money(raw);
            long group = WidgetSnapshot.count(id);
            double a = money(item.opt("today_cost")), b = money(item.opt("total_cost"));
            if (group < 0 || !seen.add(group) || a < 0 || b < a) return;
            if (group == target) {
                current = a;
                all = b;
            } else {
                double delta = a - correction, next = other + delta;
                correction = (next - other) - delta;
                other = next;
            }
        }
        double prior = total - today, past = all - current;
        if (current < 0 || other + current + 0.000001 < today || past > prior + 0.000001
                || WidgetSnapshot.cost(prior + other + current) < 0) return;
        row.today = other + current * factor;
        row.lifetime = row.today + Math.max(0, prior - past) + past * factor;
    }
}
