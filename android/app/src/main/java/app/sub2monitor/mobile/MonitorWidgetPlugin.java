package app.sub2monitor.mobile;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "Sub2HomeWidget")
public final class MonitorWidgetPlugin extends Plugin {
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
            data.opt("e429"), data.opt("e529"));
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
            MonitorWidgetProvider.publish(getContext().getApplicationContext(), snapshot);
            call.resolve();
        } catch (RuntimeException ignored) {
            call.reject("桌面组件暂时无法更新。");
        }
    }
}
