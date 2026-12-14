import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
