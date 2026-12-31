import { expect, it } from "vite-plus/test";

import type { ToFrame } from "../frame/protocol";
import { textKeys, type PlacingKey } from "./textKeys";

const press = (key: string, shift = false): PlacingKey => ({
  key,
  modified: false,
  shift,
  composing: false,
});
const ID = "s:ana:7:0";

// witness: apps/web/src/components/zerops/designs/canvas/textKeys.ts |       for (const key of kept.splice(0)) say(key); →       kept.splice(0);
it("CNV-TEXTKEYS: From the press of the Text tool until its field stands every key is that text's, none taken elsewhere and none lost, in their order, ⌫ and Escape too, typed before its field was asked or after; an Escape before any letter leaves the text chosen, unopened; breaks: Ana presses on the empty ground and types at once, her letters stand in the chat box and the new text keeps its Text", () => {
  const said: Array<ToFrame> = [];
  const keys = textKeys();
  const taken = ["f", "r", "q", "Backspace"].map((key) => keys.press(press(key)));
  // Its field is asked while she types on.
  keys.aim((message) => said.push(message), ID);
  taken.push(...["e", "s", "h"].map((key) => keys.press(press(key))));
  const last = keys.press(press("Escape"));
  expect({ taken, last, said }).toEqual({
    taken: ["taken", "taken", "taken", "taken", "taken", "taken", "taken"],
    last: "done",
    said: [
      { kind: "text-insert", words: "frq", for: ID },
      { kind: "text-delete", forward: false, for: ID },
      { kind: "text-insert", words: "e", for: ID },
      { kind: "text-insert", words: "s", for: ID },
      { kind: "text-insert", words: "h", for: ID },
      { kind: "text-insert", words: "", ends: true, for: ID },
    ],
  });
  // Escape before any letter: the text is left chosen, the keys after it the canvas's.
  expect(textKeys().press(press("Escape"))).toBe("left");
  // What is pressed with ⌘ or while composing, and ⇧Enter, are not the text's to take.
  const other = textKeys();
  expect([
    other.press({ ...press("z"), modified: true }),
    other.press({ ...press("a"), composing: true }),
    other.press(press("Enter", true)),
  ]).toEqual(["not", "not", "not"]);
  // A press in the chat box while it is placed: what she types there is the chat's.
  const left = textKeys();
  left.press(press("f"));
  left.elsewhere();
  expect(left.press(press("o"))).toBe("not");
});
