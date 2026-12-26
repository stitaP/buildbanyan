import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dist, setup } from "./helpers.mjs";
const { council, parseStories, seatsOf, ROLES } = await import(dist("council/council.js"));
const long = (t) => `${t} `.repeat(200), stories = '```json\n[{"key":"S1","title":"Install","story":"As a user","acceptance":"Given x"},{"key":"S2","title":"Start","depends_on":["S1","S9","S2"]}]\n```';
const seat = (i, f) => ({ agent: `a${i}`, role: ROLES[i][0], about: ROLES[i][1], ask: f });

test("agents propose alone, object to the others, and one that fails does not stop the rest", async () => {
  const seen = [], good = (i) => async (sys, user) => { seen.push([i, sys, user]); return /turn a plan/.test(sys) ? stories : /chair/.test(sys) ? long("PLAN") : long(`VIEW-${/as the ([\w ]+)\./.exec(sys)?.[1]}`); };
  const dir = mkdtempSync(join(tmpdir(), "council-")), o = await council([seat(0, good(0)), seat(1, async () => { throw new Error("busy"); }), seat(2, good(2))], "Plan a shop", dir);
  assert.equal(o.seats.length, 6, "two agents share six roles"); assert.match(o.absent[0], /a1: busy/); assert.match(o.plan, /PLAN/); assert.deepEqual(o.stories.map((s) => s.depends_on), [[], ["S1"]]); assert.deepEqual(o.stories[0].acceptance, ["Given x"]);
  await assert.rejects(council([seat(0, good(0)), seat(1, async () => { throw new Error('busy'); })], 'x', mkdtempSync(join(tmpdir(), "council-"))), /only a0 answers now.*busy/); const first = seen.filter((x) => /600 words/.test(x[2])), second = seen.filter((x) => /What the others propose/.test(x[2])); assert.ok(first.every((x) => !/VIEW/.test(x[2])), "the first round is written alone"); const mine = second.find((x) => /as the Architect/.test(x[1]))[2]; assert.ok(/VIEW-Sceptic/.test(mine) && !/VIEW-Architect/.test(mine));
  for (const f of ["brief.md", "1-proposal-architect.md", "2-objections-sceptic.md", "plan.md", "stories.json"]) assert.ok(existsSync(join(dir, f)), f); assert.match(readFileSync(join(dir, "brief.md"), "utf8"), /shop/);
});
test("stories are read with or without a code fence, and nonsense gives none", () => { assert.equal(parseStories(stories).length, 2); assert.equal(parseStories('Here: [{"key":"a","title":"b"}] done').length, 1); assert.deepEqual(parseStories("no"), []); });
test("one agent is not a council, and agents switched off in the swarm have no seat", async () => {
  const t = await setup(); try { t.rt.cfg.data.agents = { on: { model: { name: "m", base_url: t.mock.url } }, off: { model: { name: "m", base_url: t.mock.url }, swarm: { enabled: false } } }; const s = seatsOf(t.rt); assert.deepEqual(s.map((x) => x.agent), ["on"]); await assert.rejects(council(s, "x", mkdtempSync(join(tmpdir(), "c-"))), /at least two agents/); } finally { await t.close(); }
});
test("the dashboard starts a council, shows its plan and puts the stories on a board for approval", async () => {
  const t = await setup(); const { startServer } = await import(dist("index.js")), srv = await startServer(t.rt, { port: 0 }), api = async (b) => { const r = await fetch(`${srv.url}/api/council`, { method: b ? "POST" : "GET", headers: { "content-type": "application/json", "x-stitap-token": srv.token }, body: b && JSON.stringify(b) }); return [r.status, await r.json()]; };
  try {
    assert.equal((await fetch(`${srv.url}/api/council`)).status, 401); assert.deepEqual((await api())[1].stories, []); assert.match((await api({ brief: "Plan a small shop for tea" }))[1].error, /at least two agents/); assert.match((await api({ board: "X" }))[1].error, /no stories/);
    const { mkdirSync, writeFileSync } = await import("node:fs"), d = join(t.rt.home, "council", "2026-01-01"); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "plan.md"), "The plan"); writeFileSync(join(d, "stories.json"), JSON.stringify(parseStories(stories)));
    assert.equal((await api())[1].plan.trim(), "The plan"); const [, b] = await api({ board: "Tea shop" }); assert.equal(b.stories, 2); const cards = t.rt.kanban.list(undefined, b.board).filter((c) => ["Install", "Start"].includes(c.title)); assert.ok(cards.length === 2 && cards.every((c) => c.status === "backlog"), JSON.stringify(cards.map((c) => [c.title, c.status])));
  } finally { await srv.close?.(); await t.close(); }
});
