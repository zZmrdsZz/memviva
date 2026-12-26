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
  stats                      counts by status/subject/tag, oldest/newest
  export [path]              write JSONL to path or stdout
  import <path|->            import JSONL from file or stdin
  demo                       run a self-contained in-memory demo
  serve-mcp                  serve MCP tools over stdio (remember/recall/forget/explain/stats)

Options:
  --file PATH   memory JSONL file (default: $MEMVIVA_FILE or ./memviva.jsonl)
  --json        machine-readable JSON output
  --version     print version and exit
  --help        this help

Models are interchangeable. Memory is identity. Keep yours in a file you own.`;

function parseArgs(argv) {
  const flags = {}, positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      if (key === "json" || key === "help" || key === "version") flags[key] = true;
      else flags[key] = argv[++i];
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
  const [command, ...rest] = process.argv.slice(2);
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
      });
      print(claim, flags.json, fmtClaim(claim));
      break;
    }
    case "recall": {
      const results = mem.recall(positional.join(" "), {
        limit: flags.limit ? Number(flags.limit) : undefined,
        subject: flags.subject, tag: flags.tag,
      });
      print(results, flags.json,
        results.length ? results.map((r) => `score=${r.score}\n${fmtClaim(r.claim)}`).join("\n") : "(no matching active claims)");
      break;
    }
    case "list": {
      const claims = mem.list({ status: flags.status });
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
      const jsonl = mem.exportJSONL();
      if (positional[0]) {
        writeFileSync(positional[0], jsonl);
        const s = mem.stats();
        const events = s.total + s.tombstones;
        if (flags.json) console.error(JSON.stringify({ exported: events, claims: s.total, tombstones: s.tombstones, path: positional[0] }));
        else console.error(`exported ${events} events (${s.total} claims + ${s.tombstones} tombstones) to ${positional[0]}`);
      } else process.stdout.write(jsonl);
      break;
    }
    case "import": {
      const text = positional[0] === "-" || !positional[0]
        ? readFileSync(0, "utf8")
        : readFileSync(positional[0], "utf8");
      const result = mem.importJSONL(text);
      print(result, flags.json, `imported=${result.imported} skipped=${result.skipped}`);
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
