import assert from "node:assert/strict";
import { routeMotion } from "../frontend/src/console/nocMap.js";

const asOf = "2026-12-24T12:00:00Z";
const seen = (age) => new Date(Date.parse(asOf) - age * 1000).toISOString();
const area = { id: "77af3b2e", direction: "Outbound", last_seen: seen(20) };
const motion = (fields = {}, flow = true, clock = 0, distance = 300) =>
  routeMotion({ ...area, ...fields }, flow, distance, asOf, clock);

const out = motion();
assert.equal(out.direction, "outbound");
assert.equal(out.gap, 0);
assert.equal(motion({ direction: "Inbound" }).direction, "inbound");
const mixed = motion({ direction: "Inbound & Outbound" });
assert.equal(mixed.direction, "both");
assert.equal(mixed.period, 2 * out.period);
for (const direction of ["Outbound", "Inbound", "Inbound & Outbound"]) {
  const blocked = motion({ direction }, false);
  assert.ok(blocked.gap > 0 && blocked.gap < 50);
}

// A refresh does not restart the animation or interpret count as packet speed.
assert.equal(motion({ count: 999, last_seen: seen(2) }).delay, out.delay);
assert.equal(motion({}, true, out.period).delay, out.delay);
assert.notEqual(motion({ id: "eeff00" }).delay, out.delay);
assert.notEqual(motion({}, false).delay, out.delay);
assert.ok(motion({ last_seen: seen(299) }).intensity < out.intensity);
assert.ok(motion({ last_seen: seen(899) }, false));
assert.equal(motion({ last_seen: seen(900) }, false), null);
for (const last_seen of [seen(300), seen(-1), "invalid", null]) {
  assert.equal(motion({ last_seen }), null);
}
for (const direction of [undefined, "", "unknown", "constructor"]) {
  assert.equal(motion({ direction }), null);
}
assert.equal(motion({}, true, 0, 12), null);
console.log("NOC route motion ok");
