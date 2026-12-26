#!/usr/bin/env node
// MemViva CLI — remember / recall / list / forget / explain / export / import / demo / serve-mcp
import { readFileSync, writeFileSync } from "node:fs";
import { MemoryStore } from "../src/index.js";
import { serveMcp } from "../src/mcp.js";
import { VERSION } from "../src/version.js";

const HELP = `MemViva v${VERSION} — open, portable, local-first memory for AI agents

Usage: memviva <command> [options]

Commands:
  remember --subject S --predicate P --value V [--source SRC] [--confidence 0..1] [--tags a,b]
  recall <query...> [--limit N] [--subject S] [--tag T]
  list [--status active|superseded|forgotten]
  forget <claim-id> [--reason R] [--source SRC]
  explain <claim-id>
  stats                      counts by status/subject/tag/namespace, oldest/newest
  timeline [--limit N]       chronological event log
  history <subject> [predicate]
  related <claim-id>         graph neighbourhood (links, chain, same subject)
  update <claim-id> --value V
  conflicts                  active contradictions (after imports/merges)
  review                     stale / low-confidence / expired / conflicts
  doctor                     integrity (hash chain), orphans, broken chains
  verify                     alias of doctor
  compact                    rewrite file without duplicate lines
  backup <path> [--encrypt]  copy memory (optionally AES-256-GCM encrypted)
  restore <path> [--encrypt] import a backup (encrypted needs MEMVIVA_PASSPHRASE)
  merge <path>               merge another JSONL memory into this one
  export [path] [--format jsonl|md|csv|json]
  import <path|-> [--format jsonl|json|md]
  extract <path|->           extract facts with YOUR LLM (MEMVIVA_LLM_ENDPOINT/API_KEY/MODEL)
  hook session-start         print boot context for coding-agent hooks
  hook capture               read hook JSON on stdin, store an episode claim
  init                       create the memory file + print MCP config snippet
  demo                       run a self-contained in-memory demo
  serve-mcp                  serve MCP tools over stdio (12 tools)

Options:
  --file PATH   memory JSONL file (default: $MEMVIVA_FILE or ./memviva.jsonl)
  --namespace N scope claims (user/project/session/agent)
  --encrypt     encrypted backup/restore (passphrase via $MEMVIVA_PASSPHRASE)
  --json        machine-readable JSON output
  --version     print version and exit
  --help        this help

Models are interchangeable. Memory is identity. Keep yours in a file you own.`;

const BOOLEAN_FLAGS = new Set(["json", "help", "version", "encrypt"]);
const KNOWN_FLAGS = new Set(["json","help","version","encrypt","file","subject","predicate","value","source",
  "confidence","tags","limit","offset","status","reason","namespace","format","since","until","tag",
  "min-confidence","as-of","sort","depth","budget","query"]);

function parseArgs(argv) {
  const flags = {}, positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") { positional.push(...argv.slice(i + 1)); break; }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const key = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      if (!KNOWN_FLAGS.has(key)) throw new Error(`unknown flag --${key} (see --help)`);
      if (BOOLEAN_FLAGS.has(key)) flags[key] = true;
      else if (eq !== -1) flags[key] = arg.slice(eq + 1);
      else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) throw new Error(`flag --${key} needs a value`);
        flags[key] = next; i++;
      }
    } else positional.push(arg);
  }
  return { flags, positional };
}

function print(data, json, human) {
  console.log(json ? JSON.stringify(data, null, 2) : human);
}

function fmtClaim(c) {
  const value = typeof c.value === "string" ? c.value : JSON.stringify(c.value);
  return `[${c.status}] ${c.subject} ${c.predicate}: ${value}\n  id=${c.id} source=${c.source} confidence=${c.confidence} since=${String(c.validFrom).slice(0, 10)}${c.supersedes?.length ? ` supersedes=${c.supersedes.join(",")}` : ""}`;
}

function demo() {
  const mem = new MemoryStore();
  console.log("MemViva demo (in-memory, fictional data)\n");
  mem.remember({ subject: "Ana", predicate: "lives in", value: "Recife", source: "chat-2026-01", confidence: 0.9, tags: ["profile"] });
  mem.remember({ subject: "Ana", predicate: "favorite editor", value: "VS Code", source: "chat-2026-01", tags: ["tools"] });
  mem.remember({ subject: "Project Aurora", predicate: "deadline", value: "March", source: "planning-doc", tags: ["work"] });
  const moved = mem.remember({ subject: "Ana", predicate: "lives in", value: "Fortaleza", source: "chat-2026-06", confidence: 0.95, tags: ["profile"] });
  console.log("Ana moved — contradiction handled by explicit supersession, nothing overwritten:");
  console.log(fmtClaim(moved) + "\n");
  console.log('recall "where does Ana live":');
  for (const r of mem.recall("Ana lives")) console.log(`  score=${r.score} ${r.claim.subject} ${r.claim.predicate}: ${r.claim.value}`);
  console.log("\nexplain (provenance + chain):");
  const ex = mem.explain(moved.id);
  console.log(`  current: ${ex.claim.value} (source: ${ex.claim.source})`);
  for (const prev of ex.chain) console.log(`  replaced: ${prev.value} (source: ${prev.source}, status: ${prev.status})`);
  console.log("\nbuildContext for any LLM:\n" + mem.buildContext("Ana editor project deadline", { tokenBudget: 200 }));
  console.log("stats:", JSON.stringify(mem.stats()));
}

async function main() {
  // Allow global flags before the command: memviva --file x.jsonl recall ...
  const argv = process.argv.slice(2);
  const pre = [];
  while (argv.length && argv[0].startsWith("--") && argv[0] !== "--help" && argv[0] !== "--version") {
    pre.push(argv.shift());
    if (!pre[pre.length - 1].includes("=") && argv.length && !argv[0].startsWith("--")) pre.push(argv.shift());
  }
  const [command, ...rest0] = argv;
  const rest = [...rest0, ...pre];
  const { flags, positional } = parseArgs(rest);
  if (command === "--version" || command === "-v" || flags.version) {
    console.log(VERSION);
    return;
  }
  if (!command || command === "--help" || command === "help" || flags.help) {
    console.log(HELP);
    return;
  }
  if (command === "demo") return demo();

  const file = flags.file || process.env.MEMVIVA_FILE || "./memviva.jsonl";
  const mem = new MemoryStore({ file });

  switch (command) {
    case "remember": {
      const claim = mem.remember({
        subject: flags.subject || positional[0],
        predicate: flags.predicate || positional[1],
        value: flags.value ?? positional.slice(2).join(" "),
        source: flags.source || "cli",
        confidence: flags.confidence === undefined ? undefined : Number(flags.confidence),
        tags: flags.tags ? flags.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
        namespace: flags.namespace,
      });
      print(claim, flags.json, fmtClaim(claim));
      break;
    }
    case "recall": {
      const results = mem.recall(positional.join(" "), {
        limit: flags.limit ? Number(flags.limit) : undefined,
        offset: flags.offset ? Number(flags.offset) : undefined,
        subject: flags.subject, predicate: flags.predicate, tag: flags.tag,
        namespace: flags.namespace, source: flags.source,
        minConfidence: flags["min-confidence"] ? Number(flags["min-confidence"]) : undefined,
        asOf: flags["as-of"], sort: flags.sort,
      });
      print(results, flags.json,
        results.length ? results.map((r) => `score=${r.score}\n${fmtClaim(r.claim)}`).join("\n") : "(no matching active claims)");
      break;
    }
    case "list": {
      const claims = mem.list({ status: flags.status, namespace: flags.namespace, subject: flags.subject, tag: flags.tag, limit: flags.limit ? Number(flags.limit) : undefined, offset: flags.offset ? Number(flags.offset) : undefined });
      print(claims, flags.json, claims.length ? claims.map(fmtClaim).join("\n") : "(empty)");
      break;
    }
    case "forget": {
      const tombstone = mem.forget(positional[0], { reason: flags.reason || "", source: flags.source || "cli" });
      print(tombstone, flags.json, `forgotten: ${tombstone.target} (tombstone ${tombstone.id}, reason: ${tombstone.reason || "-"})`);
      break;
    }
    case "explain": {
      const ex = mem.explain(positional[0]);
      const human = [
        fmtClaim(ex.claim),
        ...ex.chain.map((c) => `  replaced -> ${fmtClaim(c)}`),
        ...ex.supersededBy.map((c) => `  superseded by -> ${fmtClaim(c)}`),
        ex.tombstone ? `  tombstone: ${ex.tombstone.id} reason=${ex.tombstone.reason || "-"} source=${ex.tombstone.source}` : "",
      ].filter(Boolean).join("\n");
      print(ex, flags.json, human);
      break;
    }
    case "stats": {
      const s = mem.stats();
      const top = (obj) => Object.entries(obj).map(([k, n]) => `${k}=${n}`).join(", ") || "-";
      print(s, flags.json, [
        `claims: ${s.total} (active=${s.active} superseded=${s.superseded} forgotten=${s.forgotten}) tombstones=${s.tombstones}`,
        `subjects: ${top(s.subjects)}`,
        `tags: ${top(s.tags)}`,
        `oldest: ${s.oldest || "-"}  newest: ${s.newest || "-"}`,
      ].join("\n"));
      break;
    }
    case "export": {
      const format = flags.format || "jsonl";
      const data = format === "md" ? mem.exportMarkdown({ namespace: flags.namespace })
        : format === "csv" ? mem.exportCSV({ namespace: flags.namespace })
        : format === "json" ? mem.exportJSON()
        : mem.exportJSONL();
      if (positional[0]) {
        writeFileSync(positional[0], data);
        if (format === "jsonl") {
          const st = mem.stats();
          if (flags.json) console.error(JSON.stringify({ exported: st.total + st.tombstones, claims: st.total, tombstones: st.tombstones, path: positional[0] }));
          else console.error(`exported ${st.total + st.tombstones} events (${st.total} claims + ${st.tombstones} tombstones) to ${positional[0]}`);
        } else console.error(`exported ${format} to ${positional[0]}`);
      } else process.stdout.write(data.endsWith("\n") ? data : data + "\n");
      break;
    }
    case "import": {
      const text = positional[0] === "-" || !positional[0]
        ? readFileSync(0, "utf8")
        : readFileSync(positional[0], "utf8");
      const format = flags.format || (positional[0]?.endsWith(".md") ? "md" : positional[0]?.endsWith(".json") ? "json" : "jsonl");
      const result = format === "md" ? mem.importMarkdown(text, { namespace: flags.namespace, subject: flags.subject })
        : format === "json" ? mem.importJSON(text)
        : mem.importJSONL(text);
      print(result, flags.json, `imported=${result.imported} skipped=${result.skipped ?? 0}`);
      break;
    }
    case "timeline": {
      const events = mem.timeline({ limit: flags.limit ? Number(flags.limit) : 50, since: flags.since, until: flags.until, namespace: flags.namespace });
      print(events, flags.json, events.map((e) => e.type === "tombstone"
        ? `${e.createdAt} forget ${e.target} (${e.reason || "-"})`
        : e.type === "reaffirm" ? `${e.createdAt} reaffirm ${e.target} by ${e.source}`
        : `${e.createdAt} ${e.subject} ${e.predicate}: ${typeof e.value === "string" ? e.value : JSON.stringify(e.value)}`).join("\n") || "(empty)");
      break;
    }
    case "history": {
      const claims = mem.history(positional[0] || "", positional[1], { namespace: flags.namespace });
      print(claims, flags.json, claims.length ? claims.map(fmtClaim).join("\n") : "(empty)");
      break;
    }
    case "related": {
      const rel = mem.related(positional[0], { depth: flags.depth ? Number(flags.depth) : 1 });
      print(rel, flags.json, rel.length ? rel.map((r) => `depth=${r.depth} ${fmtClaim(r.claim)}`).join("\n") : "(nothing related)");
      break;
    }
    case "update": {
      const claim = mem.update(positional[0], { value: flags.value, source: flags.source || "cli", confidence: flags.confidence ? Number(flags.confidence) : undefined });
      print(claim, flags.json, fmtClaim(claim));
      break;
    }
    case "conflicts": {
      const conflicts = mem.conflicts();
      print(conflicts, flags.json, conflicts.length
        ? conflicts.map((c) => `${c.subject} ${c.predicate}: ${c.claims.map((x) => JSON.stringify(x.value)).join(" vs ")}`).join("\n")
        : "(no active conflicts)");
      break;
    }
    case "review": {
      const r = mem.review({ namespace: flags.namespace });
      print(r, flags.json, [
        `stale: ${r.stale.length}`, `low-confidence: ${r.lowConfidence.length}`,
        `expired: ${r.expired.length}`, `conflicts: ${r.conflicts.length}`,
        `duplicate groups: ${r.duplicates.length}`,
      ].join("\n"));
      break;
    }
    case "doctor":
    case "verify": {
      const d = mem.doctor();
      print(d, flags.json, [
        `integrity: ${d.integrity.ok ? "ok" : "PROBLEMS"} (verified=${d.integrity.verified} legacy=${d.integrity.legacy})`,
        ...d.integrity.problems.map((p) => `  problem: ${p.id} ${p.problem}`),
        `orphan tombstones: ${d.orphanTombstones}  broken supersedes: ${d.brokenSupersedes}  broken links: ${d.brokenLinks}`,
        `active conflicts: ${d.conflicts}`,
        `claims: ${d.stats.total} (active=${d.stats.active}) events=${d.stats.events}`,
      ].join("\n"));
      if (!d.ok) process.exitCode = 1;
      break;
    }
    case "compact": {
      const r = mem.compact();
      print(r, flags.json, `compacted ${r.events} events`);
      break;
    }
    case "backup": {
      if (!positional[0]) throw new Error("backup: path required");
      if (flags.encrypt) {
        writeFileSync(positional[0], mem.exportEncrypted(process.env.MEMVIVA_PASSPHRASE), { mode: 0o600 });
        console.error(`encrypted backup written to ${positional[0]}`);
      } else {
        const r = mem.backup(positional[0]);
        console.error(`backup of ${r.events} events written to ${r.path}`);
      }
      break;
    }
    case "restore": {
      if (!positional[0]) throw new Error("restore: path required");
      const text = readFileSync(positional[0], "utf8");
      const result = flags.encrypt
        ? mem.importEncrypted(text, process.env.MEMVIVA_PASSPHRASE)
        : mem.importJSONL(text);
      print(result, flags.json, `restored imported=${result.imported} skipped=${result.skipped}`);
      break;
    }
    case "merge": {
      if (!positional[0]) throw new Error("merge: path required");
      const result = mem.merge(readFileSync(positional[0], "utf8"));
      print(result, flags.json, `merged imported=${result.imported} skipped=${result.skipped}`);
      break;
    }
    case "extract": {
      const text = positional[0] === "-" || !positional[0] ? readFileSync(0, "utf8") : readFileSync(positional[0], "utf8");
      const stored = await mem.extract(text, { namespace: flags.namespace, source: flags.source || "llm-extract" });
      print(stored, flags.json, stored.length ? stored.map(fmtClaim).join("\n") : "(no facts extracted)");
      break;
    }
    case "hook": {
      if (positional[0] === "session-start") {
        process.stdout.write(mem.buildContext(flags.query || "current project user preferences", {
          tokenBudget: flags.budget ? Number(flags.budget) : 800, recent: 5, namespace: flags.namespace,
        }));
      } else if (positional[0] === "capture") {
        const raw = readFileSync(0, "utf8");
        let summary = raw.trim();
        try {
          const payload = JSON.parse(raw);
          summary = payload.summary || payload.transcript_summary || payload.message || summary;
        } catch { /* plain text summary */ }
        if (summary) {
          const claim = mem.episode(summary.slice(0, 2000), { namespace: flags.namespace, source: "hook-capture" });
          console.error(`episode stored: ${claim.id}`);
        }
      } else throw new Error("hook: use session-start or capture");
      break;
    }
    case "init": {
      mem.remember({ subject: "memviva", predicate: "initialized", value: new Date().toISOString().slice(0, 10), source: "init", tags: ["identity"] });
      console.log(`memory file ready: ${file}`);
      console.log("MCP config snippet:");
      console.log(JSON.stringify({ mcpServers: { memviva: { command: "npx", args: ["-y", "memviva", "serve-mcp", "--file", file] } } }, null, 2));
      break;
    }
    case "serve-mcp":
      serveMcp(mem);
      break;
    default:
      console.error(`unknown command: ${command}\n\n${HELP}`);
      process.exitCode = 1;
  }
}

main().catch((err) => { console.error(`memviva: ${err.message}`); process.exitCode = 1; });
