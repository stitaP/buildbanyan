/** The council: several agents plan one thing together. Each takes a role and proposes alone, then they object to each other, then a chair decides and writes the plan and its stories. */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildMainProvider } from "../providers/index.js";
import type { Runtime } from "../runtime/runtime.js";

export const ROLES: [string, string][] = [
  ["Architect", "the overall design: the parts, how they fit what already exists, and what not to build"],
  ["Security reviewer", "what can be attacked or leaked: sign-in, keys, open ports, updates, permissions"],
  ["Operations engineer", "installing, starting, updating, rolling back, backups, logs and health checks on a real machine"],
  ["New user", "someone who has never used a server: the exact words, questions and errors they see, and where they give up"],
  ["Sceptic", "why this plan may be wrong: hidden assumptions, simpler ways, reasons to stop"],
  ["Tester", "how each part is proven to work, without paid services, and what fails first in real life"],
  ["Cost and scope keeper", "the smallest first version that is useful, its running cost, and what to leave for later"],
  ["Maintainer", "what must be looked after for years: outside services, file formats, versions, documentation"],
];
export interface Seat { agent: string; role: string; about: string; ask: (system: string, user: string, max: number, signal?: AbortSignal) => Promise<string> }
export interface Story { key: string; title: string; story: string; acceptance: string[]; depends_on: string[]; test: string }
export interface Outcome { plan: string; stories: Story[]; absent: string[]; seats: string[] }

/** One seat for each agent that may join the swarm. */
export function seatsOf(rt: Runtime, only?: string[]): Seat[] {
  const agents = rt.cfg.data.agents ?? {}, missing = (only ?? []).filter((n) => !agents[n]?.model?.name); if (missing.length) throw new Error(`No agent with its own model is called ${missing.join(", ")}`);
  const all = only?.length ? only.map((n) => [n, agents[n]] as const) : Object.entries(agents).filter(([, a]) => a.model?.name && (a as any).swarm?.enabled !== false);
  return all.slice(0, ROLES.length).map(([agent, a], i) => {
    const p = buildMainProvider(rt.cfg, () => undefined, a.model as any, rt.telemetry);
    return { agent, role: ROLES[i][0], about: ROLES[i][1], ask: async (system, user, max, signal = AbortSignal.timeout(420_000)) => String((await p.chat({ messages: [{ role: "system", content: system }, { role: "user", content: user }], maxTokens: max, temperature: 0.4, stream: true, signal } as any)).content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim() };
  });
}

/** Who answers right now? The roles go to those agents, at most three each, so a service that is down does not empty the table. */
async function seat(seats: Seat[], absent: string[], say: (t: string) => void): Promise<Seat[]> {
  const ready: Seat[] = []; say("asking who is there");
  await Promise.all(seats.map(async (s) => { try { if (!(await s.ask("Answer in one word.", "Are you ready? Reply: ready", 600, AbortSignal.timeout(60_000)))) throw new Error("empty answer"); ready.push(s); } catch (e) { const why = reason(e); absent.push(`${s.agent}: ${why}`); say(`${s.agent} is not available: ${why}`); } }));
  if (ready.length < 2) throw new Error(`The council needs two agents, and ${ready.length ? `only ${ready[0].agent} answers` : "none answers"} now. ${absent.join("; ")}. Try again later`);
  const table = ROLES.slice(0, ready.length * 3).map(([role, about], i) => ({ ...ready[i % ready.length], role, about })); say(`At the table: ${table.map((s) => `${s.role} (${s.agent})`).join(", ")}`); return table;
}
const reason = (e: unknown) => { const m = String((e as Error).message ?? e); return /abort|timeout|interrupted/i.test(m) ? "no answer in time" : m.slice(0, 120); };

export function parseStories(text: string): Story[] {
  for (const m of [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((x) => x[1]).concat(text.slice(Math.max(0, text.indexOf("["))))) try {
    const j = JSON.parse(m.slice(0, m.lastIndexOf("]") + 1).trim()); if (!Array.isArray(j) || !j.length) continue; const keys = new Set(j.map((s: any) => String(s.key)));
    return j.filter((s: any) => s?.title && s.key).map((s: any) => ({ key: String(s.key), title: String(s.title), story: String(s.story ?? ""), acceptance: [s.acceptance ?? []].flat().map(String), depends_on: [s.depends_on ?? []].flat().map(String).filter((d) => keys.has(d) && d !== String(s.key)), test: String(s.test ?? "") }));
  } catch { /* try the next block */ }
  return [];
}

export async function council(agents: Seat[], brief: string, dir: string, say: (t: string) => void = () => undefined): Promise<Outcome> {
  if (agents.length < 2) throw new Error("A council needs at least two agents with their own model. Add them in the app: Studio, API Console"); mkdirSync(dir, { recursive: true }); const absent: string[] = [], keep = (f: string, t: string) => writeFileSync(join(dir, f), t);
  keep("brief.md", brief); const seats = await seat(agents, absent, say);
  const rules = "Use plain words. State only what the brief or your own knowledge supports, and mark every guess as a guess. Name real files, commands and services only when the brief names them or you are sure they exist. No praise, no introduction.";
  // a round lasts at most `limit`: one slow service must not hold up the others. Answers already saved in the folder are used again.
  const limit = 480_000, round = async (n: number, name: string, who: Seat[], user: (s: Seat) => string, max: number) => { const end = Date.now() + limit; return (await Promise.all(who.map(async (s) => {
    const file = `${n}-${name}-${s.role.toLowerCase().replace(/ /g, "-")}.md`, old = existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8").split("\n").slice(2).join("\n").trim() : ""; if (old.length >= 80) return { s, text: old };
    for (let t = 0; ; t++) try { const text = await s.ask(`You sit on a planning council as the ${s.role}. You look after ${s.about}. ${rules}`, user(s), max, AbortSignal.timeout(Math.max(1000, end - Date.now()))); if (text.length < 80) throw new Error("empty answer"); keep(file, `# ${s.role} (${s.agent})\n\n${text}\n`); say(`${s.role} (${s.agent}): ${name} written`); return { s, text }; }
    catch (e) { const why = reason(e); if (t || end - Date.now() < 30_000) { absent.push(`${s.role}, ${s.agent} (${name}): ${why}`); say(`${s.role} (${s.agent}) did not answer: ${why}`); return null; } await new Promise((r) => setTimeout(r, 4000)); }
  }))).filter((x): x is { s: Seat; text: string } => !!x); };
  const views = await round(1, "proposal", seats, (s) => `${brief}\n\nWrite your proposal in at most 600 words, from your role:\n1. The decisions you want, each with its reason and the alternative you turned down.\n2. The three biggest risks and what prevents each.\n3. The steps, smallest useful one first.`, 4000);
  if (views.length < 2) throw new Error(`Only ${views.length} of ${seats.length} proposals arrived. ${absent.join("; ")}`);
  const table = (skip?: Seat) => views.filter((v) => v.s !== skip).map((v) => `### ${v.s.role}\n${v.text.slice(0, 6000)}`).join("\n\n");
  const replies = await round(2, "objections", views.map((v) => v.s), (s) => `${brief}\n\n# What the others propose\n${table(s)}\n\nIn at most 350 words: which of their points are wrong, unsafe or missing something, and what to do instead? Name the role you answer. Then list what you now change in your own proposal.`, 3000);
  const all = `${brief}\n\n# Proposals\n${table()}\n\n# Objections\n${replies.map((r) => `### ${r.s.role}\n${r.text.slice(0, 4000)}`).join("\n\n")}`;
  let plan = "", stories: Story[] = [];
  for (const { s } of views.filter((v, i) => views.findIndex((w) => w.s.agent === v.s.agent) === i)) try {   // the first seat that manages it is the chair
    if (!plan) { const t = await s.ask(`You chair a planning council. You decide; you do not list every opinion. ${rules}`, `${all}\n\nWrite the plan in Markdown: Goal; What the user types and sees; Decisions (a table: decision, why, turned down); Design (parts and files); Security; Steps in order (each useful by itself); How it is tested; Not now; Open questions for the owner. Where the council disagreed, say what you chose and why.`, 8000); if (t.length < 800) continue; plan = t; say(`${s.role} (${s.agent}) wrote the plan`); }
    const j = await s.ask("You turn a plan into user stories. Answer with one JSON array and nothing else.", `${brief}\n\n# Plan\n${plan}\n\nWrite 6 to 14 stories that together build the plan. Each: {"key":"S1","title":"…","story":"As a …, I want … so that …","acceptance":["Given …, when …, then …"],"depends_on":["S0"],"test":"what the automatic test checks"}. Each one can be built and tested alone after the ones it depends on.`, 8000);
    stories = parseStories(j); if (stories.length) break;
  } catch (e) { say(`${s.agent} could not chair: ${String((e as Error).message).slice(0, 90)}`); }
  if (!plan) throw new Error("No agent managed to write the plan. The proposals are saved in " + dir); keep("plan.md", plan + "\n"); keep("stories.json", JSON.stringify(stories, null, 1));
  return { plan, stories, absent, seats: views.map((v) => `${v.s.role}: ${v.s.agent}`) };
}

/** The stories on a new board, all in the backlog: the owner approves what gets built. */
export function toBoard(rt: Runtime, name: string, stories: Story[], cwd: string): { id: string; name: string } {
  const K = rt.kanban, b = K.boards.create(name, "Planned by the council", cwd), ids = new Map<string, string>();
  const top = K.create({ title: name, type: "epic", body: "Planned by the council", board: b.id, status: "backlog" } as any);
  for (const s of stories) ids.set(s.key, K.create({ title: s.title, parent: top.key, body: `${s.story}\n\nTest: ${s.test}`, acceptance: s.acceptance, board: b.id, status: "backlog" } as any).id);
  for (const s of stories) if (s.depends_on.length) K.update(ids.get(s.key)!, { depends_on: s.depends_on.map((d) => ids.get(d)!) } as any);
  return b;
}

/** A council started from the dashboard: one at a time, and its last answer stays in its folder. */
export interface Job { running: boolean; started: number; lines: string[]; dir: string; plan: string; stories: Story[]; error: string }
let job: Job | null = null;
export function start(rt: Runtime, brief: string): Job {
  if (job?.running) throw new Error("The council is still working on the last question"); if (brief.trim().length < 10) throw new Error("Say in a sentence or two what to plan"); const seats = seatsOf(rt); if (seats.length < 2) throw new Error("The council needs at least two agents with their own model. Add them under Settings on this page");
  const j: Job = job = { running: true, started: Date.now(), lines: [`${seats.length} agents are invited`], dir: join(rt.home, "council", new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)), plan: "", stories: [], error: "" };
  void council(seats, brief, j.dir, (t) => j.lines.push(t)).then((o) => { j.plan = o.plan; j.stories = o.stories; }, (e) => { j.error = String(e.message ?? e); }).finally(() => { j.running = false; }); return j;
}
export function current(rt: Runtime): Job | null {
  if (job) return job; const root = join(rt.home, "council"); if (!existsSync(root)) return null;
  for (const d of readdirSync(root).sort().reverse()) try { const dir = join(root, d); return { running: false, started: 0, lines: [], dir, plan: readFileSync(join(dir, "plan.md"), "utf8"), stories: JSON.parse(readFileSync(join(dir, "stories.json"), "utf8")), error: "" }; } catch { /* unfinished */ } return null;
}
