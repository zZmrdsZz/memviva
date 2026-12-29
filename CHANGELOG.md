# Changelog

## 0.3.2 — 2026-12-28

Scheduled-successor fix, reported from the playground (issue #1):

- A future-dated claim is now a **scheduled successor**: it links to
  the current claim (`supersedes`) without killing today's answer.
  The current claim stays `active` until the successor's `validFrom`,
  then the successor takes over. Corrections valid now still
  supersede immediately.
- Status derivation is time-aware in the core and the playground,
  including imported future supersession, replacing a schedule,
  correcting today without cancelling a later schedule, and
  cancelling a schedule by forgetting the successor before it starts.
- Bi-temporal `recall({ asOf })`, `list({ validAt })`, `explain`,
  `conflicts()`, `review()`/`stats()` expired counts and
  `buildContext` now agree on the handoff: sequential validity
  windows are not conflicts, and a scheduled successor is not
  presented as current context.
- Playground: storing a future-dated contradiction reports a
  scheduled successor, keeps the current claim active in recall,
  badges/filters/stats, and shows the scheduled handoff in the chain.
  Import reconciliation follows validity windows instead of marking
  the predecessor superseded immediately.
- Regression tests cover the reported north/south handoff in the
  core; the playground scenario was verified in the browser.

## 0.3.1 — 2026-12-26

Bug-fix release from a full audit (64 tests, was 45). No new features.

- Multi-process race: the file lock now covers reload + decision + write;
  8 parallel writers on one fact leave exactly one active claim and a
  valid hash chain. Stale locks (dead holder) are stolen after 10s.
- Torn final JSONL line is truncated on next append instead of eating the
  new claim or becoming a corrupt middle line.
- `compact()` reloads first (never drops another writer's events), writes
  atomically via temp + rename, reapplies 0600.
- Merge/import can no longer roll records back (last-writer-wins by
  `updatedAt`) or rewrite audit entries (immutable by id). Re-chaining on
  import keeps `verify()` green, including legacy hashed events.
- Policies: empty action rejected; prefix match needs a word boundary
  (`publish` no longer allows `publish-delete-all`).
- Strict import validation (links, source, dates, record fields, reaffirm
  confidence/tags, self-supersession); `doctor()` detects supersession
  cycles and no longer crashes on malformed links.
- Identity import is idempotent; progress clamped 0-100; routine schedule
  validated; audit details must be JSON; skill name must be non-empty.
- `update()` supersedes even when subject/predicate/namespace changes;
  namespace matching is case-insensitive; re-remembering with new links or
  validity applies the change; future twin superseded by present fact.
- Recall: stopword-only queries return nothing, invalid since/until throw,
  reaffirmed tags/confidence count in filters, single CJK chars tokenize.
- Bulk ops validate before writing (no partial batches); episodes never
  dedupe; `forget()` returns a copy; CSV formula injection neutralized;
  Markdown import skips code fences and counts honestly; `bootContext`
  respects the token budget; `extract` rejects non-JSON LLM output and
  string tags; confidence must be a number.
- CLI: refuses to export/backup over the memory file itself, boolean flags
  no longer swallow the command, timeline prints records, unknown export
  format and missing skill exit non-zero.
- MCP: unknown arguments rejected, client-chosen claim id stripped,
  goal/task update no longer stores `action` in the record, policy check
  requires `policyAction`.

## 0.3.0 — 2026-12-26

**Beyond memory: the identity layer.** MemViva now carries everything
that makes an agent itself, in the same auditable, hash-chained JSONL:

- **Profile**: name, persona, values, preferences (`setProfile` merges).
- **Goals & tasks**: status, progress, deadlines, goal-linked tasks.
- **Skill registry**: reusable instructions with versioning, carried
  between models.
- **Routines**: schedule definitions (`daily 09:00`, `weekly mon 09:00`,
  `every 2h`) with `dueRoutines()`.
- **Policies**: allow/deny/ask rules with prefix matching; default is
  "ask" — the agent knows what it may do without asking.
- **Audit log**: append-only record of agent actions.
- **Identity pack**: `identityPack()` / `exportIdentity()` /
  `importIdentity()` bundle profile+goals+tasks+skills+routines+
  policies+memory context; `bootContext()` renders the full boot block.
- MCP tools 12 -> 18 (`profile`, `goal`, `task`, `skill`, `policy`,
  `identity_pack`); CLI: `profile|goal|task|skill|routine|policy|audit|pack`.
- `hook session-start` now emits the full boot context.
- Records are hash-chained record events; v0.1/v0.2 files load unchanged.

## 0.2.0 — 2026-12-26

The biggest release so far. Still zero dependencies, still plain JSONL,
still fully backward compatible with v0.1 files.

### Integrity & safety
- **Hash chain**: every new event carries `prevHash` + SHA-256 `hash`;
  `verify()` / `memviva doctor` detects tampering. Legacy events are
  counted, not failed.
- **Multi-process safety**: lockfile around appends, write-then-ingest
  with fsync, private file permissions (0600), torn final line
  quarantined instead of refusing the whole store.
- **Strict schema validation** on load/import; tombstones can no longer
  pre-suppress unknown claims; duplicate imports no longer grow the file.
- **Status fixes**: forgetting a superseding claim no longer resurrects
  the old fact; future-dated claims no longer kill current facts.
- Validation hardening: JSON-only values (no cycles/BigInt/prototype
  keys), size caps, real date parsing, ID collision errors, returned
  claims are copies (no mutation aliasing).

### Memory model
- **Namespaces/scopes** (`namespace: "user" | "project" | "session" | ...`)
  isolating supersession and filtering recall/list/stats/context.
- **Links** between claims (`links: [{rel, target}]`) + `related()`
  graph neighbourhood.
- **Reaffirmations**: re-remembering a fact with new provenance records
  an auditable event and merges confidence/tags.
- **Episodes**: `episode()` session summaries other claims can link to.
- `update()`, `rememberMany()`, `forgetMany()`, `forgetWhere()`.

### Retrieval
- Hybrid lexical recall: BM25 + PT/EN stemming + prefix/fuzzy matching +
  stopwords + entity/tag boosts + optional temporal decay.
- Filters: predicate, source, tagsAll, minConfidence, since/until,
  namespace, offset, sort (relevance/recency/confidence).
- **Bi-temporal queries**: `recall(query, { asOf })` answers "what was
  believed true then?"; `list({ validAt })`, `history()`, `timeline()`.
- Unicode tokenization (CJK/Arabic/Cyrillic queries work; un-tokenizable
  queries return nothing instead of unrelated recent claims).
- `buildContext` boot pack (identity/preference claims always included),
  recent layer, markdown/plain/JSON formats, grouping, and prompt-
  injection fencing (memory is labelled as data, not instructions).

### Hygiene & portability
- `conflicts()`, `review()` (stale/low-confidence/expired/duplicates),
  `doctor()`, `compact()`, `backup()`.
- Export Markdown/CSV/JSON; import JSON and Markdown notes; `merge()`
  two memories (git-friendly sync).
- **Encrypted backups**: AES-256-GCM + scrypt (`exportEncrypted`,
  `memviva backup --encrypt`), passphrase held by the user.
- **Optional LLM extraction** with the user's own endpoint
  (`extract()`, `memviva extract`, `MEMVIVA_LLM_*` env) — nothing hosted.
- **Coding-agent hooks**: `memviva hook session-start` (boot context)
  and `memviva hook capture` (episode from hook JSON), `memviva init`.

### MCP & CLI
- MCP tools 5 -> 12: `remember_many`, `update`, `list`, `timeline`,
  `related`, `context`, `verify`; argument validation, protocol
  negotiation, JSON-RPC batches, message size cap.
- CLI: `init`, `doctor`/`verify`, `timeline`, `history`, `related`,
  `update`, `conflicts`, `review`, `compact`, `backup`, `restore`,
  `merge`, `extract`, `hook`, export/import `--format`, `--namespace`,
  proper `--flag=value` parsing with unknown-flag errors.

## 0.1.3 — 2026-12-26

- New `stats` MCP tool and `memviva stats` CLI command: claim counts by
  status, tombstone count, claims per subject/tag, oldest/newest claim.
  `MemoryStore.stats()` returns the same enriched shape (additive).
- MCP tools now carry annotations (`readOnlyHint` etc.) and tool results
  include `structuredContent` alongside the text content.
- `--version` flag; version strings (`--help`, MCP `serverInfo`) now read
  from `package.json` instead of hardcoded stale values.
- `export` message counts events correctly (claims + tombstones) and
  honors `--json`.
- Demo footer links to GitHub/npm; README links to CONTRIBUTING/SECURITY
  are absolute so they work on npmjs.com.

## 0.1.2 — 2026-12-14

- `mcpName` for the official MCP Registry; README badges; stale
  "not published on npm" text removed everywhere.

## 0.1.0 / 0.1.1 — 2026-12-13

- First public releases: claims with provenance, explicit supersession,
  forget tombstones, lexical recall, export/import JSONL, MCP server,
  CLI, web demo. Zero dependencies.
