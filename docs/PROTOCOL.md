# MemViva Protocol (v0.1)

This document specifies the MemViva v0.1 data model and file format so
that independent implementations can read and write the same memory.
The reference implementation is the `memviva` package (Node.js >= 20,
ESM, zero runtime dependencies).

Design goals, in order:

1. **Inspectable** — plain text a human can read and diff.
2. **Portable** — one file, no server, no proprietary encoding.
3. **Auditable** — corrections and deletions keep history.
4. **Small** — a claim is one JSON object; the protocol fits on a page.

## 1. Storage format: JSONL

A memory file is UTF-8 JSON Lines: one JSON object per line, each line
terminated by `\n`. Each line is either a **claim** or a **tombstone**.

- Writers append new lines; they do not rewrite history in place.
- Readers must ignore empty lines.
- Readers must skip (and, on import, count as skipped) lines that are
  not valid JSON objects conforming to this spec, rather than failing
  the whole file.
- The format assumes a **single writer** per file in v0.1. There is no
  locking protocol.

The default file is `./memviva.jsonl`, overridable with `--file` on the
CLI or the `MEMVIVA_FILE` environment variable. The library takes the
path explicitly: `new MemoryStore({ file: "./memory.jsonl" })`, or no
argument for a purely in-memory store.

## 2. Claims

A claim is a single explicit assertion with provenance:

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

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Unique identifier for this claim within the store. Opaque; do not parse meaning from it. |
| `subject` | string | Who or what the claim is about (e.g. `"user"`, a project name). |
| `predicate` | string | The relation being asserted (e.g. `"prefers"`, `"worksOn"`). |
| `value` | any JSON value | The asserted value. Strings are typical; other JSON values are stored as-is. |
| `source` | string | Provenance: where this claim came from (a conversation, a document, an inference). Keep it meaningful; it is what makes memory auditable. |
| `confidence` | number | Confidence in the claim, from `0` to `1`. Recorded, not verified. |
| `createdAt` | string (ISO 8601) | When the claim was recorded. |
| `validFrom` | string (ISO 8601) | Start of the window in which the claim is/was true. Defaults to `createdAt` when not supplied. |
| `validUntil` | string (ISO 8601) \| null | End of the validity window, if known. `null` means open-ended. |
| `supersedes` | string[] | `id`s of the claims this one replaces. Empty when it replaces nothing. |
| `tags` | string[] | Free-form labels for grouping and filtering. May be empty. |
| `status` | string | Lifecycle status; see §3. |

`remember({ subject, predicate, value, source, confidence, tags,
validFrom, validUntil })` creates a claim, filling in `id`,
`createdAt`, `supersedes`, and `status`, and returns the full claim.

Unknown extra fields in a claim line should be preserved on export when
practical, so newer writers do not lose data when passing through older
readers. (v0.1 implementations may not preserve them; do not rely on
extra fields for interoperability yet.)

## 3. Status lifecycle

A claim's `status` is one of:

- **`active`** — current memory. Eligible for `recall` and
  `buildContext`.
- **`superseded`** — replaced by a newer claim (see §4). Kept for
  history and `explain`; not returned as current memory.
- **`forgotten`** — removed by an explicit `forget` (see §5). Kept as
  an auditable record; not returned as current memory.

Status is derived from the log and evaluated at a point in time: a
claim starts `active`; a successor makes it `superseded` when that
successor takes effect (see §4); a tombstone naming it makes it
`forgotten`. Implementations may store `status` on the claim line as
written and recompute the effective status when loading.

`list({ status })` returns claims filtered by effective status; with
no filter it returns all claims.

## 4. Supersession

Memory changes. When `remember` records a claim for a
`subject`/`predicate` pair that already has an active claim with a
different value, the new claim **supersedes** the old one:

- The new claim's `supersedes` array holds the old claim's `id`
  (usually one entry; more if several active claims conflicted).
- Neither claim is deleted. The chain is the history.

When the replacement takes effect depends on its validity window:

- **Correction:** a claim valid now (`validFrom` in the past or
  present) supersedes immediately. The old claim's effective status
  becomes `superseded` now.
- **Scheduled successor:** a claim with a future `validFrom` links to
  the current claim but does not erase today's answer. The current
  claim stays `active` until the successor's `validFrom`; from that
  moment the successor is the active claim and the predecessor is
  `superseded`. Forgetting the successor before it starts cancels the
  schedule; forgetting it after it took over does not resurrect the
  predecessor.

Example handoff pair: `north` valid through 2026-12-31 and `south`
valid from 2027-01-01, with `south.supersedes = [north.id]`. Recall
answers `north` on 2026-12-30 and `south` on 2027-01-02 (including via
bi-temporal `asOf` recall). Sequential validity windows are a handoff,
not a conflict.

`explain(id)` returns `{ claim, chain, supersededBy, status, tombstone }`:

- `claim` — the claim asked about.
- `chain` — the ancestors this claim replaced, newest first.
- `supersededBy` — array of claims that replaced this one, including
  a scheduled successor that has not taken over yet (empty if none).
- `status` — the claim's effective status.
- `tombstone` — the tombstone that forgot this claim, or `null`.

This is what lets an agent answer "what did you used to believe, and
why did it change?" instead of silently overwriting the past.

## 5. Forgetting and tombstones

`forget(id, { reason })` does not erase history silently. It appends a
**tombstone** record naming the claim and the reason, and returns that
tombstone. Conceptually:

```json
{
  "id": "…",
  "type": "tombstone",
  "target": "<forgotten claim id>",
  "reason": "user asked to forget",
  "source": "unknown",
  "createdAt": "2026-01-02T00:00:00.000Z"
}
```

Effects:

- The target claim's effective status becomes `forgotten`.
- Forgotten claims are excluded from `recall` and `buildContext`.
- The tombstone itself remains in the log, so removal is auditable:
  what was forgotten, when, and why.

Tombstones are part of the export format: exporting and re-importing a
store preserves forgotten state.

> Note: forgetting in MemViva is an audit-friendly removal from active
> memory, **not** cryptographic erasure. The original claim text remains
> in the JSONL file. If you must truly erase sensitive content, edit or
> delete the file itself and any copies/backups. See `SECURITY.md`.

## 6. Recall

`recall(query, { limit })` returns `[{ claim, score }]`, best first,
over active claims.

- Ranking in v0.1 is **lexical, BM25-like**, over claim text
  (subject, predicate, value, tags), weighted by factors such as
  confidence and recency.
- There are **no embeddings** and no semantic matching in v0.1.
  Paraphrases may not match; exact terms matter.
- `score` is a relative ranking signal within one query, not a
  probability and not comparable across queries or implementations.
- `limit` caps how many results are returned.

`buildContext(query, { tokenBudget })` builds on recall: it packs the
top-matching active claims into a compact plain-text block that fits
within `tokenBudget` (estimated tokens), suitable for inclusion in a
model prompt. Implementations should include provenance compactly where
space allows, and must respect the budget rather than overflowing it.

## 7. Export and import

- `exportJSONL()` returns the whole store — claims and tombstones — as
  JSONL text.
- `importJSONL(text)` imports JSONL text and returns
  `{ imported, skipped }`: how many records were imported and how many
  lines were skipped (blank, malformed, or non-conforming).

Export/import is the portability story: the same text moves memory
between machines, agents, and implementations. Imported data is
untrusted data; see the security notes in `SECURITY.md`.

## 8. CLI surface

The `memviva` binary exposes the same operations:

```
memviva remember | recall | list | forget | explain | export | import | demo | serve-mcp
```

Every command accepts `--file <path>`. Default file: `./memviva.jsonl`,
or `$MEMVIVA_FILE` when set.

## 9. MCP surface

`memviva serve-mcp` serves the store over stdio using JSON-RPC (the
Model Context Protocol). v0.2 exposes twelve tools (`remember`, `remember_many`, `update`,
`recall`, `forget`, `explain`, `stats`, `list`, `timeline`, `related`,
`context`, `verify`). The original four:

| Tool | Purpose |
| --- | --- |
| `remember` | Store a claim (same fields as the library `remember`). |
| `recall` | Rank active claims for a query. |
| `forget` | Tombstone a claim by id, with a reason. |
| `explain` | Return a claim with its supersession chain and status. |

The MCP layer is a transport, not a second data model: tool inputs and
outputs mirror the library API and this protocol.

## 10. Compatibility and versioning

- The package version is `0.1.0`; this protocol describes v0.1.
- Within v0.1.x, the claim fields, status values, and tool names above
  will not change incompatibly.
- Future versions may add optional fields. Readers should ignore
  fields they do not understand.
- Any incompatible format change must bump the version, document the
  change here, and provide a migration path (export from old, import
  into new, at minimum).

## 11. Non-goals for v0.1

Explicitly out of scope in v0.1, so implementations do not improvise
incompatible versions of them:

- Embeddings / semantic (vector) search.
- Sync between machines or users.
- Encryption at rest.
- Multi-writer concurrency control.
- Hosted/multi-tenant service semantics.

See `ROADMAP.md` for how these may be approached later.
