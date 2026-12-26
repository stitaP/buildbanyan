export async function workshopApi(rt, what, method, q, body, siteKey = () => "") {
    const post = method === "POST", b = post ? await body() : {};
    try {
        if (what === "cloud/repos")
            return [200, { repos: await (await import("../cloud/github.js")).repos() }];
        if (what === "cloud") {
            const C = await import("../cloud/github.js");
            if (!post)
                return [200, await C.cloudSessions(q.get("repo") ?? "")];
            return [200, b.number ? await C.replyCloud(b.repo, Number(b.number), String(b.text ?? "")) : await C.startCloud(b.repo, String(b.text ?? ""))];
        }
        if (what === "browser") {
            const B = await import("../tools/browser.js"), sid = String((post ? b.session : q.get("session")) || "panel");
            if (post)
                await B.browserAct(rt, sid, b);
            return [200, { ...(await B.browserView(sid, post ? "" : q.get("have") ?? "")), sessions: B.browserSessions().map((id) => ({ id, title: id === "panel" ? "My page" : rt.db.getSession(id)?.title || id })) }];
        }
        if (what === "studio") {
            const S = await import("../studio/studio.js"), id = String((post ? b.id : q.get("id")) ?? "");
            if (post) {
                if (b.action === "save") {
                    const it = b.id ? S.item(rt, id) : null, made = S.save(rt, it?.kind ?? b.kind, b.spec, b.id ? { id } : {});
                    return [200, { id: made.id, problems: await S.check(rt, made.id).catch((e) => [String(e.message).split("\n")[0]]) }];
                }
                if (b.action === "restore")
                    S.restore(rt, id, Number(b.version));
                else if (b.action === "film")
                    await S.film(rt, id);
                else if (b.action === "android")
                    await (await import("../studio/android.js")).android(rt, id, { publisher: String(b.publisher ?? "") || undefined });
                else
                    throw new Error("unknown action");
            }
            if (!id)
                return [200, { items: S.items(rt), make: { people: S.PEOPLE, cast: S.CAST, places: S.PLACES, music: (await import("../studio/sound.js")).MUSIC } }];
            const dir = S.folder(rt, id), site = `api/site/${siteKey(dir)}/`, movie = S.movie(rt, id), app = (await import("../studio/android.js")).info(rt, id);
            return [200, { ...S.item(rt, id), ...(["video", "help"].includes(S.item(rt, id).kind) ? { spec: S.spec(rt, id) } : {}), site: `${site}index.html`, ...(app ? { app: { ...app, path: `${site}android/` } } : {}), ...(movie ? { movie: site + movie } : {}) }];
        }
        return [404, { error: "not found" }];
    }
    catch (e) {
        return [400, { error: String(e?.message ?? e).split("\n")[0].slice(0, 400) }];
    }
}
