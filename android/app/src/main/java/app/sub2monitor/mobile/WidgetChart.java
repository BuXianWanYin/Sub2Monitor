package app.sub2monitor.mobile;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;

/** Bounded transparent sparkline only; labels remain native, accessible TextViews. */
final class WidgetChart {
    // Fixed tiny bitmap, scaled by ImageView. No labels or monetary data in bitmaps.
    static Bitmap ring(double value, int color) {
        Bitmap out = Bitmap.createBitmap(32, 32, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(out);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(6);
        p.setColor(0x408296AC);
        c.drawCircle(16, 16, 12, p);
        if (value > 0) {
            p.setColor(color);
            p.setStrokeCap(Paint.Cap.ROUND);
            c.drawArc(4, 4, 28, 28, -90, (float)(value * 3.6), false, p);
        }
        return out;
    }

    static Bitmap draw(long[] points, int color, int width, int height) {
        int w = Math.max(72, Math.min(800, width * 2));
        int h = Math.max(32, Math.min(320, height * 2));
        Bitmap image = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(image);
        Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
        float margin = 10;
        long low = points[0], high = low;
        for (long v : points) {
            low = Math.min(low, v);
            high = Math.max(high, v);
        }
        Path line = new Path();
        float x = 0, y = 0;
        for (int i = 0; i < points.length; i++) {
            float nextX = points.length == 1 ? w - margin
                    : margin + i * (w - 2 * margin) / (points.length - 1);
            float nextY = high == low ? h * 0.5f
                    : margin + (high - points[i]) * (h - 2 * margin) / (high - low);
            if (i == 0) line.moveTo(nextX, nextY);
            else {
                // Interpolate through each observed point, without overshooting local extrema.
                float mid = (x + nextX) * 0.5f;
                line.cubicTo(mid, y, mid, nextY, nextX, nextY);
            }
            x = nextX;
            y = nextY;
        }
        if (points.length > 1) {
            Path area = new Path(line);
            area.lineTo(x, h);
            area.lineTo(margin, h);
            area.close();
            pen.setShader(new LinearGradient(0, 0, 0, h, (color & 0xFFFFFF) | 0x5B000000,
                    color & 0xFFFFFF, Shader.TileMode.CLAMP));
            canvas.drawPath(area, pen);
            pen.setShader(null);
            pen.setStyle(Paint.Style.STROKE);
            pen.setStrokeWidth(3.8f);
            pen.setStrokeJoin(Paint.Join.ROUND);
            pen.setStrokeCap(Paint.Cap.ROUND);
            pen.setColor(color);
            canvas.drawPath(line, pen);
        }
        pen.setStyle(Paint.Style.FILL);
        pen.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.CLEAR));
        canvas.drawCircle(x, y, 6.4f, pen);
        pen.setXfermode(null);
        pen.setStyle(Paint.Style.STROKE);
        pen.setColor(color);
        pen.setStrokeWidth(3.6f);
        canvas.drawCircle(x, y, 6.4f, pen);
        return image;
    }
}
