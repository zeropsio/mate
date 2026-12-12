import { ProviderInstanceId, type CrewRun } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  crewDraftShown,
  crewRunDraft,
  crewRunFromMain,
  crewStartBlocker,
} from "./crew/CrewRunDialog.logic";

import { crewSetupApply } from "./crew/CrewSetup.logic";
import { crewPlanUsedUp } from "./crew/crewLimit.logic";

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
    crewStartBlocker(blocked, true, true, null),
    crewStartBlocker(first, false, true, null),
    crewStartBlocker({ ...blocked, budget: "amount", budgetText: "5" }, true, true, null),
    crewStartBlocker({ ...first, budget: "amount", budgetText: "" }, false, true, null),
    crewStartBlocker({ ...blocked, time: "amount", timeText: "" }, true, true, null),
    crewStartBlocker(blocked, true, false, null),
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

// witness: apps/web/src/components/zerops/crew/CrewRunDialog.logic.ts | if (planUsedUp !== null) return planUsedUp; → if (planUsedUp === "") return planUsedUp;
it("MN-USEDUPSTART: Start says, before it is pressed, that a crewmate's plan is used up, and holds the run back while it is; a crew whose plans all have room starts; breaks: a run starts its lead straight into a weekly limit everyone could see", () => {
  const ready = { ...crewRunDraft(null, true), budget: "unlimited" as const };
  const crewmates = [
    { displayName: "Lead", login: { id: "claudeAgent", label: "Claude" } },
    { displayName: "Builder", login: { id: "codex", label: "Codex" } },
  ];
  const plan = (usedPercent: number) => ({
    checkedAt: "2026-12-12T17:00:00.000Z",
    windows: [
      {
        id: "weekly",
        kind: "weekly" as const,
        label: "Weekly",
        usedPercent,
        resetsAt: "2026-12-16T02:00:00.000Z",
      },
    ],
  });
  const startsAt = (usedPercent: number) =>
    crewStartBlocker(
      ready,
      false,
      true,
      crewPlanUsedUp(
        crewmates,
        [{ instanceId: ProviderInstanceId.make("claudeAgent"), usageLimits: plan(usedPercent) }],
        Date.parse("2026-12-12T17:20:00.000Z"),
      ),
    ) === null;
  expect([startsAt(100), startsAt(40)]).toEqual([false, true]);
});
