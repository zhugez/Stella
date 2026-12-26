import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { wordIds } from "../atlas/server";
import { GOOGLE_CLIENT_ID } from "../config";
import { en } from "../i18n/en";
import { vi } from "../i18n/vi";
import { zh } from "../i18n/zh";
import type { ReviewLog } from "../store/store";
import { accountApi, googleUser, type Db } from "./server";
import { ANIMALS, cleanName, DAY_MAX, recent, remembered, TEAM_SIZE, weekOf, type AccountState, type Answer, animalsOf, CAMPS, campsOf, daysLeft, standing, type Member } from "./team";

/** D1 over an in-memory SQLite with the real schema. */
function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;" + ["0001_account", "0002_team", "0003_save", "0004_animal"].map((f) => readFileSync(`migrations/${f}.sql`, "utf8")).join(""));
  const prepare = (sql: string, values: (string | number)[] = []): ReturnType<Db["prepare"]> => ({
    bind: (...v) => prepare(sql, v),
    first: async <T>() => (raw.prepare(sql).get(...values) as T | undefined) ?? null,
    all: async <T>() => ({ results: raw.prepare(sql).all(...values) as T[] }),
    run: async () => raw.prepare(sql).run(...values),
  });
  const db: Db = { prepare: (sql) => prepare(sql), batch: async (list) => { for (const s of list) await s.run(); } };
  return { db, count: (table: string) => (raw.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n, raw };
}

const RSA = { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };
const google = await crypto.subtle.generateKey(RSA, true, ["sign", "verify"]);
const stranger = await crypto.subtle.generateKey(RSA, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", google.publicKey)), kid: "k1" };
globalThis.fetch = async () => Response.json({ keys: [jwk] });

const part = (x: unknown) => Buffer.from(JSON.stringify(x)).toString("base64url");
const good = () => ({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_ID, exp: Date.now() / 1000 + 600, sub: "g-1", email: "someone@example.com" });
async function credential(claims: object = {}, head: object = {}, key = google.privateKey) {
  const text = `${part({ alg: "RS256", kid: "k1", ...head })}.${part({ ...good(), ...claims })}`;
  return `${text}.${Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, Buffer.from(text))).toString("base64url")}`;
}

test("only a fresh credential that Google signed for this app is accepted", async () => {
  assert.equal(await googleUser(await credential()), "g-1");
  const bad = {
    "another app": await credential({ aud: "other.apps.googleusercontent.com" }),
    "another issuer": await credential({ iss: "https://evil.example" }),
    expired: await credential({ exp: Date.now() / 1000 - 1 }),
    "no expiry": await credential({ exp: undefined }),
    "no account": await credential({ sub: undefined }),
    "another key": await credential({}, {}, stranger.privateKey),
    "unknown key": await credential({}, { kid: "k2" }),
    unsigned: await credential({}, { alg: "none" }),
    "changed after signing": (await credential()).replace(/\.[^.]+\./, `.${part({ ...good(), sub: "g-2" })}.`),
    "null parts": `${part(null)}.${part(null)}.`,
    garbage: "a.b.c",
    empty: "",
  };
  for (const [name, token] of Object.entries(bad)) assert.equal(await googleUser(token), null, name);
});

const SITE = "https://stella.lyngocvu.tech";
const call = (db: Db, method: string, path: string, { body, cookie = "", origin = SITE }: { body?: unknown; cookie?: string; origin?: string } = {}) =>
  accountApi(new Request(SITE + path, { method, headers: { Origin: origin, Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) }), db);
const signedIn = async (db: Db, cookie: string) => ((await (await call(db, "GET", "/api/session", { cookie })).json()) as { signedIn: boolean }).signedIn;
async function signIn(db: Db, claims?: object) {
  const res = await call(db, "POST", "/api/session", { body: { credential: await credential(claims) } });
  assert.equal(res.status, 200);
  const set = res.headers.get("Set-Cookie")!;
  assert.match(set, /; Secure; HttpOnly; SameSite=Lax$/);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  return set.split(";")[0];
}

test("signing in twice is one account, signing out ends one session, and deleting leaves nothing", async () => {
  const { db, count, raw } = database();
  const [phone, laptop, other] = [await signIn(db), await signIn(db), await signIn(db, { sub: "g-9" })];
  assert.deepEqual([count("users"), count("sessions")], [2, 3]);
  const stored = JSON.stringify([raw.prepare("SELECT * FROM users").all(), raw.prepare("SELECT * FROM sessions").all()]);
  assert.doesNotMatch(stored, /example\.com/, "no email");
  assert.ok(!stored.includes(phone.split("=")[1]), "no usable cookie");
  assert.equal(await signedIn(db, `theme=dark; ${phone}`), true);

  await call(db, "DELETE", "/api/session", { cookie: phone });
  assert.deepEqual([await signedIn(db, phone), await signedIn(db, laptop)], [false, true]);

  assert.equal((await call(db, "DELETE", "/api/account", { cookie: phone })).status, 401);
  assert.equal((await call(db, "DELETE", "/api/account", { cookie: laptop })).status, 200);
  assert.deepEqual([await signedIn(db, laptop), await signedIn(db, other)], [false, true]);
  assert.deepEqual([count("users"), count("sessions")], [1, 1]);
});

test("a session ends by itself", async () => {
  const { db, raw } = database();
  const cookie = await signIn(db);
  raw.exec("UPDATE sessions SET expires = 1");
  assert.equal(await signedIn(db, cookie), false);
});

test("other sites, bad input and outages are turned away", async (t) => {
  const { db, count } = database();
  const body = { credential: await credential() };
  assert.equal((await call(db, "POST", "/api/session", { body, origin: "https://evil.example" })).status, 403);
  for (const x of [{}, { credential: 1 }, null, { credential: "x".repeat(9000) }]) assert.equal((await call(db, "POST", "/api/session", { body: x })).status, 400);
  assert.equal((await call(db, "POST", "/api/session", { body: { credential: "a.b.c" } })).status, 401);
  assert.equal((await call(db, "GET", "/api/nothing", { cookie: await signIn(db) })).status, 404);
  assert.equal(await signedIn(db, "__Host-stella=nonsense"), false);
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => new Response("busy", { status: 500 }));
  assert.equal((await call(db, "POST", "/api/session", { body })).status, 503);
  assert.equal(count("users"), 1, "only the one that did sign in");
});

const team = async (res: Response) => {
  assert.equal(res.status, 200);
  const state = (await res.json()) as AccountState;
  assert.ok(state.signedIn);
  return state.team;
};
const board = async (db: Db, cookie: string) => (await team(await call(db, "GET", "/api/session", { cookie })))?.members.map((m) => `${m.nick}${m.me ? "*" : ""} ${m.points}/${m.last}`);

const reply = (db: Db, cookie: string, method: string, path: string, body?: unknown) => call(db, method, path, { cookie, body });
/** A good answer to a review, given at `t`. */
const right = (word: string, t: number, change: Partial<{ g: number; st: number; k: Answer[4]; ms: number }> = {}): Answer => {
  const { g, st, k, ms } = { g: 3, st: 2, k: "listen" as const, ms: 2000, ...change };
  return [word, t, g, st, k, ms];
};
async function join(db: Db, leader: string, code: string, sub: string) {
  const cookie = await signIn(db, { sub });
  await team(await reply(db, cookie, "POST", "/api/member", { code, nick: sub }));
  const { waiting } = (await team(await reply(db, leader, "GET", "/api/session")))!;
  await team(await reply(db, leader, "PATCH", `/api/member?id=${waiting.find((w) => w.nick === sub)!.id}`));
  return cookie;
}

test("the leader decides who gets in and who goes", async () => {
  const { db, count } = database();
  const an = await signIn(db, { sub: "an" });
  const made = (await team(await reply(db, an, "POST", "/api/team", { name: " Lớp  IELTS ", nick: "An" })))!;
  assert.deepEqual([made.name, made.leader, made.admitted], ["Lớp IELTS", true, true]);
  assert.deepEqual(await (await call(db, "GET", `/api/team?code=${made.code}`)).json(), { name: "Lớp IELTS" });

  const binh = await signIn(db, { sub: "binh" });
  const asked = (await team(await reply(db, binh, "POST", "/api/member", { code: made.code, nick: "Bình" })))!;
  assert.deepEqual({ ...asked, members: asked!.members.map((m) => m.nick) }, { code: "", name: "Lớp IELTS", admitted: false, leader: false, members: ["Bình"], waiting: [] }, "someone waiting sees nobody else");
  await reply(db, binh, "POST", "/api/points", { now: Date.now(), answers: [right("library", Date.now())] });
  assert.equal(count("points"), 0, "and earns nothing");
  const { waiting, members } = (await team(await reply(db, an, "GET", "/api/session")))!;
  assert.deepEqual([waiting.map((w) => w.nick), members.map((m) => m.nick)], [["Bình"], ["An"]]);
  const id = waiting[0].id;
  assert.equal((await reply(db, binh, "PATCH", `/api/member?id=${id}`)).status, 403, "nobody lets themselves in");
  await team(await reply(db, an, "PATCH", `/api/member?id=${id}`));
  assert.deepEqual(await board(db, binh), ["An 0/0", "Bình* 0/0"]);

  const boss = members[0].id;
  for (const [method, path] of [["DELETE", `/api/member?id=${boss}`], ["POST", "/api/code"]]) assert.equal((await reply(db, binh, method, path)).status, 403, path);
  const outsider = await signIn(db, { sub: "outsider" });
  await reply(db, outsider, "POST", "/api/team", { name: "Other", nick: "O" });
  assert.equal((await reply(db, outsider, "DELETE", `/api/member?id=${id}`)).status, 404, "a leader rules only their own team");

  const { code } = (await team(await reply(db, an, "POST", "/api/code")))!;
  assert.notEqual(code, made.code);
  assert.equal((await call(db, "GET", `/api/team?code=${made.code}`)).status, 404, "the old link is dead");
  assert.deepEqual(await board(db, binh), ["An 0/0", "Bình* 0/0"], "and the team is still together");

  await team(await reply(db, an, "DELETE", `/api/member?id=${id}`));
  assert.equal(await team(await reply(db, binh, "GET", "/api/session")), null);
  await join(db, an, code, "chi");
  const dung = await signIn(db, { sub: "dung" });
  await reply(db, dung, "POST", "/api/member", { code, nick: "Dung" });
  const chi = (await team(await reply(db, an, "GET", "/api/session")))!.members.find((m) => m.nick === "chi")!;
  assert.equal(await team(await reply(db, an, "DELETE", "/api/member")), null);
  const heir = await signIn(db, { sub: "chi" });
  assert.equal((await team(await reply(db, heir, "GET", "/api/session")))!.leader, true, `${chi.nick} was next`);
  await reply(db, heir, "DELETE", "/api/account");
  assert.equal(await team(await reply(db, dung, "GET", "/api/session")), null, "a team of people waiting is no team");
});

test("answers earn points that rank the team, week by week", async (t) => {
  const monday = Date.UTC(2026, 11, 20, 17); // Monday the 21st, 00:00 in Vietnam
  t.mock.timers.enable({ apis: ["Date"], now: monday + 3600_000 });
  const { db, count } = database();
  const an = await signIn(db, { sub: "an" });
  const { code } = (await team(await reply(db, an, "POST", "/api/team", { name: "A", nick: "An" })))!;
  const binh = await join(db, an, code, "binh");
  const send = (cookie: string, answers: unknown, now = Date.now()) => reply(db, cookie, "POST", "/api/points", { now, answers });
  const now = Date.now();
  await send(an, [right("library", now)]);
  const some = [right("library", now - 60_000), right("month", now - 30_000), right("zzzznotaword", now - 20_000), right("u:secret", now - 10_000), ["let"], 7, null];
  await send(binh, some);
  await send(binh, some);
  assert.deepEqual(await board(db, an), ["binh 2/0", "An* 1/0"], "each real word counts once");
  for (const bad of ["library", undefined]) assert.equal((await send(an, bad)).status, 400);

  t.mock.timers.setTime(now + 3600_000);
  await send(binh, [right("let", now - 90_000)]);
  assert.deepEqual(await board(db, an), ["binh 2/0", "An* 1/0"], "nothing can be added to a time already counted");
  const wrongClock = Date.now() - 86400_000;
  await send(an, [right("let", wrongClock - 5000)], wrongClock);
  assert.deepEqual(await board(db, an), ["An* 2/0", "binh 2/0"], "a device a day behind is counted right");

  t.mock.timers.setTime(monday + 7 * 86400_000);
  assert.deepEqual(await board(db, an), ["An* 0/2", "binh 0/2"], "a new week starts from zero");
  t.mock.timers.setTime(monday + 14 * 86400_000);
  await send(an, []);
  assert.equal(count("points"), 0, "older weeks are deleted");
});

test("an answer counts in the week it was given, also when it is sent after midnight", async (t) => {
  const monday = Date.UTC(2026, 11, 27, 17); // Monday the 28th, 00:00 in Vietnam
  t.mock.timers.enable({ apis: ["Date"], now: monday - 3600_000 });
  const { db } = database();
  const an = await signIn(db, { sub: "an" });
  const { code } = (await team(await reply(db, an, "POST", "/api/team", { name: "A", nick: "An" })))!;
  const send = (cookie: string, answers: unknown) => reply(db, cookie, "POST", "/api/points", { now: Date.now(), answers });
  await send(an, []);
  t.mock.timers.setTime(monday + 20_000);
  const binh = await join(db, an, code, "binh");
  const answers = [right("library", monday - 10_000), right("month", monday + 10_000)];
  await send(an, answers);
  await send(an, answers);
  await send(binh, answers);
  assert.deepEqual(await board(db, an), ["An* 1/1", "binh 1/0"], "and nobody brings points from before they joined");
});

test("nobody earns more than the daily limit, even all at once", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 25, 3) });
  const { db } = database();
  const an = await signIn(db, { sub: "an" });
  await reply(db, an, "POST", "/api/team", { name: "A", nick: "An" });
  const flood = (from: number) => reply(db, an, "POST", "/api/points", { now: Date.now(), answers: wordIds().slice(from, from + 300).map((w, i) => right(w, Date.now() - (300 - i) * 3000 - 1)) });
  await Promise.all([flood(0), flood(0), flood(300)]);
  assert.deepEqual(await board(db, an), [`An* ${DAY_MAX}/0`]);
  t.mock.timers.setTime(Date.now() + 86400_000);
  await flood(600);
  assert.deepEqual(await board(db, an), [`An* ${2 * DAY_MAX}/0`]);
});

test("one team at a time, and nothing stays behind", async () => {
  const { db, count } = database();
  const an = await signIn(db, { sub: "an" });
  const { code } = (await team(await reply(db, an, "POST", "/api/team", { name: "A", nick: "An" })))!;
  const status = async (cookie: string, path: string, body: object) => (await reply(db, cookie, "POST", path, body)).status;
  assert.equal(await status(an, "/api/team", { name: "B", nick: "An" }), 409);
  assert.equal(await status("", "/api/team", { name: "B", nick: "X" }), 401);
  const friend = await join(db, an, code, "f0");
  const others = await Promise.all(Array.from({ length: TEAM_SIZE - 1 }, (_, i) => signIn(db, { sub: `o${i}` })));
  for (const body of [{ code: "0000000000000000", nick: "X" }, { nick: "X" }]) assert.equal(await status(others[0], "/api/member", body), 404);
  assert.equal(await status(others[0], "/api/member", { code, nick: "  " }), 400);
  for (const [i, f] of others.entries()) assert.equal(await status(f, "/api/member", { code, nick: `O${i}` }), i < TEAM_SIZE - 2 ? 200 : 409);

  await reply(db, an, "POST", "/api/points", { now: Date.now(), answers: [right("library", Date.now())] });
  assert.equal(count("points"), 1);
  assert.equal(await team(await reply(db, an, "DELETE", "/api/member")), null);
  assert.deepEqual([count("points"), count("members"), count("teams")], [0, TEAM_SIZE - 1, 1]);
  await reply(db, friend, "DELETE", "/api/account");
  assert.deepEqual([count("members"), count("teams"), count("users")], [0, 0, TEAM_SIZE]);
});

test("requests that cross each other cannot overfill a team, reach into another one or leave points behind", async () => {
  const { db, count, raw } = database();
  /** The database, with something else happening just before a statement is made. */
  const crossed = (statement: string, change: string): Db => ({ ...db, prepare: (sql) => (sql.startsWith(statement) && raw.exec(change), db.prepare(sql)) });
  const [an, binh] = [await signIn(db, { sub: "an" }), await signIn(db, { sub: "binh" })];
  const a = (await team(await reply(db, an, "POST", "/api/team", { name: "A", nick: "An" })))!;
  const b = (await team(await reply(db, binh, "POST", "/api/team", { name: "B", nick: "Binh" })))!;
  const chi = await signIn(db, { sub: "chi" });
  const row = () => ({ ...raw.prepare("SELECT team, joined > 0 AS joined FROM members WHERE nick = 'Chi'").get() });
  await reply(db, chi, "POST", "/api/member", { code: a.code, nick: "Chi" });
  const { id } = (await team(await reply(db, an, "GET", "/api/session")))!.waiting[0];
  await reply(crossed("UPDATE members SET joined", `UPDATE members SET team = '${b.code}' WHERE nick = 'Chi'`), an, "PATCH", `/api/member?id=${id}`);
  assert.deepEqual(row(), { team: b.code, joined: 0 }, "the other leader still decides");

  await team(await reply(db, binh, "PATCH", `/api/member?id=${id}`));
  await reply(db, chi, "POST", "/api/points", { now: Date.now(), answers: [right("library", Date.now())] });
  raw.exec(`UPDATE members SET team = '${a.code}' WHERE nick = 'Chi'`);
  await reply(crossed("DELETE FROM points", `UPDATE members SET team = '${b.code}' WHERE nick = 'Chi'`), an, "DELETE", `/api/member?id=${id}`);
  assert.deepEqual([row(), count("points")], [{ team: b.code, joined: 1 }, 1], "gone from here, so not thrown out there");

  await reply(crossed("DELETE FROM points WHERE week", "DELETE FROM points; DELETE FROM members WHERE nick = 'Chi'"), chi, "POST", "/api/points", { now: Date.now(), answers: [right("library", Date.now())] });
  assert.equal(count("points"), 0, "no points without a team");

  const others = await Promise.all(Array.from({ length: TEAM_SIZE + 4 }, (_, i) => signIn(db, { sub: `o${i}` })));
  const asked = await Promise.all(others.map((c, i) => reply(db, c, "POST", "/api/member", { code: a.code, nick: `O${i}` })));
  assert.deepEqual([asked.filter((r) => r.status === 200).length, asked.filter((r) => r.status === 409).length], [TEAM_SIZE - 1, 5]);
});

test("a point takes a rest, a question the app marks, and the time to answer it", () => {
  const now = Date.UTC(2026, 11, 25, 3);
  const h = 3600_000;
  const entry = (id: string, ago: number, g: ReviewLog["g"], st: ReviewLog["st"], k: ReviewLog["k"] = "listen", ms = 2000): ReviewLog => ({ id, t: now - ago * h, k, g, ms, st });
  const log = [
    entry("old", 150, 3, 2), // last week
    entry("fresh", 30, 3, 0), entry("fresh", 5, 3, 1), // met yesterday, remembered today
    entry("new", 4, 3, 0), entry("new", 3, 3, 1), // met today
    entry("failed", 20, 1, 2), entry("failed", 19, 3, 3), // drilled straight after a miss
    entry("twice", 40, 3, 2), entry("twice", 10, 3, 2),
    entry("judged", 9, 3, 2, "recall"), // "I remembered it"
    entry("instant", 8, 3, 2, "listen", 50),
    entry("u:note", 6, 3, 2),
  ];
  const answers = recent(log, now);
  assert.ok(!JSON.stringify(answers).includes("u:"), "notes stay on the device");
  assert.deepEqual(remembered(answers, now, 0).sort(), ["fresh", "twice"]);
  assert.deepEqual(remembered(answers, now, now - 6 * h), ["fresh"], "only what is new");
  // Three answers of ten seconds each cannot fit in two seconds.
  assert.deepEqual(remembered([right("a", now - 2000, { ms: 10_000 }), right("b", now - 1000, { ms: 10_000 }), right("c", now, { ms: 10_000 })], now, 0), ["a"]);
  assert.deepEqual(remembered([right("a", now + 1)], now, 0), [], "not from the future");
  assert.equal(weekOf(Date.UTC(2026, 11, 20, 17)) - weekOf(Date.UTC(2026, 11, 20, 17) - 1), 1, "Monday 00:00 in Vietnam");
});

test("progress is kept per account, and a device that is behind cannot overwrite it", async () => {
  const { db, count } = database();
  const [an, binh] = [await signIn(db, { sub: "an" }), await signIn(db, { sub: "binh" })];
  const id = async (cookie: string) => ((await (await reply(db, cookie, "GET", "/api/session")).json()) as { id: string }).id;
  const ids = { [an]: await id(an), [binh]: await id(binh) };
  const get = async (cookie: string, rev = 0) => (await reply(db, cookie, "GET", `/api/progress?user=${ids[cookie]}&rev=${rev}`)).json();
  const put = (cookie: string, rev: number, data: string, user = ids[cookie]) => accountApi(new Request(`${SITE}/api/progress?user=${user}&rev=${rev}`, { method: "PUT", headers: { Origin: SITE, Cookie: cookie }, body: data }), db);
  assert.deepEqual(await get(an), { rev: 0, data: null });
  assert.deepEqual(await (await put(an, 0, "AAAA")).json(), { rev: 1 });
  assert.deepEqual([(await put(an, 0, "BBBB")).status, (await put(an, 7, "BBBB")).status], [409, 409]);
  assert.deepEqual(await (await put(an, 1, "BBBB")).json(), { rev: 2 });
  assert.deepEqual([await get(an, 1), await get(an, 2), await get(binh)], [{ rev: 2, data: "BBBB" }, { rev: 2, data: null }, { rev: 0, data: null }]);
  assert.deepEqual([(await put(an, 2, "<script>")).status, (await put(an, 2, "")).status, (await put(an, 2, "A".repeat(1_900_001))).status], [400, 400, 413]);
  assert.equal((await reply(db, "", "GET", "/api/progress")).status, 401);
  assert.deepEqual([(await put(binh, 0, "AAAA", ids[an])).status, (await reply(db, binh, "GET", `/api/progress?user=${ids[an]}`)).status], [409, 409], "sent for one account, arriving with the cookie of another");
  assert.equal(count("saves"), 1);
  await reply(db, an, "DELETE", "/api/account");
  assert.equal(count("saves"), 0);
});

test("an animal belongs to whoever chose it first", async () => {
  const { db } = database();
  const [an, binh, chi] = [await signIn(db, { sub: "an" }), await signIn(db, { sub: "binh" }), await signIn(db, { sub: "chi" })];
  type In = { id: string; team: { code: string; members: Member[]; waiting: { id: string }[] } };
  const send = async (cookie: string, method: string, path: string, body?: object) => (await call(db, method, path, { cookie, body })).json() as Promise<In & { error?: string }>;
  const animals = async () => Object.fromEntries((await send(an, "GET", "/api/session")).team.members.map((m) => [m.nick, m.animal]));
  const { code } = (await send(an, "POST", "/api/team", { name: "T", nick: "An", animal: 3 })).team;
  assert.equal((await send(binh, "POST", "/api/member", { code, nick: "Binh", animal: 3 })).team.members[0].animal, 3, "a wish, until the leader lets them in");
  await send(chi, "POST", "/api/member", { code, nick: "Chi", animal: 99 });
  assert.equal((await send(binh, "POST", "/api/animal", { animal: 5 })).error, "animal_taken", "not in the team yet");
  for (const { id } of (await send(an, "GET", "/api/session")).team.waiting) await send(an, "PATCH", `/api/member?id=${id}`);
  assert.deepEqual(await animals(), { An: 3, Binh: -1, Chi: -1 });
  assert.equal((await send(binh, "POST", "/api/animal", { animal: 3 })).error, "animal_taken");
  await send(binh, "POST", "/api/animal", { animal: 5 });
  await send(an, "POST", "/api/animal", { animal: 0 });
  await send(chi, "POST", "/api/animal", { animal: 3 });
  assert.deepEqual(await animals(), { An: 0, Binh: 5, Chi: 3 });
  for (const animal of [ANIMALS, -1, 1.5, "3", null]) assert.equal((await send(an, "POST", "/api/animal", { animal })).error, "animal");
});

test("every animal has a name in every language", () => {
  for (const { animals } of [vi, en, zh]) assert.equal(new Set(animals!.split(",")).size, ANIMALS);
});

test("names are one clean line", () => {
  assert.equal(cleanName("  Mai \n Anh\u202e ", 24), "Mai Anh");
  for (const bad of ["", " \u200b ", "x".repeat(25), 5, undefined]) assert.equal(cleanName(bad, 24), null);
});

const people = (...points: number[]): Member[] => points.map((p, i) => ({ id: `u${i}`, nick: `N${i}`, me: i === 0, points: p, last: 0, animal: -1 }));

test("on the mountain nobody shares a camp or stands above a better score", () => {
  assert.deepEqual(campsOf([62, 47, 47, 31, 18]), [7, 5, 4, 3, 2]);
  assert.deepEqual(campsOf([3, 0]), [1, -1], "a few words early in the week are not the top");
  assert.deepEqual(campsOf([0, 0]), [-1, -1]);
  assert.deepEqual(campsOf([99, 99, 99, 99, 99, 99, 99, 99]), [7, 6, 5, 4, 3, 2, 1, 0]);
  for (let x = 1, i = 0; i < 2000; i++) {
    const roll = (n: number) => (x = (x * 48271) % 2147483647) % n;
    const points = Array.from({ length: 1 + roll(CAMPS) }, () => roll(2) * roll(200)).sort((a, b) => b - a);
    const camps = campsOf(points).filter((c) => c >= 0);
    assert.equal(camps.length, points.filter(Boolean).length);
    assert.ok(camps.every((c, k) => c < CAMPS && (k === 0 || c < camps[k - 1])), `${points} -> ${camps}`);
  }
});

test("everyone has their own animal, whatever the order of the board", () => {
  const all = people(...Array(ANIMALS).fill(1));
  assert.equal(new Set(animalsOf(all).values()).size, ANIMALS);
  assert.deepEqual([...animalsOf([...all].reverse())], [...animalsOf(all)]);
  const crowd = [...animalsOf(people(...Array(30).fill(1))).values()];
  assert.ok(crowd.every((n) => n >= 0 && n < ANIMALS) && new Set(crowd).size === ANIMALS);
  // Whoever chose keeps theirs; the others make room.
  const wish = animalsOf(all)[Symbol.iterator]().next().value![1];
  const after = animalsOf(all.map((m, i) => (i === 7 ? { ...m, animal: wish } : m)));
  assert.equal(after.get("u7"), wish);
  assert.equal(new Set(after.values()).size, ANIMALS);
});

test("the board says whom to catch up with", () => {
  assert.deepEqual(standing(people(47, 62, 90)), { at: "chase", nick: "N1", n: 16 });
  assert.deepEqual(standing(people(62, 47)), { at: "lead", nick: "N1", n: 15 });
  assert.equal(standing(people(5, 5)).at, "even");
  assert.equal(standing(people(0, 0)).at, "start");
  assert.equal(standing(people(9)).at, "alone");
  const monday = Date.parse("2026-12-21T00:00:00+07:00");
  assert.deepEqual([daysLeft(monday), daysLeft(monday - 1)], [7, 1]);
});
