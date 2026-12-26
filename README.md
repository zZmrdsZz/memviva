# MemViva

[![npm version](https://img.shields.io/npm/v/memviva.svg)](https://www.npmjs.com/package/memviva)
[![npm downloads](https://img.shields.io/npm/dm/memviva.svg)](https://www.npmjs.com/package/memviva)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Live demo](https://img.shields.io/badge/demo-memviva.vercel.app-00c2ff.svg)](https://memviva.vercel.app)
[![CI](https://github.com/zZmrdsZz/memviva/actions/workflows/test.yml/badge.svg)](https://github.com/zZmrdsZz/memviva/actions/workflows/test.yml)

**Models are interchangeable. Memory is identity.**

MemViva is a small, open, portable, local-first memory layer for AI agents.
It stores memory as explicit claims — each with provenance, confidence,
validity, and a supersession chain — in a plain JSONL file you can read,
diff, copy, and take with you.

> **Status: v0.1.3 — early.** This is a working foundation, not a finished
> platform. Read the [honest limitations](#honest-limitations) before you
> build on it.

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
| `mem.remember({ subject, predicate, value, source, confidence, tags, validFrom, validUntil })` | claim | Store a new claim. If it conflicts with an existing active claim for the same subject/predicate, the new claim supersedes the old one. |
| `mem.recall(query, { limit })` | `[{ claim, score }]` | Rank active claims against a text query (lexical, BM25-like). |
| `mem.forget(id, { reason })` | tombstone | Forget a claim. The claim is tombstoned, not silently erased. |
| `mem.explain(id)` | `{ claim, chain, supersededBy, status }` | Show a claim, its supersession chain, what superseded it, and its status. |
| `mem.list({ status })` | claims | List claims, optionally filtered by status. |
| `mem.exportJSONL()` | `string` | Export the whole store as JSONL text. |
| `mem.importJSONL(text)` | `{ imported, skipped }` | Import JSONL text, skipping lines that cannot be imported. |
| `mem.buildContext(query, { tokenBudget })` | `string` | Build a prompt-ready context block from the best-matching claims within a token budget. |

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

It exposes five tools: `remember`, `recall`, `forget`, `explain`, and `stats`.
A ready-to-adapt client configuration lives in
[`examples/mcp-config.json`](examples/mcp-config.json).

## How it works

- **Storage:** append-friendly JSONL. One claim (or tombstone) per line.
  Human-readable, diffable, easy to back up with git.
- **Supersession:** when a new claim replaces an old one for the same
  subject/predicate, the old claim stays in history with a link from the
  new claim (`supersedes`), so `explain` can reconstruct the chain.
- **Forgetting:** `forget` writes a tombstone with a reason. Forgotten
  claims no longer surface in `recall`, but the removal itself is
  auditable.
- **Recall:** lexical ranking (BM25-like) over claim text, weighted by
  things like confidence and recency. No embeddings in v0.1.
- **Context building:** `buildContext` packs the top claims into a
  compact text block that fits a token budget, ready to paste into a
  prompt.

## Honest limitations

v0.1 is deliberately small. In particular:

- **Lexical ranking only.** BM25-like scoring, **no embeddings** and no
  semantic search. Synonyms and paraphrases may not match.
- **No sync.** The JSONL file is local. Copying it between machines is
  your job (git works well).
- **No encryption.** The file is plain text. Anyone who can read the
  file can read the memory. See [`SECURITY.md`](https://github.com/zZmrdsZz/memviva/blob/main/SECURITY.md).
- **Single-writer.** One process should write to a given file at a time.
  Concurrent writers can interleave or lose updates.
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
