import { comingOfBirth, waitingWords } from "@t3tools/client-runtime/data";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { expect, it } from "vite-plus/test";
import type { SharedBirth } from "@t3tools/client-runtime/data";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { sharedBirthPresentation } from "../../zerops/sharedBirths.ts";
import {
  mateBornLine,
  mateComingRowView,
  mateDotLabel,
  mateRowView,
} from "./SidebarMateRow.logic.ts";
import { comingHandOverDestination } from "../../threadRoutes.ts";
import { comingDeletionStage } from "./ZeropsMateComingPage.logic.ts";

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | since: birth.startedAt, → since: undefined,
it("MN20: A Mate's coming line and clock are its HQ birth's from the press to the hello, on every device; breaks: two devices show different clocks or lines for one Mate coming", () => {
  const birth: SharedBirth = {
    id: "birth-1",
    appId: "shop",
    appName: "Shop",
    face: "slate:squircle",
    madeBy: "maker",
    projectId: "project-1",
    importProcessId: null,
    intent: undefined,
    // HQ accepted its operation at 2026-11-21T10:00:00Z.
    startedAt: Date.parse("2026-11-21T10:00:00Z"),
    progress: { phase: "import-accepted", next: { kind: "wait", for: "container" }, reason: null },
    state: "awaiting_link",
    offers: [],
    deletes: null,
  };
  // Every device reads this one birth from HQ: its row says the birth's own row line and counts
  // from HQ's acceptance, not from anything of its own.
  expect(comingOfBirth(birth)).toMatchObject({
    kind: "coming",
    line: sharedBirthPresentation(birth).row,
    since: Date.parse("2026-11-21T10:00:00Z"),
  });
  // Its own page names the step over its bar; one stopped has no step, and says HQ's line instead.
  const started = { ...birth.progress, phase: "container-starting" } as const;
  expect(comingOfBirth({ ...birth, progress: started })).toMatchObject({ step: "starting" });
  expect(comingOfBirth({ ...birth, state: "failed" })).not.toHaveProperty("step");
});

// witness: apps/web/src/components/zerops/ZeropsMateComingPage.logic.ts | if (deletion.kind === "deleting") return { takesPage: true, action: null }; → if (deletion.kind === "deleting") return { takesPage: false, action: null };
it("MN40: A Mate's deletion takes its coming page while it runs, waits or failed, offering Continue only to the maker it waits for and Delete again after a failure only to a person HQ offers the record; breaks: the page of a Mate being deleted connects and hands over into a project that is going, or offers a press HQ refuses", () => {
  const failure = {
    step: "delete_project",
    code: "zerops_refused",
    at: "2026-11-23T10:00:00Z",
    origin: "zerops",
  };
  const waiting = {
    kind: "waiting",
    id: "op-1",
    operationKind: "mate_deletion",
    continueBy: "ada",
    ...waitingWords("token_expired"),
  } as const;
  const deletions = [
    undefined,
    { kind: "none" },
    { kind: "deleting" },
    { ...waiting, yours: true },
    { ...waiting, yours: false },
    { kind: "failed", failure },
  ] as const;
  const examples = deletions.flatMap((deletion) =>
    [true, false].map((remove) => ({ deletion, remove })),
  );
  expect(examples.map(({ deletion, remove }) => comingDeletionStage(deletion, remove))).toEqual([
    { takesPage: false, action: null },
    { takesPage: false, action: null },
    { takesPage: false, action: null },
    { takesPage: false, action: null },
    { takesPage: true, action: null },
    { takesPage: true, action: null },
    { takesPage: true, action: "continue-operation" },
    { takesPage: true, action: "continue-operation" },
    { takesPage: true, action: null },
    { takesPage: true, action: null },
    { takesPage: true, action: "delete" },
    { takesPage: true, action: null },
  ]);
});

// witness: apps/web/src/threadRoutes.ts | to: "/$environmentId/$threadId" as const, → to: "/zerops" as const,
it("MN59: A coming Mate's page hands over to its own conversation's route in place of itself, never to the Overview; breaks: a Mate started from its page lands the person on the Overview", () => {
  const threadRef = {
    environmentId: EnvironmentId.make("env-rye"),
    threadId: ThreadId.make("thread-rye"),
  };
  expect(comingHandOverDestination(threadRef)).toEqual({
    to: "/$environmentId/$threadId",
    params: { environmentId: "env-rye", threadId: "thread-rye" },
    replace: true,
  });
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | shown.waitsOnMaker ? { waitsOnMaker: true } : {} → false ? { waitsOnMaker: true } : {}
it("MN68: A birth HQ holds for its maker's Continue says it waits for its maker, not for you, to whoever HQ does not offer that Continue, and still waits for you to the maker it offers it to; breaks: an Owner or member is told a Mate waits for them when nothing they can press moves it", () => {
  const birth = (offers: SharedBirth["offers"]): SharedBirth => ({
    deletes: "project",
    id: "birth-1",
    appId: "shop",
    appName: "Shop",
    face: "slate:squircle",
    madeBy: "maker",
    projectId: "project-1",
    importProcessId: null,
    intent: undefined,
    startedAt: Date.parse("2026-11-23T10:00:00Z"),
    progress: { phase: "import-accepted", next: { kind: "wait", for: "hq" }, reason: null },
    state: "waiting_for_maker",
    failure: { step: "import", code: "access_lost", at: "2026-11-23T10:01:00Z", origin: "hq" },
    offers,
  });
  const words = (offers: SharedBirth["offers"]) => {
    const coming = comingOfBirth(birth(offers));
    const { dot } = mateComingRowView(mateRowView(undefined, "idle"), coming);
    return dot === undefined ? mateBornLine(coming).words : mateDotLabel(dot);
  };
  expect([words([]), words([]), words(["continue"])]).toEqual([
    "Waiting for its maker",
    "Waiting for its maker",
    NEEDS_YOU_WORD,
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateArrival.ts | birthPresentation(birth, nowMs) → birthPresentation(birth)
it("MN-WEB-SETUP: The arrival stops saying Starting at ten minutes and withdraws the warning after hello", () => {
  const birth: SharedBirth = {
    id: "setup",
    appId: "shop",
    appName: "Shop",
    face: "",
    projectId: "p",
    importProcessId: null,
    intent: undefined,
    startedAt: 0,
    endedAt: 1000,
    state: "awaiting_link",
    progress: { phase: "container-starting", next: { kind: "wait", for: "hello" }, reason: null },
    offers: [],
    deletes: null,
  };
  expect(comingOfBirth(birth, 600999)).toMatchObject({ step: "starting" });
  expect(comingOfBirth(birth, 601000).line).toContain("has not called in");
  expect(comingOfBirth(birth, 601000).line).not.toContain("delete it");
  expect(comingOfBirth({ ...birth, state: "awaiting_registration" }, 601000).line).not.toContain(
    "has not called in",
  );
});
