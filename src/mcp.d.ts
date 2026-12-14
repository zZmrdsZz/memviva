import type { MemoryStore } from "./index.js";
export declare const MCP_TOOLS: { name: string; description: string; inputSchema: object }[];
export declare function handleMcpMessage(store: MemoryStore, msg: unknown): object | null;
export declare function serveMcp(store: MemoryStore, input?: NodeJS.ReadableStream, output?: NodeJS.WritableStream): unknown;
