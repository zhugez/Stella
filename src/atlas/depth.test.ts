import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { depthBundle, depthBundleName, unpackDepth } from "./depth";

test("every illustrated word has a depth map in the bundle the browser asks for", () => {
  const { words } = JSON.parse(readFileSync("public/atlas/index.json", "utf8")) as { words: [string, ...unknown[]][] };
  const bundles = new Map<string, ReturnType<typeof unpackDepth>>();
  for (const [id] of words) {
    const file = `${id}.webp`;
    const name = depthBundleName(file);
    if (!bundles.has(name)) bundles.set(name, unpackDepth(new Uint8Array(readFileSync(`public/atlas/depth/${name}`))));
    const map = Buffer.from(bundles.get(name)!.get(file) ?? []);
    assert.equal(map.toString("latin1", 8, 12), "WEBP", file);
    assert.equal(map.length, map.readUInt32LE(4) + 8, `${file} is cut short`);
  }
});

test("small and large pictures share one depth map", () => {
  assert.deepEqual(depthBundle("/atlas/depth/library.webp?v=200"), depthBundle("/atlas/depth/library.webp"));
});

test("static files leave room under the 20,000 a free Worker may carry", () => {
  // Audio is served by the Worker from elsewhere, so it does not count.
  const files = readdirSync("public", { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.parentPath.includes("atlas/audio"));
  assert.ok(files.length < 19_500, `${files.length} files`);
});
