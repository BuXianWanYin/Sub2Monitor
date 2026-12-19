package app.sub2monitor.mobile;

import android.os.SystemClock;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.Set;
import java.util.Collections;
import java.util.HashSet;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

/** One-shot widget sampling via deterministic, in-process fixtures only. */
@RunWith(AndroidJUnit4.class)
public class WidgetReadClientTest {
    private static JSONObject config() throws Exception {
        return new JSONObject().put("per",20).put("minutes",5).put("color","#789abc")
                .put("showAmounts",true).put("billingGroup",17).put("billingFactor",0.22)
                .put("codes",new JSONArray("[529,429,503]")).put("limits",new JSONArray("[1,2,null]"));
    }

    static Object fixture(String path) throws Exception {
        switch (path) {
            case "ops/user-concurrency":
                return new JSONObject("{\"enabled\":true,\"user\":{\"a\":{\"current_in_use\":20},\"b\":{\"current_in_use\":1}}}");
            case "ops/account-availability":
                return new JSONObject("{\"enabled\":true,\"account\":{\"a\":{\"is_available\":true},\"b\":{\"is_available\":false}},\"platform\":{\"x\":{\"available_count\":12}}}");
            case "ops/dashboard/overview?time_range=5m":
                return new JSONObject("{\"system_metrics\":{\"cpu_usage_percent\":41,\"memory_usage_percent\":23},\"sla\":0.9924,\"request_count_sla\":50,\"ttft\":{\"avg_ms\":62.7},\"upstream_429_count\":1,\"upstream_529_count\":3}");
            case "dashboard/stats":
                return new JSONObject("{\"rpm\":2.75,\"tpm\":22,\"today_tokens\":23,\"today_actual_cost\":100,\"total_actual_cost\":400}");
            case "groups/usage-summary":
                return new JSONArray("[{\"group_id\":\"17\",\"today_cost\":\"20\",\"total_cost\":120},{\"group_id\":null,\"today_cost\":80,\"total_cost\":280}]");
            default:
                return null;
        }
    }

    private static long deadline() { return SystemClock.elapsedRealtime() + 2000; }

    @Test public void sampleUpdatesAllMetricsAndKeepsRealTrend() throws Exception {
        long t = System.currentTimeMillis() - 6000;
        WidgetSnapshot previous = WidgetSnapshot.make(t,t,1,1,5,36,1,2,1,2);
        previous.points = new long[]{45,36};
        WidgetSnapshot row = WidgetReadClient.sample(config(),previous,deadline(),WidgetReadClientTest::fixture);
        assertNotNull(row);
        assertEquals(21,row.users);
        assertEquals(2,row.need);
        assertEquals(1,row.available);
        assertEquals("#789abc",row.color);
        assertEquals(41,row.cpu,0);
        assertEquals(23,row.ram,0);
        assertEquals(99.24,row.sla,0.00001);
        assertEquals(63,row.ttft);
        assertEquals(3,row.rpm);
        assertEquals(22,row.tpm);
        assertEquals(23,row.tokens);
        assertEquals(84.40,row.today,0.00001);
        assertEquals(306.40,row.lifetime,0.00001);
        assertArrayEquals(new long[]{45,36,21},row.points);
        assertEquals(529,row.code(0));
        assertTrue(row.alarm(0));
        assertFalse(row.alarm(1));
        assertEquals(-1,row.value(2));
        assertEquals(0,row.covered(2));
    }

    @Test public void hiddenAmountSkipsGroupRequestAndPartialWindowDoesNotMixCounts() throws Exception {
        Set<String> requests = Collections.synchronizedSet(new HashSet<>());
        JSONObject cfg=config().put("showAmounts",false).put("minutes",15);
        WidgetSnapshot row = WidgetReadClient.sample(cfg,null,deadline(),path -> {
            requests.add(path);
            return fixture(path);
        });
        assertEquals(5,requests.size());
        assertFalse(requests.contains("groups/usage-summary"));
        assertTrue(requests.toString().contains("start_time="));
        assertEquals(-1,row.today,0);
        assertEquals(-1,row.lifetime,0);
        assertEquals(23,row.tokens);
        assertEquals(63,row.ttft);
        assertEquals(-1,row.value(0));
        assertEquals(-1,row.value(1));
        assertArrayEquals(new long[]{21},row.points);
    }

    @Test public void expiredOrCrossDayReportsAndIncompletePricesAreRejected() throws Exception {
        long t=1800000000123L;
        assertTrue(WidgetReadClient.fresh("2027-01-15T08:00:00.123456Z",t,t));
        assertTrue(WidgetReadClient.fresh("2027-01-15T16:00:00.123+08:00",t,t));
        assertFalse(WidgetReadClient.fresh(t-180000,t,t));
        assertFalse(WidgetReadClient.fresh(null,1800028799999L,1800028800000L));
        WidgetSnapshot row = WidgetReadClient.sample(config(),null,deadline(),path ->
                path.equals("groups/usage-summary") ? new JSONArray() : fixture(path));
        assertEquals(-1,row.today,0);
        assertEquals(-1,row.lifetime,0);
        assertEquals(21,row.users);
    }

    @Test public void boundedTransportAndAuthorizationErrorsDoNotExposeServerText() throws Exception {
        assertTrue(WidgetReadClient.origin("https://status.example.org:8443"));
        for(String bad : new String[]{"http://example.org","https://example.org/dashboard",
                "https://user@example.org","https://example.org:0","https://example.org:65536",
                "https://example.org?x=1","https://example.org#section"})
            assertFalse(WidgetReadClient.origin(bad));
        AtomicInteger calls = new AtomicInteger();
        WidgetReadClient.Source denied = path -> {
            calls.incrementAndGet();
            throw new SecurityException("DO_NOT_PROPAGATE");
        };
        assertNull(WidgetReadClient.sample(config(),null,0,denied));
        assertEquals(0,calls.get());
        try {
            WidgetReadClient.sample(config(),null,deadline(),denied);
            fail("grant rejection missing");
        } catch (SecurityException e) {
            assertEquals("检查只读授权",e.getMessage());
            assertNull(e.getCause());
        }
        assertEquals(1,calls.get());
    }
}
