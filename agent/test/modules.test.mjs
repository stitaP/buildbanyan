import assert from "node:assert/strict";
import { test } from "node:test";
import { dist, setup } from "./helpers.mjs";
const M = await import(dist("modules.js")), S = await import(dist("studio/studio.js"));

test("every module names tools that exist, and none is named twice", async () => {
  const t = await setup(); try { const all = t.rt.tools.all(), names = new Set(all.flatMap((x) => [x.name, x.toolset])), listed = M.MODULES.flatMap((m) => m.tools); for (const n of listed) assert.ok(names.has(n), n); assert.equal(new Set(listed).size, listed.length); assert.equal(M.offList(t.rt.cfg).length, 0, "everything is on at first"); for (const x of ["kanban", "delegate_task", "page_check", "web_search", "terminal", "read_file", "write_file", "memory", "tool_search"]) assert.equal(M.moduleOf(all.find((y) => y.name === x)), undefined, `${x} is always on`); } finally { await t.close(); }
});
test("what is off is not offered, found, described or run, and comes back when switched on", async () => {
  const t = await setup(); try {
    const { rt } = t, tool = (n) => rt.tools.get(n), s = rt.createSession({ source: "web" }); const before = rt.activeTools(s.id).map((x) => x.name); assert.ok(before.includes("kanban") && before.includes("browser_navigate"));
    M.setModules(rt.cfg, []); rt.refreshIdleSessions(); const light = rt.activeTools(s.id).map((x) => x.name); assert.ok(light.includes("kanban") && light.includes("web_search") && light.includes("terminal") && light.includes("write_file")); assert.ok(!light.some((n) => /^(browser_|studio|desktop|github)/.test(n)), light.join()); assert.ok(!rt.tools.discoverable(rt, rt.activeTools(s.id)).some((x) => x.name === "browser_navigate"), "tool_search does not find it either");
    assert.throws(() => S.save(rt, "game", { title: "A", base: "jump" }), /switched off.*Settings, Modules/);
    const size = rt.moduleSizes(); assert.ok(size.parts.browser > 1000 && size.base > 1000, "sizes are shown for what is off too");
    M.setModules(rt.cfg, ["games"]); assert.equal(rt.tools.isAvailable(tool("studio"), rt), true); assert.equal(S.save(rt, "game", { title: "A", base: "jump" }).kind, "game"); assert.throws(() => S.save(rt, "video", { title: "A", scenes: [{ type: "title", title: "x" }] }), /Making a video is switched off/);
    M.setModules(rt.cfg, M.MODULES.map((m) => m.id)); rt.refreshIdleSessions(); assert.deepEqual(rt.activeTools(s.id).map((x) => x.name), before); assert.throws(() => M.setModules(rt.cfg, ["nope"]), /No part is called nope/);
  } finally { await t.close(); }
});
