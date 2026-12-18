package app.sub2monitor.mobile;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class ApplicationIdTest {
    @Test
    public void mainActivityPackageMatchesApplication() {
        assertEquals("app.sub2monitor.mobile.MainActivity", MainActivity.class.getName());
    }
}
