import { PUT_ON_BOARD_NOTE } from "@t3tools/shared/userAsk";
import { expect, it } from "vite-plus/test";

import { agentContext } from "./agentContext.ts";

const DESIGN = [
  'The person has the design "Guestbook" open in the Design tab: app-designs/design/guestbook.',
  'Blank in it, to read and then write into, never to make anew: "Home" (home.html).',
  "How to write a design, read once: http://127.0.0.1:3773/api/mate/design/guide",
];
const LANDED = ["Merged #41 Card", "Merged #42 Dates", "Merged #43 Pay"];

// witness: packages/client-runtime/src/data/projections/agentContext.ts |   const named = [...board, ...asked] →   const named = [...asked]
it("PJ-BOARDFIVE: A Put on board sent with a design in sight and changes landed carries five notes, the board's first and whole and the rest counted, and a slash command the board's alone; breaks: six notes go, the board's cut before \"do not start it\" and the last dropped unsaid", () => {
  const sent = (text: string) => agentContext(LANDED, [], DESIGN, { text, board: true }).lines;
  expect([PUT_ON_BOARD_NOTE.length <= 240, sent("Add a dark mode"), sent("/compact")]).toEqual([
    true,
    [PUT_ON_BOARD_NOTE, ...DESIGN, "and 3 earlier changes landed since you last spoke"],
    [PUT_ON_BOARD_NOTE],
  ]);
});
