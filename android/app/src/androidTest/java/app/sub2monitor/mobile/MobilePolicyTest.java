package app.sub2monitor.mobile;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.security.NetworkSecurityPolicy;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class MobilePolicyTest {
    @Test public void monitorIsPrivateAndStopsWithTheTask() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        ServiceInfo info = app.getPackageManager().getServiceInfo(
                new ComponentName(app, WidgetMonitorService.class), 0);
        assertFalse(info.exported);
        assertEquals(app.getApplicationInfo().processName, info.processName);
        assertTrue((info.flags & ServiceInfo.FLAG_STOP_WITH_TASK) != 0);
        if (Build.VERSION.SDK_INT >= 29) {
            assertEquals(ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
                    info.getForegroundServiceType());
        }
    }

    @Test
    public void installedPolicy() {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("app.sub2monitor.mobile", app.getPackageName());
        assertEquals(0, app.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        assertFalse(NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted());
    }
}
