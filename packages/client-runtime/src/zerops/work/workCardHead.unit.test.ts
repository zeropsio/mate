import { expect, it } from "vite-plus/test";

import type { ProcessMate, ProcessPerson, WorkProcess } from "./processSteps.ts";
import { foldedWork, workCardHead, type WorkCardInput } from "./workCard.ts";

const dana: ProcessPerson = { id: "dana", name: "Dana" };
const lark: ProcessMate = { id: "lark", name: "Lark", tint: "violet" };
const reader = {
  person: dana,
  now: Date.parse("2026-12-06T16:40:00Z"),
  clock: (iso: string) => iso.slice(11, 16),
};

/** Accepted, then broken against main: Dana's step, HQ asking her to have Opal fix it. */
const broken: WorkProcess = {
  process: "work",
  mate: lark,
  owner: dana,
  at: "checking",
  accepted: { by: dana, at: "2026-12-06T14:20:00Z" },
  check: [{ name: "Preview", state: "failed" }],
  hold: {
    word: "no longer builds on main",
    failed: true,
    who: { kind: "person", person: dana },
    press: { act: "ask-to-fix", label: "Ask Opal to fix it", look: "primary" },
  },
};

const checked: WorkProcess = {
  process: "work",
  mate: lark,
  owner: dana,
  at: "checked",
  accepted: { by: dana, at: "2026-12-06T13:20:00Z" },
  checkTookMs: 160_000,
  checkParts: 3,
  merger: { kind: "person", person: dana },
};

// witness: packages/client-runtime/src/zerops/work/workCard.ts |   const line = chat || card.draft !== undefined ? at : undefined; →   const line = chat ? at : undefined;
it("WSA143: A numbered Draft's card in a task's chapter says where it stands on its line and word, open or folded, and folded beside the press that fixes it says what holds it; breaks: a Draft that no longer builds on main reads at its chapter's foot as its number and a bare Ask Opal to fix it", () => {
  const card = (process: WorkProcess): WorkCardInput => ({
    place: "chapter",
    title: "Sort the guestbook's entries newest first",
    draft: 9,
    process,
  });
  const said = (process: WorkProcess) => {
    const folded = foldedWork(card(process), reader);
    return {
      open: workCardHead(card(process), reader).line?.word,
      folded: folded.line?.word,
      worded: folded.worded,
      press: folded.end.kind === "press" ? folded.end.press.act : undefined,
    };
  };
  const merge = said(checked);
  expect({ broken: said(broken), checked: { ...merge, open: merge.open !== undefined } }).toEqual({
    broken: {
      open: "No longer builds on main",
      folded: "No longer builds on main",
      worded: true,
      press: "ask-to-fix",
    },
    checked: { open: true, folded: merge.open, worded: false, press: "merge" },
  });
});
