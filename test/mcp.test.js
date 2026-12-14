import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { MemoryStore } from "../src/index.js";
import { handleMcpMessage } from "../src/mcp.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("MCP handshake: initialize + tools/list + tools/call (in-process)", () => {
  const store = new MemoryStore();
  const init = handleMcpMessage(store, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } });
  assert.equal(init.result.serverInfo.name, "memviva");
  assert.equal(handleMcpMessage(store, { jsonrpc: "2.0", method: "notifications/initialized" }), null);
  const list = handleMcpMessage(store, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(list.result.tools.map((t) => t.name), ["remember", "recall", "forget", "explain"]);
  const remembered = handleMcpMessage(store, {
    jsonrpc: "2.0", id: 3, method: "tools/call",
    params: { name: "remember", arguments: { subject: "Ana", predicate: "lives in", value: "Recife", source: "mcp-test" } },
  });
  const claim = JSON.parse(remembered.result.content[0].text);
  assert.equal(claim.value, "Recife");
  const recalled = handleMcpMessage(store, {
    jsonrpc: "2.0", id: 4, method: "tools/call",
    params: { name: "recall", arguments: { query: "Ana lives" } },
  });
  assert.equal(JSON.parse(recalled.result.content[0].text)[0].claim.id, claim.id);
  const bad = handleMcpMessage(store, { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "explain", arguments: { id: "nope" } } });
  assert.equal(bad.result.isError, true);
});

test("MCP over real stdio process (CLI serve-mcp)", async () => {
  const proc = spawn(process.execPath, [join(root, "bin/memviva.js"), "serve-mcp", "--file", join(root, "test", ".tmp-mcp.jsonl")], { stdio: ["pipe", "pipe", "pipe"] });
  const lines = [];
  proc.stdout.setEncoding("utf8");
  proc.stdout.on("data", (chunk) => lines.push(...chunk.split("\n").filter(Boolean)));
  const send = (msg) => proc.stdin.write(JSON.stringify(msg) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "0" } } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "remember", arguments: { subject: "Demo", predicate: "works", value: "yes", source: "stdio-test" } } });
  await new Promise((resolve) => setTimeout(resolve, 800));
  proc.stdin.end();
  proc.kill();
  const responses = lines.map((l) => JSON.parse(l));
  assert.equal(responses.length, 3);
  assert.equal(responses[0].result.serverInfo.name, "memviva");
  assert.equal(responses[1].result.tools.length, 4);
  assert.equal(JSON.parse(responses[2].result.content[0].text).value, "yes");
});
