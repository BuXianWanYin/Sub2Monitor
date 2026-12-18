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
    @Test public void nativeRowsAndPrivateDefaults() throws Exception {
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
    @Test public void fourSizesAllowIndependentSelectionsAndPrivacy() throws Exception {
        long now = System.currentTimeMillis();
        int[][] sizes = {{152,152},{332,152},{332,332},{648,332}};
        JSONObject root = new JSONObject().put("at",now).put("minutes",5).put("online",3).put("total",3)
                .put("users",1400).put("available",271).put("need",71).put("today",11450.23)
                .put("rpm",6980).put("tpm",98736421).put("tokens",41450000000L)
                .put("points",new JSONArray("[550,700,930,740,790,850,990,930,1160,1250,1400]"))
                .put("codes",new JSONArray("[429,529,502,503]")).put("coverage",new JSONArray("[3,3,3,3]"))
                .put("values",new JSONArray("[8,1,0,2]")).put("limits",new JSONArray("[null,null,null,null]"));
        String[] names={"S2","S4","P1"}, inks={"#00b978","#087dff","#9843ff"};
        String[] series={"[460,510,690,640,590,650,690,620,700,740,910,940,860,820]",
                "[365,390,220,330,410,432,395,492,425,541,467,411,462]",
                "[60,64,72,68,65,72,77,83,85,97,110,115,108,118]"};
        int[] counts={820,462,118},available={123,98,50},need={41,24,6};
        JSONArray list=new JSONArray();
        for(int i=0;i<3;i++) list.put(new JSONObject().put("id",String.format(java.util.Locale.US,"%032x",i+1))
                .put("name",names[i]).put("color",inks[i]).put("online",1).put("total",1).put("minutes",5)
                .put("at",now).put("users",counts[i]).put("today",20+i).put("available",available[i])
                .put("need",need[i]).put("points",new JSONArray(series[i])));
        WidgetSnapshot sample=MonitorWidgetPlugin.decode(root.put("sites",list),now);
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        int a=9000001,b=9000002;
        android.content.SharedPreferences prefs=context.getSharedPreferences("monitor_widgets",Context.MODE_PRIVATE);
        assertTrue(prefs.edit().putString("site."+a,sample.sites.get(0).id)
                .putBoolean("hide."+b,false).commit());
        try{
            for(int theme:new int[]{16,32})for(int[] size:sizes){
                android.content.res.Configuration config=new android.content.res.Configuration(context.getResources().getConfiguration());
                config.uiMode=(config.uiMode&~48)|theme;
                Context c=context.createConfigurationContext(config);
                int id=size[0]<200?a:b;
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
                    assertTrue(refresh.getWidth() >= Math.floor(dp*24));
                    assertTrue(refresh.getRight() <= v.findViewById(R.id.widget_configure).getLeft());
                    assertTrue(v.findViewById(R.id.widget_configure).hasOnClickListeners());
                    assertTrue(v.findViewById(R.id.widget_root).hasOnClickListeners());
                    assertEquals(id==a?"S2":c.getString(R.string.widget_title),((TextView)v.findViewById(R.id.widget_title)).getText().toString());
                    assertEquals(id==a?0:3,((LinearLayout)v.findViewById(R.id.widget_rows)).getChildCount());
                    String cost=((TextView)v.findViewById(R.id.widget_cost)).getText().toString()+((TextView)v.findViewById(R.id.widget_total_cost)).getText().toString();
                    assertEquals(id==b,cost.contains("$"));
                });
                if("1".equals(InstrumentationRegistry.getArguments().getString("captureWidgets"))){
                    java.io.File file=new java.io.File(context.getCacheDir(),"widget-"+theme+"-"+size[0]+"x"+size[1]+".png");
                    try(java.io.FileOutputStream stream=new java.io.FileOutputStream(file)){assertTrue(bm.compress(Bitmap.CompressFormat.PNG,100,stream));}
                }
                bm.recycle();
            }
            prefs.edit().putString("site."+a,"ffffffffffffffffffffffffffffffff").commit();
            InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                View v=MonitorWidgetProvider.render(context,sample,a,152,152).apply(context,new FrameLayout(context));
                assertEquals(View.GONE,v.findViewById(R.id.widget_body).getVisibility());
                assertEquals(context.getString(R.string.widget_pending),((TextView)v.findViewById(R.id.widget_title)).getText().toString());
            });
        } finally {
            WidgetConfigureActivity.forget(context,a);
            WidgetConfigureActivity.forget(context,b);
        }
    }
}
