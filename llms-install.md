# Installing MemViva (MCP server)

MemViva is a local-first memory layer for AI agents, served over MCP stdio.
No API key, no account, no cloud: memory lives in a plain JSONL file on the
user's disk.

## Install

Add this MCP server configuration:

```json
{
  "mcpServers": {
    "memviva": {
      "command": "npx",
      "args": ["-y", "memviva", "serve-mcp"]
    }
  }
}
```

Requirements: Node.js >= 20. The package has zero runtime dependencies.

By default the memory file is `./memviva.jsonl` in the working directory;
set the `MEMVIVA_FILE` environment variable or pass `--file <path>` after
`serve-mcp` to choose another location.

Tools exposed (12): `remember`, `remember_many`, `update`, `recall`, `forget`,
`explain`, `stats`, `list`, `timeline`, `related`, `context`, `verify`.
