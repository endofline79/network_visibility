// Run against the synthetic presentation demo only. No live telemetry required.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base = process.env.PREVIEW_URL || "http://127.0.0.1:8096";

// Seek to known points on the animation, then check the rendered head against
// the base SVG, including letterboxing and the reversed leg of a mixed route.
async function checkTrack(page, kind, samples) {
  const offsets = await page.evaluate(
    ({ kind, samples }) => {
      const path = document.querySelector(".noc-arc." + kind);
      const trail = document.querySelector(".noc-trail." + kind);
      const animation = trail.getAnimations()[0];
      const timing = animation.effect.getTiming();
      animation.pause();
      const errors = samples.map(([time, position]) => {
        animation.currentTime = timing.delay + timing.duration * (1 + time);
        const point = path.getPointAtLength(position * path.getTotalLength());
        const target = point.matrixTransform(path.getScreenCTM());
        const head = new DOMPoint().matrixTransform(trail.getScreenCTM());
        return Math.hypot(target.x - head.x, target.y - head.y);
      });
      animation.play();
      return errors;
    },
    { kind, samples },
  );
  assert.ok(
    offsets.every((x) => x < 1),
    `${kind} misaligned by ${offsets} px`,
  );
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_EXECUTABLE,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const body = await (
      await page.request.get(base + "/api/network/live")
    ).json();
    assert.equal(
      body.illustrative,
      true,
      "Run against the synthetic demo only",
    );
    const flow = body.map.flows.find((a) => a.country_code === "JP");
    const block = body.map.blocks.find((a) => a.country_code === "CN");
    body.map.flows = [flow];
    body.map.blocks = [block];
    let fail = false;
    await page.route("**/api/network/live", (route) =>
      route.fulfill(fail ? { status: 503 } : { json: body }),
    );
    const refresh = async () => {
      const response = page.waitForResponse("**/api/network/live");
      await page.locator('[data-act="refresh"]').click();
      await response;
    };
    const map = page.locator("#noc-map");
    const toggle = page.locator('[data-act="toggleMotion"]');
    const motionCount = () =>
      map.evaluate((el) => el.getAnimations({ subtree: true }).length);
    await page.goto(base, { waitUntil: "networkidle" });
    await page.locator(".noc-trail.flow.outbound").waitFor();
    const startX = await page
      .locator(".noc-trail.flow")
      .evaluate((el) => el.getScreenCTM().e);
    await page.waitForFunction(
      (x) =>
        Math.abs(
          document.querySelector(".noc-trail.flow").getScreenCTM().e - x,
        ) > 1,
      startX,
    );
    const outbound = [
      [0.21, 0.25],
      [0.63, 0.75],
    ];
    await checkTrack(page, "flow", outbound);
    const gap = await page
      .locator(".noc-trail.block.inbound")
      .evaluate((el) => parseFloat(el.style.getPropertyValue("--gap")) / 100);
    assert.ok(gap > 0);
    await checkTrack(page, "block", [
      [0.21, 0.75 + gap / 4],
      [0.63, 0.25 + (3 * gap) / 4],
    ]);
    assert.equal(
      await page
        .locator(".noc-trails")
        .evaluate((el) => getComputedStyle(el).pointerEvents),
      "none",
    );

    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.waitForTimeout(400); // rail transition + debounced resize
    await checkTrack(page, "flow", outbound);
    await page.locator('[data-map-layer="blocks"]').click();
    assert.equal(
      await page.locator(".noc-trail.block, .noc-arc.block").count(),
      0,
    );
    await page.locator('[data-map-layer="blocks"]').click();
    await toggle.press("Space");
    assert.equal(await motionCount(), 0);
    assert.equal(await page.locator(".noc-arc").count(), 2);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await toggle.textContent(), "Play motion");
    assert.equal(await motionCount(), 0);
    await toggle.click();
    assert.ok((await motionCount()) > 0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await motionCount(), 0);
    assert.equal(await toggle.isVisible(), false);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    for (const hidden of [true, false]) {
      await page.evaluate((value) => {
        Object.defineProperty(document, "hidden", {
          value,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
      assert.equal((await motionCount()) === 0, hidden);
    }

    // Nothing else in the page changes, including totals and observation time.
    flow.direction = "Inbound & Outbound";
    await refresh();
    await page.locator(".noc-trail.flow.both").waitFor();
    const both = [
      [0.105, 0.25],
      [0.315, 0.75],
      [0.605, 0.75],
      [0.815, 0.25],
    ];
    await checkTrack(page, "flow", both);
    await page.setViewportSize({ width: 320, height: 680 });
    await page.waitForTimeout(400);
    await checkTrack(page, "flow", both);
    assert.ok(
      await page
        .locator(".noc-map-panel")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    assert.ok(
      await page
        .locator(".noc-hrow")
        .first()
        .evaluate((row) => {
          const bounds = (selector) =>
            row.querySelector(selector).getBoundingClientRect();
          return bounds(".noc-pill").right <= bounds(".noc-spark").left;
        }),
    );

    fail = true;
    await refresh();
    await page.locator(".noc-live-pill.stale").waitFor();
    assert.equal(await motionCount(), 0);
    assert.equal(await page.locator(".noc-arc").count(), 2);
    fail = false;
    await refresh();
    await page.locator(".noc-trails").waitFor();
    assert.ok((await motionCount()) > 0);
    const fresh = body.as_of;
    body.as_of = new Date(Date.now() - 100_000).toISOString();
    await refresh();
    await page.locator(".noc-live-pill.stale").waitFor();
    assert.equal(await motionCount(), 0);
    body.as_of = fresh;
    body.map.flows = [];
    body.map.blocks = [];
    await refresh();
    await page.locator(".noc-arc").first().waitFor({ state: "detached" });
    assert.equal(await motionCount(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "NOC motion, direction, responsive alignment and refresh recovery ok",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
