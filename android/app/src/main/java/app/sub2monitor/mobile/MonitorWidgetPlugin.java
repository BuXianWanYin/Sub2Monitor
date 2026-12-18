package app.sub2monitor.mobile;

import com.getcapacitor.JSObject;
import org.json.JSONArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Sub2HomeWidget")
public final class MonitorWidgetPlugin extends Plugin {
    private static Object[] numbers(JSObject data, String key) {
        JSONArray a = data.optJSONArray(key);
        if (a == null || a.length() > WidgetSnapshot.MAX_CODES) return new Object[0];
        Object[] result = new Object[a.length()];
        for (int i = 0; i < result.length; i++) result[i] = a.opt(i);
        return result;
    }

    @PluginMethod
    public void publish(PluginCall call) {
        JSObject data = call.getData();
        WidgetSnapshot snapshot = WidgetSnapshot.make(System.currentTimeMillis(),
            data.opt("at"), data.opt("online"), data.opt("total"), data.opt("minutes"),
            data.opt("users"), data.opt("available"), data.opt("need"),
            data.opt("e429"), data.opt("e529"));
        if (snapshot != null) {
            if (data.has("codes")) {
                if (!snapshot.select(numbers(data, "codes"), numbers(data, "values"),
                        numbers(data, "limits"), numbers(data, "coverage"))) snapshot = null;
            } else {
                snapshot.configure(data.opt("firstCode"), data.opt("secondCode"),
                        data.opt("firstLimit"), data.opt("secondLimit"));
            }
        }
        try {
            MonitorWidgetProvider.publish(getContext().getApplicationContext(), snapshot);
            call.resolve();
        } catch (RuntimeException ignored) {
            call.reject("桌面组件暂时无法更新。");
        }
    }
}
