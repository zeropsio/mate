import { expect, it } from "vite-plus/test";

import { textEnds, type TextAct } from "./textEnds";

// witness: apps/web/src/components/zerops/designs/canvas/textEnds.ts | return act.at === "outside"; → return act.at !== "design";
it("CNV-TEXTENDS: An open text ends when she begins something else in the design, never because the keys went somewhere: Escape, Enter and Tab in her words, a tool, a choice, Undo pressed, another page of the column, the panel closed, the design closed, a press outside the design end it; her words losing the keys, a press in the design or in a list or picker it opened end nothing; breaks: a press into the panel's Weight list, or another window, shuts the text she was styling", () => {
  const acts: ReadonlyArray<readonly [TextAct, boolean]> = [
    [{ kind: "key", key: "Escape" }, true],
    [{ kind: "key", key: "Enter" }, true],
    [{ kind: "key", key: "Tab" }, true],
    [{ kind: "key", key: "a" }, false],
    [{ kind: "left" }, false],
    [{ kind: "press", at: "design" }, false],
    [{ kind: "press", at: "floating" }, false],
    [{ kind: "press", at: "outside" }, true],
    [{ kind: "begin", what: "canvas" }, true],
    [{ kind: "begin", what: "tool" }, true],
    [{ kind: "begin", what: "choice" }, true],
    [{ kind: "begin", what: "undo" }, true],
    [{ kind: "begin", what: "column" }, true],
    [{ kind: "begin", what: "panel" }, true],
    [{ kind: "begin", what: "design" }, true],
  ];
  expect(acts.map(([act]) => textEnds(act))).toEqual(acts.map(([, ends]) => ends));
});
