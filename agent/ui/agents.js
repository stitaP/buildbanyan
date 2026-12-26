/** Add, change, test and delete agents. The same options in Settings and in the swarm dashboard. */
const AgentOptions = (() => {
const $ = (id) => document.getElementById(id), esc = (s) => String(s ?? "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]);
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
const refresh = async (box, o) => { o.agents = await o.reload(); list(box, o); };
function list(box, o) {
  box.innerHTML = `<div class="hint2" style="margin-bottom:8px">${o.swarm ? "The agents of your team. An agent joins the swarm when it is enabled and has a model with a key." : `Agents are saved under <b>agents:</b> in config.yaml. Start a chat with one from the picker next to “New chat”, switch with <b>/agent name</b>, delegate to one, or enable them for <b>Swarm</b> in the Swarm tab.`}</div>`;
  for (const a of o.agents) {
    const sw = a.swarm ? `swarm ${a.swarm.enabled === false ? "off" : "on"} (${(a.swarm.strengths || []).join(",") || "general"} · max ${a.swarm.max_parallel || 2})` : "";
    const keyInfo = a.model && a.model.api_key_env ? `${a.model.api_key_env} ${a.has_key ? "✓" : "missing"}` : "";
    const d = el("div", "pitem", `<div class="n">${esc(a.name)}</div><div class="d">${esc(a.description || "(no description)")}</div>
      <div class="m">${esc([a.tool_profile && `profile ${a.tool_profile}`, a.tools && `${a.tools.length} tools`, a.model && a.model.name && `model ${a.model.name}`, keyInfo, sw, a.max_iterations && `${a.max_iterations} steps`].filter(Boolean).join(" · ") || "inherits all settings")}</div>
      <div class="row"><button class="btn" data-a="edit">Edit</button>${o.chat ? '<button class="btn" data-a="chat">New chat with it</button>' : ""}${a.swarm ? '<button class="btn" data-a="probe">Test</button>' : ""}<button class="btn danger" data-a="del">Delete</button><span class="hint2" data-r="probe"></span></div>`);
    d.querySelector('[data-a="edit"]').onclick = () => form(box, o, a);
    if (o.chat) d.querySelector('[data-a="chat"]').onclick = () => o.chat(a.name);
    if (d.querySelector('[data-a="probe"]')) d.querySelector('[data-a="probe"]').onclick = async (ev) => {
      const btn = ev.currentTarget, out = d.querySelector('[data-r="probe"]');
      btn.disabled = true; out.textContent = "Testing…";
      try {
        const r = await o.api("/api/swarm/probe", { method: "POST", body: JSON.stringify({ agents: [a.name] }) });
        const x = (r.results || [])[0];
        out.textContent = x ? `${x.healthy ? "✓" : "✕"} HTTP ${x.status} (${Math.round(x.ms)} ms)${x.reply ? " · " + x.reply.slice(0, 60) : x.error ? " · " + x.error.slice(0, 80) : ""}` : "no result";
      } catch (e) { out.textContent = e.message; }
      btn.disabled = false;
    };
    d.querySelector('[data-a="del"]').onclick = async () => { if (!confirm(`Delete agent "${a.name}"? Chats already using it keep their current prompt.`)) return; await o.api(`/api/agents/${encodeURIComponent(a.name)}`, { method: "DELETE" }); await refresh(box, o); };
    box.appendChild(d);
  }
  const add = el("button", "btn primary", "＋ New agent"); add.onclick = () => form(box, o, null); box.appendChild(add);
}
function form(box, o, a) {
  const v = a || (o.swarm ? { swarm: { enabled: true, strengths: ["general"], max_parallel: 1 } } : {}), m = v.model || {}, sw = v.swarm || {};
  const opt = (vals, cur, inherit) => (inherit ? `<option value="">${inherit}</option>` : "") + vals.map((x) => `<option ${x === cur ? "selected" : ""}>${x}</option>`).join("");
  box.innerHTML = `<div class="sform">
    <label>Name</label><input id="agName" value="${esc(v.name || "")}" placeholder="reviewer">
    <label>Description</label><input id="agDesc" value="${esc(v.description || "")}" placeholder="Reviews code changes for bugs (shown to the main agent for delegation)">
    <label class="full">Instructions (added to the system prompt)</label>
    <textarea class="full" id="agInstr" placeholder="You are a meticulous code reviewer. Read the changed files, run the tests, and report concrete bugs with file:line…">${esc(v.instructions || "")}</textarea>
    <h5>Tools</h5>
    <label>Tool profile</label><select id="agProfile">${opt(["slm", "standard", "full"], v.tool_profile, "inherit default")}</select>
    <label class="full">Or pick exact tools (overrides the profile; leave all unticked to use the profile)</label>
    <div class="toolpick" id="agTools">${o.tools.map((t) => `<label><input type="checkbox" value="${esc(t.name)}" ${(v.tools || []).includes(t.name) ? "checked" : ""}>${esc(t.name)}</label>`).join("")}</div>
    <h5>Model (empty = the main model)</h5>
    <label>Model name</label><input id="agModel" value="${esc(m.name || "")}" placeholder="qwen3-coder-30b">
    <label>Server URL</label><input id="agBase" value="${esc(m.base_url || "")}" placeholder="http://127.0.0.1:8081/v1">
    <label>API key env var</label><input id="agKeyEnv" value="${esc(m.api_key_env || "")}" placeholder="NVIDIA_API_KEY (optional)">
    <label>Temperature</label><input id="agTemp" type="number" step="0.1" min="0" max="2" value="${m.temperature ?? ""}">
    <h5>Swarm (optional)</h5>
    <label>Swarm member</label><select id="agSwOn"><option value="off" ${!v.swarm ? "selected" : ""}>Not in swarm</option><option value="on" ${v.swarm && sw.enabled !== false ? "selected" : ""}>Enabled in swarm</option><option value="disabled" ${v.swarm && sw.enabled === false ? "selected" : ""}>Configured (disabled)</option></select>
    <label>Strengths (comma-separated)</label><input id="agSwStr" value="${esc((sw.strengths || []).join(", "))}" placeholder="backend, ui, tests, docs, ml, research, general">
    <label>Max parallel cards</label><input id="agSwMax" type="number" min="1" max="10" value="${sw.max_parallel ?? ""}" placeholder="1">
    <h5>Behaviour</h5>
    <label>Personality</label><input id="agPers" value="${esc(v.personality || "")}" placeholder="optional">
    <label>Steps per turn</label><input id="agIter" type="number" min="1" max="1000" value="${v.max_iterations ?? ""}" placeholder="inherit">
    <div class="full row" style="display:flex;gap:8px;margin-top:6px"><button class="btn primary" id="agSave">Save agent</button><button class="btn" id="agCancel">Cancel</button><span class="err" id="agErr"></span></div>
  </div>`;
  $("agCancel").onclick = () => list(box, o);
  $("agSave").onclick = async () => {
    const swMode = $("agSwOn").value;
    const swStr = $("agSwStr").value.split(",").map((x) => x.trim()).filter(Boolean);
    const body = {
      name: $("agName").value.trim(), rename_from: v.name, description: $("agDesc").value, instructions: $("agInstr").value,
      tool_profile: $("agProfile").value || undefined, tools: [...$("agTools").querySelectorAll("input:checked")].map((x) => x.value),
      model: { name: $("agModel").value, base_url: $("agBase").value, api_key_env: $("agKeyEnv").value, temperature: $("agTemp").value },
      ...(swMode !== "off" ? { swarm: { enabled: swMode === "on", strengths: swStr.length ? swStr : ["general"], max_parallel: Number($("agSwMax").value) || 1 } } : {}),
      personality: $("agPers").value, max_iterations: $("agIter").value,
    };
    try { await o.api("/api/agents", { method: "POST", body: JSON.stringify(body) }); await refresh(box, o); }
    catch (e) { $("agErr").textContent = e.message; }
  };
}
return { list };
})();
