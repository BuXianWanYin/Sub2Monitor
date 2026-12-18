package app.sub2monitor.mobile;

/** Elapsed realtime includes deep sleep. Never replay ticks missed while asleep. */
final class MonitorCadence {
    private final int selected;
    private long last;

    static boolean valid(int interval) {
        return interval == 10 || interval == 30 || interval == 60;
    }

    MonitorCadence(int interval, long now) {
        if (!valid(interval)) throw new IllegalArgumentException("interval");
        selected = interval;
        last = now;
    }

    int seconds(boolean interactive, boolean powerSave) {
        return interactive && !powerSave ? selected : 60;
    }

    long remaining(long now, int seconds) {
        return Math.max(0, last + seconds * 1000L - now);
    }

    void sampled(long now) { last = now; }
}
