/** The parts of BuildBanyan a person can switch off. What is off is not offered to the agent, not described to it, and does not run. Files and earlier work stay. */
import type { ConfigStore } from "./config.js";
export interface Module {
    id: string;
    title: string;
    about: string;
    tools: string[];
}
/** `tools`: tool names or whole toolsets. Everything in ALWAYS stays on. */
export declare const MODULES: Module[];
/** The studio makes these; it goes only when all of them are off. */
export declare const STUDIO: Record<string, string>;
/** The heart of BuildBanyan: always on, shown in Settings without a checkbox. */
export declare const ALWAYS: {
    title: string;
    about: string;
    link?: string;
}[];
type Cfg = Pick<ConfigStore, "data">;
export declare const offList: (cfg: Cfg) => string[];
export declare const isOn: (cfg: Cfg, id: string) => boolean;
export declare function moduleOf(t: {
    name: string;
    toolset: string;
}): Module | undefined;
/** Is this tool in a part that is switched off? Gives that part's title. */
export declare function offFor(cfg: Cfg, t: {
    name: string;
    toolset: string;
}): string | undefined;
export declare function setModules(cfg: ConfigStore, on: string[]): string[];
export {};
