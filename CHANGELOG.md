# Changelog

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
