import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "stella",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-04",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/atlas/depth/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "stella", id: "0e8f5f26-e127-4913-a5ca-b18d422f03c4" }),
    },
  }),
});
