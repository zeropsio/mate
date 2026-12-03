import type { CrewRun } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  crewDraftShown,
  crewRunDraft,
  crewRunFromMain,
  crewStartBlocker,
} from "./crew/CrewRunDialog.logic";
import { crewFromTemplate } from "@t3tools/shared/crewTemplates";

import { crewSetupApply, crewUncheckedBuilders } from "./crew/CrewSetup.logic";

const lastRun = (budgetUsd: number | "unlimited") =>
  ({
    options: {
      budgetUsd,
      timeLimitHours: 2,
      stopAtUsagePercent: 80,
      landing: "lead",
      devGrant: false,
      leadMayStart: true,
    },
  }) as CrewRun;

// witness: apps/web/src/components/zerops/crew/CrewRunDialog.logic.ts | return spendBlocked && !budgetPicked ? { ...draft, budget: "unlimited", budgetText: "" } : draft; → return draft;
it("MN141: The crew's run dialog starts a crew that can't keep a budget on No limit, the one spend choice that starts it, even when it learns so after it opened, until the person picks a spend, and while Start can't start it says why beside it: the crew not read yet, no spend chosen, a budget this crew can't keep, or an amount or hours not typed; breaks: Start sits disabled with nothing saying what to press", () => {
  const first = crewRunDraft(null, true);
  const blocked = crewDraftShown(crewRunDraft(lastRun(5), true), true, false);
  expect([
    crewDraftShown(first, true, false).budget,
    blocked.budget,
    crewDraftShown({ ...first, budget: "amount", budgetText: "5" }, true, true).budget,
    crewStartBlocker(blocked, true, true),
    crewStartBlocker(first, false, true),
    crewStartBlocker({ ...blocked, budget: "amount", budgetText: "5" }, true, true),
    crewStartBlocker({ ...first, budget: "amount", budgetText: "" }, false, true),
    crewStartBlocker({ ...blocked, time: "amount", timeText: "" }, true, true),
    crewStartBlocker(blocked, true, false),
  ]).toEqual([
    "unlimited",
    "unlimited",
    "amount",
    null,
    "Choose how much it may spend, or No limit.",
    "This crew can't keep a budget: choose No limit.",
    "Type how much it may spend, or choose No limit.",
    "Type how many hours it may work, or choose No limit.",
    "Reading the crew…",
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewSetup.logic.ts |         : { from: main } →         : {}
it("MN392: A crew run started anywhere but on a card — the Crew tab's Start, its setup's first run, the lead's plan — comes from the Mate's main conversation, which hears how it ended, and from none while the Mate has no conversation; breaks: a run started from the Crew tab ends and its report is dropped", () => {
  const start = {
    _tag: "start",
    budgetUsd: "unlimited",
    timeLimitHours: 8,
    stopAtUsagePercent: 80,
    landing: "person",
    devGrant: false,
    leadMayStart: true,
  } as const;
  const { _tag, ...options } = start;
  const from = crewRunFromMain("main-chat");
  expect([
    from,
    crewRunFromMain(undefined),
    crewSetupApply(undefined, start, from),
    crewSetupApply(undefined, start, undefined),
  ]).toEqual([
    { conversationId: "main-chat" },
    undefined,
    { _tag: "apply", start: { from: { conversationId: "main-chat" }, options } },
    { _tag: "apply", start: { options } },
  ]);
});

// witness: apps/web/src/components/zerops/crew/CrewSetup.logic.ts |   members.filter((member) => member.kind === "writer" && (member.check ?? "").trim() === ""); →   members.filter((member) => member.kind !== "lead" && (member.check ?? "").trim() === "");
it("MN393: A crew's setup names each builder drafted with no check, a blank one included, and none that has one, nor a lead or a reviewer, who build nothing; breaks: a crew whose builders break the build lands its work unchecked with nothing said before Start", () => {
  const [lead, first, second] = crewFromTemplate({
    template: "lead-and-builders",
    crew: "crew",
    devHosts: [],
  }).members;
  const members = [
    lead!,
    { ...first!, check: "npm run build" },
    { ...second!, check: "  " },
    { ...second!, handle: "rev", kind: "reader" as const, readOnly: true },
  ];
  expect(crewUncheckedBuilders(members).map((member) => member.handle)).toEqual([second!.handle]);
});
