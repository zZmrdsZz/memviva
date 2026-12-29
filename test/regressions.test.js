import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryStore } from "../src/index.js";

test("merge/import into non-empty store keeps hash chain valid", () => {
  const a = new MemoryStore();
  a.remember({ subject: "A", predicate: "is", value: "one" });
  const b = new MemoryStore();
  b.remember({ subject: "B", predicate: "is", value: "two" });
  b.remember({ subject: "C", predicate: "is", value: "three" });
  a.merge(b);
  assert.equal(a.verify().ok, true);
  assert.equal(a.stats().total, 3);
});

test("two processes on one file: reload prevents duplicate active facts", () => {
  const file = join(mkdtempSync(join(tmpdir(), "memviva-reg-")), "m.jsonl");
  const a = new MemoryStore({ file });
  const b = new MemoryStore({ file });
  a.remember({ subject: "Ana", predicate: "lives in", value: "Recife" });
  b.remember({ subject: "Ana", predicate: "lives in", value: "Fortaleza" });
  const c = new MemoryStore({ file });
  assert.equal(c.list({ status: "active" }).length, 1);
  assert.equal(c.list({ status: "active" })[0].value, "Fortaleza");
  assert.equal(c.verify().ok, true);
});

test("identity import is idempotent", () => {
  const a = new MemoryStore();
  a.setProfile({ name: "Muse" });
  a.addGoal({ title: "grow" });
  a.addTask({ title: "post" });
  const b = new MemoryStore();
  b.importIdentity(a.exportIdentity());
  b.importIdentity(a.exportIdentity());
  assert.equal(b.listGoals().length, 1);
  assert.equal(b.listTasks().length, 1);
});

test("update with new subject still supersedes the old claim", () => {
  const mem = new MemoryStore();
  const a = mem.remember({ subject: "Ana", predicate: "lives in", value: "Recife" });
  mem.update(a.id, { subject: "Bia", value: "Fortaleza" });
  assert.equal(mem.list({ status: "active" }).length, 1);
  assert.equal(mem.list({ status: "superseded" }).length, 1);
});

test("namespace matching is case-insensitive", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "app", predicate: "theme", value: "dark", namespace: "ProjA" });
  assert.equal(mem.recall("app theme", { namespace: "proja" }).length, 1);
});

test("markdown headings are not imported as facts", () => {
  const mem = new MemoryStore();
  mem.importMarkdown("# Title\n\n## Section\n\n- Ana mora em: Osasco\n");
  assert.equal(mem.stats().total, 1);
});

test("identity validation: progress clamp, routine schedule, audit details", () => {
  const mem = new MemoryStore();
  assert.equal(mem.addGoal({ title: "x", progress: 500 }).progress, 100);
  assert.throws(() => mem.addRoutine({ name: "x", schedule: "banana" }), /schedule/);
  const circular = {}; circular.self = circular;
  assert.throws(() => mem.logAudit("x", circular), /JSON/);
  assert.throws(() => mem.recall("x", { sort: "bogus" }), /sort/);
});

test("extract rejects non-JSON LLM output with a clear error", async () => {
  const mem = new MemoryStore();
  await assert.rejects(
    () => mem.extract("x", {
      endpoint: "https://llm.example/v1",
      fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "sorry, no" } }] }) }),
    }),
    /did not return a JSON array/,
  );
});

test("torn final line does not eat the next claim", async () => {
  const { writeFileSync, readFileSync } = await import("node:fs");
  const file = join(mkdtempSync(join(tmpdir(), "memviva-reg-")), "m.jsonl");
  const a = new MemoryStore({ file });
  a.remember({ subject: "Ana", predicate: "lives in", value: "Recife" });
  writeFileSync(file, readFileSync(file, "utf8") + '{"partial"');
  const b = new MemoryStore({ file });
  b.remember({ subject: "Bia", predicate: "lives in", value: "Fortaleza" });
  const c = new MemoryStore({ file });
  assert.equal(c.stats().total, 2);
});

test("compact keeps other writers' events and stays valid", () => {
  const file = join(mkdtempSync(join(tmpdir(), "memviva-reg-")), "m.jsonl");
  const a = new MemoryStore({ file });
  const b = new MemoryStore({ file });
  a.remember({ subject: "Ana", predicate: "is", value: "one" });
  b.remember({ subject: "Bia", predicate: "is", value: "two" });
  a.compact();
  const c = new MemoryStore({ file });
  assert.equal(c.stats().total, 2);
  assert.equal(c.verify().ok, true);
});

test("merge cannot roll records back or rewrite audit", () => {
  const a = new MemoryStore();
  const g = a.addGoal({ title: "grow" });
  a.completeGoal(g.id);
  const audit = a.logAudit("published", { v: 1 });
  const b = new MemoryStore();
  b.importJSONL(a.exportJSONL());
  // Older replica state arrives after: goal at 10%, tampered audit copy.
  const stale = new MemoryStore();
  stale.addGoal({ title: "grow", progress: 10 });
  const staleGoal = { ...JSON.parse(stale.exportJSONL().split("\n")[0]), id: g.id, updatedAt: "2020-01-01T00:00:00.000Z" };
  b.importJSONL(JSON.stringify(staleGoal));
  assert.equal(b.listGoals()[0].progress, 100);
  const forged = { type: "record", kind: "audit", id: audit.id, data: { action: "never happened" }, createdAt: audit.createdAt, updatedAt: new Date().toISOString() };
  b.importJSONL(JSON.stringify(forged));
  assert.equal(b.auditLog()[0].action, "published");
});

test("policy: empty action rejected, prefix needs word boundary", () => {
  const mem = new MemoryStore();
  assert.throws(() => mem.setPolicy({ action: " ", decision: "allow" }), /action/);
  mem.setPolicy({ action: "publish", decision: "allow" });
  assert.equal(mem.checkPolicy("publish post").decision, "allow");
  assert.equal(mem.checkPolicy("publish-delete-all").decision, "ask");
});

test("malformed imports are rejected, not stored to crash later", () => {
  const mem = new MemoryStore();
  const bad = [
    { id: "x1", subject: "A", predicate: "is", value: "v", links: [null] },
    { id: "x2", type: "record", kind: "routine", data: { name: "r", schedule: 123, enabled: true } },
    { id: "x3", type: "record", kind: "goal", data: { id: "evil", title: "g" } },
  ];
  const r = mem.importJSONL(bad.map((e) => JSON.stringify(e)).join("\n"));
  assert.equal(r.imported, 0);
  assert.equal(mem.doctor().ok, true);
  assert.deepEqual(mem.dueRoutines(), []);
});

test("importEncrypted validates passphrase and box shape", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "A", predicate: "is", value: "v" });
  const box = mem.exportEncrypted("correct horse");
  assert.throws(() => new MemoryStore().importEncrypted(box, undefined), /passphrase/);
  assert.throws(() => new MemoryStore().importEncrypted("null", "correct horse"), /not a MemViva/);
  assert.throws(() => new MemoryStore().importEncrypted('{"format":"memviva-encrypted"}', "correct horse"), /not a MemViva/);
});

test("recall hygiene: stopword-only, bad dates, reaffirmed tags", () => {
  const mem = new MemoryStore();
  const c = mem.remember({ subject: "Ana", predicate: "likes", value: "coffee", source: "s1" });
  mem.remember({ subject: "Ana", predicate: "likes", value: "coffee", source: "s2", tags: ["habit"] });
  assert.equal(mem.recall("the").length, 0);
  assert.throws(() => mem.recall("Ana", { since: "garbage" }), /since/);
  assert.equal(mem.recall("Ana coffee", { tag: "habit" }).length, 1);
  assert.equal(c.id, mem.list()[0].id);
});

test("bulk ops validate before writing; episode never dedupes", () => {
  const mem = new MemoryStore();
  assert.throws(() => mem.rememberMany([
    { subject: "A", predicate: "is", value: "ok" },
    { subject: "", predicate: "is", value: "bad" },
  ]));
  assert.equal(mem.stats().total, 0);
  mem.episode("same summary");
  mem.episode("same summary");
  assert.equal(mem.list({ tag: "episode" }).length, 2);
});

test("forget returns a copy; mutating it cannot corrupt the store", () => {
  const mem = new MemoryStore();
  const c = mem.remember({ subject: "A", predicate: "is", value: "v" });
  const tomb = mem.forget(c.id, { reason: "test" });
  tomb.reason = "tampered";
  assert.equal(mem.verify().ok, true);
  assert.equal(mem.explain(c.id).tombstone.reason, "test");
});

test("csv export neutralizes spreadsheet formulas", () => {
  const mem = new MemoryStore();
  mem.remember({ subject: "A", predicate: "formula", value: "=2+5" });
  assert.ok(mem.exportCSV().includes("'=2+5"));
});

test("bootContext respects token budget", () => {
  const mem = new MemoryStore();
  mem.setProfile({ name: "A".repeat(5000) });
  assert.ok(mem.bootContext("x", { tokenBudget: 50 }).length < 400);
});

test("scheduled successor keeps today's answer and takes over on its validFrom", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  const north = mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "north", source: "handoff",
    validFrom: iso(-365 * day), validUntil: iso(2 * day),
  });
  const south = mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "south", source: "handoff",
    validFrom: iso(3 * day), validUntil: iso(365 * day),
  });

  assert.deepEqual(south.supersedes, [north.id]);
  assert.equal(mem.explain(north.id).status, "active");
  assert.equal(mem.explain(north.id).supersededBy[0].value, "south");
  assert.equal(mem.recall("Bluebird dispatch hub")[0].claim.value, "north");
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(day) }).map((r) => r.claim.value),
    ["north"],
  );
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(4 * day) }).map((r) => r.claim.value),
    ["south"],
  );
  assert.deepEqual(mem.conflicts(), []);
});

test("scheduled successor replaces an open-ended predecessor only when it starts", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "north", source: "handoff",
    validFrom: iso(-day), validUntil: null,
  });
  mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "south", source: "handoff",
    validFrom: iso(3 * day), validUntil: null,
  });

  assert.deepEqual(mem.recall("Bluebird dispatch hub").map((r) => r.claim.value), ["north"]);
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(4 * day) }).map((r) => r.claim.value),
    ["south"],
  );
  assert.deepEqual(mem.conflicts(), []);
});

test("imported future supersession does not kill the current fact early", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.importJSONL([
    JSON.stringify({
      id: "north", subject: "Bluebird", predicate: "dispatch hub", value: "north",
      source: "handoff", confidence: 1, createdAt: iso(-day),
      validFrom: iso(-day), validUntil: null, supersedes: [], tags: [],
    }),
    JSON.stringify({
      id: "south", subject: "Bluebird", predicate: "dispatch hub", value: "south",
      source: "handoff", confidence: 1, createdAt: iso(-day),
      validFrom: iso(3 * day), validUntil: null, supersedes: ["north"], tags: [],
    }),
  ].join("\n"));

  assert.equal(mem.explain("north").status, "active");
  assert.deepEqual(mem.recall("Bluebird dispatch hub").map((r) => r.claim.value), ["north"]);
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(4 * day) }).map((r) => r.claim.value),
    ["south"],
  );
  assert.deepEqual(mem.conflicts(), []);
});

test("replacing a scheduled successor keeps the current fact until the date", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "north", validFrom: iso(-day) });
  mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "south", validFrom: iso(3 * day) });
  mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "east", validFrom: iso(3 * day) });

  assert.deepEqual(mem.recall("Bluebird dispatch hub").map((r) => r.claim.value), ["north"]);
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(4 * day) }).map((r) => r.claim.value),
    ["east"],
  );
  assert.deepEqual(mem.conflicts(), []);
});

test("correction today does not cancel a scheduled successor", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "north", validFrom: iso(-day) });
  mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "south", validFrom: iso(3 * day) });
  const east = mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "east" });

  assert.deepEqual(mem.recall("Bluebird dispatch hub").map((r) => r.claim.value), ["east"]);
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(4 * day) }).map((r) => r.claim.value),
    ["south"],
  );
  assert.equal(mem.explain(east.id).supersededBy[0].value, "south");
  assert.deepEqual(mem.conflicts(), []);
});

test("forgetting a scheduled successor before it starts cancels the schedule", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.remember({ subject: "Bluebird", predicate: "dispatch hub", value: "north", validFrom: iso(-day) });
  const south = mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "south", validFrom: iso(3 * day),
  });
  mem.forget(south.id, { reason: "plan cancelled" });

  assert.deepEqual(mem.recall("Bluebird dispatch hub").map((r) => r.claim.value), ["north"]);
  assert.deepEqual(
    mem.recall("Bluebird dispatch hub", { asOf: iso(4 * day) }).map((r) => r.claim.value),
    ["north"],
  );
});

test("sequential imported windows are a handoff, not a conflict", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.importJSONL([
    JSON.stringify({
      id: "north", subject: "Bluebird", predicate: "dispatch hub", value: "north",
      createdAt: iso(-day), validFrom: iso(-day), validUntil: iso(2 * day), supersedes: [],
    }),
    JSON.stringify({
      id: "south", subject: "Bluebird", predicate: "dispatch hub", value: "south",
      createdAt: iso(-day), validFrom: iso(3 * day), validUntil: null, supersedes: [],
    }),
  ].join("\n"));

  assert.deepEqual(mem.conflicts(), []);
  assert.deepEqual(mem.recall("Bluebird dispatch hub").map((r) => r.claim.value), ["north"]);
});

test("buildContext does not present a scheduled successor as current", () => {
  const day = 86_400_000;
  const now = Date.now();
  const iso = (offset) => new Date(now + offset).toISOString();
  const mem = new MemoryStore();
  mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "north",
    validFrom: iso(-day), tags: ["profile"],
  });
  mem.remember({
    subject: "Bluebird", predicate: "dispatch hub", value: "south",
    validFrom: iso(3 * day), tags: ["profile"],
  });

  const context = mem.buildContext("Bluebird dispatch hub", { tokenBudget: 500, recent: 5 });
  assert.match(context, /north/);
  assert.doesNotMatch(context, /south/);
});
