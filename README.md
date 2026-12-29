# MemViva

[![npm version](https://img.shields.io/npm/v/memviva.svg)](https://www.npmjs.com/package/memviva)
[![npm downloads](https://img.shields.io/npm/dm/memviva.svg)](https://www.npmjs.com/package/memviva)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-memviva.vercel.app-00c2ff.svg)](https://memviva.vercel.app)
[![CI](https://github.com/zZmrdsZz/memviva/actions/workflows/test.yml/badge.svg)](https://github.com/zZmrdsZz/memviva/actions/workflows/test.yml)
[![zZmrdsZz/memviva MCP server](https://glama.ai/mcp/servers/zZmrdsZz/memviva/badges/score.svg)](https://glama.ai/mcp/servers/zZmrdsZz/memviva)

**Models are interchangeable. Memory is identity.**

MemViva is a small, open, portable, local-first **identity layer** for AI agents.
It stores memory as explicit claims — each with provenance, confidence,
validity, and a supersession chain — in a plain JSONL file you can read,
diff, copy, and take with you.

> **Status: v0.3.2 — beyond memory.** Profile, goals, tasks, skills,
> routines, policies and audit log join the memory claims in one
> hash-chained JSONL file: the whole identity of the agent, portable
> between models. Still zero dependencies, still backward compatible.
> Read the [honest limitations](#honest-limitations) before you build on it.

[Português (Brasil)](README.pt-BR.md) · [Protocol](docs/PROTOCOL.md) ·
[Roadmap](ROADMAP.md) · [Contributing](https://github.com/zZmrdsZz/memviva/blob/main/CONTRIBUTING.md) ·
[Security](https://github.com/zZmrdsZz/memviva/blob/main/SECURITY.md)

**Live demo:** https://memviva.vercel.app

## Why

Today, agent memory is mostly trapped inside platforms: opaque, hard to
inspect, hard to export, and lost when you switch models or providers.
But the model is the replaceable part. What makes an agent *yours* — what
it knows about you, your projects, and your decisions, where that knowledge
came from, and what replaced what — is the memory.

MemViva's thesis is simple:

1. **Memory should be explicit.** A claim says who/what it is about, what
   is asserted, where it came from, and how confident we are.
2. **Memory should be inspectable.** Plain-text JSONL, one claim per line.
   No binary blob, no hidden state.
3. **Memory should be correctable.** New information supersedes old
   information without erasing history. Forgetting leaves a tombstone,
   so you can audit what was removed and why.
4. **Memory should be portable.** The same file works from a library,
   a CLI, or any MCP-capable agent. Switch models; keep the memory.

## Install

MemViva is published on npm:

```sh
npm install memviva
# or run it without installing:
npx memviva demo
npx memviva serve-mcp
```

Node.js >= 20 is required. The package is ESM, written in JavaScript
with JSDoc and shipped `.d.ts` type declarations. There are **zero
runtime dependencies** and no build step.

To work from source instead:

```sh
git clone https://github.com/zZmrdsZz/memviva.git
cd memviva
node --version
```

## Quickstart (library)

```js
import { MemoryStore } from "memviva";

// Persistent store backed by a JSONL file:
const mem = new MemoryStore({ file: "./memory.jsonl" });

// Or, without arguments, a purely in-memory store:
// const mem = new MemoryStore();

const claim = mem.remember({
  subject: "user",
  predicate: "prefers",
  value: "dark mode in every editor",
  source: "user said so in chat",
  confidence: 0.9,
  tags: ["preferences", "ui"],
});

console.log(claim.id, claim.status); // e.g. "<id> active"

const hits = mem.recall("editor preferences", { limit: 5 });
for (const { claim, score } of hits) {
  console.log(score.toFixed(3), claim.subject, claim.predicate, claim.value);
}

// Build a compact, token-budgeted context block for a prompt:
const context = mem.buildContext("editor preferences", { tokenBudget: 500 });
console.log(context);
```

See [`examples/basic.mjs`](examples/basic.mjs) for a runnable version.

## API

```js
import { MemoryStore } from "memviva";

const mem = new MemoryStore({ file: "./memory.jsonl" }); // or new MemoryStore()
```

| Method | Returns | Description |
| --- | --- | --- |
| `mem.remember({ subject, predicate, value, source, confidence, tags, validFrom, validUntil })` | claim | Store a new claim. If it conflicts with an existing active claim for the same subject/predicate, the new claim supersedes the old one; a future `validFrom` schedules the successor without erasing today’s answer. |
| `mem.recall(query, { limit })` | `[{ claim, score }]` | Rank active claims against a text query (lexical, BM25-like). |
| `mem.forget(id, { reason })` | tombstone | Forget a claim. The claim is tombstoned, not silently erased. |
| `mem.explain(id)` | `{ claim, chain, supersededBy, status }` | Show a claim, its supersession chain, what superseded it, and its status. |
| `mem.list({ status })` | claims | List claims, optionally filtered by status. |
| `mem.exportJSONL()` | `string` | Export the whole store as JSONL text. |
| `mem.importJSONL(text)` | `{ imported, skipped }` | Import JSONL text, skipping lines that cannot be imported. |
| `mem.buildContext(query, { tokenBudget })` | `string` | Build a prompt-ready context block (boot pack + relevant + recent) within a token budget. |
| `mem.rememberMany(claims)` / `mem.update(id, patch)` | claims | Batch remember; update via explicit supersession. |
| `mem.timeline()` / `mem.history(subject, predicate)` | events/claims | Chronological log; full history of one fact. |
| `mem.related(id)` | `[{ claim, depth }]` | Graph neighbourhood: links, chain, same subject. |
| `mem.conflicts()` / `mem.review()` / `mem.doctor()` | reports | Active contradictions; stale/low-confidence/expired; integrity health check. |
| `mem.verify()` | report | Verify the SHA-256 hash chain (tamper detection). |
| `mem.exportMarkdown()` / `exportCSV()` / `exportJSON()` | `string` | Portable exports beyond JSONL. |
| `mem.importMarkdown(text)` / `mem.merge(other)` | counts | Import notes; merge two memories (git-friendly sync). |
| `mem.exportEncrypted(pass)` / `importEncrypted(text, pass)` | string/counts | AES-256-GCM encrypted backup, passphrase held by you. |
| `mem.episode(summary)` | claim | Record a session summary other claims can link to. |
| `mem.extract(text, { endpoint })` | `Promise<claims>` | Optional fact extraction with YOUR LLM endpoint. |

A claim has this shape:

```json
{
  "id": "…",
  "subject": "user",
  "predicate": "prefers",
  "value": "dark mode in every editor",
  "source": "user said so in chat",
  "confidence": 0.9,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "validFrom": "2026-01-01T00:00:00.000Z",
  "validUntil": null,
  "supersedes": [],
  "tags": ["preferences", "ui"],
  "namespace": "default",
  "links": [],
  "prevHash": "…",
  "hash": "…",
  "status": "active"
}
```

Field semantics, status values, supersession, and tombstones are specified
in [`docs/PROTOCOL.md`](docs/PROTOCOL.md).

## CLI

The package ships a `memviva` binary. Every command accepts
`--file <path>`; the default file is `./memviva.jsonl`, or the path in
the `MEMVIVA_FILE` environment variable when set.

```sh
memviva remember --subject user --predicate prefers --value "dark mode" --source "chat"
memviva recall "editor preferences"
memviva list
memviva explain <id>
memviva forget <id> --reason "user asked to forget"
memviva export > memory-backup.jsonl
memviva import memory-backup.jsonl
memviva doctor                 # hash-chain integrity + health
memviva review                 # stale / low-confidence / conflicts
memviva timeline
memviva backup backup.enc --encrypt
memviva hook session-start     # boot context for coding-agent hooks
memviva init                   # create file + MCP config snippet
memviva demo
memviva serve-mcp
```

Run `memviva --help` (or `memviva <command> --help`) for the exact flags
supported by your checkout.

## MCP server

MemViva can serve its memory to any MCP-capable agent over stdio
(JSON-RPC):

```sh
memviva serve-mcp --file ./memory.jsonl
```

It exposes eighteen tools: the memory tools (`remember`, `remember_many`,
`update`, `recall`, `forget`, `explain`, `stats`, `list`, `timeline`,
`related`, `context`, `verify`) and the identity tools (`profile`,
`goal`, `task`, `skill`, `policy`, `identity_pack`).
A ready-to-adapt client configuration lives in
[`examples/mcp-config.json`](examples/mcp-config.json).

## Beyond memory: the identity layer

Memory is only part of who an agent is. v0.3 carries the rest in the
same file, as hash-chained record events:

```js
mem.setProfile({ name: "Muse", persona: "direct and warm", values: ["truth"] });
const goal = mem.addGoal({ title: "10k MRR", deadline: "2027-02-01" });
mem.addTask({ title: "ship the launch post", goalId: goal.id });
mem.registerSkill({ name: "site-quality", instructions: "screenshot before delivering" });
mem.addRoutine({ name: "morning briefing", schedule: "daily 09:00", action: "summarize" });
mem.setPolicy({ action: "spend money", decision: "deny" });
mem.checkPolicy("spend money on ads"); // { decision: "deny", ... }
mem.logAudit("published v0.3", { channel: "npm" });

const pack = mem.exportIdentity(); // profile+goals+tasks+skills+routines+policies+memory
console.log(mem.bootContext("what matters today?")); // full boot block for any model
```

Switch models, keep the whole agent: identity, goals, skills, rules
and memory travel together in one file you own.

## How it works

- **Storage:** append-friendly JSONL. One claim (or tombstone) per line.
  Human-readable, diffable, easy to back up with git.
- **Supersession:** when a new claim replaces an old one for the same
  subject/predicate, the old claim stays in history with a link from the
  new claim (`supersedes`), so `explain` can reconstruct the chain. A
  correction valid now takes over now; a claim with a future
  `validFrom` is a scheduled successor and the current claim stays
  active until that date.
- **Forgetting:** `forget` writes a tombstone with a reason. Forgotten
  claims no longer surface in `recall`, but the removal itself is
  auditable.
- **Recall:** hybrid lexical ranking (BM25 + PT/EN stemming + fuzzy +
  entity/tag boosts + optional temporal decay), bi-temporal `asOf`
  queries, namespaces and rich filters. No embeddings — by design.
- **Integrity:** every event is hash-chained (SHA-256); `doctor`
  verifies the chain and reports orphans/broken links/conflicts.
- **Safety:** lockfile + fsync appends, private file permissions,
  strict schema validation, prompt-injection fencing in context blocks.
- **Context building:** `buildContext` packs the top claims into a
  compact text block that fits a token budget, ready to paste into a
  prompt.

## Honest limitations

MemViva is deliberately small. In particular:

- **Lexical ranking only.** Hybrid BM25/stemming/fuzzy scoring, **no
  embeddings** and no semantic search. Deep paraphrases may not match.
  Optional LLM extraction uses *your* endpoint and key; nothing is hosted.
- **No hosted sync.** The JSONL file is local. `merge` + git is the
  supported way to carry memory between machines.
- **Plain text by default.** The memory file is inspectable JSONL
  (0600 permissions). Encrypted *backups* exist; at-rest encryption of
  the live file would break inspectability, so it stays opt-in via backup.
  See [`SECURITY.md`](https://github.com/zZmrdsZz/memviva/blob/main/SECURITY.md).
- **Lockfile, not a database.** Concurrent processes append safely, but
  two writers racing on the same fact can still create a conflict —
  `conflicts()`/`review()` surface it instead of hiding it.
- **Not a vector database**, and not a replacement for systems like
  mem0, Letta, or Zep at scale. Those solve bigger, hosted, multi-tenant
  problems. MemViva solves the small, local, inspectable, portable one.

If you need multi-user hosting, semantic retrieval over millions of
memories, or managed infrastructure today, use a system built for that.
If you want memory you can read, version, correct, and carry between
models, that is what MemViva is for.

## Name note

This project was briefly developed under the working name **VivaMem**.
It was renamed to **MemViva** before release because of an existing
GitHub project name collision (`korisame/vivamem`).

## License

[MIT](LICENSE) © 2026 MemViva contributors.
