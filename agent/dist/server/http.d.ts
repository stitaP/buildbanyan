import { type IncomingMessage } from "node:http";
import type { Runtime } from "../runtime/runtime.js";
export declare function serverToken(home: string): string;
/** What the local model is doing right now, from its own log: reading the prompt (with %), writing (with tok/s) or idle. */
export declare function modelProgress(home: string): {
    phase: "reading" | "writing" | "idle" | "unknown";
    percent?: number;
    tokens?: number;
    tps?: number;
    model?: string;
};
export interface ServerHandle {
    url: string;
    token: string;
    close(): Promise<void>;
    webhooks: Map<string, (payload: any, req: IncomingMessage) => Promise<any>>;
}
export declare function startServer(rt: Runtime, opts?: {
    host?: string;
    port?: number;
}): Promise<ServerHandle>;
