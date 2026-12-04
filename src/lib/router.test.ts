import assert from "node:assert/strict";
import { test } from "node:test";
import { href, parse } from "./route";

test("parse and href round-trip routes and the word sheet", () => {
  assert.deepEqual(parse("/", ""), { route: { page: "today" }, word: null });
  assert.deepEqual(parse("/reading", "w=library"), { route: { page: "reading" }, word: "library" });
  const atlas = parse("/atlas", "topic=travel&level=B1&w=map");
  assert.deepEqual(atlas, { route: { page: "atlas", topic: "travel", level: "B1", q: undefined, view: undefined }, word: "map" });
  assert.equal(href(atlas.route, atlas.word), "/atlas/map?topic=travel&level=B1");
  assert.deepEqual(parse("/atlas/map", "topic=travel&level=B1"), atlas);
  assert.equal(href({ page: "reading" }, "map"), "/reading?w=map");
  assert.equal(href({ page: "today" }), "/");
});
