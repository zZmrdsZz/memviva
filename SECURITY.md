# Security Policy

## Supported versions

MemViva is pre-1.0. Only the latest release line receives security
fixes.

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |
| < 0.1 | No |

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

- Preferred: use GitHub's private vulnerability reporting for this
  repository, if it is enabled ("Security" tab → "Report a
  vulnerability").
- If that is unavailable, open a minimal public issue that says only
  that you have a security report and asks for a private channel. Do
  not include exploit details, personal data, or secrets in the public
  issue.

Include, in the private report:

- What the issue is and which component it affects (library, CLI, or
  MCP server).
- Steps to reproduce, with invented example data.
- The impact you believe it has.

We will acknowledge reports as promptly as we can. As a small,
early-stage project, we cannot promise a fixed response time or a bug
bounty.

## Threat model and honest limitations (v0.1)

MemViva v0.1 is a local-first library. Understand what it does **not**
protect against:

- **No encryption at rest.** The JSONL memory file is plain text.
  Anyone or any process that can read the file can read every claim,
  including its source and history. Protect it with filesystem
  permissions, disk encryption, and care about where you copy or commit
  it. Do not commit a real memory file to a public repository.
- **No access control.** There are no users, roles, or permissions
  inside MemViva. Any code that can import the library or run the CLI
  against a file has full read/write access to that memory.
- **Single-writer assumption.** Concurrent writers to the same file are
  not coordinated and can corrupt or lose updates. Run one writer per
  file.
- **MCP server trust.** `memviva serve-mcp` speaks JSON-RPC over stdio
  to the process that launched it. Whatever agent or client you connect
  can remember, recall, forget, and explain claims in the file it was
  started with. Only connect clients you trust, and point each client
  at the narrowest memory file it needs.
- **Untrusted imports.** `importJSONL` skips lines it cannot import, but
  imported claims are still data: a hostile file can contain misleading
  claims, huge values, or content designed to manipulate an agent that
  later reads it as context (prompt injection via memory). Treat
  third-party memory files like third-party prompts: review before
  importing, and keep provenance (`source`) meaningful.
- **Memory is not truth.** Confidence and provenance are recorded, not
  verified. MemViva does not check whether a claim is correct.

## Good practices for users

- Keep memory files out of public repos; add them to `.gitignore` unless
  the repository is private and you intend to version the memory.
- Back up the JSONL file like any other important data. `export` gives
  you a portable copy.
- Use separate files for separate agents or contexts, so one agent's
  memory (and mistakes) do not leak into another's.
- Review `explain` chains and tombstones periodically; forgetting is
  auditable by design.
- Never store secrets (passwords, tokens, keys) as claims. MemViva is a
  memory layer, not a secret store.
