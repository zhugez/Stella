import { wordMeta } from "../atlas/server";
import { GOOGLE_CLIENT_ID } from "../config";
import { cleanName, NICK_MAX, TEAM_NAME_MAX, TEAM_SIZE, weekOf, type AccountState, type Member } from "./team";

/** The part of D1 used here; `pnpm check` runs before the Worker types are generated. */
interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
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
const refuse = (status: number, error: string) => answer(status, { error });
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

const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));

/** The fields of a JSON body; none if it is not an object or too long. */
async function fields(request: Request, max = 8192): Promise<Record<string, unknown>> {
  const text = await request.text();
  try {
    return (text.length < max && JSON.parse(text)) || {};
  } catch {
    return {};
  }
}

async function stateOf(user: string | null, db: Db): Promise<AccountState> {
  if (!user) return { signedIn: false };
  const team = await db.prepare("SELECT code, name FROM teams JOIN members ON team = code WHERE user = ?").bind(user).first<{ code: string; name: string }>();
  if (!team) return { signedIn: true, team: null };
  const points = "(SELECT count(*) FROM points WHERE week = ? AND points.user = members.user)";
  const week = weekOf(Date.now());
  const { results } = await db.prepare(`SELECT nick, user = ? AS me, ${points} AS points, ${points} AS last FROM members WHERE team = ? ORDER BY points DESC, joined`).bind(user, week, week - 1, team.code).all<Omit<Member, "me"> & { me: number }>();
  return { signedIn: true, team: { ...team, members: results.map((m) => ({ ...m, me: !!m.me })) } };
}

async function signIn(request: Request, db: Db) {
  const { credential } = await fields(request);
  if (typeof credential !== "string") return refuse(400, "credential");
  const google = await googleUser(credential);
  if (!google) return refuse(401, "credential");
  const now = Date.now();
  // The update changes nothing; it is there so that a known account is returned too.
  const user = (await db.prepare("INSERT INTO users (id, google, created) VALUES (?, ?, ?) ON CONFLICT (google) DO UPDATE SET google = excluded.google RETURNING id").bind(crypto.randomUUID(), google, now).first<{ id: string }>())!;
  const value = random(32);
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires <= ?").bind(now),
    db.prepare("INSERT INTO sessions (hash, user, expires) VALUES (?, ?, ?)").bind(await hash(value), user.id, now + SESSION_S * 1000),
  ]);
  return answer(200, await stateOf(user.id, db), { value, age: SESSION_S });
}

const inTeam = (user: string, db: Db) => db.prepare("SELECT team FROM members WHERE user = ?").bind(user).first<{ team: string }>();
/** Takes someone out of their team, points and all. A team nobody is left in goes too. */
const leave = (user: string, db: Db) => [
  db.prepare("DELETE FROM points WHERE user = ?").bind(user),
  db.prepare("DELETE FROM members WHERE user = ?").bind(user),
  db.prepare("DELETE FROM teams WHERE NOT EXISTS (SELECT 1 FROM members WHERE team = code)"),
];
const enter = (user: string, code: string, nick: string, db: Db) => db.prepare("INSERT INTO members (user, team, nick, joined) VALUES (?, ?, ?, ?)").bind(user, code, nick, Date.now());

async function createTeam(request: Request, user: string, db: Db) {
  const body = await fields(request);
  const [name, nick] = [cleanName(body.name, TEAM_NAME_MAX), cleanName(body.nick, NICK_MAX)];
  if (!name || !nick) return refuse(400, "name");
  if (await inTeam(user, db)) return refuse(409, "in_team");
  const code = random(8);
  await db.batch([db.prepare("INSERT INTO teams (code, name, created) VALUES (?, ?, ?)").bind(code, name, Date.now()), enter(user, code, nick, db)]);
  return answer(200, await stateOf(user, db));
}

const invited = (code: unknown, db: Db) =>
  db.prepare("SELECT name, (SELECT count(*) FROM members WHERE team = code) AS size FROM teams WHERE code = ?").bind(typeof code === "string" ? code : "").first<{ name: string; size: number }>();

async function joinTeam(request: Request, user: string, db: Db) {
  const body = await fields(request);
  const nick = cleanName(body.nick, NICK_MAX);
  if (!nick) return refuse(400, "name");
  if (await inTeam(user, db)) return refuse(409, "in_team");
  const team = await invited(body.code, db);
  if (!team) return refuse(404, "no_team");
  if (team.size >= TEAM_SIZE) return refuse(409, "full");
  await enter(user, body.code as string, nick, db).run();
  return answer(200, await stateOf(user, db));
}

/**
 * Records the words remembered this week; sending them again changes nothing.
 * ponytail: the browser says what was remembered, so an altered one can lie. Fine among friends; a public board would need the answers checked here.
 */
async function addPoints(request: Request, user: string, db: Db) {
  const { words } = await fields(request, 500_000);
  if (!Array.isArray(words)) return refuse(400, "words");
  if (await inTeam(user, db)) {
    const now = Date.now();
    const week = weekOf(now);
    const good = words.filter((w) => Array.isArray(w) && typeof w[0] === "string" && typeof w[1] === "number" && w[1] <= now + 60_000 && weekOf(w[1]) === week && wordMeta(w[0]));
    await db.batch([
      db.prepare("DELETE FROM points WHERE week < ?").bind(week - 1),
      db.prepare("INSERT OR IGNORE INTO points (week, user, word) SELECT ?, ?, value FROM json_each(?)").bind(week, user, JSON.stringify(good.map((w) => w[0]))),
    ]);
  }
  return answer(200, await stateOf(user, db));
}

/** Everything under /api/. A successful change answers with the new state of the account. */
export async function accountApi(request: Request, db: Db): Promise<Response> {
  const url = new URL(request.url);
  // Browsers always name the page a change comes from, so no other site can act for a visitor.
  if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) return refuse(403, "origin");
  const action = `${request.method} ${url.pathname.slice(5)}`;
  try {
    if (action === "POST session") return await signIn(request, db);
    if (action === "GET team") {
      const team = await invited(url.searchParams.get("code"), db);
      return team ? answer(200, { name: team.name }) : refuse(404, "no_team");
    }
    const user = await userOf(request, db);
    if (action === "GET session") return answer(200, await stateOf(user, db));
    if (action === "DELETE session") {
      const key = await cookieHash(request);
      if (key) await db.prepare("DELETE FROM sessions WHERE hash = ?").bind(key).run();
      return signedOut();
    }
    if (!user) return refuse(401, "signed_out");
    switch (action) {
      case "POST team":
        return await createTeam(request, user, db);
      case "POST member":
        return await joinTeam(request, user, db);
      case "POST points":
        return await addPoints(request, user, db);
      case "DELETE member":
        await db.batch(leave(user, db));
        return answer(200, await stateOf(user, db));
      case "DELETE account":
        await db.batch([...leave(user, db), db.prepare("DELETE FROM sessions WHERE user = ?").bind(user), db.prepare("DELETE FROM users WHERE id = ?").bind(user)]);
        return signedOut();
    }
    return refuse(404, "not_found");
  } catch (e) {
    console.error(e);
    return refuse(503, "unavailable");
  }
}
