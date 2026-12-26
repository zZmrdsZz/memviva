// MemViva MCP server over stdio — hand-rolled JSON-RPC, zero dependencies.
// Plug into any MCP client (Claude, Cursor, ...) with:
//   { "command": "node", "args": ["bin/memviva.js", "serve-mcp", "--file", "./memviva.jsonl"] }

import { createInterface } from "node:readline";
import { VERSION } from "./version.js";

export const MCP_TOOLS = [
  {
    name: "remember",
    description: "Store a claim in portable memory. Contradicting an active claim (same subject+predicate, different value) explicitly supersedes it.",
    inputSchema: {
      type: "object",
      properties: {
        subject: { type: "string" },
        predicate: { type: "string" },
        value: { description: "Any JSON value" },
        source: { type: "string", description: "Provenance: who/what asserted this" },
        confidence: { type: "number", minimum: 0, maximum: 1 },
        tags: { type: "array", items: { type: "string" } },
        validFrom: { type: "string" },
        validUntil: { type: "string" },
      },
      required: ["subject", "predicate", "value"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "recall",
    description: "Recall active claims relevant to a query, ranked lexically (BM25-like) and weighted by confidence.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "number" },
        subject: { type: "string" },
        tag: { type: "string" },
      },
      required: ["query"],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "forget",
    description: "Forget a claim by id, writing an auditable tombstone (history is kept, recall stops).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, reason: { type: "string" }, source: { type: "string" } },
      required: ["id"],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "explain",
    description: "Explain a claim: provenance, status, supersession chain and tombstone.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "stats",
    description: "Overview of the memory: claim counts by status (active/superseded/forgotten), tombstone count, claims per subject and per tag, and oldest/newest claim timestamps. Use to see what is remembered before recalling, or to audit memory growth.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

function callTool(store, name, args = {}) {
  switch (name) {
    case "remember": return store.remember(args);
    case "recall": return store.recall(args.query ?? "", { limit: args.limit, subject: args.subject, tag: args.tag });
    case "forget": return store.forget(args.id, { reason: args.reason, source: args.source });
    case "explain": return store.explain(args.id);
    case "stats": return store.stats();
    default: throw new Error(`unknown tool: ${name}`);
  }
}

/** Handle one JSON-RPC message; returns a response object or null (notifications). */
export function handleMcpMessage(store, msg) {
  const { id, method, params } = msg || {};
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  try {
    switch (method) {
      case "initialize":
        return reply({
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "memviva", version: VERSION },
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools: MCP_TOOLS });
      case "tools/call": {
        const result = callTool(store, params?.name, params?.arguments || {});
        return reply({
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          structuredContent: Array.isArray(result) ? { results: result } : result,
          isError: false,
        });
      }
      default:
        return id === undefined ? null : fail(-32601, `method not found: ${method}`);
    }
  } catch (err) {
    if (method === "tools/call") {
      return reply({ content: [{ type: "text", text: String(err.message || err) }], isError: true });
    }
    return fail(-32603, String(err.message || err));
  }
}

/** Serve MCP over stdio (newline-delimited JSON-RPC). */
export function serveMcp(store, input = process.stdin, output = process.stdout) {
  const rl = createInterface({ input });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); }
    catch {
      output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n");
      return;
    }
    const response = handleMcpMessage(store, msg);
    if (response) output.write(JSON.stringify(response) + "\n");
  });
  return rl;
}
