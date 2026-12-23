import assert from "node:assert/strict";
import { test } from "node:test";
import { isNoel, saysNoel } from "./noel";

test("Christmas lasts exactly December, the wish until the 26th", () => {
  const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
  assert.deepEqual([at(2026, 11, 30, 23, 59), at(2026, 12, 1), at(2026, 12, 31, 23, 59), at(2027, 1, 1)].map(isNoel), [false, true, true, false]);
  assert.deepEqual([at(2026, 12, 26, 23, 59), at(2026, 12, 27), at(2027, 1, 5)].map(saysNoel), [true, false, false]);
});
