// MemViva — basic example.
//
// Run from a checkout of the repository, for example:
//   node examples/basic.mjs
//
// This uses an in-memory store so it leaves no files behind.
// To persist memory, pass a file instead:
//   const mem = new MemoryStore({ file: "./memory.jsonl" });

import { MemoryStore } from "memviva";

const mem = new MemoryStore();

// 1. Remember explicit claims, each with provenance and confidence.
const preference = mem.remember({
  subject: "user",
  predicate: "prefers",
  value: "dark mode in every editor",
  source: "user said so in chat",
  confidence: 0.9,
  tags: ["preferences", "ui"],
});

mem.remember({
  subject: "project:memviva",
  predicate: "goal",
  value: "portable, inspectable memory for AI agents",
  source: "project README",
  confidence: 1,
  tags: ["project"],
});

console.log("Stored claim:", preference.id, preference.status);

// 2. Correcting memory supersedes the old claim instead of erasing it.
const updated = mem.remember({
  subject: "user",
  predicate: "prefers",
  value: "light mode in the editor during the day",
  source: "user corrected this in chat",
  confidence: 0.95,
  tags: ["preferences", "ui"],
});

console.log("Updated claim supersedes:", updated.supersedes);

// 3. Explain shows the chain: what changed, and what replaced what.
const explanation = mem.explain(preference.id);
console.log("Old claim status:", explanation.status);
console.log(
  "Superseded by:",
  explanation.supersededBy.map((claim) => claim.id),
);
// The updated claim's chain holds the ancestors it replaced, newest first:
console.log(
  "Chain:",
  mem.explain(updated.id).chain.map((claim) => claim.value).join(" -> "),
);

// 4. Recall ranks active claims for a query (lexical, BM25-like in v0.1).
const hits = mem.recall("editor preferences", { limit: 5 });
for (const { claim, score } of hits) {
  console.log(`recall ${score.toFixed(3)}  ${claim.subject} ${claim.predicate}: ${claim.value}`);
}

// 5. Build a compact, token-budgeted context block for a prompt.
const context = mem.buildContext("editor preferences", { tokenBudget: 500 });
console.log("\nContext block:\n" + context);

// 6. Forgetting leaves an auditable tombstone, not a silent deletion.
const temporary = mem.remember({
  subject: "user",
  predicate: "temporaryNote",
  value: "this note should be forgotten",
  source: "example",
  confidence: 0.5,
  tags: ["example"],
});
const tombstone = mem.forget(temporary.id, { reason: "example cleanup" });
console.log("\nForgot claim via tombstone:", tombstone.id ?? tombstone);

// 7. List and export/import: the whole memory is portable JSONL text.
console.log(
  "Active claims:",
  mem.list({ status: "active" }).length,
);

const exported = mem.exportJSONL();
const restored = new MemoryStore();
const { imported, skipped } = restored.importJSONL(exported);
console.log(`Export/import round-trip: imported=${imported} skipped=${skipped}`);
