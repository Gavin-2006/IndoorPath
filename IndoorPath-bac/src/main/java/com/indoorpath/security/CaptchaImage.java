package com.indoorpath.security;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.geom.CubicCurve2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.concurrent.ThreadLocalRandom;

final class CaptchaImage {
    private static final Color[] INKS = {
            new Color(0x1b5349), new Color(0x263e48), new Color(0x853c28), new Color(0x294e63)
    };

    private CaptchaImage() {}

    static String render(String digits) {
        var image = new BufferedImage(224, 88, BufferedImage.TYPE_INT_RGB);
        var g = image.createGraphics();
        var random = ThreadLocalRandom.current();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setColor(new Color(0xf3f4eb));
            g.fillRect(0, 0, 224, 88);
            for (int i = 0; i < 100; i++) {
                g.setColor(new Color(INKS[random.nextInt(INKS.length)].getRGB() & 0xffffff | 0x38000000, true));
                g.fillOval(random.nextInt(224), random.nextInt(88), 3, 3);
            }
            var base = g.getTransform();
            for (int i = 0; i < digits.length(); i++) {
                g.setTransform(base);
                g.translate(35 + 51 * i + random.nextInt(-3, 4), 44 + random.nextInt(-5, 6));
                g.rotate(random.nextDouble(-0.23, 0.23));
                g.shear(random.nextDouble(-0.15, 0.15), 0);
                g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, random.nextInt(54, 62)));
                g.setColor(INKS[random.nextInt(INKS.length)]);
                String digit = digits.substring(i, i + 1);
                g.drawString(digit, -g.getFontMetrics().stringWidth(digit) / 2, 20);
            }
            g.setTransform(base);
            g.setStroke(new BasicStroke(2.2f));
            g.setColor(new Color(0x66356c60, true));
            for (int i = 0; i < 3; i++)
                g.draw(new CubicCurve2D.Float(0, random.nextInt(88), 58, random.nextInt(-32, 120),
                        165, random.nextInt(-32, 120), 224, random.nextInt(88)));
        } finally {
            g.dispose();
        }
        var bytes = new ByteArrayOutputStream();
        try {
            ImageIO.write(image, "png", bytes);
            return "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes.toByteArray());
        } catch (IOException ex) {
            throw new ApiException(ApiError.UNAVAILABLE);
        }
    }
}
