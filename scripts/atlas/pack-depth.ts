import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { depthBundleName } from "../../src/atlas/depth";

const [source, output] = process.argv.slice(2);
if (!source || !output) throw new Error("Usage: pnpm exec tsx scripts/atlas/pack-depth.ts <webp-directory> <output-directory>");

const bundles = new Map<string, string[]>();
for (const file of readdirSync(source).filter((name) => name.endsWith(".webp")).sort()) {
  const name = depthBundleName(file);
  bundles.set(name, [...(bundles.get(name) ?? []), file]);
}
if (!bundles.size) throw new Error("No WebP depth maps found");
for (const [name, files] of bundles) {
  const maps = files.map((file) => readFileSync(join(source, file)));
  const path = join(output, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([Buffer.from(JSON.stringify(files.map((file, i) => [file, maps[i].length])) + "\n"), ...maps]));
}
console.log(`Packed ${bundles.size} depth bundles`);
