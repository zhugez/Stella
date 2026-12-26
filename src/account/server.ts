import { wordMeta } from "../atlas/server";
import { GOOGLE_CLIENT_ID } from "../config";
import { cleanName, DAY_MAX, dayOf, NICK_MAX, remembered, TEAM_NAME_MAX, TEAM_SIZE, weekOf, type AccountState, type Member, isAnimal } from "./team";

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

/** The code of the team someone leads, or null. The leader is whoever was let in first, so a team is never without one. */
const led = async (user: string, db: Db) =>
  (await db
    .prepare("SELECT team FROM members AS me WHERE user = ? AND joined > 0 AND NOT EXISTS (SELECT 1 FROM members AS other WHERE other.team = me.team AND other.joined > 0 AND (other.joined, other.user) < (me.joined, me.user))")
    .bind(user)
    .first<{ team: string }>())?.team ?? null;

async function stateOf(user: string | null, db: Db): Promise<AccountState> {
  if (!user) return { signedIn: false };
  const team = await db.prepare("SELECT code, name, joined, nick, animal FROM teams JOIN members ON team = code WHERE user = ?").bind(user).first<{ code: string; name: string; joined: number; nick: string; animal: number }>();
  if (!team) return { signedIn: true, id: user, team: null };
  const { code, name, nick, animal } = team;
  if (!team.joined) return { signedIn: true, id: user, team: { code: "", name, admitted: false, leader: false, members: [{ id: user, nick, animal, me: true, points: 0, last: 0 }], waiting: [] } };
  const points = "(SELECT count(*) FROM points WHERE week = ? AND points.user = members.user)";
  const week = weekOf(Date.now());
  const { results } = await db.prepare(`SELECT user AS id, nick, animal, joined, ${points} AS points, ${points} AS last FROM members WHERE team = ? ORDER BY points DESC, joined`).bind(week, week - 1, code).all<Omit<Member, "me"> & { joined: number }>();
  // As in `led`: whoever was let in first.
  const leader = results.every((m) => !m.joined || m.joined > team.joined || (m.joined === team.joined && m.id >= user));
  return {
    signedIn: true,
    id: user,
    team: {
      code,
      name,
      admitted: true,
      leader,
      members: results.filter((m) => m.joined).map(({ joined: _, ...m }) => ({ ...m, me: m.id === user })),
      waiting: leader ? results.filter((m) => !m.joined).map(({ id, nick }) => ({ id, nick })) : [],
    },
  };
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
/** Takes someone out of their team, or only out of the one given, points and all. A team with only people waiting left goes too. */
const leave = (user: string, db: Db, team = "") => [
  db.prepare("DELETE FROM members WHERE user = ?1 AND ?2 IN (team, '')").bind(user, team),
  db.prepare("DELETE FROM points WHERE user = ? AND user NOT IN (SELECT user FROM members)").bind(user),
  db.prepare("DELETE FROM teams WHERE NOT EXISTS (SELECT 1 FROM members WHERE team = code AND joined > 0)"),
];
/** Counts the places as it takes one, so two people cannot both get the last. */
const enter = (user: string, code: string, nick: string, animal: unknown, joined: number, db: Db) =>
  db.prepare("INSERT INTO members (user, team, nick, animal, joined) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT count(*) FROM members WHERE team = ?2) < ?6 RETURNING user").bind(user, code, nick, isAnimal(animal) ? animal : -1, joined, TEAM_SIZE);
/** Whether someone in the team has already chosen an animal; `members` is the one who would like it. */
const chosen = "EXISTS (SELECT 1 FROM members AS other WHERE other.team = members.team AND other.user <> members.user AND other.joined > 0 AND other.animal = ?1)";

async function createTeam(request: Request, user: string, db: Db) {
  const body = await fields(request);
  const [name, nick] = [cleanName(body.name, TEAM_NAME_MAX), cleanName(body.nick, NICK_MAX)];
  if (!name || !nick) return refuse(400, "name");
  if (await inTeam(user, db)) return refuse(409, "in_team");
  const code = random(8);
  await db.batch([db.prepare("INSERT INTO teams (code, name, created) VALUES (?, ?, ?)").bind(code, name, Date.now()), enter(user, code, nick, body.animal, Date.now(), db)]);
  return answer(200, await stateOf(user, db));
}

const invited = (code: unknown, db: Db) =>
  db.prepare("SELECT name FROM teams WHERE code = ?").bind(typeof code === "string" ? code : "").first<{ name: string }>();

/** Asks to join; the leader decides. */
async function joinTeam(request: Request, user: string, db: Db) {
  const body = await fields(request);
  const nick = cleanName(body.nick, NICK_MAX);
  if (!nick) return refuse(400, "name");
  if (await inTeam(user, db)) return refuse(409, "in_team");
  if (!(await invited(body.code, db))) return refuse(404, "no_team");
  if (!(await enter(user, body.code as string, nick, body.animal, 0, db).first())) return refuse(409, "full");
  return answer(200, await stateOf(user, db));
}

/** Changes your animal, unless someone else in the team chose it first. */
async function chooseAnimal(request: Request, user: string, db: Db) {
  const { animal } = await fields(request);
  if (!isAnimal(animal)) return refuse(400, "animal");
  if (!(await db.prepare(`UPDATE members SET animal = ?1 WHERE user = ?2 AND joined > 0 AND NOT ${chosen} RETURNING animal`).bind(animal, user).first())) return refuse(409, "animal_taken");
  return answer(200, await stateOf(user, db));
}

/** What only the leader may do: let someone in, turn away or remove a member, and change the invite link. */
async function manage(action: string, id: string | null, user: string, db: Db) {
  const team = await led(user, db);
  if (!team) return refuse(403, "not_leader");
  if (action === "POST code") await db.prepare("UPDATE teams SET code = ? WHERE code = ?").bind(random(8), team).run();
  else {
    const member = await db.prepare("SELECT animal FROM members WHERE user = ? AND team = ?").bind(id ?? "", team).first<{ animal: number }>();
    if (!member) return refuse(404, "no_member");
    if (action === "DELETE member") await db.batch(leave(id!, db, team));
    // The animal they asked for may be gone by now; then the app finds them another.
    else await db.prepare(`UPDATE members SET joined = ?2, animal = CASE WHEN ${chosen} THEN -1 ELSE animal END WHERE user = ?3 AND team = ?4 AND joined = 0`).bind(member.animal, Date.now(), id!, team).run();
  }
  return answer(200, await stateOf(user, db));
}

async function loadSave(user: string, rev: number, db: Db) {
  const row = await db.prepare("SELECT rev, CASE WHEN rev = ? THEN NULL ELSE data END AS data FROM saves WHERE user = ?").bind(rev, user).first<{ rev: number; data: string | null }>();
  return answer(200, row ?? { rev: 0, data: null });
}

/** Keeps progress as the browser packed it; its content is checked where it is read. `rev` is the version it was made from. */
async function storeSave(request: Request, user: string, rev: number, db: Db) {
  const data = await request.text();
  // D1 takes two million bytes a row. All 7,298 words learned come to a small part of that.
  if (data.length > 1_900_000) return refuse(413, "too_large");
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return refuse(400, "data");
  const row = await db.prepare("INSERT INTO saves (user, rev, data) VALUES (?1, 1, ?2) ON CONFLICT (user) DO UPDATE SET rev = rev + 1, data = excluded.data WHERE rev = ?3 RETURNING rev").bind(user, data, rev).first<{ rev: number }>();
  return row ? answer(200, row) : refuse(409, "stale");
}

/**
 * Counts the answers that are new since the last time; the browser only reports what was answered.
 * ponytail: every answer is in the public word data, so a script that plays along in real time still scores, up to the daily limit. A board with prizes would need more than this.
 */
async function addPoints(request: Request, user: string, db: Db) {
  const body = await fields(request, 1_000_000);
  if (!Array.isArray(body.answers) || typeof body.now !== "number") return refuse(400, "answers");
  const member = await db.prepare("SELECT synced, joined FROM members WHERE user = ? AND joined > 0").bind(user).first<{ synced: number; joined: number }>();
  if (member) {
    const now = Date.now();
    const [week, day, skew] = [weekOf(now), dayOf(now), now - body.now];
    // Moved to this clock, so a device whose own is wrong is counted right. Ten seconds are for a slow connection.
    const answers = body.answers.map((a) => (Array.isArray(a) ? [a[0], a[1] + skew, ...a.slice(2)] : a));
    const since = member.synced - 10_000;
    const words = (w: number) => remembered(answers, now, w < week ? Math.max(since, member.joined) : since, w).filter((id) => wordMeta(id));
    await db.batch([
      db.prepare("DELETE FROM points WHERE week < ?").bind(week - 1),
      // Sunday's last answers arrive on Monday, or later from a device that was offline.
      ...[week - 1, week].map((w) => db
        .prepare("INSERT OR IGNORE INTO points (week, user, word, day) SELECT ?1, ?2, value, ?3 FROM json_each(?4) WHERE value NOT IN (SELECT word FROM points WHERE week = ?1 AND user = ?2) AND EXISTS (SELECT 1 FROM members WHERE user = ?2 AND joined > 0) LIMIT max(0, ?5 - (SELECT count(*) FROM points WHERE user = ?2 AND week >= ?1 - 1 AND day = ?3))")
        .bind(w, user, day, JSON.stringify(words(w)), DAY_MAX)),
      db.prepare("UPDATE members SET synced = ? WHERE user = ?").bind(now, user),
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
    const id = url.searchParams.get("id");
    const rev = Number(url.searchParams.get("rev")) || 0;
    // A request begun before someone else signed in on that browser carries the new cookie: it must not reach their progress.
    if (action.endsWith(" progress") && url.searchParams.get("user") !== user) return refuse(409, "other_account");
    switch (action) {
      case "GET progress":
        return await loadSave(user, rev, db);
      case "PUT progress":
        return await storeSave(request, user, rev, db);
      case "POST team":
        return await createTeam(request, user, db);
      case "POST member":
        return await joinTeam(request, user, db);
      case "POST animal":
        return await chooseAnimal(request, user, db);
      case "POST points":
        return await addPoints(request, user, db);
      case "POST code":
      case "PATCH member":
        return await manage(action, id, user, db);
      case "DELETE member":
        if (id && id !== user) return await manage(action, id, user, db);
        await db.batch(leave(user, db));
        return answer(200, await stateOf(user, db));
      case "DELETE account":
        await db.batch([...leave(user, db), db.prepare("DELETE FROM saves WHERE user = ?").bind(user), db.prepare("DELETE FROM sessions WHERE user = ?").bind(user), db.prepare("DELETE FROM users WHERE id = ?").bind(user)]);
        return signedOut();
    }
    return refuse(404, "not_found");
  } catch (e) {
    console.error(e);
    return refuse(503, "unavailable");
  }
}
