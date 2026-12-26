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
            assertEquals(2,root.errorOnline);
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

    private static final String C="cccccccccccccccccccccccccccccccc";
    private static final String D="dddddddddddddddddddddddddddddddd";
    private static final String E="eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
    private static final String F="ffffffffffffffffffffffffffffffff";

    private JSONObject grouped() throws Exception {
        JSONObject conf=config(true,A,B,C,D,E);
        JSONArray sites=conf.getJSONArray("sites");
        for(int i=0;i<sites.length();i++) {
            // A routes to C/D/E; B has its own account pool and also uses D.
            sites.getJSONObject(i)
                    .put("role",i<2?"front":"pool")
                    .put("billable",i<2)
                    .put("own",i==1)
                    .put("parents",i<2?new JSONArray():i==3?new JSONArray().put(A).put(B):new JSONArray().put(A))
                    .put("includeTraffic",i<2)
                    .put("includeBilling",i<2)
                    .put("includeCapacity",i!=0);
        }
        return conf;
    }

    @Test public void sharedPoolCountedOnceAndDoesNotBill() throws Exception {
        try {
            JSONObject conf=grouped();
            WidgetGrants.sync(c,conf);
            for(String id:new String[]{A,B,C,D,E}) set(id,FIXTURE);
            assertEquals(5,WidgetGrants.sync(c,conf).length());
            JSONObject data=WidgetGrants.load(c);
            assertFalse(data.getJSONObject("sites").getJSONObject(D).has("parents"));
            long end=SystemClock.elapsedRealtime()+7000;
            AtomicInteger calls=new AtomicInteger();
            WidgetSnapshot root=WidgetManualRefresh.sample(data,"",null,end,(cfg,key,prev,limit)->{
                calls.incrementAndGet();
                assertEquals(cfg.getBoolean("includeBilling"),cfg.getBoolean("showAmounts"));
                return read(cfg,key,prev,limit);
            }).summary;
            assertNotNull(root);
            assertEquals(5,calls.get());
            assertEquals(5,root.sites.size());
            assertEquals(42,root.users);
            assertEquals(6,root.rpm);
            assertEquals(44,root.tpm);
            assertEquals(46,root.tokens);
            assertEquals(4,root.available);
            assertEquals(4,root.need); // ceil(21/20) + ceil(21/20), independent of the four pools
            assertFalse(root.shortage());
            assertEquals(200,root.today,0.01);
            assertEquals(800,root.lifetime,0.01);
            assertEquals(5,root.online);
            assertEquals(2,root.errorOnline);
            assertEquals(2,root.covered(0));
            assertEquals(2,root.value(0));
            assertEquals(2,root.e429);
            assertEquals(6,root.value(1));
            assertEquals(6,root.e529);
            assertEquals(1,root.find(D).sample.value(0));
            assertArrayEquals(new long[]{42},root.points);
            assertEquals(-1,root.find(D).sample.today,0);
            WidgetManualRefresh.Result one=WidgetManualRefresh.sample(data,D,root,end,WidgetManualRefreshTest::read);
            assertNotNull(one.site);
            assertNull(one.summary);
            assertEquals(21,one.site.sample.users);
            assertEquals(3,one.site.sample.value(1));
            assertEquals(2,one.site.sample.need);
            assertEquals(-1,one.site.sample.lifetime,0);

            conf.getJSONArray("sites").getJSONObject(1).put("includeBilling",false).put("billable",false);
            assertEquals(5,WidgetGrants.sync(c,conf).length());
            root=WidgetManualRefresh.sample(WidgetGrants.load(c),"",null,end,WidgetManualRefreshTest::read).summary;
            assertEquals(42,root.users);
            assertEquals(100,root.today,0);
            assertEquals(2,root.value(0));
            assertEquals(400,root.lifetime,0);
            assertEquals(-1,root.find(B).sample.today,0);
            conf.put("showAmounts",false);
            WidgetGrants.sync(c,conf);
            root=WidgetManualRefresh.sample(WidgetGrants.load(c),"",null,end,WidgetManualRefreshTest::read).summary;
            assertEquals(-1,root.today,0);
            assertEquals(-1,root.find(A).sample.today,0);
        } finally { WidgetGrants.sync(c,config(false)); }
    }

    @Test public void emptyScopesAndGrantLimit() throws Exception {
        try {
            WidgetGrants.sync(c,config(true,A,B,C,D,E,F));
            for(String id:new String[]{A,B,C,D,E}) set(id,FIXTURE);
            try {
                set(F,FIXTURE);
                fail("Six grants are not supported");
            } catch (IllegalArgumentException expected) {}
            JSONObject conf=grouped();
            JSONArray sites=conf.getJSONArray("sites");
            for (int i=0;i<sites.length();i++) sites.getJSONObject(i)
                    .put("includeBilling",false).put("includeCapacity",false).put("includeTraffic",false);
            assertEquals(5,WidgetGrants.sync(c,conf).length());
            WidgetSnapshot root=WidgetManualRefresh.sample(WidgetGrants.load(c),"",null,
                    SystemClock.elapsedRealtime()+6000,WidgetManualRefreshTest::read).summary;
            assertEquals(-1,root.users);
            assertEquals(-1,root.tokens);
            assertEquals(-1,root.available);
            assertEquals(-1,root.need);
            assertEquals(0,root.errorOnline);
            assertEquals(0,root.covered(0));
            assertEquals(-1,root.value(0));
            assertEquals(-1,root.e529);
            assertEquals(0,root.points.length);
            assertEquals(-1,root.today,0);
            assertEquals(21,root.find(C).sample.users);
            sites.getJSONObject(0).put("includeTraffic",true);
            WidgetGrants.sync(c,conf);
            root=WidgetManualRefresh.sample(WidgetGrants.load(c),"",null,
                    SystemClock.elapsedRealtime()+6000,WidgetManualRefreshTest::read).summary;
            assertEquals(-1,root.available);
            assertEquals(2,root.need);
            assertEquals(1,root.errorOnline);
            assertEquals(1,root.value(0));
            sites.getJSONObject(0).put("includeBilling","yes");
            try {
                WidgetGrants.sync(c,conf);
                fail("Invalid preferences must not fall through to legacy billing");
            } catch (IllegalArgumentException expected) {}
            assertFalse(WidgetGrants.load(c).has("grants"));
        } finally { WidgetGrants.sync(c,config(false)); }
    }

    @Test public void errorCoverageUsesTrafficSourcesForEachCode() throws Exception {
        long now=System.currentTimeMillis();
        JSONObject snapshot=new JSONObject().put("online",5).put("total",5).put("at",now)
                .put("minutes",5).put("codes",new JSONArray("[529,429,503]"))
                .put("values",new JSONArray("[6,2,10]")).put("limits",new JSONArray("[null,1,9]"))
                .put("coverage",new JSONArray("[2,1,2]")).put("errorOnline",2);
        WidgetSnapshot root=MonitorWidgetPlugin.decode(snapshot,now);
        assertEquals(5,root.online);
        assertEquals(2,root.errorOnline);
        assertEquals(6,root.value(0));
        assertEquals(1,root.covered(1));
        assertEquals(-1,root.value(1));
        assertFalse(root.alarm(1));
        assertTrue(root.alarm(2));
        snapshot.remove("errorOnline");
        assertEquals(-1,MonitorWidgetPlugin.decode(snapshot,now).value(2));
        snapshot.put("errorOnline",0).put("coverage",new JSONArray("[0,0,0]"));
        assertEquals(-1,MonitorWidgetPlugin.decode(snapshot,now).value(2));
    }
}
