import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { GOOGLE_CLIENT_ID } from "../config";
import { accountApi, googleUser, type Db } from "./server";

/** D1 over an in-memory SQLite with the real schema. */
function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON;" + readFileSync("migrations/0001_account.sql", "utf8"));
  const prepare = (sql: string, values: (string | number)[] = []): ReturnType<Db["prepare"]> => ({
    bind: (...v) => prepare(sql, v),
    first: async <T>() => (raw.prepare(sql).get(...values) as T | undefined) ?? null,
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
  assert.equal((await call(db, "GET", "/api/nothing")).status, 404);
  assert.equal(await signedIn(db, "__Host-stella=nonsense"), false);
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => new Response("busy", { status: 500 }));
  assert.equal((await call(db, "POST", "/api/session", { body })).status, 503);
  assert.equal(count("users"), 0);
});
