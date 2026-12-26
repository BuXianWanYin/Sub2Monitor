package app.sub2monitor.mobile;

import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.TimeZone;
import java.util.Locale;
import java.util.ArrayList;
import java.util.List;
import java.util.Arrays;

/** A process-local view of the latest authorized foreground sample. */
final class WidgetSnapshot {
    static final long MAX_AGE_MS = 180000L;
    static final long CLOCK_SKEW_MS = 5000L;
    private static final long MAX_COUNT = 9007199254740991L;
    final long at, online, total, minutes, errorOnline;
    final long users, available, need, e429, e529;
    static final class Site {
        final String id, name;
        final WidgetSnapshot sample; // null when the enabled site is offline

        Site(String id, String name, WidgetSnapshot sample) {
            this.id = id;
            this.name = name;
            this.sample = sample;
        }

        WidgetSnapshot fresh(long now) {
            return sample != null && isFresh(now, sample.at) ? sample : null;
        }
    }

    final List<Site> sites = new ArrayList<>();
    long[] points = new long[0];
    String color = "";
    double today = -1, lifetime = -1;
    double cpu = -1, ram = -1, sla = -1;
    long ttft = -1;

    static double percentage(Object raw) {
        double d = cost(raw);
        return d <= 100 ? d : -1;
    }
    long rpm = -1, tpm = -1, tokens = -1;

    Site find(String id) {
        for (Site site : sites) if (site.id.equals(id)) return site;
        return null;
    }

    static long[] series(Object[] samples) {
        if (samples.length > 72) return new long[0];
        long[] out = new long[samples.length];
        for (int i = 0; i < samples.length; i++) {
            out[i] = count(samples[i]);
            if (out[i] < 0) return new long[0];
        }
        return out;
    }

    static double cost(Object raw) {
        if (!(raw instanceof Number)) return -1;
        double d = ((Number) raw).doubleValue();
        return d >= 0 && d <= MAX_COUNT ? d : -1;
    }

    static final int PAGE_SIZE = 4;
    static final int MAX_CODES = 12;
    private int[] codes = {429, 529};
    private long[] values, limits = {-1, -1}, coverage;
    int pages() { return (codes.length + PAGE_SIZE - 1) / PAGE_SIZE; }
    int size() { return codes.length; }
    int code(int index) { return codes[index]; }
    long value(int index) { return values[index]; }
    long covered(int index) { return coverage[index]; }
    boolean alarm(int index) {
        return limits[index] > 0 && values[index] >= limits[index];
    }
    boolean sameOrder(WidgetSnapshot other) {
        return other != null && Arrays.equals(codes, other.codes);
    }

    private static boolean known(int code) {
        switch (code) {
            case 400: case 401: case 403: case 404: case 422: case 423:
            case 429: case 500: case 502: case 503: case 504: case 529:
                return true;
            default: return false;
        }
    }

    private static long limit(Object n) {
        long x = count(n);
        return x > 0 && x <= 999999999L ? x : -1;
    }

    // Only bounded numeric cells survive this call. Never retain plugin input.
    boolean select(Object[] selected, Object[] totals, Object[] thresholds, Object[] covered) {
        int n = selected.length;
        if (n < 1 || n > MAX_CODES || totals.length != n || thresholds.length != n || covered.length != n)
            return false;
        int[] next = new int[n];
        for (int i = 0; i < n; i++) {
            long c = count(selected[i]);
            if (c > 599 || !known((int) c)) return false;
            for (int j = 0; j < i; j++) if (next[j] == c) return false;
            next[i] = (int)c;
        }
        codes = next;
        values = new long[n];
        limits = new long[n];
        coverage = new long[n];
        for (int i = 0; i < n; i++) {
            long k = count(covered[i]);
            coverage[i] = k >= 0 && k <= errorOnline ? k : 0;
            values[i] = errorOnline > 0 && coverage[i] == errorOnline ? count(totals[i]) : -1;
            limits[i] = limit(thresholds[i]);
        }
        return true;
    }

    // Old bundled UI sends two named fields instead of the ordered vectors.
    long firstCode=429, secondCode=529, firstLimit=-1, secondLimit=-1;
    void configure(Object a, Object b, Object limitA, Object limitB) {
        long x=count(a), y=count(b);
        if (x<=599 && y<=599 && known((int)x) && known((int)y) && x!=y) {
            codes[0]=(int)x; codes[1]=(int)y;
            firstCode=x; secondCode=y; firstLimit=limits[0]=limit(limitA); secondLimit=limits[1]=limit(limitB);
        }
    }

    private WidgetSnapshot(long at, long online, long total, long minutes, long users,
                           long available, long need, long e429, long e529, long errorOnline) {
        this.at = at;
        this.online = online;
        this.errorOnline = errorOnline;
        this.total = total;
        this.minutes = minutes;
        this.users = users;
        this.available = available;
        this.need = need;
        this.e429 = e429;
        this.e529 = e529;
        values = new long[]{e429, e529};
        coverage = new long[]{e429 < 0 ? 0 : errorOnline, e529 < 0 ? 0 : errorOnline};
    }

    // Deliberately reject strings, booleans, JSON null, NaN, negative and fractional counts.
    static long count(Object raw) {
        if (!(raw instanceof Number)) return -1;
        double d = ((Number) raw).doubleValue();
        return d >= 0 && d <= MAX_COUNT && d == Math.floor(d) ? (long) d : -1;
    }

    static WidgetSnapshot make(long now, Object time, Object online, Object total,
                               Object minutes, Object users, Object available, Object need,
                               Object e429, Object e529) {
        return make(now,time,online,total,minutes,users,available,need,e429,e529,online);
    }

    static WidgetSnapshot make(long now, Object time, Object online, Object total,
                               Object minutes, Object users, Object available, Object need,
                               Object e429, Object e529, Object errorOnline) {
        long at = count(time), n = count(online), all = count(total), m = count(minutes);
        long sources = count(errorOnline);
        if (sources < 0 || sources > n) sources = 0;
        if (n <= 0 || n > all || all > 9999 || !isFresh(now, at)
                || !(m == 5 || m == 15 || m == 30 || m == 60)) return null;
        return new WidgetSnapshot(at, n, all, m, count(users), count(available), count(need),
                sources > 0 ? count(e429) : -1, sources > 0 ? count(e529) : -1, sources);
    }

    static boolean isFresh(long now, long at) {
        return at > 0 && now - at < MAX_AGE_MS && at - now <= CLOCK_SKEW_MS;
    }

    // Shared by the main thread, bridge and manual refresh worker. java.text
    // formatters are mutable; never expose them or retain a Context here.
    private static final DecimalFormat SHORT = new DecimalFormat("0.#", DecimalFormatSymbols.getInstance(Locale.US));
    private static final DecimalFormat PRECISE = new DecimalFormat("0.##", DecimalFormatSymbols.getInstance(Locale.US));
    private static final SimpleDateFormat CLOCK = new SimpleDateFormat("HH:mm:ss", Locale.US);
    private static final String[] UNITS = {"", "k", "M", "B", "T", "P"};

    static synchronized String decimal(double value, boolean precise) {
        return (precise ? PRECISE : SHORT).format(value);
    }

    static synchronized String time(long at) {
        CLOCK.setTimeZone(TimeZone.getDefault());
        return CLOCK.format(new Date(at));
    }

    static String compact(long value) {
        if (value < 0) return "—";
        if (value < 100000) return Long.toString(value);
        double n = value;
        int unit = 0;
        while (n >= 999.95 && unit < UNITS.length - 1) { n /= 1000; unit++; }
        return decimal(n, false) + UNITS[unit];
    }

    boolean shortage() {
        return available >= 0 && need >= 0 && available < need;
    }
}
