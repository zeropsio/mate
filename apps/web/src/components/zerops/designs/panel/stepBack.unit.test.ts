import { expect, it } from "vite-plus/test";

import { MANIFEST_FILE, readManifest } from "@t3tools/shared/design/format";

import { stepBackChanges } from "./stepBack";

const HOME = "home.html";
const note = (id: string, text: string, by: string) => ({
  id,
  text,
  by,
  at: "2026-12-28T10:00:00.000Z",
  screen: HOME,
  x: 1,
  y: 1,
  done: false,
  color: null,
  picture: null,
  replies: [],
});
const list = (notes: ReadonlyArray<ReturnType<typeof note>>) =>
  `${JSON.stringify({ name: "Shop", ...(notes.length > 0 ? { notes } : {}) }, null, 2)}\n`;

// witness: apps/web/src/components/zerops/designs/panel/stepBack.ts |       file === MANIFEST_FILE ? withNotesOf(was, current) : was; →       was;
it("DP-STEPBACKNOTES: Ana brings back a step from before her note and Ben's, and Ben writes one more as she presses: her page is as it was then and all three notes stay; breaks: bringing back a step deletes every note written since, everybody's", () => {
  const then = new Map([
    [HOME, { text: "<title>Home</title>\n<body>\n  <h1>Hello</h1>\n</body>\n" }],
    [MANIFEST_FILE, { text: list([]) }],
  ]);
  const hers = note("n1", "Is this the right red?", "Ana");
  const his = note("n2", "Yes", "Ben");
  const now = new Map([
    [HOME, { text: "<title>Home</title>\n<body>\n  <h1>Welcome</h1>\n</body>\n" }],
    [MANIFEST_FILE, { text: list([hers, his]) }],
  ]);
  const pressed = list([hers, his, note("n3", "Or blue", "Ben")]);
  const written = new Map(
    stepBackChanges(then, now).map((change) => [
      change.file,
      change.apply(change.file === MANIFEST_FILE ? pressed : now.get(change.file)!.text),
    ]),
  );
  expect([
    written.get(HOME),
    readManifest(written.get(MANIFEST_FILE) ?? pressed).notes.map((one) => one.text),
  ]).toEqual([then.get(HOME)!.text, ["Is this the right red?", "Yes", "Or blue"]]);
});
