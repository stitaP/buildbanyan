import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** An app page with the shared look: tokens.css and theme.css after the page's own styles, the growing tree (tree.js), and the agent options (agents.js) where a page asks for them. */
export function uiPage(file: string): string {
  const read = (n: string) => { const p = join(dirname(file), n); return existsSync(p) ? readFileSync(p, "utf8") : ""; };
  const head = `<style>${read("tokens.css")}${read("theme.css")}</style>\n<script data-shared>${read("tree.js")}</script>\n</head>`;
  return readFileSync(file, "utf8").replace("</head>", () => head).replace("<script data-film></script>", () => `<script data-film>${read("film.js")}</script>`).replace("<script data-agents></script>", () => `<script data-agents>${read("agents.js")}</script>`);   // a function: "$" in the script must not be read as a pattern
}
