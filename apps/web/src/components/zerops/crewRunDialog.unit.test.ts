import { crewStartOptions } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { ProviderInstanceId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewRunDraft, crewRunFromMain, crewStartBlocker } from "./crew/CrewRunDialog.logic";

import { crewSetupApply } from "./crew/CrewSetup.logic";
import { crewPlanUsedUp } from "./crew/crewLimit.logic";

// witness: apps/web/src/components/zerops/crew/CrewSetup.logic.ts |         : { from: main } →         : {}
it("MN392: A crew run started anywhere but on a card — the Crew tab's Start, its setup's first run, the lead's plan — comes from the Mate's main conversation, which hears how it ended, and from none while the Mate has no conversation; breaks: a run started from the Crew tab ends and its report is dropped", () => {
  const start = {
    _tag: "start",
    stopAtUsagePercent: 80,
    landing: "person",
    devGrant: false,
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
      true,
      crewPlanUsedUp(
        crewmates,
        [{ instanceId: ProviderInstanceId.make("claudeAgent"), usageLimits: plan(usedPercent) }],
        Date.parse("2026-12-12T17:20:00.000Z"),
        "24-hour",
      ),
    ) === null;
  expect([startsAt(100), startsAt(40)]).toEqual([false, true]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   hasLead ? "lead" : "person"; →   hasLead ? "person" : "person";
it("MN-LEADLANDS: A crew's first run, from its dialog or any other start (a task's card, Give it a task, the Board's Take), lands each finished piece after the lead's review where the crew has a lead and waits for the person where it has none; a later run from the dialog keeps the last run's choice; breaks: every finished piece of a crew with a lead stops for the person's press", () => {
  const lastRun = {
    ...crewSnapshotFixture().run!,
    options: { stopAtUsagePercent: 80, landing: "person", devGrant: true },
  } as const;
  expect([
    crewRunDraft(null, true),
    crewRunDraft(null, false),
    crewRunDraft(lastRun, true),
    crewStartOptions("plan", true).landing,
    crewStartOptions("plan", false).landing,
  ]).toEqual([
    { landing: "lead", devGrant: false },
    { landing: "person", devGrant: false },
    { landing: "person", devGrant: true },
    "lead",
    "person",
  ]);
});
