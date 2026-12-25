import { GOOGLE_CLIENT_ID } from "../config";

/** The part of D1 used here; `pnpm check` runs before the Worker types are generated. */
interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
}
export interface Db {
  prepare(sql: string): Statement;
  batch(list: Statement[]): Promise<unknown>;
}

const CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const COOKIE = "__Host-stella";
const SESSION_S = 90 * 86400;

const bytes = (part: string) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const hex = (list: Uint8Array) => Array.from(list, (b) => b.toString(16).padStart(2, "0")).join("");
const hash = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

/** The Google account a credential belongs to; null if Google did not sign it, for this app, a short while ago. Throws if Google's keys cannot be read. */
export async function googleUser(credential: string, now = Date.now()): Promise<string | null> {
  const parts = credential.split(".");
  if (parts.length !== 3) return null;
  let head: { alg?: unknown; kid?: unknown };
  let claims: { iss?: unknown; aud?: unknown; exp?: unknown; sub?: unknown };
  let signature: Uint8Array<ArrayBuffer>;
  try {
    [head, claims] = parts.slice(0, 2).map((p) => JSON.parse(new TextDecoder().decode(bytes(p))) ?? {});
    signature = bytes(parts[2]);
  } catch {
    return null;
  }
  if (head.alg !== "RS256" || claims.aud !== GOOGLE_CLIENT_ID) return null;
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") return null;
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= now || typeof claims.sub !== "string" || !claims.sub) return null;
  // Google publishes a new key well before it signs with it, so an hour in Cloudflare's cache is safe.
  const init: RequestInit & { cf: object } = { cf: { cacheEverything: true, cacheTtl: 3600 } };
  const res = await fetch(CERTS, init);
  if (!res.ok) throw new Error(`Google keys: ${res.status}`);
  const { keys } = (await res.json()) as { keys: (JsonWebKey & { kid?: string })[] };
  const jwk = keys.find((k) => k.kid === head.kid && k.kty === "RSA");
  if (!jwk) return null;
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  return (await crypto.subtle.verify(algorithm, key, signature, signed)) ? claims.sub : null;
}

function answer(status: number, body: object, cookie?: { value: string; age: number }) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (cookie) headers.set("Set-Cookie", `${COOKIE}=${cookie.value}; Path=/; Max-Age=${cookie.age}; Secure; HttpOnly; SameSite=Lax`);
  return Response.json(body, { status, headers });
}
const signedOut = () => answer(200, { signedIn: false }, { value: "", age: 0 });

const cookieHash = async (request: Request) => {
  const value = new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`).exec(request.headers.get("Cookie") ?? "")?.[1];
  return value ? hash(value) : null;
};

/** The id of whoever sent this request, or null. */
export async function userOf(request: Request, db: Db): Promise<string | null> {
  const key = await cookieHash(request);
  const row = key && (await db.prepare("SELECT user FROM sessions WHERE hash = ? AND expires > ?").bind(key, Date.now()).first<{ user: string }>());
  return row ? row.user : null;
}

async function signIn(request: Request, db: Db) {
  const text = await request.text();
  let credential: unknown;
  try {
    credential = text.length < 8192 && JSON.parse(text)?.credential;
  } catch {
    /* answered below */
  }
  if (typeof credential !== "string") return answer(400, { error: "credential" });
  const google = await googleUser(credential);
  if (!google) return answer(401, { error: "credential" });
  const now = Date.now();
  // The update changes nothing; it is there so that a known account is returned too.
  const user = (await db.prepare("INSERT INTO users (id, google, created) VALUES (?, ?, ?) ON CONFLICT (google) DO UPDATE SET google = excluded.google RETURNING id").bind(crypto.randomUUID(), google, now).first<{ id: string }>())!;
  const value = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires <= ?").bind(now),
    db.prepare("INSERT INTO sessions (hash, user, expires) VALUES (?, ?, ?)").bind(await hash(value), user.id, now + SESSION_S * 1000),
  ]);
  return answer(200, { signedIn: true }, { value, age: SESSION_S });
}

/** Everything under /api/: `session` is being signed in (GET, POST, DELETE), `account` is the account itself (DELETE). */
export async function accountApi(request: Request, db: Db): Promise<Response> {
  const url = new URL(request.url);
  // Browsers always name the page a change comes from, so no other site can sign a visitor in or out.
  if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) return answer(403, { error: "origin" });
  try {
    switch (`${request.method} ${url.pathname}`) {
      case "GET /api/session":
        return answer(200, { signedIn: !!(await userOf(request, db)) });
      case "POST /api/session":
        return await signIn(request, db);
      case "DELETE /api/session": {
        const key = await cookieHash(request);
        if (key) await db.prepare("DELETE FROM sessions WHERE hash = ?").bind(key).run();
        return signedOut();
      }
      case "DELETE /api/account": {
        const user = await userOf(request, db);
        if (!user) return answer(401, { error: "signed_out" });
        await db.batch([db.prepare("DELETE FROM sessions WHERE user = ?").bind(user), db.prepare("DELETE FROM users WHERE id = ?").bind(user)]);
        return signedOut();
      }
    }
    return answer(404, { error: "not_found" });
  } catch (e) {
    console.error(e);
    return answer(503, { error: "unavailable" });
  }
}
