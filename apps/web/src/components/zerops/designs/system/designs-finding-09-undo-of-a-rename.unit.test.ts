import { expect, it } from "vite-plus/test";
import { designOps, fileNow, fileOps, idsOf, type IdText, type OpStep } from "@t3tools/shared/design/ops";
import { readTokens } from "@t3tools/shared/design/tokens";
import { renameChanges } from "./variables.logic";
const T = "theme.css", H = "home.html";
const THEME = "@theme {\n  --color-brand: #111111;\n  --font-body: Inter;\n}\n";
const PAGE = `<title>Home</title>\n<body>\n  <h1 class="bg-brand">Hi</h1>\n</body>\n`;
it("row 07 a colour renamed, saved, and the rename taken back: the page's colour is one the theme has", () => {
  const texts = new Map([[T, THEME], [H, PAGE]]);
  const start = new Map<string, IdText>([[T, { text: THEME, ids: new Map() }], [H, { text: PAGE, ids: idsOf(PAGE, "p0") }]]);
  const changes = renameChanges("--color-brand", "--color-main", new Map([...texts].map(([file, text]) => [file, { file, text, revision: "1" }])) as never);
  const adds: OpStep[] = changes.map((c, n) => ({ seat: "juno.a", clock: n + 1, file: c.file, ops: fileOps(c.file, start.get(c.file)!, (c.apply as (t: string) => string)(texts.get(c.file)!), { seat: "juno.a", clock: n + 1 }) }));
  const undos: OpStep[] = adds.map((a, n) => ({ seat: "juno.a", clock: 10 + n, file: a.file, ops: [{ op: "undo", of: { seat: a.seat, clock: a.clock } }] }));
  const project = new Map([...start].map(([f, on]) => [f, fileNow(f, on, adds.filter((a) => a.file === f)).file!]));
  const put = designOps({ project, holds: new Map(), known: adds, seat: "juno", mine: undos, theirs: [] });
  expect({ ops: adds.map((a) => a.file + ":" + a.ops.map((o) => o.op)), page: /class="([^"]*)"/u.exec(put.see.get(H)!.text)?.[1], theme: readTokens(put.see.get(T)!.text).tokens.map((t) => t.name).filter((n) => n.startsWith("--color-brand") || n.startsWith("--color-main")), told: put.lost.length })
    .toEqual({ ops: expect.anything(), page: "bg-brand", theme: ["--color-brand"], told: 0 });
});
