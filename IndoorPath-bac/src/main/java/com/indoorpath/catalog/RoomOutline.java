package com.indoorpath.catalog;

import com.indoorpath.web.ApiError;
import com.indoorpath.web.ApiException;
import jakarta.validation.constraints.NotNull;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;

// The drawing tool submits a clockwise perimeter. All clients use the same rectangular
// pieces for hit testing and 3D rendering, so never accept a second, independent mesh.
final class RoomOutline {
    record Point(@NotNull Double x, @NotNull Double z) {}
    private record Wall(Point start, Point end) {
        boolean horizontal() { return start.z.doubleValue() == end.z.doubleValue(); }
        double left() { return Math.min(start.x, end.x); }
        double right() { return Math.max(start.x, end.x); }
        double top() { return Math.min(start.z, end.z); }
        double bottom() { return Math.max(start.z, end.z); }
        String side() {
            if (horizontal()) return end.x > start.x ? "north" : "south";
            return end.z > start.z ? "east" : "west";
        }
        boolean touches(Wall b) {
            return left() <= b.right() && right() >= b.left() && top() <= b.bottom() && bottom() >= b.top();
        }
        boolean hasDoor(DraftEditor.Door d) {
            return side().equals(d.doorSide()) && d.doorX() >= left() - EPS && d.doorX() <= right() + EPS
                    && d.doorZ() >= top() - EPS && d.doorZ() <= bottom() + EPS;
        }
    }
    private static final double EPS = 1e-7;

    private static void check(boolean ok) {
        if (!ok) throw new ApiException(ApiError.INVALID_REQUEST);
    }

    static void append(ObjectMapper json, ObjectNode shape, DraftEditor.Door d) {
        List<Point> points = d.outline();
        if (points == null) {
            double x = d.x() - d.width() / 2, z = d.z() - d.depth() / 2;
            points = List.of(new Point(x, z), new Point(x + d.width(), z),
                    new Point(x + d.width(), z + d.depth()), new Point(x, z + d.depth()));
        }
        int n = points.size();
        var walls = new ArrayList<Wall>();
        double area = 0;
        for (int i = 0; i < n; i++) {
            Point a = points.get(i), b = points.get((i + 1) % n);
            check(Double.isFinite(a.x) && Double.isFinite(a.z));
            check((a.x.doubleValue() == b.x.doubleValue()) != (a.z.doubleValue() == b.z.doubleValue()));
            area += a.x * b.z - a.z * b.x;
            walls.add(new Wall(a, b));
        }
        check(Double.isFinite(area) && area > 0 && walls.stream().anyMatch(w -> w.hasDoor(d)));
        for (int i = 0; i < n; i++) {
            Wall a = walls.get(i);
            check(a.horizontal() != walls.get((i + 1) % n).horizontal());
            for (int j = i + 2; j < n; j++)
                if (i != 0 || j != n - 1) check(!a.touches(walls.get(j)));
        }
        var xs = points.stream().mapToDouble(Point::x).summaryStatistics();
        var zs = points.stream().mapToDouble(Point::z).summaryStatistics();
        check(Math.abs(xs.getMin() - (d.x() - d.width() / 2)) < EPS
                && Math.abs(xs.getMax() - (d.x() + d.width() / 2)) < EPS
                && Math.abs(zs.getMin() - (d.z() - d.depth() / 2)) < EPS
                && Math.abs(zs.getMax() - (d.z() + d.depth() / 2)) < EPS);

        if (n == 4) return;
        shape.set("outline", json.valueToTree(points));
        var parts = shape.putArray("parts");
        var columns = points.stream().mapToDouble(Point::x).distinct().sorted().toArray();
        double largest = 0;
        for (int i = 1; i < columns.length; i++) {
            double left = columns[i - 1], right = columns[i];
            var rows = walls.stream().filter(w -> w.horizontal() && w.left() <= left && w.right() >= right)
                    .mapToDouble(Wall::top).sorted().toArray();
            check(rows.length % 2 == 0);
            for (int j = 0; j < rows.length; j += 2) {
                double width = right - left, depth = rows[j + 1] - rows[j];
                double x = left + width / 2, z = rows[j] + depth / 2;
                parts.addObject().put("x", x).put("z", z).put("width", width).put("depth", depth);
                if (width * depth > largest) {
                    largest = width * depth;
                    shape.put("labelX", x).put("labelZ", z);
                }
            }
        }
    }
}
