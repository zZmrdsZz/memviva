# MemViva Roadmap

**Thesis:** models are interchangeable; memory is identity. MemViva
exists so that identity — explicit, inspectable, correctable, portable
memory — belongs to the user, not to a platform.

This roadmap is direction, not a promise. Items move when the design is
right, not when a date arrives. Nothing here should be read as
available until it ships in a release and is documented as such.

## v0.1 — Foundation (shipped)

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

## v0.2 — Hardening + features (shipped 2026-12-26)

- [x] Hash-chain integrity (`verify`/`doctor`), lockfile + fsync,
      strict schema validation, status-semantics fixes.
- [x] Namespaces/scopes, links + `related`, reaffirmations, episodes.
- [x] Hybrid lexical recall (stemming PT/EN, fuzzy, boosts, decay),
      bi-temporal `asOf` queries, rich filters.
- [x] Hygiene: `conflicts`, `review`, `compact`, bulk forget.
- [x] Portability: Markdown/CSV/JSON export, Markdown import, `merge`.
- [x] Encrypted backups (AES-256-GCM), optional LLM extraction with
      the user's own endpoint, coding-agent hooks, `init`.
- [x] MCP 5 -> 12 tools; CLI grew to match.

## Next

- Ranking quality tuned against example corpora; eval harness with
  honest published numbers.
- More examples and an MCP client walkthrough; keep EN/PT READMEs in sync.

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
