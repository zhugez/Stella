import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { MODELS } from "./models";

test("every listed model has a file and a word, and every file is listed", () => {
  const files = readdirSync("public/atlas/models").map((f) => f.replace(/\.glb$/, ""));
  assert.deepEqual(files.sort(), [...MODELS].sort());
  const ids = new Set((JSON.parse(readFileSync("public/atlas/index.json", "utf8")).words as unknown[][]).map((w) => w[0]));
  for (const id of MODELS) assert.ok(ids.has(id), id);
});
