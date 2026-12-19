package app.sub2monitor.mobile;

import android.content.Context;
import android.os.SystemClock;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry;
import androidx.test.runner.lifecycle.Stage;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class WidgetManualRefreshTest {
    private static final String A="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",B="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    private static final String URL="https://example.invalid";
    private static final String FIXTURE="adm_sc_"+"test_fixture_no_access";
    private static final int ID=129901;
    private final Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
    private JSONObject config(boolean show, String... ids) throws Exception {
        JSONArray sites=new JSONArray();
        for(String id:ids) sites.put(new JSONObject().put("id",id).put("url",URL)
                .put("per",20).put("name","Test").put("color","#0088ee"));
        return new JSONObject().put("suspend",false).put("sites",sites).put("showAmounts",show)
                .put("minutes",5).put("codes",new JSONArray("[429,529]")).put("limits",new JSONArray("[null,null]"));
    }
    private void set(String id,String value) throws Exception {
        WidgetGrants.set(c,new JSONObject().put("id",id).put("url",URL).put("key",value));
    }
    private static WidgetSnapshot read(JSONObject cfg,String key,WidgetSnapshot prev,long deadline) throws Exception {
        assertEquals(FIXTURE,key);
        return WidgetReadClient.sample(cfg,prev,deadline,WidgetReadClientTest::fixture);
    }
    private void idle() {
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->assertTrue(
            ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).isEmpty()));
    }
    @Test public void independentRefreshWithNoServiceOrActivity() throws Exception {
        assertFalse(MonitorWidgetPlugin.canRefreshInPlace());
        WidgetGrants.sync(c,config(true,A));
        try {
            MonitorWidgetProvider.refreshAction(c,ID).send();
            long end=SystemClock.elapsedRealtime()+4000;
            while (!"请授权刷新".equals(WidgetManualRefresh.status(ID)) && SystemClock.elapsedRealtime()<end) SystemClock.sleep(40);
            assertEquals("请授权刷新",WidgetManualRefresh.status(ID));
            idle();
            set(A,FIXTURE);
            SystemClock.sleep(1900);
            AtomicInteger calls=new AtomicInteger();
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                WidgetManualRefresh.Reader reader=(cfg,key,prev,limit)->{calls.incrementAndGet();return read(cfg,key,prev,limit);};
                WidgetManualRefresh.request(c,ID,null,reader);
                WidgetManualRefresh.request(c,ID,null,reader);
            });
            end=SystemClock.elapsedRealtime()+7000;
            while (MonitorWidgetProvider.current()==null && SystemClock.elapsedRealtime()<end) SystemClock.sleep(40);
            WidgetSnapshot root=MonitorWidgetProvider.current();
            assertNotNull(WidgetManualRefresh.status(ID),root);
            assertEquals(21,root.users);
            assertEquals(100,root.today,0.01);
            assertEquals(1,calls.get());
            assertFalse(MonitorWidgetPlugin.canRefreshInPlace());
            idle();
        } finally {WidgetGrants.sync(c,config(false));}
    }

    @Test public void allOrSinglePrivacyAndRevocation() throws Exception {
        try {
            WidgetGrants.sync(c,config(false,A,B));
            set(A,FIXTURE);
            JSONObject data=WidgetGrants.load(c);
            long end=SystemClock.elapsedRealtime()+6000;
            assertEquals("授权不全",WidgetManualRefresh.sample(data,"",null,end,WidgetManualRefreshTest::read).message);
            WidgetManualRefresh.Result one=WidgetManualRefresh.sample(data,A,null,end,WidgetManualRefreshTest::read);
            assertNotNull(one.site);
            assertNull(one.summary);
            assertEquals(-1,one.site.sample.today,0.0);
            set(B,FIXTURE);
            WidgetSnapshot root=WidgetManualRefresh.sample(WidgetGrants.load(c),"",null,end,WidgetManualRefreshTest::read).summary;
            assertEquals(42,root.users);
            assertEquals(4,root.need);
            assertEquals(-1,root.lifetime,0);
            assertEquals(2,root.value(0));
            assertEquals(2,root.sites.size());
            assertEquals("授权失效",WidgetManualRefresh.sample(data,A,null,end,(x,k,r,t)->{throw new SecurityException();}).message);
            JSONObject suspend=new JSONObject().put("suspend",true);
            WidgetGrants.sync(c,suspend);
            assertEquals("请先同步",WidgetManualRefresh.sample(WidgetGrants.load(c),A,null,end,WidgetManualRefreshTest::read).message);
            JSONObject changed=config(true,A,B);
            changed.getJSONArray("sites").getJSONObject(0).put("url","https://other.example.invalid");
            assertEquals(1,WidgetGrants.sync(c,changed).length());
            assertFalse(WidgetGrants.load(c).getJSONObject("grants").has(A));
            set(B,"");
            assertEquals(0,WidgetGrants.load(c).getJSONObject("grants").length());
        } finally { WidgetGrants.sync(c,config(false)); }
    }
}
