package app.sub2monitor.mobile;

import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;
import java.util.ArrayList;
import java.util.List;
import java.util.Arrays;

/** A process-local view of the latest authorized foreground sample. */
final class WidgetSnapshot {
    static final long MAX_AGE_MS = 180000L;
    static final long CLOCK_SKEW_MS = 5000L;
    private static final long MAX_COUNT = 9007199254740991L;
    final long at, online, total, minutes;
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
            coverage[i] = k >= 0 && k <= online ? k : 0;
            values[i] = coverage[i] == online ? count(totals[i]) : -1;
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
                           long available, long need, long e429, long e529) {
        this.at = at;
        this.online = online;
        this.total = total;
        this.minutes = minutes;
        this.users = users;
        this.available = available;
        this.need = need;
        this.e429 = e429;
        this.e529 = e529;
        values = new long[]{e429, e529};
        coverage = new long[]{e429 < 0 ? 0 : online, e529 < 0 ? 0 : online};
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
        long at = count(time), n = count(online), all = count(total), m = count(minutes);
        if (n <= 0 || n > all || all > 9999 || !isFresh(now, at)
                || !(m == 5 || m == 15 || m == 30 || m == 60)) return null;
        return new WidgetSnapshot(at, n, all, m, count(users), count(available), count(need),
                count(e429), count(e529));
    }

    static boolean isFresh(long now, long at) {
        return at > 0 && now - at < MAX_AGE_MS && at - now <= CLOCK_SKEW_MS;
    }

    static String compact(long value) {
        if (value < 0) return "—";
        if (value < 100000) return Long.toString(value);
        String[] suffix = {"", "k", "M", "B", "T", "P"};
        double n = value;
        int unit = 0;
        while (n >= 999.95 && unit < suffix.length - 1) { n /= 1000; unit++; }
        return new DecimalFormat("0.#", DecimalFormatSymbols.getInstance(Locale.US)).format(n)
                + suffix[unit];
    }

    boolean shortage() {
        return available >= 0 && need >= 0 && available < need;
    }
}
