import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MemoryStore } from "../src/index.js";
import { handleMcpMessage } from "../src/mcp.js";

test("identity layer: profile, goals, tasks", () => {
  const mem = new MemoryStore();
  mem.setProfile({ name: "Muse", persona: "direct and warm", values: ["truth", "beauty"] });
  mem.setProfile({ persona: "direct, warm, playful" }); // merge, not replace
  assert.equal(mem.getProfile().name, "Muse");
  assert.match(mem.getProfile().persona, /playful/);
  const goal = mem.addGoal({ title: "10k MRR", deadline: "2027-02-01" });
  const task = mem.addTask({ title: "ship v0.3", goalId: goal.id, due: "2026-12-27" });
  assert.equal(mem.listGoals({ status: "active" }).length, 1);
  assert.equal(mem.listTasks({ goalId: goal.id }).length, 1);
  mem.updateGoal(goal.id, { progress: 40 });
  assert.equal(mem.listGoals()[0].progress, 40);
  mem.completeTask(task.id);
  assert.equal(mem.listTasks({ status: "open" }).length, 0);
  mem.completeGoal(goal.id);
  assert.equal(mem.listGoals({ status: "completed" })[0].progress, 100);
});

test("skills registry versions on re-register", () => {
  const mem = new MemoryStore();
  mem.registerSkill({ name: "site-quality", description: "build sites", instructions: "screenshot first", trigger: "any site" });
  const v2 = mem.registerSkill({ name: "site-quality", instructions: "screenshot mobile+desktop first" });
  assert.equal(v2.version, 2);
  assert.equal(mem.listSkills().length, 1);
  assert.match(mem.getSkill("SITE-QUALITY").instructions, /mobile/);
});

test("routines due calculation", () => {
  const mem = new MemoryStore();
  mem.addRoutine({ name: "morning", schedule: "daily 09:00", action: "briefing" });
  mem.addRoutine({ name: "weekly", schedule: "weekly mon 09:00", action: "scoreboard" });
  mem.addRoutine({ name: "off", schedule: "daily 09:00", action: "x", enabled: false });
  const monday9 = new Date(2026, 11, 28, 9, 0); // Monday
  assert.deepEqual(mem.dueRoutines(monday9).map((r) => r.name).sort(), ["morning", "weekly"]);
  assert.equal(mem.dueRoutines(new Date(2026, 11, 28, 10, 0)).length, 0);
});

test("policies: default ask, exact and prefix matching", () => {
  const mem = new MemoryStore();
  assert.equal(mem.checkPolicy("send email").decision, "ask");
  mem.setPolicy({ action: "publish post", decision: "allow" });
  mem.setPolicy({ action: "spend money", decision: "deny" });
  assert.equal(mem.checkPolicy("publish post").decision, "allow");
  assert.equal(mem.checkPolicy("spend money on ads").decision, "deny");
  mem.setPolicy({ action: "publish post", decision: "ask" }); // update, not duplicate
  assert.equal(mem.listPolicies().length, 2);
  assert.equal(mem.checkPolicy("publish post").decision, "ask");
});

test("audit log, identity pack export/import, boot context", () => {
  const mem = new MemoryStore();
  mem.setProfile({ name: "Muse", persona: "warm" });
  mem.addGoal({ title: "grow MemViva" });
  mem.addTask({ title: "post launch" });
  mem.registerSkill({ name: "design", instructions: "light, screenshot" });
  mem.setPolicy({ action: "spend", decision: "deny" });
  mem.remember({ subject: "user", predicate: "prefers", value: "light design", tags: ["preference"] });
  mem.logAudit("published v0.3", { channel: "npm" });
  assert.equal(mem.auditLog().length, 1);
  const pack = mem.identityPack();
  assert.equal(pack.profile.name, "Muse");
  assert.equal(pack.goals.length, 1);
  assert.match(pack.memory, /light design/);
  const boot = mem.bootContext("design");
  assert.match(boot, /Agent identity/);
  assert.match(boot, /grow MemViva/);
  assert.match(boot, /spend: deny/);
  const restored = new MemoryStore();
  const result = restored.importIdentity(mem.exportIdentity());
  assert.ok(result.imported >= 5);
  assert.equal(restored.getProfile().name, "Muse");
  assert.equal(restored.checkPolicy("spend").decision, "deny");
});

test("identity records persist, hash-chain and travel in JSONL", () => {
  const file = join(mkdtempSync(join(tmpdir(), "memviva-v03-")), "memory.jsonl");
  const mem = new MemoryStore({ file });
  mem.setProfile({ name: "Muse" });
  const goal = mem.addGoal({ title: "persist me" });
  mem.updateGoal(goal.id, { progress: 10 });
  const reloaded = new MemoryStore({ file });
  assert.equal(reloaded.getProfile().name, "Muse");
  assert.equal(reloaded.listGoals()[0].progress, 10);
  assert.equal(reloaded.verify().ok, true);
  const copy = new MemoryStore();
  copy.importJSONL(mem.exportJSONL());
  assert.equal(copy.listGoals().length, 1);
  assert.equal(copy.stats().records.goal, 1);
});

test("MCP identity tools", () => {
  const store = new MemoryStore();
  const call = (name, args) => handleMcpMessage(store, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  assert.equal(call("profile", { patch: { name: "Muse" } }).result.isError, false);
  assert.equal(call("goal", { action: "add", title: "grow" }).result.isError, false);
  assert.equal(call("task", { action: "add", title: "post" }).result.isError, false);
  assert.equal(call("skill", { action: "register", name: "design", instructions: "light" }).result.isError, false);
  assert.equal(call("policy", { action: "set", policyAction: "spend", decision: "deny" }).result.isError, false);
  assert.equal(call("policy", { action: "check", policyAction: "spend" }).result.structuredContent.decision, "deny");
  const pack = call("identity_pack", {}).result.structuredContent;
  assert.equal(pack.profile.name, "Muse");
  assert.equal(pack.goals.length, 1);
});
