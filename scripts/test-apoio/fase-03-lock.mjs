import assert from "node:assert/strict";
import pg from "pg";

import { CHROMIUM_LOCK_KEY, adquirirLockChromium } from "./dist/lib/chromium-lock.js";

assert.equal(CHROMIUM_LOCK_KEY, 0x56454b54, "CHROMIUM_LOCK_KEY inesperada");
assert.equal(CHROMIUM_LOCK_KEY, 1447381844, "CHROMIUM_LOCK_KEY inesperada");

const lock = await adquirirLockChromium(process.env.DATABASE_URL, 5_000);
const segunda = new pg.Client({ connectionString: process.env.DATABASE_URL });
await segunda.connect();
try {
  const r = await segunda.query("select pg_try_advisory_lock($1::bigint) as ok", [CHROMIUM_LOCK_KEY]);
  assert.equal(r.rows[0]?.ok, false, "segunda sessao nao deveria adquirir o lock enquanto a primeira segura");
  await lock.release();
  const r2 = await segunda.query("select pg_try_advisory_lock($1::bigint) as ok", [CHROMIUM_LOCK_KEY]);
  assert.equal(r2.rows[0]?.ok, true, "lock deveria ser liberado apos release");
  await segunda.query("select pg_advisory_unlock($1::bigint)", [CHROMIUM_LOCK_KEY]);
  console.log("OK");
} finally {
  await lock.release().catch(() => undefined);
  await segunda.end().catch(() => undefined);
}
