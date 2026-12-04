import { defineConfig } from "vite";
import fs from "node:fs";
import { execFile } from "node:child_process";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
// Local-only content is never copied into dist or the public archive.
function localMedia(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) {
  const route = (req.url || "").split("?")[0];
  const root = path.resolve(".local");
  if (route === "/local/catalog.json") {
    const file = path.join(root, "catalog.json");
    if (!fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
    return;
  }
  const match = route.match(
    /^\/local\/media\/(image|uk|us|sentence)\/(\d{1,5})$/,
  );
  if (!match) {
    next();
    return;
  }
  try {
    const map = JSON.parse(
      fs.readFileSync(path.join(root, "media-map.json"), "utf8"),
    );
    const stored = map[match[2]]?.[match[1]];
    const file =
      typeof stored === "string"
        ? path.isAbsolute(stored)
          ? stored
          : path.resolve(root, stored)
        : undefined;
    if (!file || !fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const types: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".wav": "audio/wav",
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
    };
    res.setHeader("Content-Type", types[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Accept-Ranges", "bytes");
    const size = fs.statSync(file).size;
    const range = req.headers.range;
    if (range) {
      const r = range.match(/^bytes=(\d+)-(\d*)$/);
      const start = r ? Number(r[1]) : -1;
      const end = r && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
      if (start < 0 || start > end || start >= size) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${size}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
      res.setHeader("Content-Length", end - start + 1);
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.setHeader("Content-Length", size);
      fs.createReadStream(file).pipe(res);
    }
  } catch {
    res.statusCode = 404;
    res.end();
  }
}
let oxfordBusy = false;
function localOxford(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname !== "/local/oxford") return next();
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
  const host = req.headers.host ?? "";
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
      req.headers.origin !== `http://${host}`) return send(403, { error: "local_only" });
  if (req.method !== "POST") return send(405, { error: "method" });
  if (req.headers["transfer-encoding"] || Number(req.headers["content-length"] ?? 0) !== 0) return send(400, { error: "unexpected_body" });
  const word = url.searchParams.get("word")?.trim() ?? "";
  if (!/^[\p{L}][\p{L} '’\-]{0,39}$/u.test(word)) return send(400, { error: "word" });
  if (oxfordBusy) return send(429, { error: "busy" });
  oxfordBusy = true;
  execFile("python3", [path.resolve("tools/translate_word.py"), "--", word], { timeout: 35_000, maxBuffer: 65_536 }, (error, stdout) => {
    oxfordBusy = false;
    if (error) return send(502, { error: "lookup" });
    try {
      const result = JSON.parse(stdout);
      if (result.oxford?.status === "no_exact_entry") return send(404, { error: "no_entry" });
      if (result.oxford?.status !== "ok") return send(502, { error: "lookup" });
      send(200, result);
    } catch {
      send(502, { error: "lookup" });
    }
  });
}

export default defineConfig({
  plugins: [
    {
      name: "private-local-library",
      configureServer(server) {
        server.middlewares.use(localOxford);
        server.middlewares.use(localMedia);
      },
      configurePreviewServer(server) {
        server.middlewares.use(localMedia);
      },
    },
    {
      // Audio is proxied by worker/index.ts (too many files for static assets), so keep it out of the client build.
      name: "drop-audio-from-assets",
      apply: "build",
      enforce: "post",
      applyToEnvironment: (env) => env.name === "client",
      writeBundle() {
        fs.rmSync(path.join(this.environment.config.build.outDir, "atlas", "audio"), { recursive: true, force: true });
      },
    },
    vinext(),
    cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } }),
  ],
  server: { port: 5188, strictPort: true },
  preview: { port: 5188, strictPort: true },
});
