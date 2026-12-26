import type { Runtime } from "../runtime/runtime.js";
export declare const ROLES: [string, string][];
export interface Seat {
    agent: string;
    role: string;
    about: string;
    ask: (system: string, user: string, max: number, signal?: AbortSignal) => Promise<string>;
}
export interface Story {
    key: string;
    title: string;
    story: string;
    acceptance: string[];
    depends_on: string[];
    test: string;
}
export interface Outcome {
    plan: string;
    stories: Story[];
    absent: string[];
    seats: string[];
}
/** One seat for each agent that may join the swarm. */
export declare function seatsOf(rt: Runtime, only?: string[]): Seat[];
export declare function parseStories(text: string): Story[];
export declare function council(agents: Seat[], brief: string, dir: string, say?: (t: string) => void): Promise<Outcome>;
/** The stories on a new board, all in the backlog: the owner approves what gets built. */
export declare function toBoard(rt: Runtime, name: string, stories: Story[], cwd: string): {
    id: string;
    name: string;
};
/** A council started from the dashboard: one at a time, and its last answer stays in its folder. */
export interface Job {
    running: boolean;
    started: number;
    lines: string[];
    dir: string;
    plan: string;
    stories: Story[];
    error: string;
}
export declare function start(rt: Runtime, brief: string): Job;
export declare function current(rt: Runtime): Job | null;
