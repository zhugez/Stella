import assert from "node:assert/strict";
import { test } from "node:test";
import { isMissingWord } from "../atlas/server";
import { href, OLD_LINKS, parse } from "./route";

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

test("hash links from the old router reach the same page and never leave the site", () => {
  const follow = (hash: string) => {
    const to: string[] = [];
    new Function("location", OLD_LINKS)({ hash, origin: "https://stella.test", replace: (url: string) => to.push(url) });
    return to.length ? new URL(to[0]) : null;
  };
  const word = follow("#/atlas?level=B1&w=library")!;
  assert.deepEqual(parse(word.pathname, word.search), parse("/atlas/library", "level=B1"));
  assert.equal(follow("#/practice")!.pathname, "/practice");
  assert.equal(follow("#//evil.test/x")!.host, "stella.test");
  assert.equal(follow("#main"), null);
  assert.equal(follow(""), null);
});

test("only word pages that do not exist are missing; a learner's notes never are", () => {
  assert.equal(isMissingWord("/atlas/zzzznotaword"), true);
  assert.equal(isMissingWord("/atlas/%"), true);
  for (const path of ["/atlas", "/atlas/", "/atlas/library", "/atlas/library/", "/atlas/u%3Asalt", "/atlas/u:salt", "/atlas/img/library.webp", "/practice"]) assert.equal(isMissingWord(path), false, path);
});
