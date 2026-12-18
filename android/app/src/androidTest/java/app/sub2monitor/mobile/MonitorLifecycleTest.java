package app.sub2monitor.mobile;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

@RunWith(AndroidJUnit4.class)
public class MonitorLifecycleTest {
    private static String evaluate(ActivityScenario<MainActivity> a, String expression) throws Exception {
        ArrayBlockingQueue<String> values = new ArrayBlockingQueue<>(1);
        a.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(expression,values::offer));
        return values.poll(6,TimeUnit.SECONDS);
    }

    private static void expect(ActivityScenario<MainActivity> a,String condition) throws Exception {
        for(int n=0;n<50;n++) {
            if("true".equals(evaluate(a,condition))) return;
            SystemClock.sleep(200);
        }
        fail("Timed out: "+condition);
    }

    // Opt in only on a disposable test emulator. No account, real site or
    // network is needed: exercise the same installed JS/native event bridge.
    @Test public void serviceTicksWithActivityStoppedAndNotificationStopsService() throws Exception {
        assumeTrue("1".equals(InstrumentationRegistry.getArguments().getString("exerciseMonitor")));
        Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        assertTrue(manager.areNotificationsEnabled());
        try(ActivityScenario<MainActivity> a=ActivityScenario.launch(MainActivity.class)){
            expect(a,"document.querySelector('#app')?.dataset.ready==='true'");
            expect(a,"!!window.Capacitor?.Plugins?.Sub2HomeWidget");
            evaluate(a,"window.ticks=[];window.refreshCount=0;window.testWidget=window.Capacitor.Plugins.Sub2HomeWidget;"+
                "testWidget.addListener('manualRefresh',()=>refreshCount++);"+
                "testWidget.addListener('monitorTick',e=>ticks.push([e.interval,document.hidden]));"+
                "testWidget.startMonitor({interval:10}).then(v=>window.monitorOn=v.running);true");
            expect(a,"window.monitorOn===true");
            a.moveToState(Lifecycle.State.CREATED);
            SystemClock.sleep(12400);
            StatusBarNotification found=null;
            for(StatusBarNotification n: manager.getActiveNotifications())if(n.getId()==114) found=n;
            assertNotNull("Visible notification while backgrounded",found);
            assertTrue(found.getNotification().actions.length>0);
            found.getNotification().actions[0].actionIntent.send();
            SystemClock.sleep(800);
            for(StatusBarNotification n: manager.getActiveNotifications())assertNotEquals(114,n.getId());
            a.moveToState(Lifecycle.State.RESUMED);
            assertEquals("[[10,true]]",evaluate(a,"ticks"));
            evaluate(a,"testWidget.monitorStatus().then(v=>window.monitorOn=v.running);true");
            expect(a,"window.monitorOn===false");
            a.onActivity(activity -> activity.startActivity(new Intent(activity,MainActivity.class)
                    .setAction(MonitorWidgetProvider.REFRESH).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)));
            expect(a,"window.refreshCount===1");
        }
    }
}
