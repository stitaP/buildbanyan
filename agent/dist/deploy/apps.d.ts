import { type Server } from "./deploy.js";
export interface Plan {
    dir: string;
    name: string;
    kind: "site" | "app";
    start: string;
    build: boolean;
    files: string[];
    bytes: number;
    keep: {
        path: string;
        dir: boolean;
    }[];
    data: string[];
    left: string[];
    envNames: string[];
    packages: number;
    trust: boolean;
}
export interface Options {
    name?: string;
    start?: string;
    skip?: string[];
    keep?: string[];
    trust?: boolean;
    build?: boolean;
}
export interface AppInfo {
    name: string;
    kind: string;
    version: string;
    port: number;
    up: boolean;
    address: string;
    walled: boolean;
}
export interface Result {
    ok: boolean;
    back: string;
    port: number;
    walled: boolean;
    first: number;
    log: string;
    linger: boolean;
}
export declare const checkName: (n: string) => string;
export declare const LIMIT = 300000000;
/** Whether Node.js has to be downloaded there first. */
export declare const needsNode: (s: Server) => Promise<boolean>;
/** What would be sent and how it would run. Reads only. */
export declare function plan(folder: string, o?: Options): Plan;
export declare function readEnv(f: string): Record<string, string>;
export declare function describe(p: Plan, there: AppInfo | null, o?: {
    withData?: boolean;
    withEnv?: boolean;
    node?: boolean;
}): string[];
export declare function list(s: Server): Promise<AppInfo[]>;
/** Send it, make it ready beside the version that runs, change over, and go back when the new one does not answer. */
export declare function deploy(s: Server, p: Plan, o?: {
    withData?: boolean;
    withEnv?: boolean;
    say?: (t: string) => void;
}): Promise<Result & {
    version: string;
}>;
/** Why it did not start, when the reason is one we know. */
export declare function hint(log: string, p?: Plan): string;
export declare function rollback(s: Server, name: string): Promise<Result & {
    version: string;
}>;
export declare function power(s: Server, name: string, up: boolean): Promise<void>;
export declare function logs(s: Server, name: string, lines?: number): Promise<string>;
/** Settings of the app, such as its keys. The values travel through SSH's input. An empty value takes the setting away. */
export declare function setEnv(s: Server, name: string, values: Record<string, string>, restart?: boolean): Promise<void>;
export declare function envNames(s: Server, name: string): Promise<string[]>;
export declare function setAddress(s: Server, name: string, domain: string): Promise<number>;
/** The app's data as a file here. The app rests while it is copied. */
export declare function backup(s: Server, name: string, file: string): Promise<number>;
/** Its data and settings stay on the server unless they are to go too. */
export declare function remove(s: Server, name: string, data: boolean): Promise<void>;
