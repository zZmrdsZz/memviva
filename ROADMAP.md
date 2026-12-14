# MemViva Roadmap

**Thesis:** models are interchangeable; memory is identity. MemViva
exists so that identity — explicit, inspectable, correctable, portable
memory — belongs to the user, not to a platform.

This roadmap is direction, not a promise. Items move when the design is
right, not when a date arrives. Nothing here should be read as
available until it ships in a release and is documented as such.

## v0.1 — Foundation (current)

The smallest thing that proves the thesis end to end:

- [x] Claim-based memory: subject / predicate / value, with source,
      confidence, tags, and validity window.
- [x] Append-friendly JSONL storage; in-memory mode for tests and
      ephemeral agents.
- [x] Supersession chains and `explain` — corrections keep history.
- [x] Tombstone-based `forget` — removal is auditable.
- [x] Lexical (BM25-like) `recall` and token-budgeted `buildContext`.
- [x] Export / import as JSONL — portability from day one.
- [x] CLI (`remember`, `recall`, `list`, `forget`, `explain`,
      `export`, `import`, `demo`, `serve-mcp`).
- [x] MCP server over stdio (`remember`, `recall`, `forget`,
      `explain`) so any MCP-capable agent can use the same memory.
- [x] Zero runtime dependencies, no build step, Node.js >= 20.

Published on npm as `memviva` (`npm install memviva`), listed in the
official MCP Registry as `io.github.zZmrdsZz/memviva`.

Known v0.1 limitations (by design, stated plainly): no embeddings, no
sync, no encryption, single-writer JSONL.

## Next — hardening the foundation

Focus: make v0.1 trustworthy before making it bigger.

- [x] Published to npm (`npm install memviva`).
- More tests around edge cases: long supersession chains, validity
  windows, malformed import lines, token-budget packing, CLI flags.
- Clearer errors: invalid claims, unknown ids, and unreadable files
  should fail loudly with actionable messages.
- Ranking quality within lexical limits: better tokenization
  (including Portuguese text), tag/subject boosts, recency and
  confidence weighting tuned against example corpora.
- Documentation: more examples, an MCP client walkthrough, and keeping
  the English and Portuguese READMEs in sync.

## Later — candidates, in rough order of value

Each of these needs a design discussion before code (see
`CONTRIBUTING.md`). Order may change based on real use.

1. **Optional semantic recall.** Embeddings as an opt-in layer on top
   of claims — never replacing the explicit claim record, and never a
   hard dependency. The JSONL file stays the source of truth.
2. **Safer multi-process use.** File locking or an append protocol so
   more than one process can share a memory file without losing
   updates. True multi-writer sync is a bigger step and comes after.
3. **Sync story.** A documented, boring way to carry memory between
   machines (starting with git-friendly workflows), before any bespoke
   sync service is considered.
4. **Encryption at rest.** Optional, with keys held by the user, and
   honest documentation of what it does and does not protect. Must not
   break inspectability for those who do not enable it.
5. **Interoperability.** Importers/exporters for other memory formats
   and agent frameworks, as separate tools, so memory can move in and
   out freely.
6. **Memory hygiene tooling.** Review flows for stale, low-confidence,
   or conflicting claims; summaries of what changed; bulk forget with
   audit trail.

## Non-goals

MemViva is not trying to be:

- A vector database or a general-purpose database.
- A hosted, multi-tenant memory platform, or a replacement for
  mem0 / Letta / Zep at scale.
- A model, an agent framework, or a chat product.
- A secret store. Do not put credentials in memory claims.

The goal is narrower and, we think, more durable: a small open format
and reference implementation for agent memory that a person can read,
correct, version, and carry between models.

## Name note

Developed briefly under the working name **VivaMem**; renamed to
**MemViva** before release due to a GitHub name collision
(`korisame/vivamem`).
