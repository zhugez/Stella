import assert from "node:assert/strict";
import { test } from "node:test";
import { hourFor, lightAt } from "./light";

test("the light always suits the theme's text colour", () => {
  for (let h = 0; h < 24; h += 0.25) {
    assert.ok(lightAt(hourFor(true, h)).night >= 0.8, `dark theme at ${h}`);
    assert.ok(lightAt(hourFor(false, h)).night <= 0.35, `light theme at ${h}`);
  }
});

test("midnight joins up", () => {
  assert.deepEqual(lightAt(0), lightAt(24));
});
