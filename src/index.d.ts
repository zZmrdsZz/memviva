export type ClaimStatus = "active" | "superseded" | "forgotten";
export interface ClaimLink { rel: string; target: string }
export interface Claim {
  id: string; subject: string; predicate: string; value: unknown;
  source: string; confidence: number; createdAt: string;
  validFrom: string; validUntil: string | null;
  supersedes: string[]; tags: string[]; namespace: string; links: ClaimLink[];
  prevHash?: string | null; hash?: string; reaffirmations?: number; status?: ClaimStatus;
}
export interface RememberInput {
  subject: string; predicate: string; value: unknown;
  source?: string; confidence?: number; tags?: string[];
  namespace?: string; links?: ClaimLink[];
  validFrom?: string; validUntil?: string | null; id?: string; createdAt?: string;
}
export interface Tombstone {
  type: "tombstone"; id: string; target: string; reason: string;
  source: string; createdAt: string; prevHash?: string | null; hash?: string;
}
export interface Reaffirmation {
  type: "reaffirm"; id: string; target: string; source: string;
  confidence: number; tags: string[]; createdAt: string;
}
export interface ExplainResult {
  claim: Claim; status: ClaimStatus; chain: Claim[];
  supersededBy: Claim[]; tombstone: Tombstone | null; reaffirmations: Reaffirmation[];
}
export interface RecallOptions {
  limit?: number; offset?: number; subject?: string; predicate?: string;
  source?: string; tag?: string; tagsAll?: string[]; namespace?: string;
  minConfidence?: number; since?: string; until?: string; asOf?: string;
  includeExpired?: boolean; sort?: "relevance" | "recency" | "confidence"; decayDays?: number;
}
export interface Stats {
  total: number; active: number; superseded: number; forgotten: number;
  tombstones: number; subjects: Record<string, number>; tags: Record<string, number>;
  namespaces: Record<string, number>; sources: Record<string, number>;
  expired: number; reaffirmations: number; events: number;
  oldest: string | null; newest: string | null;
}
export declare class MemoryStore {
  constructor(options?: { file?: string; lock?: boolean; namespace?: string });
  readonly file: string | null;
  readonly warnings: string[];
  remember(input: RememberInput): Claim;
  rememberMany(inputs: RememberInput[]): Claim[];
  update(id: string, patch?: Partial<RememberInput>): Claim;
  recall(query: string, options?: RecallOptions): { claim: Claim; score: number }[];
  search(query: string, options?: RecallOptions): { claim: Claim; score: number }[];
  forget(id: string, options?: { reason?: string; source?: string }): Tombstone;
  forgetMany(ids: string[], options?: { reason?: string; source?: string }): Tombstone[];
  forgetWhere(filter?: { namespace?: string; subject?: string; tag?: string; minConfidence?: number; olderThanDays?: number }, options?: { reason?: string; source?: string }): Tombstone[];
  explain(id: string): ExplainResult;
  related(id: string, options?: { depth?: number }): { claim: Claim; depth: number }[];
  list(options?: { status?: ClaimStatus; namespace?: string; subject?: string; tag?: string; validAt?: string; limit?: number; offset?: number; order?: "asc" | "desc" }): Claim[];
  timeline(options?: { limit?: number; since?: string; until?: string; namespace?: string }): unknown[];
  history(subject: string, predicate?: string, options?: { namespace?: string }): Claim[];
  conflicts(): { subject: string; predicate: string; namespace: string; claims: Claim[] }[];
  review(options?: { staleDays?: number; minConfidence?: number; namespace?: string }): {
    stale: Claim[]; lowConfidence: Claim[]; expired: Claim[];
    conflicts: ReturnType<MemoryStore["conflicts"]>; duplicates: Claim[][];
  };
  stats(): Stats;
  verify(): { ok: boolean; verified: number; legacy: number; problems: { index: number; id: string; problem: string }[]; warnings: string[] };
  doctor(): { ok: boolean; integrity: ReturnType<MemoryStore["verify"]>; orphanTombstones: number; brokenSupersedes: number; brokenLinks: number; conflicts: number; stats: Stats };
  compact(): { events: number; compacted: boolean };
  backup(path: string): { path: string; events: number };
  exportJSONL(): string;
  importJSONL(text: string): { imported: number; skipped: number };
  exportJSON(): string;
  importJSON(text: string): { imported: number; skipped: number };
  exportMarkdown(options?: { status?: ClaimStatus; namespace?: string }): string;
  exportCSV(options?: { status?: ClaimStatus; namespace?: string }): string;
  importMarkdown(text: string, options?: { subject?: string; source?: string; namespace?: string; tags?: string[] }): { imported: number };
  merge(other: string | MemoryStore): { imported: number; skipped: number };
  exportEncrypted(passphrase: string): string;
  importEncrypted(text: string, passphrase: string): { imported: number; skipped: number };
  buildContext(query: string, options?: {
    tokenBudget?: number; limit?: number; namespace?: string; recent?: number;
    boot?: boolean; format?: "markdown" | "plain" | "json";
    groupBySubject?: boolean; includeIds?: boolean;
  }): string;
  episode(summary: string, options?: { subject?: string; source?: string; namespace?: string; tags?: string[]; links?: ClaimLink[] }): Claim;
  setProfile(patch?: Record<string, unknown>): Record<string, unknown>;
  getProfile(): Record<string, unknown>;
  addGoal(input: { title: string; description?: string; deadline?: string; namespace?: string; progress?: number }): Record<string, unknown>;
  listGoals(options?: { status?: string; namespace?: string }): Record<string, unknown>[];
  updateGoal(id: string, patch?: Record<string, unknown>): Record<string, unknown>;
  completeGoal(id: string): Record<string, unknown>;
  addTask(input: { title: string; goalId?: string; due?: string; priority?: string; namespace?: string }): Record<string, unknown>;
  listTasks(options?: { status?: string; goalId?: string; namespace?: string }): Record<string, unknown>[];
  updateTask(id: string, patch?: Record<string, unknown>): Record<string, unknown>;
  completeTask(id: string): Record<string, unknown>;
  registerSkill(input: { name: string; instructions: string; description?: string; trigger?: string }): Record<string, unknown>;
  listSkills(): Record<string, unknown>[];
  getSkill(name: string): Record<string, unknown> | null;
  addRoutine(input: { name: string; schedule: string; action?: string; enabled?: boolean; namespace?: string }): Record<string, unknown>;
  listRoutines(): Record<string, unknown>[];
  dueRoutines(now?: Date): Record<string, unknown>[];
  setPolicy(input: { action: string; decision: "allow" | "deny" | "ask"; note?: string }): Record<string, unknown>;
  listPolicies(): Record<string, unknown>[];
  checkPolicy(action: string): { action: string; decision: "allow" | "deny" | "ask"; source: string };
  logAudit(action: string, details?: Record<string, unknown>): Record<string, unknown>;
  auditLog(options?: { limit?: number }): Record<string, unknown>[];
  identityPack(options?: { query?: string; tokenBudget?: number; namespace?: string }): Record<string, unknown>;
  exportIdentity(options?: { query?: string; tokenBudget?: number; namespace?: string }): string;
  importIdentity(text: string): { imported: number };
  bootContext(query?: string, options?: { tokenBudget?: number; recent?: number; namespace?: string }): string;
  extract(text: string, options?: { endpoint?: string; apiKey?: string; model?: string; source?: string; namespace?: string; fetchImpl?: typeof fetch }): Promise<Claim[]>;
}
export declare const VERSION: string;
export declare function normalize(text: unknown): string;
export declare function tokenize(text: unknown): string[];
export declare function stem(word: string): string;
export declare function hashEvent(event: unknown): string;
export declare function validateEvent(event: unknown): string | null;
export default MemoryStore;
