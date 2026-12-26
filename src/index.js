// MemViva — open, portable, local-first memory for AI agents.
// Zero runtime dependencies. Plain JSONL on disk, auditable by design.
//
// Core idea: memory is a log of *claims*, not a blob of text. Every claim
// carries provenance (source), confidence and validity. When a new claim
// contradicts an active one (same subject + predicate, different value),
// the old claim is explicitly superseded — never silently overwritten.
// Forgetting writes an auditable tombstone instead of erasing history.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

/**
 * @typedef {Object} Claim
 * @property {string} id
 * @property {string} subject
 * @property {string} predicate
 * @property {*} value - any JSON value
 * @property {string} source - provenance: who/what asserted this
 * @property {number} confidence - 0..1
 * @property {string} createdAt - ISO timestamp
 * @property {string} validFrom - ISO timestamp
 * @property {string|null} validUntil - ISO timestamp or null
 * @property {string[]} supersedes - ids of claims this one replaces
 * @property {string[]} tags
 * @property {"active"|"superseded"|"forgotten"} [status] - derived, present on reads
 */

/** Normalize text for matching: lowercase, strip diacritics. */
export function normalize(text) {
  return String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Tokenize into words for lexical (BM25-like) ranking. */
export function tokenize(text) {
  return normalize(text).split(/[^a-z0-9]+/).filter((t) => t.length > 1);
}

function valueKey(value) {
  return typeof value === "string" ? `s:${normalize(value)}` : `j:${JSON.stringify(value)}`;
}

function claimText(claim) {
  const value = typeof claim.value === "string" ? claim.value : JSON.stringify(claim.value);
  return `${claim.subject} ${claim.predicate} ${value} ${(claim.tags || []).join(" ")} ${claim.source}`;
}

function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}

export class MemoryStore {
  /**
   * @param {{file?: string}} [options] - omit `file` for in-memory mode.
   *   With a file, claims/tombstones are appended as JSONL (one event per
   *   line) and reloaded on construction. Single-writer by design (v0.1).
   */
  constructor(options = {}) {
    this.file = options.file || null;
    /** @type {Map<string, Claim>} */
    this.claims = new Map();
    /** @type {Map<string, Object>} target claim id -> tombstone */
    this.tombstones = new Map();
    /** @type {Object[]} events in append order (claims + tombstones) */
    this.events = [];
    if (this.file && existsSync(this.file)) {
      const lines = readFileSync(this.file, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (!line.trim()) return;
        let event;
        try { event = JSON.parse(line); }
        catch { throw new Error(`MemViva: corrupt JSONL at ${this.file}:${i + 1}`); }
        this.#ingest(event);
      });
    }
  }

  #ingest(event) {
    if (event.type === "tombstone") {
      if (!this.tombstones.has(event.target)) {
        this.tombstones.set(event.target, event);
        this.events.push(event);
      }
      return false;
    }
    if (!event.id || this.claims.has(event.id)) return false;
    this.claims.set(event.id, event);
    this.events.push(event);
    return true;
  }

  #append(event) {
    this.#ingest(event);
    if (this.file) {
      mkdirSync(dirname(this.file) || ".", { recursive: true });
      appendFileSync(this.file, JSON.stringify(event) + "\n", "utf8");
    }
  }

  #statusOf(claim) {
    if (this.tombstones.has(claim.id)) return "forgotten";
    for (const other of this.claims.values()) {
      if ((other.supersedes || []).includes(claim.id) && !this.tombstones.has(other.id)) {
        return "superseded";
      }
    }
    return "active";
  }

  #withStatus(claim) {
    return { ...claim, status: this.#statusOf(claim) };
  }

  #isCurrentlyValid(claim, now = new Date()) {
    if (claim.validFrom && new Date(claim.validFrom) > now) return false;
    if (claim.validUntil && new Date(claim.validUntil) <= now) return false;
    return true;
  }

  /**
   * Remember a claim. If an active claim with the same subject+predicate
   * holds a different value, the new claim explicitly supersedes it.
   * Re-remembering the identical active claim returns the existing one.
   * @returns {Claim} the stored claim (with derived status)
   */
  remember(input) {
    if (!input || typeof input !== "object") throw new TypeError("remember: claim object required");
    const subject = String(input.subject ?? "").trim();
    const predicate = String(input.predicate ?? "").trim();
    if (!subject) throw new TypeError("remember: subject is required");
    if (!predicate) throw new TypeError("remember: predicate is required");
    if (input.value === undefined || input.value === null || input.value === "") {
      throw new TypeError("remember: value is required");
    }
    const confidence = input.confidence === undefined ? 1 : Number(input.confidence);
    if (!(confidence >= 0 && confidence <= 1)) throw new TypeError("remember: confidence must be 0..1");

    const key = `${normalize(subject)}|${normalize(predicate)}`;
    const supersedes = [];
    for (const existing of this.claims.values()) {
      if (`${normalize(existing.subject)}|${normalize(existing.predicate)}` !== key) continue;
      if (this.#statusOf(existing) !== "active") continue;
      if (valueKey(existing.value) === valueKey(input.value)) {
        return this.#withStatus(existing); // identical claim already active: dedupe
      }
      supersedes.push(existing.id); // contradiction: explicit supersession
    }

    const now = new Date().toISOString();
    const claim = {
      id: input.id || randomUUID(),
      subject,
      predicate,
      value: input.value,
      source: String(input.source ?? "unknown"),
      confidence,
      createdAt: input.createdAt || now,
      validFrom: input.validFrom || input.createdAt || now,
      validUntil: input.validUntil || null,
      supersedes,
      tags: Array.isArray(input.tags) ? input.tags.map(String) : [],
    };
    this.#append(claim);
    return this.#withStatus(claim);
  }

  /**
   * Recall active, currently-valid claims ranked by BM25-like lexical
   * relevance, weighted by confidence. No embeddings, no server.
   * @returns {{claim: Claim, score: number}[]}
   */
  recall(query, options = {}) {
    const limit = options.limit ?? 10;
    const now = new Date();
    const pool = [...this.claims.values()].filter(
      (c) => this.#statusOf(c) === "active" &&
        (options.includeExpired || this.#isCurrentlyValid(c, now)) &&
        (!options.subject || normalize(c.subject) === normalize(options.subject)) &&
        (!options.tag || (c.tags || []).some((t) => normalize(t) === normalize(options.tag))),
    );
    const terms = [...new Set(tokenize(query ?? ""))];
    if (terms.length === 0) {
      return pool
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit)
        .map((claim) => ({ claim: this.#withStatus(claim), score: 0 }));
    }
    const docs = pool.map((claim) => ({ claim, tokens: tokenize(claimText(claim)) }));
    const avgLen = docs.reduce((s, d) => s + d.tokens.length, 0) / Math.max(docs.length, 1);
    const k1 = 1.2, b = 0.75;
    const scored = docs.map(({ claim, tokens }) => {
      const freq = new Map();
      for (const t of tokens) freq.set(t, (freq.get(t) || 0) + 1);
      let score = 0;
      for (const term of terms) {
        const tf = freq.get(term) || 0;
        if (!tf) continue;
        const df = docs.filter((d) => d.tokens.includes(term)).length;
        const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / (avgLen || 1))));
      }
      score *= 0.5 + 0.5 * (claim.confidence ?? 1);
      return { claim: this.#withStatus(claim), score: Number(score.toFixed(4)) };
    });
    return scored
      .filter((r) => r.score > 0)
      .sort((a, b2) => b2.score - a.score || b2.claim.createdAt.localeCompare(a.claim.createdAt))
      .slice(0, limit);
  }

  /**
   * Forget a claim by writing an auditable tombstone. History is kept;
   * the claim stops being recalled. Idempotent.
   */
  forget(id, options = {}) {
    const claim = this.claims.get(id);
    if (!claim) throw new Error(`forget: unknown claim id ${id}`);
    if (this.tombstones.has(id)) return this.tombstones.get(id);
    const tombstone = {
      type: "tombstone",
      id: randomUUID(),
      target: id,
      reason: String(options.reason ?? ""),
      source: String(options.source ?? "unknown"),
      createdAt: new Date().toISOString(),
    };
    this.#append(tombstone);
    return tombstone;
  }

  /** Explain a claim: provenance, status, supersession chain, tombstone. */
  explain(id) {
    const claim = this.claims.get(id);
    if (!claim) throw new Error(`explain: unknown claim id ${id}`);
    const chain = [];
    const seen = new Set();
    const walk = (c) => {
      for (const prevId of c.supersedes || []) {
        if (seen.has(prevId)) continue;
        seen.add(prevId);
        const prev = this.claims.get(prevId);
        if (prev) { chain.push(this.#withStatus(prev)); walk(prev); }
      }
    };
    walk(claim);
    const supersededBy = [...this.claims.values()]
      .filter((c) => (c.supersedes || []).includes(id))
      .map((c) => this.#withStatus(c));
    return {
      claim: this.#withStatus(claim),
      status: this.#statusOf(claim),
      chain, // ancestors this claim replaced, newest first
      supersededBy,
      tombstone: this.tombstones.get(id) || null,
    };
  }

  /** List claims, optionally filtered by derived status. */
  list(options = {}) {
    return [...this.claims.values()]
      .map((c) => this.#withStatus(c))
      .filter((c) => !options.status || c.status === options.status)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /**
   * Memory overview: counts by status, tombstones, claims per subject
   * and per tag (most frequent first), and the oldest/newest claim
   * timestamps (null when empty). Additive: the original four counts
   * keep their names and meaning.
   */
  stats() {
    const all = this.list(); // sorted by createdAt, oldest first
    const countBy = (values) => {
      const counts = new Map();
      for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
      return Object.fromEntries(
        [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      );
    };
    return {
      total: all.length,
      active: all.filter((c) => c.status === "active").length,
      superseded: all.filter((c) => c.status === "superseded").length,
      forgotten: all.filter((c) => c.status === "forgotten").length,
      tombstones: this.tombstones.size,
      subjects: countBy(all.map((c) => c.subject)),
      tags: countBy(all.flatMap((c) => c.tags || [])),
      oldest: all.length ? all[0].createdAt : null,
      newest: all.length ? all[all.length - 1].createdAt : null,
    };
  }

  /** Export the full event log (claims + tombstones) as portable JSONL. */
  exportJSONL() {
    return this.events.map((e) => JSON.stringify(e)).join("\n") + (this.events.length ? "\n" : "");
  }

  /**
   * Import JSONL produced by exportJSONL (or any MemViva-compatible log).
   * Preserves ids, supersession and tombstones; duplicates are skipped.
   * @returns {{imported: number, skipped: number}}
   */
  importJSONL(text) {
    let imported = 0, skipped = 0;
    for (const line of String(text).split("\n")) {
      if (!line.trim()) continue;
      let event;
      try { event = JSON.parse(line); } catch { skipped++; continue; }
      const valid = event && typeof event === "object" && event.id &&
        (event.type === "tombstone" ? event.target : event.subject && event.predicate && event.value !== undefined);
      if (!valid) { skipped++; continue; }
      if (event.type !== "tombstone") {
        const createdAt = event.createdAt || new Date().toISOString();
        event = {
          id: event.id, subject: event.subject, predicate: event.predicate, value: event.value,
          source: event.source ?? "unknown", confidence: event.confidence ?? 1,
          createdAt, validFrom: event.validFrom || createdAt, validUntil: event.validUntil ?? null,
          supersedes: Array.isArray(event.supersedes) ? event.supersedes : [],
          tags: Array.isArray(event.tags) ? event.tags : [],
        };
      }
      const before = this.events.length;
      this.#append(event);
      if (this.events.length > before) imported++; else skipped++;
    }
    return { imported, skipped };
  }

  /**
   * Build a prompt-ready context block from recalled claims, respecting an
   * approximate token budget (chars/4). Works with any LLM.
   */
  buildContext(query, options = {}) {
    const tokenBudget = options.tokenBudget ?? 500;
    const header = "## Memory (MemViva)\nFacts recalled with provenance. Prefer newer claims when they conflict.\n";
    let out = header;
    for (const { claim } of this.recall(query, { limit: options.limit ?? 50 })) {
      const value = typeof claim.value === "string" ? claim.value : JSON.stringify(claim.value);
      const line = `- ${claim.subject} ${claim.predicate}: ${value} (source: ${claim.source}, confidence: ${claim.confidence}, since: ${String(claim.validFrom).slice(0, 10)})\n`;
      if (estimateTokens(out + line) > tokenBudget) break;
      out += line;
    }
    return estimateTokens(out) <= tokenBudget ? out : out.slice(0, tokenBudget * 4);
  }
}

export { VERSION } from "./version.js";
export default MemoryStore;
