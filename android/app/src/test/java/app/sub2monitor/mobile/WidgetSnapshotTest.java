package app.sub2monitor.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class WidgetSnapshotTest {
    @Test public void reusedFormattersKeepPrecisionAndFollowLocalTime() {
        assertEquals("100k", WidgetSnapshot.compact(100000));
        assertEquals("1M", WidgetSnapshot.compact(999950));
        assertEquals("1.16", WidgetSnapshot.decimal(1.16, true));
        assertEquals("1.2", WidgetSnapshot.decimal(1.16, false));
        assertEquals("1.16", WidgetSnapshot.decimal(1.16, true));
        java.util.TimeZone original = java.util.TimeZone.getDefault();
        try {
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"));
            assertEquals("00:00:00", WidgetSnapshot.time(0L));
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("GMT+08:00"));
            assertEquals("08:00:00", WidgetSnapshot.time(0L));
        } finally {
            java.util.TimeZone.setDefault(original);
        }
    }

    @Test public void seriesNeverPadsOrConvertsMissingSamplesToZero() {
        assertArrayEquals(new long[]{0, 8, 3}, WidgetSnapshot.series(new Object[]{0, 8, 3}));
        assertArrayEquals(new long[]{7}, WidgetSnapshot.series(new Object[]{7}));
        for (Object bad : new Object[]{null, false, "2", -1, 1.5, Double.NaN})
            assertEquals(0, WidgetSnapshot.series(new Object[]{3, bad, 5}).length);
        Object[] extra = new Object[73];
        java.util.Arrays.fill(extra, 1);
        assertEquals(0, WidgetSnapshot.series(extra).length);
    }

    @Test public void boundedPercentagesDontBecomeSyntheticZeroes() {
        for (double d : new double[] {0, 29, 90, 99.98, 100})
            assertEquals(d, WidgetSnapshot.percentage(d), 0);
        for (Object bad : new Object[] {null, "99", false, -1, 100.01, Double.NaN})
            assertEquals(-1, WidgetSnapshot.percentage(bad), 0);
    }

    @Test public void missingCostDoesNotBecomeZero() {
        assertEquals(0, WidgetSnapshot.cost(0), 0);
        assertEquals(0.62, WidgetSnapshot.cost(0.62), 0);
        for (Object invalid : new Object[]{null, false, "3", -1, Double.POSITIVE_INFINITY})
            assertEquals(-1, WidgetSnapshot.cost(invalid), 0);
    }

    @Test public void independentSelectionDoesNotFallBackToTotals() {
        long now = 1800000000000L;
        WidgetSnapshot root = WidgetSnapshot.make(now, now, 2, 3, 5, 40, 8, 2, 0, 1);
        WidgetSnapshot site = WidgetSnapshot.make(now, now - 179999, 1, 1, 5, 0, 2, 4, 0, 1);
        root.sites.add(new WidgetSnapshot.Site("a", "A", site));
        root.sites.add(new WidgetSnapshot.Site("b", "B", null));
        assertEquals(0, root.find("a").fresh(now).users);
        assertTrue(root.find("a").sample.shortage());
        assertNull(root.find("a").fresh(now + 1));
        assertNull(root.find("b").fresh(now));
        assertNull(root.find("deleted"));
        assertEquals(40, root.users);
    }
}
