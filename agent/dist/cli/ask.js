import { createInterface } from "node:readline/promises";
export const canAsk = () => !!process.stdin.isTTY;
export async function ask(q) { if (!canAsk())
    throw new Error("There is nobody to ask here. Run it in a terminal, or add --yes"); const rl = createInterface({ input: process.stdin, output: process.stdout }); try {
    return (await rl.question(q)).trim();
}
finally {
    rl.close();
} }
/** Typed without showing it. */
export async function askSecret(q) {
    if (!canAsk())
        throw new Error("There is nobody to ask here. Run it in a terminal");
    const i = process.stdin;
    process.stdout.write(q);
    i.setRawMode(true);
    i.resume();
    i.setEncoding("utf8");
    try {
        return await new Promise((ok, no) => { let s = ""; const on = (d) => { for (const c of d) {
            if (c === "\r" || c === "\n") {
                i.off("data", on);
                return ok(s);
            }
            if (c === "\u0003") {
                i.off("data", on);
                return no(new Error("Stopped"));
            }
            if (c === "\u007f" || c === "\b")
                s = s.slice(0, -1);
            else if (c >= " ")
                s += c;
        } }; i.on("data", on); });
    }
    finally {
        i.setRawMode(false);
        i.pause();
        process.stdout.write("\n");
    }
}
