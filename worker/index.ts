import handler from "vinext/server/fetch-handler";
import { accountApi, type Db } from "../src/account/server";
import { bindAssets, isMissingWord } from "../src/atlas/server";

// Audio has too many files to upload as static assets (20,000-file limit), so the Worker proxies it
// from GitHub. The `cf` options cache successful upstream responses at Cloudflare's edge.
const AUDIO_CACHE = { cacheEverything: true, cacheTtlByStatus: { "200-299": 31536000, "300-599": -1 } };

type Fetch = (request: Request, ...rest: never[]) => Promise<Response>;
const next = (handler as unknown as { fetch: Fetch }).fetch.bind(handler);

export default {
  async fetch(request: Request, ...rest: unknown[]): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/atlas/audio/")) {
      const upstream = `https://raw.githubusercontent.com/zhugez/stella/main/public${url.pathname}`;
      const init: RequestInit & { cf: typeof AUDIO_CACHE } = { cf: AUDIO_CACHE };
      const res = await fetch(upstream, init);
      if (!res.ok) {
        // 404: the file does not exist. Anything else (429 rate limit, 5xx) is an upstream failure.
        const missing = res.status === 404;
        return new Response(missing ? "Audio track not found" : "Audio upstream unavailable", {
          status: missing ? 404 : 502,
          headers: { "Cache-Control": "no-store" },
        });
      }
      const headers = new Headers(res.headers);
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      headers.set("Content-Type", "audio/mpeg");
      headers.set("Access-Control-Allow-Origin", "*");
      // Cloudflare sets cf-cache-status on cached subrequests: HIT on a repeat request proves the cf cache works.
      headers.set("X-Upstream-Cache", res.headers.get("cf-cache-status") ?? "none");
      return new Response(res.body, { status: 200, headers });
    }
    if (url.pathname.startsWith("/api/")) return accountApi(request, (rest[0] as { DB: Db }).DB);
    // Pages stream, so by the time one runs its status is already 200: redirects and 404s are decided here.
    const shared = /^\/w\/([^/]+)\/?$/.exec(url.pathname);
    if (shared) return Response.redirect(`${url.origin}/atlas/${shared[1]}`, 301);
    // Same origin as the request: `pnpm dev` answers 403 to a Host it does not serve.
    const { ASSETS } = rest[0] as { ASSETS: { fetch(url: string): Promise<Response> } };
    bindAssets({ fetch: (path) => ASSETS.fetch(new URL(path, url).href) });
    const res = await (next as (r: Request, ...a: unknown[]) => Promise<Response>)(request, ...rest);
    if (res.status === 200 && isMissingWord(url.pathname) && res.headers.get("Content-Type")?.startsWith("text/html"))
      return new Response(res.body, { status: 404, headers: res.headers });
    return res;
  },
};
