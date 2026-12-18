package app.sub2monitor.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class MonitorCadenceTest {
    @Test public void acceptsOnlyTheThreeOfferedIntervals() {
        for (int i : new int[]{Integer.MIN_VALUE, -1, 0, 1, 9, 11, 20, 59, 61, Integer.MAX_VALUE}) {
            assertFalse(MonitorCadence.valid(i));
            assertThrows(IllegalArgumentException.class, () -> new MonitorCadence(i, 0));
        }
        for (int i : new int[]{10, 30, 60}) {
            MonitorCadence cadence = new MonitorCadence(i, 135);
            assertEquals(i, cadence.seconds(true, false));
            assertEquals(60, cadence.seconds(false, false));
            assertEquals(60, cadence.seconds(true, true));
            assertEquals(60, cadence.seconds(false, true));
            assertEquals(i * 1000L, cadence.remaining(135, i));
        }
    }

    @Test public void powerChangesRescheduleRelativeToLastSample() {
        MonitorCadence cadence = new MonitorCadence(10, 5000);
        assertEquals(1, cadence.remaining(14999, cadence.seconds(true, false)));
        assertEquals(50000, cadence.remaining(15000, cadence.seconds(false, false)));
        assertEquals(0, cadence.remaining(65000, cadence.seconds(false, false)));
        cadence.sampled(65000);
        assertEquals(9000, cadence.remaining(66000, cadence.seconds(true, false)));
    }

    @Test public void longSleepDoesNotTriggerABurst() {
        MonitorCadence cadence = new MonitorCadence(30, 0);
        long afterSleep = 3_600_123;
        assertEquals(0, cadence.remaining(afterSleep, 30));
        cadence.sampled(afterSleep);
        assertEquals(30000, cadence.remaining(afterSleep, 30));
        assertEquals(1, cadence.remaining(afterSleep + 29999, 30));
    }
}
