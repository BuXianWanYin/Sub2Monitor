package app.sub2monitor.mobile;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "Sub2HomeWidget")
public final class MonitorWidgetPlugin extends Plugin {
    // Activity, permission and service callbacks share the main looper. Never keep a bridge
    // alive for a widget. A new process has neither a session nor a pending start.
    private static volatile WeakReference<MonitorWidgetPlugin> current = new WeakReference<>(null);
    private static int sequence;
    private int requestId;
    private ActivityResultLauncher<String> permission;
    private PluginCall pending;
    private boolean resumed, grantedOnResume;
    private volatile WidgetMonitorService service;
    private int interval = 30;

    @Override public void load() {
        current = new WeakReference<>(this);
        permission = getActivity().registerForActivityResult(
                new ActivityResultContracts.RequestPermission(), granted -> {
                    if (pending == null) return;
                    if (!granted) failStart("请允许通知，以便查看或停止桌面刷新。");
                    else if (resumed) launch();
                    else grantedOnResume = true; // Permission result can precede onResume.
                });
    }

    @Override protected void handleOnResume() {
        resumed = true;
        if (grantedOnResume) launch();
    }

    @Override protected void handleOnPause() { resumed = false; }

    @Override protected void handleOnDestroy() {
        resumed = false;
        if (current.get() == this) current.clear();
        cancelMonitor();
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        if (Intent.ACTION_MAIN.equals(intent.getAction())
                && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            String id=intent.getStringExtra("widgetSite");
            intent.removeExtra("widgetSite");
            if(id!=null && id.matches("[a-f0-9]{32}"))
                execute(() -> notifyListeners("openSite",new JSObject().put("id",id),true));
        }
        // BridgeActivity also sends the initial intent here on a cold launch.
        if (MonitorWidgetProvider.REFRESH.equals(intent.getAction())
                && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) {
            intent.setAction(Intent.ACTION_MAIN);
            execute(() -> notifyListeners("manualRefresh", new JSObject(), true));
        }
    }

    @PluginMethod public void syncRefreshSites(PluginCall call) {
        try {
            JSONArray ids=WidgetGrants.sync(getContext().getApplicationContext(),call.getData());
            call.resolve(new JSObject().put("ids",ids));
        } catch(Exception error) { call.reject("组件配置同步失败"); }
    }

    @PluginMethod public void setRefreshKey(PluginCall call) {
        try {
            JSONArray ids=WidgetGrants.set(getContext().getApplicationContext(),call.getData());
            call.resolve(new JSObject().put("ids",ids));
        } catch(Exception error) { call.reject("组件授权保存失败"); }
    }

    @PluginMethod public void startMonitor(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!resumed || current.get() != this || getActivity().isFinishing()) {
                call.reject("请在应用前台开启桌面刷新。");
                return;
            }
            if (pending != null) {
                call.reject("正在开启桌面刷新。");
                return;
            }
            if (!MonitorCadence.valid(call.getInt("interval", 0))) {
                call.reject("请选择 10、30 或 60 秒。");
                return;
            }
            pending = call;
            if (Build.VERSION.SDK_INT >= 33 && getContext().checkSelfPermission(
                    Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                try {
                    permission.launch(Manifest.permission.POST_NOTIFICATIONS);
                } catch (IllegalStateException unavailable) {
                    failStart("请返回前台后重试。");
                }
            } else launch();
        });
    }

    private void launch() {
        grantedOnResume = false;
        try {
            if (!WidgetMonitorService.notificationsEnabled(getContext())) {
                failStart("请先开启桌面组件刷新通知。");
                return;
            }
            requestId = ++sequence;
            Intent start = new Intent(getContext(), WidgetMonitorService.class)
                    .putExtra(WidgetMonitorService.REQUEST, requestId);
            ContextCompat.startForegroundService(getContext(), start);
            final int expected = requestId;
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                if (pending != null && requestId == expected) failStart("系统未启动桌面刷新。");
            }, 10000);
        } catch (RuntimeException denied) {
            failStart("系统暂不允许启动桌面刷新。");
        }
    }

    static MonitorWidgetPlugin starting(int id) {
        MonitorWidgetPlugin plugin = current.get();
        return plugin != null && plugin.pending != null && id != 0 && plugin.requestId == id
                ? plugin : null;
    }

    int requestedInterval() { return pending.getInt("interval", 0); }

    void failStart(String reason) {
        grantedOnResume = false;
        requestId = 0;
        if (pending != null) pending.reject(reason);
        pending = null;
    }

    void started(WidgetMonitorService source) {
        requestId = 0;
        service = source;
        interval = requestedInterval();
        pending.resolve(status());
        pending = null;
        sendState();
        MonitorWidgetProvider.rebind(source);
    }

    void stopped(WidgetMonitorService source) {
        if (service != source) return;
        service = null;
        sendState();
        MonitorWidgetProvider.rebind(source);
    }

    static boolean canRefreshInPlace() {
        MonitorWidgetPlugin plugin = current.get();
        WidgetMonitorService source = plugin == null ? null : plugin.service;
        return source != null && WidgetMonitorService.notificationsEnabled(source);
    }

    // Only forward the tap to a running, user-enabled session. The WebView's
    // existing sampler owns authorization, request coalescing and cooldowns.
    static boolean refreshInPlace() {
        MonitorWidgetPlugin plugin = current.get();
        WidgetMonitorService source = plugin == null ? null : plugin.service;
        if (source == null || !WidgetMonitorService.notificationsEnabled(source)) return false;
        plugin.execute(() -> {
            if (current.get() == plugin && plugin.service == source)
                plugin.notifyListeners("manualRefresh", new JSObject().put("inPlace", true));
        });
        return true;
    }

    void tick(int seconds) {
        execute(() -> notifyListeners("monitorTick", new JSObject().put("interval", seconds)));
    }

    private void sendState() {
        JSObject state = status();
        execute(() -> notifyListeners("monitorState", state));
    }

    private JSObject status() {
        return new JSObject().put("running", service != null).put("interval", interval);
    }

    private void cancelMonitor() {
        failStart("已取消桌面刷新。");
        if (service != null) service.stopNow();
    }

    @PluginMethod public void stopMonitor(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            cancelMonitor();
            call.resolve(status());
        });
    }

    @PluginMethod public void monitorStatus(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(status()));
    }

    private static Object[] numbers(JSONObject data, String key) {
        JSONArray a = data.optJSONArray(key);
        if (a == null || a.length() > (key.equals("points") ? 72 : WidgetSnapshot.MAX_CODES))
            return new Object[0];
        Object[] result = new Object[a.length()];
        for (int i = 0; i < result.length; i++) result[i] = a.opt(i);
        return result;
    }

    private static WidgetSnapshot sample(JSONObject data, long now) {
        WidgetSnapshot s = WidgetSnapshot.make(now,
            data.opt("at"), data.opt("online"), data.opt("total"), data.opt("minutes"),
            data.opt("users"), data.opt("available"), data.opt("need"),
            data.opt("e429"), data.opt("e529"),
            data.has("errorOnline") ? data.opt("errorOnline") : data.opt("online"));
        if (s == null) return null;
        if (data.has("codes")) {
            if (!s.select(numbers(data, "codes"), numbers(data, "values"),
                    numbers(data, "limits"), numbers(data, "coverage"))) return null;
        } else {
            s.configure(data.opt("firstCode"), data.opt("secondCode"),
                    data.opt("firstLimit"), data.opt("secondLimit"));
        }
        s.points = WidgetSnapshot.series(numbers(data, "points"));
        s.today = WidgetSnapshot.cost(data.opt("today"));
        s.lifetime = WidgetSnapshot.cost(data.opt("lifetime"));
        s.cpu = WidgetSnapshot.percentage(data.opt("cpu"));
        s.ram = WidgetSnapshot.percentage(data.opt("ram"));
        s.sla = WidgetSnapshot.percentage(data.opt("sla"));
        s.ttft = WidgetSnapshot.count(data.opt("ttft"));
        s.rpm = WidgetSnapshot.count(data.opt("rpm"));
        s.tpm = WidgetSnapshot.count(data.opt("tpm"));
        s.tokens = WidgetSnapshot.count(data.opt("tokens"));
        return s;
    }

    static WidgetSnapshot decode(JSONObject data, long now) {
        WidgetSnapshot root = sample(data, now);
        JSONArray sites = data.optJSONArray("sites");
        if (root == null || sites == null || sites.length() > 64) return root;
        for (int i = 0; i < sites.length(); i++) {
            JSONObject item = sites.optJSONObject(i);
            if (item == null || WidgetSnapshot.count(item.opt("total")) != 1) continue;
            Object key = item.opt("id"), raw = item.opt("name");
            if (!(key instanceof String) || !((String) key).matches("[0-9a-f]{32}")
                    || root.find((String) key) != null || !(raw instanceof String)) continue;
            String name = ((String) raw).replaceAll("[\\p{Cntrl}\\p{Zl}\\p{Zp}]", "").trim();
            if (name.isEmpty() || name.codePointCount(0, name.length()) > 24) continue;
            WidgetSnapshot site = sample(item, now);
            Object color = item.opt("color");
            if (site != null && color instanceof String && ((String) color).matches("#[0-9a-fA-F]{6}"))
                site.color = (String) color;
            root.sites.add(new WidgetSnapshot.Site((String) key, name, site));
        }
        return root;
    }

    @PluginMethod
    public void publish(PluginCall call) {
        try {
            WidgetSnapshot snapshot = decode(call.getData(), System.currentTimeMillis());
            WidgetManualRefresh.fromApp(getContext().getApplicationContext(), snapshot);
            call.resolve();
        } catch (RuntimeException ignored) {
            call.reject("桌面组件暂时无法更新。");
        }
    }
}
