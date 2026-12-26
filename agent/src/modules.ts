/** The parts of BuildBanyan a person can switch off. What is off is not offered to the agent, not described to it, and does not run. Files and earlier work stay. */
import type { ConfigStore } from "./config.js";

export interface Module { id: string; title: string; about: string; tools: string[] }
/** `tools`: tool names or whole toolsets. Everything in ALWAYS stays on. */
export const MODULES: Module[] = [
  { id: "browser", title: "Shared browser", about: "Opens web pages, clicks and types in them", tools: ["browser"] },
  { id: "sites", title: "Website builder", about: "Ready page templates, texts and content systems", tools: ["site_template", "site_content", "site_build", "strapi_cms"] },
  { id: "documents", title: "Office documents", about: "Reads and makes Word, Excel, PowerPoint and PDF files", tools: ["office_to_markdown", "show_document", "convert_document"] },
  { id: "pages", title: "Pages and dashboards", about: "Documents to share, and charts with filters", tools: [] },
  { id: "animation", title: "Animation videos", about: "Short films with moving characters, voices and music", tools: [] },
  { id: "recording", title: "Screen recording and help videos", about: "Records the screen, and films how to use a finished app", tools: ["capture"] },
  { id: "games", title: "Games and Android apps", about: "Small games, and the files Google Play asks for", tools: [] },
  { id: "github", title: "GitHub and cloud sessions", about: "Issues, pull requests, and work on GitHub's computers", tools: ["github"] },
  { id: "schedule", title: "Scheduled work", about: "Runs tasks at set times", tools: ["cronjob_manage"] },
  { id: "library", title: "Questions about your documents", about: "Finds answers in a folder of files", tools: ["rag_search"] },
  { id: "pictures", title: "Understanding pictures", about: "Describes images and screenshots", tools: ["vision_analyze"] },
  { id: "desktop", title: "Control of desktop apps", about: "Clicks and types in other programs on this computer", tools: ["desktop"] },
  { id: "finance", title: "Money calculations", about: "Loans, tax and interest, worked out exactly", tools: ["finance_calc"] },
];
/** The studio makes these; it goes only when all of them are off. */
export const STUDIO: Record<string, string> = { page: "pages", dashboard: "pages", video: "animation", help: "recording", game: "games" };
/** The heart of BuildBanyan: always on, shown in Settings without a checkbox. */
export const ALWAYS: { title: string; about: string; link?: string }[] = [
  { title: "Story boards", about: "Plans work as stories you approve", link: "/boards" },
  { title: "Agent teams and the swarm dashboard", about: "Several agents build at the same time, and you watch them", link: "/swarm" },
  { title: "Council", about: "Your agents plan a big idea together", link: "/swarm#council" },
  { title: "Files and commands", about: "Writes code and runs it, with your approval where it matters" },
  { title: "Tests of its own work", about: "A story is done only when its test passes" },
  { title: "Memory, skills and reuse", about: "Remembers you, and builds on earlier projects" },
  { title: "Web search", about: "Reads pages and official documentation" },
];

type Cfg = Pick<ConfigStore, "data">;
export const offList = (cfg: Cfg): string[] => { const l = (cfg.data as any).modules?.off; return Array.isArray(l) ? l.map(String) : []; };
export const isOn = (cfg: Cfg, id: string): boolean => !offList(cfg).includes(id);
export function moduleOf(t: { name: string; toolset: string }): Module | undefined { return MODULES.find((m) => m.tools.includes(t.name) || m.tools.includes(t.toolset)); }
/** Is this tool in a part that is switched off? Gives that part's title. */
export function offFor(cfg: Cfg, t: { name: string; toolset: string }): string | undefined {
  const off = offList(cfg); if (!off.length) return undefined;
  if (t.name === "studio") return Object.values(STUDIO).every((m) => off.includes(m)) ? "Pages, videos and games" : undefined;
  const m = moduleOf(t); return m && off.includes(m.id) ? m.title : undefined;
}
export function setModules(cfg: ConfigStore, on: string[]): string[] {
  const bad = on.filter((x) => !MODULES.some((m) => m.id === x)); if (bad.length) throw new Error(`No part is called ${bad.join(", ")}. There are: ${MODULES.map((m) => m.id).join(", ")}`);
  const off = MODULES.map((m) => m.id).filter((x) => !on.includes(x)); cfg.set("modules.off", off); return off;
}
