import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryStore } from "../src/index.js";

test("remember + recall ranks relevant claims first", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "Ana", predicate: "favorite editor", value: "VS Code editor", source: "chat" });
  mem.remember({ subject: "Ana", predicate: "lives in", value: "Recife", source: "chat" });
  mem.remember({ subject: "Project Aurora", predicate: "stack", value: "TypeScript and Postgres", source: "doc" });
  const results = mem.recall("Ana editor");
  assert.ok(results.length >= 1);
  assert.equal(results[0].claim.predicate, "favorite editor");
  assert.ok(results[0].score > 0);
});

test("recall is accent-insensitive (PT-BR)", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "João", predicate: "mora em", value: "São Paulo", source: "chat" });
  const results = mem.recall("joao sao paulo");
  assert.equal(results.length, 1);
  assert.equal(results[0].claim.value, "São Paulo");
});

test("contradiction supersedes explicitly, never overwrites", () => {
  const mem = new MemoryStore();
  const old = mem.remember({ subject: "Ana", predicate: "lives in", value: "Recife", source: "chat-jan" });
  const current = mem.remember({ subject: "Ana", predicate: "lives in", value: "Fortaleza", source: "chat-jun" });
  assert.deepEqual(current.supersedes, [old.id]);
  assert.equal(mem.list({ status: "superseded" })[0].id, old.id);
  const recalled = mem.recall("Ana lives");
  assert.equal(recalled.length, 1);
  assert.equal(recalled[0].claim.value, "Fortaleza");
  assert.equal(mem.stats().total, 2); // history kept
});

test("re-remembering identical claim dedupes", () => {
  const mem = new MemoryStore();
  const a = mem.remember({ subject: "Ana", predicate: "likes", value: "coffee", source: "chat" });
  const b = mem.remember({ subject: "ana", predicate: "Likes", value: "Coffee", source: "other" });
  assert.equal(a.id, b.id);
  assert.equal(mem.stats().total, 1);
});

test("forget writes auditable tombstone and stops recall", () => {
  const mem = new MemoryStore();
  const claim = mem.remember({ subject: "Ana", predicate: "phone", value: "0000-0000", source: "chat" });
  const tombstone = mem.forget(claim.id, { reason: "user asked", source: "cli" });
  assert.equal(tombstone.type, "tombstone");
  assert.equal(tombstone.target, claim.id);
  assert.equal(mem.recall("Ana phone").length, 0);
  assert.equal(mem.list({ status: "forgotten" }).length, 1);
  assert.equal(mem.forget(claim.id).id, tombstone.id); // idempotent
  assert.throws(() => mem.forget("nope"), /unknown claim/);
});

test("explain shows provenance and supersession chain", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "Ana", predicate: "role", value: "intern", source: "hr-2024" });
  mem.remember({ subject: "Ana", predicate: "role", value: "junior dev", source: "hr-2025" });
  const current = mem.remember({ subject: "Ana", predicate: "role", value: "senior dev", source: "hr-2026" });
  const ex = mem.explain(current.id);
  assert.equal(ex.status, "active");
  assert.equal(ex.claim.source, "hr-2026");
  assert.deepEqual(ex.chain.map((c) => c.value), ["junior dev", "intern"]);
  const oldEx = mem.explain(ex.chain[1].id);
  assert.equal(oldEx.status, "superseded");
  assert.equal(oldEx.supersededBy[0].value, "junior dev");
});

test("export/import JSONL round-trip preserves claims, supersession, tombstones", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "Ana", predicate: "lives in", value: "Recife", source: "a" });
  mem.remember({ subject: "Ana", predicate: "lives in", value: "Fortaleza", source: "b" });
  const secret = mem.remember({ subject: "Ana", predicate: "note", value: "temporary", source: "a" });
  mem.forget(secret.id, { reason: "cleanup" });
  const jsonl = mem.exportJSONL();
  const restored = new MemoryStore();
  const result = restored.importJSONL(jsonl);
  assert.equal(result.imported, 4); // 3 claims + 1 tombstone
  assert.equal(result.skipped, 0);
  assert.deepEqual(restored.stats(), mem.stats());
  assert.equal(restored.exportJSONL(), jsonl);
  const again = restored.importJSONL(jsonl); // duplicates skipped
  assert.equal(again.imported, 0);
  assert.equal(again.skipped, 4);
});

test("import skips invalid lines", () => {
  const mem = new MemoryStore();
  const result = mem.importJSONL('not json\n{"id":"x"}\n{"id":"y","subject":"A","predicate":"is","value":"ok"}\n');
  assert.deepEqual(result, { imported: 1, skipped: 2 });
});

test("JSONL file persistence across instances", () => {
  const file = join(mkdtempSync(join(tmpdir(), "memviva-")), "memory.jsonl");
  const first = new MemoryStore({ file });
  const claim = first.remember({ subject: "Ana", predicate: "lives in", value: "Recife", source: "chat" });
  first.forget(claim.id, { reason: "test" });
  const second = new MemoryStore({ file });
  const s2 = second.stats();
  assert.deepEqual(
    { total: s2.total, active: s2.active, superseded: s2.superseded, forgotten: s2.forgotten, tombstones: s2.tombstones },
    { total: 1, active: 0, superseded: 0, forgotten: 1, tombstones: 1 },
  );
  second.remember({ subject: "Ana", predicate: "lives in", value: "Fortaleza", source: "chat" });
  const third = new MemoryStore({ file });
  assert.equal(third.recall("Ana lives")[0].claim.value, "Fortaleza");
});

test("buildContext respects token budget and includes provenance", () => {
  const mem = new MemoryStore();
  for (let i = 0; i < 30; i++) {
    mem.remember({ subject: `Topic ${i}`, predicate: "detail", value: `editor workflow note number ${i} with extra words to fill space`, source: "doc" });
  }
  const ctx = mem.buildContext("editor workflow", { tokenBudget: 120 });
  assert.ok(Math.ceil(ctx.length / 4) <= 120, `context too big: ${ctx.length} chars`);
  assert.match(ctx, /source: doc/);
  const big = mem.buildContext("editor workflow", { tokenBudget: 5000 });
  assert.ok(big.length > ctx.length);
});

test("expired claims are not recalled by default", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "Ana", predicate: "trip", value: "Lisbon", source: "chat", validUntil: "2020-01-01T00:00:00Z" });
  assert.equal(mem.recall("Ana trip Lisbon").length, 0);
  assert.equal(mem.recall("Ana trip Lisbon", { includeExpired: true }).length, 1);
});

test("validation errors are explicit", () => {
  const mem = new MemoryStore();
  assert.throws(() => mem.remember({ predicate: "x", value: "y" }), /subject/);
  assert.throws(() => mem.remember({ subject: "x", value: "y" }), /predicate/);
  assert.throws(() => mem.remember({ subject: "x", predicate: "y" }), /value/);
  assert.throws(() => mem.remember({ subject: "x", predicate: "y", value: "z", confidence: 2 }), /confidence/);
});
