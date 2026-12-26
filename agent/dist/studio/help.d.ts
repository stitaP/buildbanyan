import type { Runtime } from "../runtime/runtime.js";
export declare const DOS: string[];
export declare const SIZES: Record<string, {
    w: number;
    h: number;
    k: number;
}>;
export declare const nearby: (u: string) => boolean;
export declare function validHelp(rt: Runtime, s: any): void;
export interface Shot {
    file: string;
    at: number;
}
/** Film the steps. Gives back the finished video's place, how long it is, and a note for the person. */
export declare function filmHelp(rt: Runtime, dir: string, s: any, progress?: (t: string) => void): Promise<{
    file: string;
    seconds: number;
    note: string;
}>;
