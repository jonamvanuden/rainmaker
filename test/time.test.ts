import { test } from "node:test";
import assert from "node:assert/strict";
import { isDue, nextRun, zonedParts } from "../src/time.ts";

const weekdays = [1, 2, 3, 4, 5];

test("zonedParts uses Berlin wall time", () => {
  // 2026-11-30 is a Monday. 06:40 UTC = 07:40 Berlin (CET, UTC+1).
  const p = zonedParts(new Date("2026-11-30T06:40:00Z"), "Europe/Berlin");
  assert.equal(p.date, "2026-11-30");
  assert.equal(p.weekday, 1);
  assert.equal(p.time, "07:40");
});

test("isDue: due at/after the time on a weekday, once per day", () => {
  assert.equal(isDue(new Date("2026-11-30T06:39:00Z"), null, weekdays, "07:40"), false);
  assert.equal(isDue(new Date("2026-11-30T06:40:00Z"), null, weekdays, "07:40"), true);
  assert.equal(isDue(new Date("2026-11-30T09:00:00Z"), null, weekdays, "07:40"), true);
  assert.equal(isDue(new Date("2026-11-30T09:00:00Z"), "2026-11-30", weekdays, "07:40"), false);
});

test("isDue: not on weekends", () => {
  // 2026-11-28 is a Saturday.
  assert.equal(isDue(new Date("2026-11-28T08:00:00Z"), null, weekdays, "07:40"), false);
});

test("nextRun from Saturday is Monday 07:40 Berlin", () => {
  const n = nextRun(new Date("2026-11-28T15:00:00Z"), weekdays, "07:40");
  assert.equal(n?.toISOString(), "2026-11-30T06:40:00.000Z");
});
