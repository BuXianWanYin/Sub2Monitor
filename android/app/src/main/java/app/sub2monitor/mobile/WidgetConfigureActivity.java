package app.sub2monitor.mobile;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/** Only the opaque selection and visibility preference survive process death. */
public final class WidgetConfigureActivity extends Activity {
    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("monitor_widgets", MODE_PRIVATE);
    }

    static String site(Context context, int id) {
        return prefs(context).getString("site." + id, "");
    }

    static boolean hidden(Context context, int id) {
        return id == AppWidgetManager.INVALID_APPWIDGET_ID || prefs(context).getBoolean("hide." + id, false);
    }

    static void forget(Context context, int id) {
        prefs(context).edit().remove("site." + id).remove("hide." + id).apply();
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID);
        Intent result = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        setResult(RESULT_CANCELED, result);
        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo info = manager == null ? null : manager.getAppWidgetInfo(id);
        if (info == null || !getPackageName().equals(info.provider.getPackageName())) {
            finish();
            return;
        }

        List<String> keys = new ArrayList<>(), names = new ArrayList<>();
        keys.add("");
        names.add(getString(R.string.widget_all));
        String selected = site(this, id);
        WidgetSnapshot root = MonitorWidgetProvider.current();
        if (root != null) for (WidgetSnapshot.Site row : root.sites) {
            keys.add(row.id);
            names.add(row.name);
        }
        // Preserve a selection through a cold start or temporary disconnection.
        if (!keys.contains(selected)) {
            keys.add(selected);
            names.add(getString(R.string.widget_pending));
        }

        ScrollView scroll = new ScrollView(this);
        LinearLayout content = new LinearLayout(this);
        int pad = Math.round(20 * getResources().getDisplayMetrics().density);
        content.setPadding(pad, pad, pad, pad);
        content.setMinimumWidth(14 * pad);
        content.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(content);
        TextView title = new TextView(this);
        title.setText(R.string.widget_configure);
        title.setTextSize(20);
        title.setPadding(0, 0, 0, pad);
        content.addView(title);
        TextView label = new TextView(this);
        label.setText(R.string.widget_choose);
        content.addView(label);
        Spinner scope = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, names);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        scope.setAdapter(adapter);
        scope.setSelection(keys.indexOf(selected));
        scope.setMinimumHeight(pad * 5 / 2);
        content.addView(scope);
        if (root == null || root.sites.isEmpty()) {
            TextView hint = new TextView(this);
            hint.setText(R.string.widget_no_sites);
            content.addView(hint);
        }
        CheckBox hide = new CheckBox(this);
        hide.setText(R.string.widget_hide_cost);
        hide.setChecked(hidden(this, id));
        content.addView(hide);

        Button save = new Button(this);
        save.setText(R.string.widget_save);
        save.setOnClickListener(v -> {
            if (manager.getAppWidgetInfo(id) == null) {
                finish();
                return;
            }
            prefs(this).edit().putString("site." + id, keys.get(scope.getSelectedItemPosition()))
                    .putBoolean("hide." + id, hide.isChecked()).apply();
            MonitorWidgetProvider.refresh(this, manager, id);
            setResult(RESULT_OK, result);
            finish();
        });
        content.addView(save);
        setContentView(scroll);
    }
}
