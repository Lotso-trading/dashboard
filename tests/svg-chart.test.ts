/// <reference lib="deno.ns" />
import { assertEquals, assertMatch } from "jsr:@std/assert";
import {
    buildEvenNumericTicks,
    buildSvgLinePath,
    buildTimeAxisTicks,
    computeNumericRange,
    computeTightNumericRange,
    createChartGeometry,
    formatCompactAxisPercent,
    formatCompactAxisUsd,
    mapXCoord,
    mapYCoord,
} from "../src/utils/svg-chart.ts";

Deno.test("svg-chart - géométrie, mapping et ticks numériques", () => {
    const geom = createChartGeometry(800, 200, { top: 10, right: 20, bottom: 30, left: 40 });
    assertEquals(geom.plotWidth, 740);
    assertEquals(geom.plotHeight, 160);

    const range = computeNumericRange([10, 90], 10);
    assertEquals(range.min <= 0, true);
    assertEquals(range.max > 90, true);

    assertEquals(mapXCoord(100, { min: 100, max: 100 }, geom), 40 + 740 / 2);
    assertEquals(mapXCoord(0, { min: 0, max: 100 }, geom), 40);
    assertEquals(mapXCoord(100, { min: 0, max: 100 }, geom), 780);

    assertEquals(mapYCoord(0, { min: 0, max: 100 }, geom), 170);
    assertEquals(mapYCoord(100, { min: 0, max: 100 }, geom), 10);

    const ticks = buildEvenNumericTicks({ min: -50, max: 50 }, 4);
    assertEquals(ticks, [-50, -25, 0, 25, 50]);
});

Deno.test("svg-chart - construction de tracé SVG et graduations temporelles", () => {
    const geom = createChartGeometry(500, 140, { top: 20, right: 20, bottom: 20, left: 20 });
    const points = [
        { ts: 0, val: 0 },
        { ts: 50, val: 50 },
        { ts: 100, val: 100 },
    ];

    const path = buildSvgLinePath(
        points,
        (p) => p.ts,
        (p) => p.val,
        (ts) => mapXCoord(ts, { min: 0, max: 100 }, geom),
        (val) => mapYCoord(val, { min: 0, max: 100 }, geom)
    );
    assertEquals(path, "M 20.0 120.0 L 250.0 70.0 L 480.0 20.0");
    assertEquals(
        buildSvgLinePath(
            [],
            () => 0,
            () => 0,
            () => 0,
            () => 0
        ),
        ""
    );

    const timeTicks = buildTimeAxisTicks({ min: 1700000000000, max: 1700003600000 }, "1H", geom, 4);
    assertEquals(timeTicks.length, 5);
    assertEquals(timeTicks[0]?.x, 20);
    assertEquals(timeTicks[4]?.x, 480);

    assertEquals(formatCompactAxisUsd(0), "$0");
    assertEquals(formatCompactAxisUsd(1500), "+$1.5k");
    assertEquals(formatCompactAxisUsd(1500, false), "$1.5k");
    assertEquals(formatCompactAxisUsd(150, false), "$150");
    assertEquals(formatCompactAxisUsd(-2_500_000), "-$2.5M");
    assertMatch(formatCompactAxisPercent(12), /^\+12%$/);
    assertEquals(formatCompactAxisPercent(-8), "-8%");

    const tight = computeTightNumericRange([150, 185], 10, true);
    assertEquals(tight.min > 0, true);
    assertEquals(tight.min < 150, true);
    assertEquals(tight.max > 185, true);
    const flat = computeTightNumericRange([100], 10, true);
    assertEquals(flat.min, 90);
    assertEquals(flat.max, 110);
});
