import { expect, it } from "vite-plus/test";

import { mateNamedFiles } from "@t3tools/client-runtime/data/fixtures";

import { createDesignSession } from "../designSession";
import type { DesignSource } from "../source";

const BRIEF = "brief.html";
const page = (body: string) => `<title>Brief</title>\n<body>\n${body}</body>\n`;

// witness: apps/web/src/components/zerops/designs/designSession.ts | const hover = followHover(before.hover, before.files, files); → const hover = null;
it("CNV-HOVERKEPT: What the pointer rests on stays pointed at while an agent writes the page around it, and the page itself is where the agent took it away, never nothing; breaks: the outline and the name blink off at every write of a page at work", () => {
  const told = mateNamedFiles();
  const source = (text: string): DesignSource => ({
    path: "app/design/brief",
    state: "live",
    files: new Map([[BRIEF, told(BRIEF, text)]]),
    assets: new Map(),
    mayEdit: true,
    order: { seat: "juno", clock: 0 },
    hands: [],
    write: () => new Promise(() => {}),
    putAsset: () => Promise.reject(new Error("no pictures here")),
  });
  const first = source(page("  <h1>Creator brief</h1>\n"));
  const store = createDesignSession(first);
  store.getState().sync(first);
  const heading = [...store.getState().tree(BRIEF)!.nodes.values()].find(
    (node) => node.tag === "h1",
  )!.id;
  store
    .getState()
    .setHover({ screen: BRIEF, node: heading, box: { x: 0, y: 0, width: 400, height: 40 } });

  store.getState().sync(source(page("  <h1>Creator brief</h1>\n  <p>Stage one</p>\n")));
  expect(store.getState().hover?.node).toBe(heading);

  store.getState().sync(source(page("  <p>Stage two</p>\n")));
  expect(store.getState().hover).toEqual({ screen: BRIEF, node: null, box: null });
});
