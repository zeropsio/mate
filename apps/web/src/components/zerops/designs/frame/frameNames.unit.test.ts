import { expect, it } from "vite-plus/test";

import { frameNames } from "./frameNames";
import type { ToFrame } from "./protocol";

/** A page of the canvas: its text and its elements' ids in their order. */
const page = (...elements: ReadonlyArray<readonly [string, string]>) => ({
  text: `<title>Home</title>\n<body>\n${elements.map(([, html]) => `  ${html}\n`).join("")}</body>\n`,
  ids: elements.map(([id]) => id),
});
const BOX_A = ["c:a", "<div>A</div>"] as const;
const BOX_B = ["c:b", "<div>B</div>"] as const;
const HERS = ["s:ana:7:0", "<p>Text</p>"] as const;

/**
 * The canvas and its frame: `now` the page the canvas shows, `shown` the one the frame was sent;
 * what waits for the frame runs when it is told it took the page (`turn`).
 */
function bridge(first: ReturnType<typeof page>) {
  let now = first;
  let shown = first;
  const waiting: Array<() => void> = [];
  const names = frameNames({
    nowText: () => now.text,
    sentText: () => shown.text,
    ended: () => false,
    waits: (run) => void waiting.push(run),
    later: () => {},
  });
  names.heard(first);
  const posted: ToFrame[] = [];
  return {
    posted,
    say: (message: ToFrame) => names.send(message, (one) => posted.push(one)),
    /** The canvas shows a new page; the frame is not sent it yet. */
    shows: (next: ReturnType<typeof page>) => {
      names.heard(next);
      now = next;
    },
    /** The frame took the page the canvas shows: what waited for it goes. */
    turn: () => {
      shown = now;
      for (const run of waiting.splice(0)) run();
    },
  };
}

// witness: apps/web/src/components/zerops/designs/frame/frameNames.ts |       whenCurrent(() => post(translated(message, from))); →       whenCurrent(() => post(translated(message)));
it("FRM-NAMESAID: Ana's field is asked for on her new text before the frame has drawn it, and her Mate's answer puts the text elsewhere in the page before the frame's turn: the frame writes in her text, and so does what is said of it after the answer; breaks: the field opens on whatever stands at her text's old place, and her new text, left with no words, goes", () => {
  const before = page(BOX_A, BOX_B);
  const pressed = page(BOX_A, BOX_B, HERS);
  const answered = page(HERS, BOX_A, BOX_B);
  const frame = bridge(before);
  // The canvas names her text n3 at her press, n1 once her Mate's answer comes.
  frame.shows(pressed);
  frame.say({ kind: "text-edit", node: "n3" });
  frame.shows(answered);
  frame.say({ kind: "watch", nodes: ["n1"] });
  frame.turn();
  expect(frame.posted).toEqual([
    { kind: "text-edit", node: "n1" },
    { kind: "watch", nodes: ["n1"] },
  ]);
});

// witness: apps/web/src/components/zerops/designs/frame/frameNames.ts |               node: toFrame([message.node], from)[0] ?? null, →               node: toFrame([message.node], from)[0] ?? message.node,
it("FRM-NAMEGONE: A field asked for on a text that is gone from the page by the frame's turn is opened on nothing, never on the element that stands at its old place; breaks: Ana writes in Ben's box", () => {
  const pressed = page(BOX_A, BOX_B, HERS);
  const gone = page(BOX_A, BOX_B, ["c:c", "<div>C</div>"]);
  const frame = bridge(page(BOX_A, BOX_B));
  frame.shows(pressed);
  frame.say({ kind: "text-edit", node: "n3" });
  frame.shows(gone);
  frame.turn();
  expect(frame.posted).toEqual([{ kind: "text-edit", node: null }]);
});
