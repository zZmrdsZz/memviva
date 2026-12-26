import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "bin/memviva.js");
const run = (args, file) => execFileSync(process.execPath, [cli, ...args, "--file", file], { encoding: "utf8" });

test("CLI remember/recall/explain/export/import round-trip", () => {
  const dir = mkdtempSync(join(tmpdir(), "memviva-cli-"));
  const file = join(dir, "memory.jsonl");
  const remembered = JSON.parse(run(["remember", "--subject", "Ana", "--predicate", "lives in", "--value", "Recife", "--source", "cli-test", "--json"], file));
  assert.equal(remembered.value, "Recife");
  const recalled = JSON.parse(run(["recall", "Ana", "lives", "--json"], file));
  assert.equal(recalled[0].claim.id, remembered.id);
  const explained = JSON.parse(run(["explain", remembered.id, "--json"], file));
  assert.equal(explained.claim.source, "cli-test");
  const exported = run(["export"], file);
  assert.match(exported, /Recife/);
  const file2 = join(dir, "restored.jsonl");
  const importFile = join(dir, "export.jsonl");
  execFileSync(process.execPath, ["-e", `require("fs").writeFileSync(${JSON.stringify(importFile)}, ${JSON.stringify(exported)})`]);
  assert.match(run(["import", importFile], file2), /imported=1/);
  assert.match(run(["list"], file2), /Recife/);
  assert.match(run(["forget", remembered.id, "--reason", "test"], file), /forgotten/);
  assert.match(run(["list", "--status", "forgotten"], file), /Recife/);
});

test("CLI --help and demo run", () => {
  const help = execFileSync(process.execPath, [cli, "--help"], { encoding: "utf8" });
  assert.match(help, /serve-mcp/);
  const demo = execFileSync(process.execPath, [cli, "demo"], { encoding: "utf8" });
  assert.match(demo, /Fortaleza/);
  assert.match(demo, /supersession/);
});

test("CLI stats, --version, export count message", () => {
  const dir = mkdtempSync(join(tmpdir(), "memviva-cli-"));
  const file = join(dir, "memory.jsonl");
  const remembered = JSON.parse(run(["remember", "--subject", "Ana", "--predicate", "lives in", "--value", "Recife", "--tags", "profile", "--json"], file));
  run(["forget", remembered.id, "--reason", "test"], file);
  const s = JSON.parse(run(["stats", "--json"], file));
  assert.equal(s.total, 1);
  assert.equal(s.tombstones, 1);
  assert.equal(s.subjects.Ana, 1);
  assert.match(run(["stats"], file), /tombstones=1/);
  const version = execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" }).trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.match(execFileSync(process.execPath, [cli, "--help"], { encoding: "utf8" }), new RegExp("MemViva v" + version.replace(/\./g, "\\.")));
  const out = join(dir, "export.jsonl");
  const exp = spawnSync(process.execPath, [cli, "export", out, "--file", file], { encoding: "utf8" });
  assert.equal(exp.stdout, ""); // message goes to stderr, stdout stays clean
  assert.match(exp.stderr, /exported 2 events \(1 claims \+ 1 tombstones\)/);
  const expJson = spawnSync(process.execPath, [cli, "export", out, "--json", "--file", file], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(expJson.stderr), { exported: 2, claims: 1, tombstones: 1, path: out });
});
