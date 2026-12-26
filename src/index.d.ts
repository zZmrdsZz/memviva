export type ClaimStatus = "active" | "superseded" | "forgotten";

export interface Claim {
  id: string;
  subject: string;
  predicate: string;
  value: unknown;
  source: string;
  confidence: number;
  createdAt: string;
  validFrom: string;
  validUntil: string | null;
  supersedes: string[];
  tags: string[];
  status?: ClaimStatus;
}

export interface RememberInput {
  subject: string;
  predicate: string;
  value: unknown;
  source?: string;
  confidence?: number;
  tags?: string[];
  validFrom?: string;
  validUntil?: string | null;
  id?: string;
  createdAt?: string;
}

export interface Tombstone {
  type: "tombstone";
  id: string;
  target: string;
  reason: string;
  source: string;
  createdAt: string;
}

export interface ExplainResult {
  claim: Claim;
  status: ClaimStatus;
  chain: Claim[];
  supersededBy: Claim[];
  tombstone: Tombstone | null;
}

export declare class MemoryStore {
  constructor(options?: { file?: string });
  readonly file: string | null;
  remember(input: RememberInput): Claim;
  recall(query: string, options?: { limit?: number; subject?: string; tag?: string; includeExpired?: boolean }): { claim: Claim; score: number }[];
  forget(id: string, options?: { reason?: string; source?: string }): Tombstone;
  explain(id: string): ExplainResult;
  list(options?: { status?: ClaimStatus }): Claim[];
  stats(): {
    total: number;
    active: number;
    superseded: number;
    forgotten: number;
    tombstones: number;
    subjects: Record<string, number>;
    tags: Record<string, number>;
    oldest: string | null;
    newest: string | null;
  };
  exportJSONL(): string;
  importJSONL(text: string): { imported: number; skipped: number };
  buildContext(query: string, options?: { tokenBudget?: number; limit?: number }): string;
}

export declare const VERSION: string;
export declare function normalize(text: unknown): string;
export declare function tokenize(text: unknown): string[];
export default MemoryStore;
