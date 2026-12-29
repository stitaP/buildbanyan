/** BuildBanyan on a machine that stays on, over SSH. Every step runs as the person's own user there: no administrator rights, no open port. */
import { type ChildProcess } from "node:child_process";
export declare const REPO = "https://github.com/stitaP/buildbanyan";
export interface Server {
    target: string;
    sshPort?: number;
    port: number;
}
export interface Service {
    base_url: string;
    name: string;
    provider: string;
    keyName: string;
    key: string;
}
export interface Facts {
    os: string;
    arch: string;
    distro: string;
    freeMB: number;
    memMB: number;
    git: boolean;
    fetcher: string;
    node: string;
    nodeVersion: string;
    systemd: boolean;
    musl: boolean;
    version: string;
    settings: boolean;
    busy: boolean;
    running: boolean;
}
export declare function parseTarget(t: string): string;
interface Go {
    input?: string | NodeJS.ReadableStream;
    output?: NodeJS.WritableStream;
    ms?: number;
}
/** One command on the server. What is secret goes through `input`, never through the command. */
export declare function remote(s: Server, command: string, o?: Go): Promise<string>;
/** A script for the server's own shell. Values are quoted, and come before it. */
export declare const script: (s: Server, body: string, vars?: Record<string, string | number>, o?: Go) => Promise<string>;
export declare function look(s: Server): Promise<Facts>;
/** What stops an installation, in words a person can act on. */
export declare function problems(f: Facts, s: Server): string[];
export declare function steps(f: Facts, s: Server, sv: Service | null, repo: string): string[];
/** `ref` is a branch or tag. The new version is made ready beside the old one; `current` moves only at the end. */
export declare function fetchVersion(s: Server, repo: string, ref: string): Promise<string>;
/** Settings only when there are none; the key goes in through SSH's input. */
export declare function sendSettings(s: Server, sv: Service): Promise<void>;
/** Point to a version and start it. When it does not answer, the version before it runs again. */
export declare function switchTo(s: Server, version: string): Promise<{
    ok: boolean;
    back: string;
    log: string;
}>;
export declare function newest(repo: string, s: Server, ref: string): Promise<string>;
export declare function previous(s: Server): Promise<string>;
export declare function power(s: Server, on: boolean): Promise<void>;
/** Long secrets never reach the screen. */
export declare const hide: (t: string) => string;
export declare function logs(s: Server, lines?: number): Promise<string>;
/** The app rests while its data is copied, so the database is whole; it starts again even when the copy fails. */
export declare function backup(s: Server, file: string): Promise<number>;
/** A copy that stays on the server, made before an update. The last two are kept. */
export declare function backupThere(s: Server): Promise<string>;
export declare function restore(s: Server, file: string): Promise<string>;
export declare function remove(s: Server, data: boolean): Promise<void>;
/** The hash of a password, or a web address to answer to. */
export declare function setPassword(s: Server, pw: string): Promise<void>;
export declare function setDomain(s: Server, domain: string): Promise<void>;
export declare const caddyfile: (domain: string, port: number) => string;
export declare function freePort(from: number): Promise<number>;
/** The app of the server on a port of this computer, until it is closed. */
export declare function connect(s: Server, from?: number, path?: string): Promise<{
    url: string;
    child: ChildProcess;
    ended: Promise<number | null>;
}>;
export declare function known(): Server[];
export declare function remember(s: Server | null, forget?: string): void;
export {};
