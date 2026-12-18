package app.sub2monitor.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle state) {
        registerPlugin(MonitorWidgetPlugin.class);
        super.onCreate(state);
    }
}
