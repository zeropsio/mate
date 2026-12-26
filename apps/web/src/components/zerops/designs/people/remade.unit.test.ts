import { expect, it } from "vite-plus/test";

import type { OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const HOME = "home.html";
const PAGE = `<title>Home</title>\n<body>\n  <p>One</p>\n</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (toldAlready(told.get(file), text)) continue; → if (told.get(file)?.revision === text?.revision) continue;
it("PPL-REMADE: Ana types on a page Ben took away and made again as it was: her words name the line that stands now; breaks: her words show for a moment and go back, each naming a line that is gone", async () => {
  const sent: Array<OpStep> = [];
  const source = (id: string): DesignSource => ({
    path: "app/design/shop",
    state: "live",
    mayEdit: true,
    hands: [],
    files: new Map([[HOME, { file: HOME, revision: "h1", text: PAGE, ids: [id] }]]),
    assets: new Map(),
    order: { seat: "juno", clock: 5 },
    write: (edits) => {
      for (const { file, steps } of edits)
        for (const step of steps ?? []) sent.push({ ...step, file } as OpStep);
      return new Promise(() => {});
    },
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const ana = createDesignSession(source("s:juno:1:0"));
  ana.getState().sync(source("s:juno:1:0"));
  ana.getState().sync(source("s:mira:4:0"));
  const line = [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "p")!.id;
  ana.getState().changeDesign({
    screen: { file: HOME, edits: [{ kind: "words", node: line, runs: ["Two"] }] },
  });
  for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
  expect(sent.flatMap(({ ops }) => ops.map((op) => ("id" in op ? op.id : null)))).toEqual([
    "s:mira:4:0",
  ]);
});
