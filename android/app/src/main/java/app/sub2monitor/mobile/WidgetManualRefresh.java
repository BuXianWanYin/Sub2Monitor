package app.sub2monitor.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicLong;

/** User-initiated work only. No Activity, persistent timers or background login. */
final class WidgetManualRefresh {
    private WidgetManualRefresh() {}
    private static final Handler main = new Handler(Looper.getMainLooper());
    // Expiry owns only the current single-site frames, never broadcast deadlines.
    private static final Handler singleExpiry = new Handler(Looper.getMainLooper());
    private static final ExecutorService coordinator = Executors.newSingleThreadExecutor();
    private static final ExecutorService readers = Executors.newFixedThreadPool(3);
    private static final Map<Integer,String> messages = new ConcurrentHashMap<>();
    private static final Map<String,WidgetSnapshot.Site> singles = new ConcurrentHashMap<>();
    private static final AtomicLong epoch = new AtomicLong();
    private static long last = -10000;
    private static volatile boolean pending;
    private static int serviceTap = -1;
    private static int tick;

    static String status(int id) {
        String message = messages.get(id);
        return message == null ? "" : message;
    }

    static WidgetSnapshot.Site individual(String id, WidgetSnapshot root) {
        WidgetSnapshot.Site saved = singles.get(id);
        WidgetSnapshot.Site current = root == null ? null : root.find(id);
        if (saved == null || saved.fresh(System.currentTimeMillis()) == null) return current;
        return current == null || current.sample == null || current.sample.at < saved.sample.at ? saved : current;
    }

    private static synchronized void clearSingles() {
        singleExpiry.removeCallbacksAndMessages(null);
        singles.clear();
    }

    private static synchronized void remember(Context c, WidgetSnapshot.Site site, long version) {
        if (epoch.get() != version) return;
        WidgetSnapshot.Site old = singles.put(site.id, site);
        if (old != null) singleExpiry.removeCallbacksAndMessages(old);
        singleExpiry.postAtTime(() -> {
            if (singles.remove(site.id, site)) MonitorWidgetProvider.rebind(c);
        }, site, SystemClock.uptimeMillis() + WidgetSnapshot.MAX_AGE_MS);
    }

    static void invalidate(Context c) {
        epoch.incrementAndGet();
        clearSingles();
        messages.clear();
        // A prior configuration may have shown amounts or a now-disabled site.
        MonitorWidgetProvider.publish(c,null);
    }

    static void fromApp(Context c, WidgetSnapshot value) {
        epoch.incrementAndGet();
        clearSingles();
        MonitorWidgetProvider.publish(c,value);
        main.post(() -> {
            if (serviceTap != -1) {
                int id=serviceTap;
                serviceTap=-1;
                message(c,id,value==null ? "暂无新数据" : WidgetSnapshot.time(value.at));
            }
        });
    }

    private static void message(Context c, int id, String text) {
        messages.put(id,text);
        MonitorWidgetProvider.rebind(c);
        if (!text.equals("刷新中")) main.postDelayed(() -> {
            if (messages.remove(id,text)) MonitorWidgetProvider.rebind(c);
        },4500);
    }

    private static void finish(BroadcastReceiver.PendingResult token) {
        if (token!=null) token.finish();
    }

    static void request(Context context, int id, BroadcastReceiver.PendingResult token) {
        request(context,id,token,WidgetReadClient::read);
    }

    static void request(Context context, int id, BroadcastReceiver.PendingResult token, Reader reader) {
        Context c=context.getApplicationContext();
        long now=SystemClock.elapsedRealtime();
        if (pending || serviceTap != -1 || now-last<1800) {
            if (!messages.containsKey(id)) message(c,id,"稍后再试");
            finish(token);
            return;
        }
        last=now;
        int ticket=++tick;
        message(c,id,"刷新中");
        if (MonitorWidgetPlugin.refreshInPlace()) {
            serviceTap=id;
            main.postDelayed(() -> {
                if (ticket==tick && serviceTap==id) {
                    serviceTap=-1;
                    message(c,id,"刷新超时");
                }
            },12000);
            finish(token);
            return;
        }
        pending=true;
        long version=epoch.get();
        String selected=WidgetConfigureActivity.site(c,id);
        // Always release the OS broadcast even when name resolution is stalled.
        main.postDelayed(() -> {
            if (ticket==tick && pending) {
                pending=false;
                finish(token);
                message(c,id,"刷新超时");
            }
        },8400);
        coordinator.execute(() -> {
            Result result;
            try {
                result=sample(WidgetGrants.load(c), selected, MonitorWidgetProvider.current(),
                        now+7400, reader);
            } catch(Exception failure) { result=new Result("请检查授权"); }
            Result value=result;
            main.post(() -> {
                if (!pending || ticket!=tick) return;
                pending=false;
                try {
                    if (version!=epoch.get() || !selected.equals(WidgetConfigureActivity.site(c,id))) {
                        messages.remove(id);
                        MonitorWidgetProvider.rebind(c);
                        return;
                    }
                    if (value.summary!=null) {
                        clearSingles();
                        MonitorWidgetProvider.publish(c,value.summary);
                    } else if (value.site!=null) {
                        remember(c, value.site, version);
                    }
                    message(c,id,value.message);
                } finally { finish(token); }
            });
        });
    }

    interface Reader {
        WidgetSnapshot read(JSONObject config,String key,WidgetSnapshot previous,long deadline) throws Exception;
    }
    static final class Result {
        String message;
        WidgetSnapshot summary;
        WidgetSnapshot.Site site;
        Result(String message) { this.message=message; }
    }

    static Result sample(JSONObject data,String selected,WidgetSnapshot prior,long deadline,Reader read) throws Exception {
        JSONObject sites=data.optJSONObject("sites"), grants=data.optJSONObject("grants");
        if(data.optBoolean("suspend",true) || sites==null || sites.length()==0) return new Result("请先同步");
        boolean all=selected.isEmpty();
        if(!all && !sites.has(selected)) return new Result("站点不可用");
        if(grants==null || grants.length()==0) return new Result("请授权刷新");
        List<String> ids=new ArrayList<>();
        for(Iterator<String> it=sites.keys();it.hasNext();) {
            String id=it.next();
            if(all || id.equals(selected)) {
                if(!grants.has(id)) return new Result(all?"授权不全":"请授权刷新");
                ids.add(id);
            }
        }
        if(ids.size()>WidgetGrants.MAX_GRANTS || ids.isEmpty()) return new Result("请选择单站");
        List<Future<WidgetSnapshot.Site>> tasks=new ArrayList<>();
        List<WidgetSnapshot.Site> rows=new ArrayList<>();
        try {
            for(String id: ids){
                JSONObject cfg=new JSONObject(sites.getJSONObject(id).toString());
                for(String field:new String[]{"minutes","codes","limits","showAmounts"})
                    cfg.put(field,data.opt(field));
                // Suppress both secondary group-cost reads and widget amounts.
                // Non-billing sites still need rate and token data for their cards.
                if (!included(cfg,"includeBilling")) cfg.put("showAmounts",false);
                String key=grants.getString(id);
                WidgetSnapshot.Site prev=individual(id,prior);
                tasks.add(readers.submit(() -> {
                    WidgetSnapshot snap=read.read(cfg,key,prev==null?null:prev.sample,deadline);
                    if(snap==null) return null;
                    if(!cfg.optBoolean("showAmounts", false)) {snap.today=-1; snap.lifetime=-1;}
                    return new WidgetSnapshot.Site(id,cfg.getString("name"),snap);
                }));
            }
            for(Future<WidgetSnapshot.Site> task:tasks) {
                WidgetSnapshot.Site row=task.get(Math.max(1,deadline-SystemClock.elapsedRealtime()),TimeUnit.MILLISECONDS);
                if(row==null) return new Result("刷新失败");
                rows.add(row);
            }
        } catch(ExecutionException ex) {
            return new Result(ex.getCause() instanceof SecurityException?"授权失效":"刷新失败");
        } catch(TimeoutException timeout){return new Result("刷新超时");}
        finally {for(Future<?> f:tasks)f.cancel(true);}
        Result result=new Result(WidgetSnapshot.time(rows.get(0).sample.at));
        if(!all && sites.length()>1) result.site=rows.get(0);
        else result.summary=aggregate(data,rows,prior);
        return result;
    }

    private static boolean included(JSONObject cfg, String field) {
        return !cfg.has(field) || Boolean.TRUE.equals(cfg.opt(field));
    }

    private static long add(long a,long b){return a<0 || b<0 ? -1 : a+b;}
    private static double money(double a,double b){return a<0 || b<0 ? -1 : a+b;}
    private static WidgetSnapshot aggregate(JSONObject data,List<WidgetSnapshot.Site> rows,WidgetSnapshot old) throws Exception {
        WidgetSnapshot first=rows.get(0).sample;
        long users=0,available=0,need=0,rpm=0,tpm=0,tokens=0,at=first.at,e429=0,e529=0;
        double today=0,lifetime=0;
        List<WidgetSnapshot> traffic=new ArrayList<>();
        boolean capacity=false, bills=false;
        JSONObject sites=data.getJSONObject("sites");
        // The app resolves active parents. Each station ID appears just once in
        // this roster, even if its pool card is rendered under several fronts.
        for(WidgetSnapshot.Site site:rows){
            WidgetSnapshot row=site.sample;
            JSONObject cfg=sites.getJSONObject(site.id);
            at=Math.min(at,row.at);
            if (included(cfg,"includeTraffic")) {
                traffic.add(row);
                e429=add(e429,row.e429);e529=add(e529,row.e529);
                users=add(users,row.users);
                // Each front already includes its downstream requests; round per site before summing.
                need=add(need,row.need);
                rpm=add(rpm,row.rpm);tpm=add(tpm,row.tpm);tokens=add(tokens,row.tokens);
            }
            if (included(cfg,"includeCapacity")) {
                capacity=true;
                available=add(available,row.available);
            }
            if (included(cfg,"includeBilling")) {
                bills=true;
                today=money(today,row.today); lifetime=money(lifetime,row.lifetime);
            }
        }
        WidgetSnapshot order=traffic.isEmpty()?first:traffic.get(0);
        int n=order.size();
        Object[] codes=new Object[n],values=new Object[n],coverage=new Object[n],limits=new Object[n];
        JSONArray thresholds=data.optJSONArray("limits");
        for(WidgetSnapshot row:traffic) if(!order.sameOrder(row))throw new IllegalArgumentException();
        for(int i=0;i<n;i++){
            codes[i]=order.code(i);
            limits[i]=thresholds==null?null:thresholds.opt(i);
            long count=0,covered=0;
            for(WidgetSnapshot row:traffic){
                count=add(count,row.value(i));
                if(row.value(i)>=0) covered++;
            }
            values[i]=count; coverage[i]=covered;
        }
        // Empty scope means unavailable, not a measured zero.
        if (traffic.isEmpty()) users=need=rpm=tpm=tokens=-1;
        if (!capacity) available=-1;
        if (!bills) today=lifetime=-1;
        WidgetSnapshot root=WidgetSnapshot.make(System.currentTimeMillis(),at,rows.size(),rows.size(),
            first.minutes,users,available,need,e429,e529,traffic.size());
        if(root==null||!root.select(codes,values,limits,coverage))throw new IllegalArgumentException();
        root.rpm=rpm; root.tpm=tpm; root.tokens=tokens; root.today=today; root.lifetime=lifetime;
        root.sites.addAll(rows);
        if(users>=0) {
            int keep=old!=null && first.minutes==old.minutes && old.total==rows.size()
                    && at>old.at && at-old.at<=first.minutes*60000 ? Math.min(old.points.length,71):0;
            root.points=new long[keep+1];
            if(keep>0)System.arraycopy(old.points,old.points.length-keep,root.points,0,keep);
            root.points[keep]=users;
        }
        return root;
    }
}
