package app.sub2monitor.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Dedicated opt-in grants only. The activity's credentials never cross this boundary. */
final class WidgetGrants {
    private static final String ALIAS = "sub2monitor.widget.read.v1";
    private static final String FILE = "widget_grants_v1";
    private static final String FORMAT = "AES/GCM/NoPadding";
    private static final int MAX_SITES = 64;
    // Five separately authorized origins, but at most three network workers.
    static final int MAX_GRANTS = 5;
    private static final String[] SCOPES = {"includeTraffic", "includeCapacity", "includeBilling"};

    private static void copyScopes(JSONObject site, JSONObject item) throws Exception {
        // Preserve legacy (all three absent) snapshots. Never interpret a partial
        // new declaration as a legacy origin that contributes to everything.
        if (!site.has("role") && !site.has("billable") && !site.has("own") && !site.has("parents")
                && !site.has("includeTraffic") && !site.has("includeCapacity") && !site.has("includeBilling"))
            return;
        for (String key : SCOPES) {
            Object flag = site.opt(key);
            if (!(flag instanceof Boolean)) throw new IllegalArgumentException();
            item.put(key, flag);
        }
        // Never persist redundant parent lists or site objects in the grant.
        if (site.has("role") && !"front".equals(site.optString("role"))
                || Boolean.FALSE.equals(site.opt("billable")))
            item.put("includeBilling", false);
    }

    private static SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey)store.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return generator.generateKey();
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    static synchronized JSONObject load(Context c) throws Exception {
        String sealed = prefs(c).getString("sealed", null);
        if (sealed == null) return new JSONObject();
        byte[] data = Base64.decode(sealed, Base64.NO_WRAP);
        if (data.length < 28) throw new IllegalStateException();
        Cipher cipher = Cipher.getInstance(FORMAT);
        cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, data, 0, 12));
        byte[] clear = cipher.doFinal(data, 12, data.length - 12);
        try { return new JSONObject(new String(clear, StandardCharsets.UTF_8)); }
        finally { Arrays.fill(clear, (byte)0); }
    }

    private static void save(Context c, JSONObject data) throws Exception {
        Cipher cipher = Cipher.getInstance(FORMAT);
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        byte[] clear = data.toString().getBytes(StandardCharsets.UTF_8);
        byte[] bytes;
        try { bytes = cipher.doFinal(clear); } finally { Arrays.fill(clear, (byte)0); }
        byte[] iv = cipher.getIV();
        if (iv.length != 12) throw new IllegalStateException();
        byte[] out = Arrays.copyOf(iv, iv.length + bytes.length);
        System.arraycopy(bytes, 0, out, iv.length, bytes.length);
        if (!prefs(c).edit().putString("sealed", Base64.encodeToString(out, Base64.NO_WRAP)).commit())
            throw new IllegalStateException();
    }

    private static JSONArray ids(JSONObject data) {
        JSONArray ids = new JSONArray();
        JSONObject keys = data.optJSONObject("grants");
        if (keys!=null && !data.optBoolean("suspend",true)) {
            for (java.util.Iterator<String> it=keys.keys();it.hasNext();) ids.put(it.next());
        }
        return ids;
    }

    static synchronized JSONArray sync(Context c, JSONObject input) throws Exception {
        try {
            JSONObject old = load(c);
            if (input.optBoolean("suspend",true)) {
                // Retain existing grants through a temporary demo/lock, but disallow network access.
                if (old.length()!=0) save(c, old.put("suspend",true).put("showAmounts",false));
                return new JSONArray();
            }
            JSONArray incoming = input.getJSONArray("sites");
            if (incoming.length()>MAX_SITES) throw new IllegalArgumentException();
            JSONObject prev = old.optJSONObject("sites"), keys = old.optJSONObject("grants");
            JSONObject sites = new JSONObject(), kept = new JSONObject();
            for (int i=0; i<incoming.length(); i++) {
                JSONObject site=incoming.getJSONObject(i);
                String id=site.getString("id"), url=site.getString("url");
                if (!id.matches("[a-f0-9]{32}") || sites.has(id) || !WidgetReadClient.origin(url)) throw new IllegalArgumentException();
                JSONObject item = new JSONObject(site,new String[]{"id","url","name","color","per","billingGroup","billingFactor"});
                copyScopes(site,item);
                String name = item.optString("name","").trim();
                if (name.isEmpty() || name.codePointCount(0,name.length())>24 || name.matches(".*[\\p{Cntrl}].*"))
                    item.put("name","站点 " + (i+1));
                sites.put(id,item);
                if (prev!=null && prev.has(id) && url.equals(prev.getJSONObject(id).optString("url"))
                        && keys!=null && keys.has(id)) kept.put(id,keys.getString(id));
            }
            if (sites.length()==0) {
                if (!prefs(c).edit().clear().commit()) throw new IllegalStateException();
                return new JSONArray();
            }
            JSONObject next=new JSONObject(input,new String[]{"minutes","codes","limits"});
            next.put("sites",sites).put("grants",kept).put("suspend",false)
                .put("showAmounts",input.optBoolean("showAmounts",false));
            save(c,next);
            return ids(next);
        } catch (Exception problem) {
            // A failed update must never leave an old target authorized.
            prefs(c).edit().clear().commit();
            throw problem;
        } finally { WidgetManualRefresh.invalidate(c); }
    }

    static synchronized JSONArray set(Context c, JSONObject input) throws Exception {
        String id=input.getString("id"), value=input.getString("key");
        JSONObject data=load(c);
        if (data.optBoolean("suspend",true) || !id.matches("[0-9a-f]{32}")
                || !input.getString("url").equals(data.getJSONObject("sites").getJSONObject(id).getString("url")))
            throw new IllegalArgumentException();
        JSONObject keys=data.getJSONObject("grants");
        if (value.isEmpty()) keys.remove(id);
        else {
            if (!value.matches("adm_sc_[A-Za-z0-9._~-]{8,505}") || (!keys.has(id) && keys.length()>=MAX_GRANTS))
                throw new IllegalArgumentException();
            keys.put(id,value);
        }
        save(c,data);
        WidgetManualRefresh.invalidate(c);
        return ids(data);
    }
}
