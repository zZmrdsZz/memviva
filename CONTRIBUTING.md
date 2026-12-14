# Contributing to MemViva

Thanks for your interest. MemViva is at v0.1: small on purpose. The most
valuable contributions right now are correctness, clarity, and keeping the
core tiny and portable.

## Ground rules

- **Zero runtime dependencies.** The library, CLI, and MCP server must run
  on Node.js >= 20 with nothing installed. Dev-only tooling is fine if it
  is clearly separated, but prefer the Node.js standard library.
- **No build step.** Source is plain ESM JavaScript with JSDoc, plus
  hand-maintained `.d.ts` type declarations. If you change the public
  API, update the JSDoc, the `.d.ts`, the READMEs, and
  `docs/PROTOCOL.md` in the same change.
- **The file format is the product.** JSONL claims are meant to outlive
  any single implementation. Changes to the on-disk format need a
  protocol discussion first (see `docs/PROTOCOL.md`) and must stay
  backward-compatible within a major version, or ship a migration.
- **Honesty over hype.** Docs must state limitations plainly. Do not
  promise features that do not exist yet (for example, npm publishing,
  embeddings, sync, or encryption) as if they were available.
- **No personal data or secrets** in code, tests, examples, or issues.
  Use invented example data.

## Development setup

```sh
git clone https://github.com/zZmrdsZz/memviva.git
cd memviva
node --version   # >= 20
```

There is nothing to install and nothing to build. Run the test suite
with the command documented in `package.json` (for example `npm test`),
and try the CLI / demo from your checkout before submitting changes that
touch them.

## Making changes

1. Open an issue first for anything larger than a bug fix or a docs
   tweak, so the design can be agreed before code is written. This
   matters most for the claim format, recall ranking, and MCP tool
   shapes.
2. Keep changes focused: one concern per pull request.
3. Add or update tests for behavior changes. Bug fixes should include a
   test that fails without the fix.
4. Update docs in the same pull request: `README.md`,
   `README.pt-BR.md`, and `docs/PROTOCOL.md` when behavior or format
   changes. If you cannot update the Portuguese README, say so in the
   pull request so a reviewer can help.
5. Write commit messages that explain *why*, not just *what*.

## What kinds of contributions are welcome

- Bug reports with a minimal reproduction (a small script or a few JSONL
  lines with invented data).
- Tests for edge cases: supersession chains, tombstones, validity
  windows, import skipping malformed lines, token-budget packing.
- Documentation fixes and translations.
- Ranking improvements that stay lexical and dependency-free, with
  before/after examples.
- Interoperability: importers/exporters for other memory formats,
  proposed as separate tools rather than core dependencies.

## What to discuss before building

These are on the roadmap but need design agreement first; please do not
land them as surprise pull requests:

- Embeddings or semantic recall.
- Sync, multi-writer support, or a hosted service.
- Encryption at rest.
- Breaking changes to the JSONL format or the MCP tool shapes.

See [`ROADMAP.md`](ROADMAP.md) for current direction.

## Security issues

Do not open public issues for security problems. Follow
[`SECURITY.md`](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under
the [MIT License](LICENSE).
