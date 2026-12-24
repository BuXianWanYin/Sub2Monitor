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

    @Test public void groupEditorAndLinkedCardsOnMobile() throws Exception {
        assumeTrue("1".equals(InstrumentationRegistry.getArguments().getString("exerciseMonitor")));
        try(ActivityScenario<MainActivity> a=ActivityScenario.launch(MainActivity.class)){
            expect(a,"document.querySelector('#app')?.dataset.ready==='true'");
            expect(a,"!!document.querySelector('#manage')");
            expect(a,"!!document.querySelector('[data-act=preview]')");
            evaluate(a,"document.querySelector('[data-act=preview]').click()");
            expect(a,"document.querySelectorAll('.pool-card').length===1");
            evaluate(a,"document.querySelector('.pg-name').click()");
            expect(a,"document.querySelectorAll('.pool-card').length===3 && document.querySelectorAll('.pool-card .pg-chart svg').length===3");
            expect(a,"document.querySelectorAll('.pool-card[data-kind=child] .pg-money:not([hidden])').length===0");
            expect(a,"document.querySelector('#cards').scrollWidth<=document.querySelector('#cards').clientWidth+1");
            expect(a,"!document.querySelector('#modal').open && document.querySelector('.pg-fold').getAttribute('aria-expanded')==='true'");
            expect(a,"getComputedStyle(document.querySelector('#cards')).rowGap==='6px'");
            evaluate(a,"document.querySelector('#manage').click()");
            expect(a,"document.querySelectorAll('.mg-tabs button').length===3");
            evaluate(a,"document.querySelector('[data-act=pool-settings]').click()");
            expect(a,"document.querySelectorAll('#groupEditor .mg-pool').length===2");
            evaluate(a,"document.querySelector('[data-act=billing-settings]').click()");
            expect(a,"document.querySelectorAll('#manageBilling [data-mg=bill]').length===1");
            evaluate(a,"document.querySelector('[data-act=pool-settings]').click()");
            evaluate(a,"document.querySelector('#groupEditor [data-mg=save]').click()");
            expect(a,"!document.querySelector('#modal').open");
            evaluate(a,"document.querySelector('.pg-fold').click()");
            expect(a,"document.querySelectorAll('.pool-card').length===1 && document.querySelector('#online').innerText.includes('3/3')");
        }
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
                "testWidget.addListener('manualRefresh',e=>{refreshCount++;if(e.inPlace)window.inPlaceHidden=document.hidden});"+
                "testWidget.addListener('monitorTick',e=>ticks.push([e.interval,document.hidden]));"+
                "testWidget.startMonitor({interval:10}).then(v=>window.monitorOn=v.running);true");
            expect(a,"window.monitorOn===true");
            a.moveToState(Lifecycle.State.CREATED);
            assertTrue(MonitorWidgetPlugin.canRefreshInPlace());
            context.sendBroadcast(new Intent(context,MonitorWidgetProvider.class).setAction(MonitorWidgetProvider.IN_PLACE));
            SystemClock.sleep(12400);
            assertEquals(Lifecycle.State.CREATED, a.getState());
            StatusBarNotification found=null;
            for(StatusBarNotification n: manager.getActiveNotifications())if(n.getId()==114) found=n;
            assertNotNull("Visible notification while backgrounded",found);
            assertTrue(found.getNotification().actions.length>0);
            found.getNotification().actions[0].actionIntent.send();
            SystemClock.sleep(800);
            for(StatusBarNotification n: manager.getActiveNotifications())assertNotEquals(114,n.getId());
            a.moveToState(Lifecycle.State.RESUMED);
            assertFalse(MonitorWidgetPlugin.canRefreshInPlace());
            expect(a,"window.refreshCount===1 && window.inPlaceHidden===true");
            assertEquals("[[10,true]]",evaluate(a,"ticks"));
            evaluate(a,"testWidget.monitorStatus().then(v=>window.monitorOn=v.running);true");
            expect(a,"window.monitorOn===false");
            a.onActivity(activity -> activity.startActivity(new Intent(activity,MainActivity.class)
                    .setAction(MonitorWidgetProvider.REFRESH).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)));
            expect(a,"window.refreshCount===2");
        }
    }
}
