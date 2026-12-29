// MemViva MCP server over stdio — hand-rolled JSON-RPC, zero dependencies.
// Plug into any MCP client (Claude, Cursor, ...) with:
//   { "command": "node", "args": ["bin/memviva.js", "serve-mcp", "--file", "./memviva.jsonl"] }

import { createInterface } from "node:readline";
import { VERSION } from "./version.js";

export const MCP_TOOLS = [
  {
    name: "remember",
    description: "Store a claim in portable memory. Contradicting an active claim (same subject+predicate, different value) explicitly supersedes it; a future validFrom schedules a successor and keeps the current claim active until then.",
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
        namespace: { type: "string", description: "Scope: user/project/session/agent" },
        links: { type: "array", items: { type: "object", properties: { rel: { type: "string" }, target: { type: "string" } }, required: ["rel", "target"] } },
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
        limit: { type: "number" }, offset: { type: "number" },
        subject: { type: "string" }, predicate: { type: "string" },
        tag: { type: "string" }, namespace: { type: "string" },
        minConfidence: { type: "number" }, asOf: { type: "string", description: "Bi-temporal: what was believed at this ISO date" },
        sort: { type: "string", enum: ["relevance", "recency", "confidence"] },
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
  {
    name: "remember_many",
    description: "Store several claims at once (batch remember with the same supersession rules).",
    inputSchema: { type: "object", properties: { claims: { type: "array", items: { type: "object" } } }, required: ["claims"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "update",
    description: "Update a claim by id: stores a patched claim that explicitly supersedes the old one.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, patch: { type: "object" } }, required: ["id", "patch"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "list",
    description: "List claims filtered by status/namespace/subject/tag, newest or oldest first.",
    inputSchema: { type: "object", properties: {
      status: { type: "string", enum: ["active", "superseded", "forgotten"] },
      namespace: { type: "string" }, subject: { type: "string" }, tag: { type: "string" },
      limit: { type: "number" }, offset: { type: "number" }, order: { type: "string", enum: ["asc", "desc"] },
    } },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "timeline",
    description: "Chronological event timeline (claims, tombstones, reaffirmations).",
    inputSchema: { type: "object", properties: { limit: { type: "number" }, since: { type: "string" }, until: { type: "string" }, namespace: { type: "string" } } },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "related",
    description: "Graph neighbourhood of a claim: links, supersession chain and same-subject claims.",
    inputSchema: { type: "object", properties: { id: { type: "string" }, depth: { type: "number" } }, required: ["id"] },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "context",
    description: "Build a token-budgeted, prompt-ready memory context block (boot pack + relevant + recent).",
    inputSchema: { type: "object", properties: {
      query: { type: "string" }, tokenBudget: { type: "number" },
      namespace: { type: "string" }, recent: { type: "number" },
      format: { type: "string", enum: ["markdown", "plain", "json"] },
    }, required: ["query"] },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "verify",
    description: "Verify memory integrity: hash chain, orphan tombstones, broken chains, active conflicts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "profile",
    description: "Get or merge-update the agent/user profile (name, persona, values, preferences).",
    inputSchema: { type: "object", properties: { patch: { type: "object" } } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "goal",
    description: "Goals: action add|list|update|complete. Active goals are part of the identity pack.",
    inputSchema: { type: "object", properties: {
      action: { type: "string", enum: ["add", "list", "update", "complete"] },
      id: { type: "string" }, title: { type: "string" }, description: { type: "string" },
      deadline: { type: "string" }, status: { type: "string" }, progress: { type: "number" }, namespace: { type: "string" },
    }, required: ["action"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "task",
    description: "Tasks: action add|list|update|complete, optionally linked to a goal.",
    inputSchema: { type: "object", properties: {
      action: { type: "string", enum: ["add", "list", "update", "complete"] },
      id: { type: "string" }, title: { type: "string" }, goalId: { type: "string" },
      due: { type: "string" }, status: { type: "string" }, priority: { type: "string" }, namespace: { type: "string" },
    }, required: ["action"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "skill",
    description: "Skill registry: action register|list|get. Reusable instructions carried between models.",
    inputSchema: { type: "object", properties: {
      action: { type: "string", enum: ["register", "list", "get"] },
      name: { type: "string" }, description: { type: "string" },
      instructions: { type: "string" }, trigger: { type: "string" },
    }, required: ["action"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "policy",
    description: "Policies: action set|list|check. What the agent may do without asking (allow|deny|ask, default ask).",
    inputSchema: { type: "object", properties: {
      action: { type: "string", enum: ["set", "list", "check"] },
      policyAction: { type: "string" }, decision: { type: "string", enum: ["allow", "deny", "ask"] }, note: { type: "string" },
    }, required: ["action"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "identity_pack",
    description: "The full identity pack: profile, active goals, open tasks, skills, routines, policies and memory context. Carry the agent to any model.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, tokenBudget: { type: "number" }, namespace: { type: "string" } } },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

function validateArgs(name, args) {
  const tool = MCP_TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`unknown tool: ${name}`);
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error(`${name}: arguments must be an object`);
  for (const field of tool.inputSchema.required || []) {
    if (args[field] === undefined) throw new Error(`${name}: missing required argument "${field}"`);
  }
  const allowed = new Set(Object.keys(tool.inputSchema.properties || {}));
  for (const field of Object.keys(args)) {
    if (!allowed.has(field)) throw new Error(`${name}: unknown argument "${field}"`);
  }
  for (const [field, spec] of Object.entries(tool.inputSchema.properties || {})) {
    const v = args[field];
    if (v === undefined) continue;
    if (spec.type === "string" && typeof v !== "string") throw new Error(`${name}: "${field}" must be a string`);
    if (spec.type === "number" && typeof v !== "number") throw new Error(`${name}: "${field}" must be a number`);
    if (spec.type === "array" && !Array.isArray(v)) throw new Error(`${name}: "${field}" must be an array`);
    if (spec.enum && !spec.enum.includes(v)) throw new Error(`${name}: "${field}" must be one of ${spec.enum.join(", ")}`);
  }
  return args;
}

function callTool(store, name, rawArgs = {}) {
  const args = validateArgs(name, rawArgs);
  switch (name) {
    case "remember": { const { id: _clientId, ...claim } = args; return store.remember(claim); }
    case "remember_many": return store.rememberMany(args.claims);
    case "update": return store.update(args.id, args.patch);
    case "recall": return store.recall(args.query ?? "", args);
    case "forget": return store.forget(args.id, { reason: args.reason, source: args.source });
    case "explain": return store.explain(args.id);
    case "stats": return store.stats();
    case "list": return store.list(args);
    case "timeline": return store.timeline(args);
    case "related": return store.related(args.id, { depth: args.depth });
    case "context": return { context: store.buildContext(args.query ?? "", args) };
    case "verify": return store.doctor();
    case "profile": return args.patch ? store.setProfile(args.patch) : store.getProfile();
    case "goal":
      if (args.action === "add") return store.addGoal(args);
      if (args.action === "list") return store.listGoals(args);
      if (args.action === "complete") return store.completeGoal(args.id);
      { const { action: _a, ...patch } = args; return store.updateGoal(args.id, patch); }
    case "task":
      if (args.action === "add") return store.addTask(args);
      if (args.action === "list") return store.listTasks(args);
      if (args.action === "complete") return store.completeTask(args.id);
      { const { action: _a, ...patch } = args; return store.updateTask(args.id, patch); }
    case "skill":
      if (args.action === "register") return store.registerSkill(args);
      if (args.action === "get") return store.getSkill(args.name) || { found: false };
      return store.listSkills();
    case "policy":
      if (args.action === "set") return store.setPolicy({ action: args.policyAction, decision: args.decision, note: args.note });
      if (args.action === "check") {
        if (!args.policyAction) throw new Error('policy: "policyAction" is required for check');
        return store.checkPolicy(args.policyAction);
      }
      return store.listPolicies();
    case "identity_pack": return store.identityPack(args);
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
          protocolVersion: SUPPORTED_PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : SUPPORTED_PROTOCOLS[0],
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
    if (line.length > 1_000_000) {
      output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "message too large" } }) + "\n");
      return;
    }
    let msg;
    try { msg = JSON.parse(line); }
    catch {
      output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n");
      return;
    }
    if (Array.isArray(msg)) { // JSON-RPC batch
      const responses = msg.map((m) => handleMcpMessage(store, m)).filter(Boolean);
      if (responses.length) output.write(JSON.stringify(responses) + "\n");
      return;
    }
    const response = handleMcpMessage(store, msg);
    if (response) output.write(JSON.stringify(response) + "\n");
  });
  return rl;
}
