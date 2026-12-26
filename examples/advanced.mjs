// MemViva v0.2 advanced tour: namespaces, links, bi-temporal recall,
// hygiene, encrypted backup and integrity verification.
import { MemoryStore } from "../src/index.js";

const mem = new MemoryStore(); // in-memory; pass { file: "./memory.jsonl" } to persist

// Namespaces isolate scopes (user / project / session / agent).
mem.remember({ subject: "user", predicate: "name", value: "Ana", tags: ["identity"], namespace: "user" });
mem.remember({ subject: "app", predicate: "theme", value: "dark", namespace: "project-a" });
mem.remember({ subject: "app", predicate: "theme", value: "light", namespace: "project-b" });

// Links build a small graph on top of claims.
const project = mem.remember({ subject: "Aurora", predicate: "deadline", value: "March", namespace: "project-a" });
mem.remember({
  subject: "Ana", predicate: "works on", value: "Aurora", namespace: "project-a",
  links: [{ rel: "works-on", target: project.id }],
});
console.log("related to Aurora:", mem.related(project.id).map((r) => r.claim.subject));

// Bi-temporal: what was believed true back then?
mem.remember({ subject: "Ana", predicate: "role", value: "intern", createdAt: "2024-01-01T00:00:00Z" });
mem.remember({ subject: "Ana", predicate: "role", value: "senior", createdAt: "2026-01-01T00:00:00Z" });
console.log("role in 2025:", mem.recall("Ana role", { asOf: "2025-06-01T00:00:00Z" })[0].claim.value);
console.log("role now:", mem.recall("Ana role")[0].claim.value);

// Boot pack: identity claims are always in the context block.
console.log(mem.buildContext("theme", { namespace: "project-a", tokenBudget: 300 }));

// Hygiene + integrity.
console.log("review:", JSON.stringify({
  conflicts: mem.review().conflicts.length,
  lowConfidence: mem.review().lowConfidence.length,
}));
console.log("doctor ok:", mem.doctor().ok, "| verified events:", mem.verify().verified);

// Encrypted backup (passphrase held by the user).
const box = mem.exportEncrypted("correct horse battery staple");
const restored = new MemoryStore();
restored.importEncrypted(box, "correct horse battery staple");
console.log("restored claims:", restored.stats().total);
