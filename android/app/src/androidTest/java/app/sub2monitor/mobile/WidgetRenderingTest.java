package app.sub2monitor.mobile;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class WidgetRenderingTest {
    @Test public void refreshAlwaysUsesAnIndependentImmutableBroadcast() {
        Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
        android.app.PendingIntent first = MonitorWidgetProvider.refreshAction(c, 1000910);
        android.app.PendingIntent other = MonitorWidgetProvider.refreshAction(c, 1000911);
        assertNotEquals(first, other);
        assertEquals(first, MonitorWidgetProvider.refreshAction(c, 1000910));
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            assertTrue(first.isBroadcast());
            assertTrue(first.isImmutable());
            assertFalse(first.isActivity());
        }
    }

    private static String allText(View v){
        StringBuilder out=new StringBuilder();
        if(v.getContentDescription()!=null)out.append(v.getContentDescription());
        if(v instanceof TextView)out.append(((TextView)v).getText());
        if(v instanceof android.view.ViewGroup){
            android.view.ViewGroup parent=(android.view.ViewGroup)v;
            for(int i=0;i<parent.getChildCount();i++)out.append(allText(parent.getChildAt(i)));
        }
        return out.toString();
    }

    @Test public void nativeRowsAndInvalidIdWithholdsCosts() throws Exception {
        long now = System.currentTimeMillis();
        JSONObject data = new JSONObject().put("at", now).put("online", 4).put("total", 4)
                .put("minutes", 5).put("users", 12).put("today", 4.5);
        JSONArray rows = new JSONArray();
        for (int i = 0; i < 4; i++) {
            rows.put(new JSONObject().put("id", String.format("%032x", i + 1))
                    .put("name", "S" + i).put("color", "#00967e").put("minutes", 5)
                    .put("at", now).put("online", 1).put("total", 1).put("users", 3)
                    .put("points", new JSONArray("[0,2,3]")));
        }
        WidgetSnapshot sample = MonitorWidgetPlugin.decode(data.put("sites", rows), now);
        assertEquals(4, sample.sites.size());
        assertEquals("#00967e", sample.sites.get(0).sample.color);
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            View card = MonitorWidgetProvider.render(context, sample).apply(context, new FrameLayout(context));
            LinearLayout stack = card.findViewById(R.id.widget_rows);
            assertEquals(3, stack.getChildCount());
            assertEquals("S2", ((TextView) stack.getChildAt(2).findViewById(R.id.row_name)).getText().toString());
            assertEquals("", ((TextView) card.findViewById(R.id.widget_total_cost)).getText().toString());
            MonitorWidgetProvider.render(context, null).reapply(context, card);
            assertEquals(0, stack.getChildCount());
            assertEquals(View.GONE, card.findViewById(R.id.widget_body).getVisibility());
        });
    }

    @Test public void loneSampleIsAHollowDotNotSyntheticHistory() {
        Bitmap image = WidgetChart.draw(new long[]{0}, Color.BLUE, 80, 30);
        assertEquals(0, Color.alpha(image.getPixel(150, 30)));
        assertTrue(Color.alpha(image.getPixel(156, 30)) > 0);
        assertEquals(0, Color.alpha(image.getPixel(60, 30)));
    }

    @Test public void reapplyReleasesHiddenStatsRingsAndCapacity() {
        Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
        long now = System.currentTimeMillis();
        WidgetSnapshot sample = WidgetSnapshot.make(now, now, 1, 1, 5, 342, 456, 123, 1, 2);
        WidgetSnapshot row = WidgetSnapshot.make(now, now, 1, 1, 5, 342, 456, 123, 1, 2);
        row.cpu = 53;
        row.ram = 82;
        row.ttft = 1250;
        sample.sites.add(new WidgetSnapshot.Site("single", "S1", row));
        sample.points = new long[]{222, 342};
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> {
            View card = MonitorWidgetProvider.render(c, sample).apply(c, new FrameLayout(c));
            android.widget.ImageView cpu = card.findViewById(R.id.single_cpu_ring);
            android.widget.ImageView ram = card.findViewById(R.id.single_ram_ring);
            android.widget.ImageView graph = card.findViewById(R.id.widget_graph);
            assertNotNull(cpu.getDrawable());
            assertNotNull(ram.getDrawable());
            assertNotNull(graph.getDrawable());
            assertTrue(allText(card).contains("TTFT 1.25s"));
            assertTrue(allText(card).contains("456"));
            MonitorWidgetProvider.render(c, null).reapply(c, card);
            assertNull(cpu.getDrawable());
            assertNull(ram.getDrawable());
            assertNull(graph.getDrawable());
            assertFalse(allText(card).contains("TTFT 1.25s"));
            assertFalse(allText(card).contains("456"));
            assertFalse(allText(card).contains("342"));
            MonitorWidgetProvider.render(c, sample).reapply(c, card);
            assertNotNull(cpu.getDrawable());
            assertTrue(allText(card).contains("TTFT 1.25s"));
        });
    }

    @Test public void fourSizesAllowIndependentSelectionsAndPrivacy() throws Exception {
        long now = System.currentTimeMillis();
        int[][] sizes = {{152,152},{332,152},{332,332},{648,332}};
        JSONObject root = new JSONObject().put("at",now).put("minutes",5).put("online",3).put("total",3)
                .put("users",1427).put("available",299).put("need",180).put("today",119706.05).put("lifetime",572859.38)
                .put("rpm",7000).put("tpm",430000000).put("tokens",644770000000L)
                .put("points",new JSONArray("[550,700,930,740,790,850,990,930,1160,1250,1400]"))
                .put("codes",new JSONArray("[429,529,502,503]")).put("coverage",new JSONArray("[3,3,3,3]"))
                .put("values",new JSONArray("[8,1,0,2]")).put("limits",new JSONArray("[null,null,null,null]"));
        String[] names={"S2","S4","P1"}, inks={"#00b978","#087dff","#9843ff"};
        String[] series={"[460,510,690,640,590,650,690,620,700,740,910,940,860,820]",
                "[365,390,220,330,410,432,395,492,425,541,467,411,462]",
                "[60,64,72,68,65,72,77,83,85,97,110,115,108,118]"};
        int[] counts={765,369,293},available={174,71,54},need={94,60,26};
        int[] rpm={3600,2200,1200},tpm={236800000,128400000,64800000};
        int[] cpu={46,80,93},ram={67,90,74},ttft={740,1160,620};
        long[] tokens={410000000000L,212000000000L,22770000000L};
        double[] sla={99.92,99.68,99.97},today={55124.63,60875.37,3706.05},lifetime={290693.83,278306.17,3859.38};
        JSONArray list=new JSONArray();
        for(int i=0;i<3;i++) list.put(new JSONObject().put("id",String.format(java.util.Locale.US,"%032x",i+1))
                .put("name",names[i]).put("color",inks[i]).put("online",1).put("total",1).put("minutes",5)
                .put("at",now).put("users",counts[i]).put("today",today[i]).put("available",available[i])
                .put("lifetime",lifetime[i]).put("tokens",tokens[i]).put("rpm",rpm[i]).put("tpm",tpm[i])
                .put("cpu",cpu[i]).put("ram",ram[i]).put("sla",sla[i]).put("ttft",ttft[i])
                .put("codes",new JSONArray("[429,529,502,503]")).put("coverage",new JSONArray("[1,1,1,1]"))
                .put("values",new JSONArray(new String[]{"[5,0,0,1]","[3,1,0,1]","[0,0,0,0]"}[i]))
                .put("limits",new JSONArray("[null,null,null,null]"))
                .put("need",need[i]).put("points",new JSONArray(series[i])));
        WidgetSnapshot sample=MonitorWidgetPlugin.decode(root.put("sites",list),now);
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        int a=9000001,b=9000002,medium=9000003;
        android.content.SharedPreferences prefs=context.getSharedPreferences("monitor_widgets",Context.MODE_PRIVATE);
        assertTrue(prefs.edit().putString("site."+a,sample.sites.get(0).id)
                .remove("hide."+a).putBoolean("hide.1000004",true)
                .putString("site."+medium,sample.sites.get(1).id)
                .putBoolean("hide."+medium,false).putBoolean("hide."+b,false).commit());
        assertEquals(572859.38,sample.lifetime,0.001);
        assertEquals(3,sample.total);
        assertEquals(99.68,sample.sites.get(1).sample.sla,0.001);
        try{
            for(int theme:new int[]{16,32})for(int[] size:sizes){
                android.content.res.Configuration config=new android.content.res.Configuration(context.getResources().getConfiguration());
                config.uiMode=(config.uiMode&~48)|theme;
                Context c=context.createConfigurationContext(config);
                int id=size[0]<200?a:size[1]<200?medium:b;
                float dp=c.getResources().getDisplayMetrics().density;
                int w=Math.round(size[0]*dp),h=Math.round(size[1]*dp);
                Bitmap bm=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
                InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                    View v=MonitorWidgetProvider.render(c,sample,id,size[0],size[1]).apply(c,new FrameLayout(c));
                    v.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
                    v.layout(0,0,w,h);
                    v.draw(new android.graphics.Canvas(bm));
                    View refresh=v.findViewById(R.id.widget_refresh);
                    assertTrue(refresh.hasOnClickListeners());
                    assertEquals(c.getString(R.string.widget_refresh),refresh.getContentDescription());
                    assertTrue(refresh.getWidth() >= Math.floor(dp*48));
                    assertTrue(refresh.getHeight() >= Math.floor(dp*48));
                    assertTrue(refresh.getRight() <= v.findViewById(R.id.widget_configure).getLeft());
                    assertTrue(v.findViewById(R.id.widget_configure).hasOnClickListeners());
                    assertTrue(v.findViewById(R.id.widget_root).hasOnClickListeners());
                    assertEquals(id==a?"S2":id==medium?"S4":c.getString(R.string.widget_title),((TextView)v.findViewById(R.id.widget_title)).getText().toString());
                    boolean columns=theme==32 && size[0]>=480;
                    assertEquals(id==b?3:0,((LinearLayout)v.findViewById(columns?R.id.widget_columns:R.id.widget_rows)).getChildCount());
                    String cost=((TextView)v.findViewById(R.id.widget_cost)).getText().toString()+((TextView)v.findViewById(R.id.widget_total_cost)).getText().toString();
                    assertTrue(cost.contains("$"));
                    if(id==a){
                        assertEquals(View.GONE,v.findViewById(R.id.widget_small_time).getVisibility());
                        assertEquals(View.VISIBLE,v.findViewById(R.id.widget_cost).getVisibility());
                        assertTrue(cost.contains("55,124.63"));
                        assertTrue(((TextView)v.findViewById(R.id.widget_lifetime)).getText().toString().contains("290,693.83"));
                        for(int field:new int[]{R.id.widget_small_quality,R.id.widget_small_resources,R.id.widget_traffic,R.id.widget_lifetime,R.id.widget_small_token}){
                            TextView label=v.findViewById(field);
                            assertEquals(View.VISIBLE,label.getVisibility());
                            assertTrue(label.getHeight()>0);
                            assertEquals(0,label.getLayout().getEllipsisCount(0));
                        }
                        assertEquals("Token 410B", ((TextView)v.findViewById(R.id.widget_small_token)).getText().toString());
                        assertTrue(((TextView)v.findViewById(R.id.widget_traffic)).getText().toString().contains("RPM 3.6K"));
                        assertTrue(((TextView)v.findViewById(R.id.widget_small_resources)).getText().toString().contains("RAM 67%"));
                        assertTrue(((TextView)v.findViewById(R.id.widget_small_quality)).getText().toString().contains("740ms"));
                    }else{
                        int field=id==medium?R.id.single_ttft:R.id.row_ttft;
                        TextView latency=v.findViewById(field);
                        assertEquals(id==medium?"TTFT 1.16s":"TTFT 740ms",latency.getText().toString());
                        assertEquals(0,latency.getLayout().getEllipsisCount(0));
                        assertEquals(View.VISIBLE,v.findViewById(R.id.error_cell_3).getVisibility());
                        assertTrue(latency.getHeight()>0);
                        assertTrue(((TextView)v.findViewById(size[0]>=480&&!columns?R.id.widget_lifetime:R.id.widget_footer_lifetime))
                                .getText().toString().contains("$"));
                    }
                    View chart=v.findViewById(id==b?R.id.row_graph:R.id.widget_graph);
                    assertTrue(chart.getWidth()>0 && chart.getHeight()>0);
                    if(id==b&&size[0]==332){
                        assertTrue(((TextView)v.findViewById(R.id.row_today_compact)).getText().toString().contains("55,124.63"));
                        assertTrue(((TextView)v.findViewById(R.id.row_lifetime_compact)).getText().toString().contains("290,693.83"));
                    }
                    for(String note:new String[]{"刷新中","请配置授权","12:34:56",""}){
                        MonitorWidgetProvider.render(c,sample,id,size[0],size[1],note).reapply(c,v);
                        assertEquals(note, ((TextView)v.findViewById(R.id.widget_feedback)).getText().toString());
                        assertEquals(note.isEmpty()?View.GONE:View.VISIBLE,v.findViewById(R.id.widget_feedback).getVisibility());
                        assertEquals("刷新中".equals(note)?View.VISIBLE:View.GONE,v.findViewById(R.id.widget_progress).getVisibility());
                        assertEquals("刷新中".equals(note)?View.GONE:View.VISIBLE,v.findViewById(R.id.widget_refresh_icon).getVisibility());
                        assertEquals(View.VISIBLE,v.findViewById(R.id.widget_body).getVisibility());
                        assertTrue(v.findViewById(R.id.widget_refresh).getContentDescription().toString().contains(note));
                    }
                    // Check all text and content descriptions, including hidden views
                    // retained by launchers on theme, preference and account changes.
                    MonitorWidgetProvider.render(c,sample,1000004,size[0],size[1]).reapply(c,v);
                    assertFalse(allText(v).contains("$"));
                    MonitorWidgetProvider.render(c,null,id,size[0],size[1]).reapply(c,v);
                    assertFalse(allText(v).contains("$"));
                    assertEquals(View.GONE,v.findViewById(R.id.widget_body).getVisibility());
                });
                if("1".equals(InstrumentationRegistry.getArguments().getString("captureWidgets"))){
                    java.io.File file=new java.io.File(context.getCacheDir(),"widget-"+theme+"-"+size[0]+"x"+size[1]+".png");
                    try(java.io.FileOutputStream stream=new java.io.FileOutputStream(file)){assertTrue(bm.compress(Bitmap.CompressFormat.PNG,100,stream));}
                }
                bm.recycle();
            }
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                float density=context.getResources().getDisplayMetrics().density;
                for(int[] size:new int[][]{{110,110},{136,136},{152,152},{250,110},{260,134},{332,152},{250,250},{530,250}}){
                    int w=Math.round(size[0]*density),h=Math.round(size[1]*density);
                    View compact=MonitorWidgetProvider.render(context,sample,a,size[0],size[1]).apply(context,new FrameLayout(context));
                    compact.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(h,View.MeasureSpec.EXACTLY));
                    compact.layout(0,0,w,h);
                    assertTrue("trend must survive resizing "+size[0]+"x"+size[1],
                            compact.findViewById(R.id.widget_graph).getHeight()>0);
                    assertTrue(allText(compact).contains("55,124.63"));
                    assertTrue(allText(compact).contains("290,693.83"));
                }
                WidgetSnapshot partial=WidgetSnapshot.make(now,now,1,3,5,4,5,1,0,1);
                partial.sites.add(sample.sites.get(0));
                View overview=MonitorWidgetProvider.render(context,partial,b,332,152).apply(context,new FrameLayout(context));
                assertEquals(View.GONE,overview.findViewById(R.id.widget_single_stats).getVisibility());
                assertEquals(View.GONE,overview.findViewById(R.id.widget_small_resources).getVisibility());
                View card=MonitorWidgetProvider.render(context,sample,b,648,332).apply(context,new FrameLayout(context));
                assertTrue(((TextView)card.findViewById(R.id.row_lifetime)).getText().toString().contains("$"));
                MonitorWidgetProvider.render(context,sample,1000004,648,332).reapply(context,card);
                assertFalse(allText(card).contains("$"));
                WidgetSnapshot stale=WidgetSnapshot.make(now-180001,now-180001,1,1,5,4,5,1,0,1);
                stale.lifetime=550;
                stale.today=2.75;
                MonitorWidgetProvider.render(context,stale,b,648,332).reapply(context,card);
                assertFalse(allText(card).contains("$"));
            });
            prefs.edit().putString("site."+a,"ffffffffffffffffffffffffffffffff").commit();
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                View v=MonitorWidgetProvider.render(context,sample,a,152,152).apply(context,new FrameLayout(context));
                assertEquals(View.GONE,v.findViewById(R.id.widget_body).getVisibility());
                assertEquals(context.getString(R.string.widget_pending),((TextView)v.findViewById(R.id.widget_title)).getText().toString());
            });
        } finally {
            WidgetConfigureActivity.forget(context,a);
            WidgetConfigureActivity.forget(context,b);
            WidgetConfigureActivity.forget(context,medium);
            WidgetConfigureActivity.forget(context,1000004);
        }
    }
}
