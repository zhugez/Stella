import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { GOOGLE_CLIENT_ID } from "../config";
import type { ReviewLog } from "../store/store";
import { accountApi, googleUser, type Db } from "./server";
import { cleanName, remembered, TEAM_SIZE, weekOf, type AccountState } from "./team";

/** D1 over an in-memory SQLite with the real schema. */
function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;" + ["0001_account", "0002_team"].map((f) => readFileSync(`migrations/${f}.sql`, "utf8")).join(""));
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

test("friends join by code, and remembered words rank them", async (t) => {
  const monday = Date.UTC(2026, 11, 20, 17); // Monday the 21st, 00:00 in Vietnam
  t.mock.timers.enable({ apis: ["Date"], now: monday + 3600_000 });
  const { db, count } = database();
  const [an, binh] = [await signIn(db, { sub: "an" }), await signIn(db, { sub: "binh" })];
  const made = (await team(await call(db, "POST", "/api/team", { cookie: an, body: { name: " Lớp  IELTS ", nick: "An" } })))!;
  assert.equal(made.name, "Lớp IELTS");
  assert.deepEqual(await (await call(db, "GET", `/api/team?code=${made.code}`)).json(), { name: "Lớp IELTS" });
  await team(await call(db, "POST", "/api/member", { cookie: binh, body: { code: made.code, nick: "Bình" } }));

  const now = Date.now();
  const send = (cookie: string, words: unknown) => call(db, "POST", "/api/points", { cookie, body: { words } });
  await send(an, [["library", now]]);
  await send(binh, [["library", now], ["month", now], ["month", now - 1], ["zzzznotaword", now], ["u:secret", now], ["let", monday - 1], ["let", now + 3600_000], ["let"], 7, null]);
  await send(binh, [["month", now]]);
  assert.deepEqual(await board(db, an), ["Bình 2/0", "An* 1/0"], "each real word of this week counts once");
  assert.equal((await send(an, "library")).status, 400);

  t.mock.timers.setTime(monday + 7 * 86400_000);
  assert.deepEqual(await board(db, an), ["An* 0/1", "Bình 0/2"], "a new week starts from zero");
  t.mock.timers.setTime(monday + 14 * 86400_000);
  await send(an, []);
  assert.equal(count("points"), 0, "older weeks are deleted");
});

test("one team at a time, and nothing stays behind", async () => {
  const { db, count } = database();
  const an = await signIn(db, { sub: "an" });
  const { code } = (await team(await call(db, "POST", "/api/team", { cookie: an, body: { name: "A", nick: "An" } })))!;
  const status = async (cookie: string, path: string, body: object) => (await call(db, "POST", path, { cookie, body })).status;
  assert.equal(await status(an, "/api/team", { name: "B", nick: "An" }), 409);
  assert.equal(await status("", "/api/team", { name: "B", nick: "X" }), 401);
  const friends = await Promise.all(Array.from({ length: TEAM_SIZE }, (_, i) => signIn(db, { sub: `f${i}` })));
  assert.equal(await status(friends[0], "/api/member", { code: "0000000000000000", nick: "X" }), 404);
  assert.equal(await status(friends[0], "/api/member", { nick: "X" }), 404);
  assert.equal(await status(friends[0], "/api/member", { code, nick: "  " }), 400);
  for (const [i, f] of friends.entries()) assert.equal(await status(f, "/api/member", { code, nick: `F${i}` }), i < TEAM_SIZE - 1 ? 200 : 409);

  await call(db, "POST", "/api/points", { cookie: an, body: { words: [["library", Date.now()]] } });
  assert.equal(await team(await call(db, "DELETE", "/api/member", { cookie: an })), null);
  assert.deepEqual([count("points"), count("members"), count("teams")], [0, TEAM_SIZE - 1, 1]);
  for (const f of friends) await call(db, "DELETE", "/api/account", { cookie: f });
  assert.deepEqual([count("members"), count("teams"), count("users")], [0, 0, 1]);
});

test("a word earns its point when it is remembered after a night, once a week", () => {
  const now = Date.UTC(2026, 11, 25, 3);
  const h = 3600_000;
  const entry = (id: string, ago: number, g: ReviewLog["g"], st: ReviewLog["st"]): ReviewLog => ({ id, t: now - ago * h, k: "recall", g, ms: 1, st });
  const log = [
    entry("old", 200, 3, 2), // last week
    entry("fresh", 30, 3, 0), entry("fresh", 5, 3, 1), // met yesterday, remembered today
    entry("new", 4, 3, 0), entry("new", 3, 3, 1), // met today
    entry("failed", 20, 1, 2), entry("failed", 19, 3, 3), // drilled straight after a miss
    entry("twice", 40, 3, 2), entry("twice", 10, 3, 2),
    entry("u:note", 6, 3, 2),
  ];
  assert.deepEqual(remembered(log, now), [["fresh", now - 5 * h], ["twice", now - 40 * h]]);
  assert.equal(weekOf(Date.UTC(2026, 11, 20, 17)) - weekOf(Date.UTC(2026, 11, 20, 17) - 1), 1, "Monday 00:00 in Vietnam");
});

test("names are one clean line", () => {
  assert.equal(cleanName("  Mai \n Anh\u202e ", 24), "Mai Anh");
  for (const bad of ["", " \u200b ", "x".repeat(25), 5, undefined]) assert.equal(cleanName(bad, 24), null);
});
