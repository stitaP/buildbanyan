import type { Runtime } from "../runtime/runtime.js";
export declare const TARGET = 36;
export interface AndroidInfo {
    package: string;
    publisher: string;
    version: number;
    made: number;
    files: string[];
    size: number;
}
export interface Entry {
    name: string;
    method: number;
    crc: number;
    size: number;
    data: Buffer;
}
export declare function readZip(b: Buffer): Entry[];
export declare const entry: (name: string, data: Buffer) => Entry;
export declare function writeZip(list: Entry[]): Buffer;
/** Where Google's tools and Java are, or what is missing in words a person can act on. */
export declare function findTools(): Promise<{
    jdk: string;
    bt: string;
    jar: string;
}>;
export declare const info: (rt: Runtime, id: string) => AndroidInfo | undefined;
export declare function android(rt: Runtime, id: string, o?: {
    publisher?: string;
    package?: string;
}, say?: (t: string) => void): Promise<AndroidInfo & {
    dir: string;
    notes: string[];
}>;
