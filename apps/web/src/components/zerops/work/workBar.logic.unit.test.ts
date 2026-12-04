import { changePressWords, changeStandingLine } from "@t3tools/client-runtime/zerops";
import { standingLiterals } from "@t3tools/client-runtime/zerops/standingLiterals";
import { HqChange } from "@t3tools/shared/hqChanges";
import { HqNavigationChange } from "@t3tools/shared/hqStream";
import { Schema } from "effect";
import { expect, it } from "vite-plus/test";

import { changeBarFixtures, offeredBarFixtures } from "~/design/work/bar.states";
import { changeWorkBar, workBar, type WorkBarModel } from "./workBar.logic";
import { formatWorkTime } from "./workTime";

function inline<Action>({ primary, secondary }: WorkBarModel<Action>) {
  return [primary, secondary].flatMap((button) => (button === undefined ? [] : [button]));
}

function intents<Action>(bar: WorkBarModel<Action>) {
  return [...inline(bar), ...bar.menu].map(({ intent }) => intent);
}

// witness: packages/client-runtime/src/zerops/work/workStep.ts | menu: writes.filter((press) => press.id !== primary?.id && press.id !== secondary?.id), → menu: writes.filter((press) => press.id !== "drop"),
it("WK91: The Work menu offers a pinned Drop only where HQ offered it for the reader, even on the reader's own work", () => {
  for (const fixture of [
    changeBarFixtures["bar-ready"],
    changeBarFixtures["bar-checking"],
    changeBarFixtures["bar-did-not-pass"],
    changeBarFixtures["bar-accepted"],
    changeBarFixtures["bar-conflict"],
    {
      ...changeBarFixtures["bar-accepted"],
      change: { ...changeBarFixtures["bar-accepted"].change, ...standingLiterals.notMergedCheck },
    },
  ]) {
    const change = { ...fixture.change, authorUserId: fixture.reader.userId };
    const bar = changeWorkBar({ ...fixture, change });
    expect(inline(bar).map(({ id }) => id)).not.toContain("drop");
    expect(bar.menu.find(({ id }) => id === "drop")?.intent).toMatchObject({
      kind: "press",
      action: {
        press: "drop",
        write: {
          kind: "close-reviewed-change",
          ...(change.acceptedVersion === undefined
            ? { expectedHead: change.revision?.head, expectedText: change.revision?.text }
            : { expectedVersion: change.acceptedVersion.number }),
        },
      },
    });
    for (const may of [[], change.may.filter((press) => press !== "drop")]) {
      const readOnly = changeWorkBar({ ...fixture, change: { ...change, may } });
      expect([...inline(readOnly), ...readOnly.menu].map(({ id }) => id)).not.toContain("drop");
    }
  }
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | return change.asks === true ? "reconnect" : "wait"; → return change.asks === true ? "wait" : "reconnect";
it("WK94: GitHub-disconnected work offers its repository's reconnect only to the Owner or Admin HQ asks, and other readers see who it waits for", () => {
  const writer = changeBarFixtures["bar-github-reconnect"];
  const reader = changeBarFixtures["bar-github-wait"];
  const decode = Schema.decodeUnknownSync(HqChange);
  const decodeNavigation = Schema.decodeUnknownSync(HqNavigationChange);
  const change = decode(writer.change);
  const navigation = {
    ...reader.change,
    hasHead: true,
    standing: { ...reader.change.standing, draft: { kind: "ready" } },
  };
  const compact = decodeNavigation(navigation);
  expect(compact.next).toEqual({ who: "structure-writers", move: "reconnect" });
  expect(changeStandingLine(compact)?.words).toBe("can’t merge · GitHub disconnected");
  const offered = changeWorkBar({ ...writer, change });
  expect(offered.state).toBe("can’t merge · GitHub disconnected · your turn");
  expect(offered.primary).toMatchObject({
    label: "Reconnect GitHub…",
    intent: {
      kind: "press",
      action: {
        press: "reconnect",
        location: {
          to: "/group/$groupId/flow",
          params: { groupId: change.appId },
          search: { mirror: change.appId, repo: change.repo },
        },
      },
    },
  });
  const waiting = changeWorkBar({ ...reader, change: decode(reader.change) });
  expect(waiting.state).toBe("can’t merge · GitHub disconnected");
  expect(intents(waiting)).toEqual([]);
  for (const next of [
    { who: "everyone", move: "reconnect" },
    { who: "structure-writers", move: "replace" },
  ]) {
    expect(() => decode({ ...change, next })).toThrow();
    expect(() => decodeNavigation({ ...navigation, next })).toThrow();
  }
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | secondary: step.secondary === undefined ? undefined : press(step.secondary), → secondary: undefined,
it("WK10: Both Accept choices stay inline in the reader's preferred order", () => {
  for (const [fixture, order] of [
    [changeBarFixtures["bar-ready"], ["change", "merge"]],
    [changeBarFixtures["bar-merge-first"], ["merge", "change"]],
  ] as const) {
    const bar = changeWorkBar(fixture);
    expect(bar.state).toBeTruthy();
    expect(inline(bar).map(({ intent }) => intent)).toEqual(
      order.map((wish) => ({
        kind: "press",
        action: expect.objectContaining({
          write: expect.objectContaining({
            kind: "accept-revision",
            expectedHead: fixture.change.revision?.head,
            expectedText: fixture.change.revision?.text,
            wish,
          }),
        }),
      })),
    );
    expect(bar.menu.map(({ id }) => id)).toEqual(["drop"]);
  }
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | menu: step.menu.map(press), → menu: [],
it("WK11: A bar can offer only a menu while keeping its standing visible", () => {
  const working = changeWorkBar(changeBarFixtures["bar-making"]);
  expect(working.state).toBeTruthy();
  expect(inline(working)).toEqual([]);
  expect(working.menu.map(({ id }) => id)).toEqual(["drop"]);
  const stage = workBar(offeredBarFixtures["bar-add-stage"]);
  expect(inline(stage)).toEqual([]);
  expect(stage.state).toBe(offeredBarFixtures["bar-add-stage"].state);
  expect(stage.menu.map(({ id }) => id)).toEqual(["add-stage"]);
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | activity === undefined || step.tone === "quiet" → true
it("WK12: Accept checks the pinned build before the Checked card offers Merge", () => {
  const checking = changeBarFixtures["bar-checking"];
  const bar = changeWorkBar(checking);
  expect(bar.tone).toBe("busy");
  expect(bar.activity?.words).toBe("checking · 1 of 1 · 1m 20s");
  expect(bar.primary).toBeUndefined();
  expect(bar.secondary?.intent).toMatchObject({
    kind: "press",
    action: {
      press: "stop",
      write: {
        buildId: checking.change.previewBuild?.id,
        expectedHead: checking.change.revision?.head,
      },
    },
  });
  const checked = changeWorkBar(changeBarFixtures["bar-accepted"]);
  expect(checked.state).toContain("accepted by you");
  expect(checked.explain).toBeTruthy();
  expect(checked.primary?.id).toBe("merge");
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts | ${checking(progress)} · then it merges → ${checking(progress)}
it("WK116: Accept and merge says what follows its check and leaves no repeat Merge during the merge", () => {
  const checking = changeWorkBar(changeBarFixtures["bar-checking-merge"]);
  expect(checking.state).toContain("then it merges");
  expect(checking.secondary?.id).toBe("stop");
  const merging = changeWorkBar(changeBarFixtures["bar-merging"]);
  expect(merging.state).toBe("merging");
  expect(merging.primary).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask?.kind !== "fix") return undefined; → false) return undefined;
it("WK13: A check failure keeps the offered rule restart and offers recovery only on HQ’s fix ask", () => {
  const fixture = changeBarFixtures["bar-did-not-pass"];
  const bar = changeWorkBar({ ...fixture, canRecover: true });
  expect(bar.tone).toBe("failed");
  expect(bar.primary?.id).toBe("try-again");
  const failed = changeBarFixtures["bar-check-needs-fix"];
  const fixed = changeWorkBar({ ...failed, canRecover: true });
  expect(fixed.primary?.id).toBe("recover");
  const withoutAsk = changeWorkBar({
    ...failed,
    row: { ...failed.row, ask: null },
    canRecover: true,
  });
  expect(withoutAsk.tone).toBe("failed");
  expect(withoutAsk.primary).toBeUndefined();
  expect(bar.primary).toEqual(
    expect.objectContaining({
      intent: {
        kind: "press",
        action: expect.objectContaining({
          press: "try-again",
          write: expect.objectContaining({ kind: "resume-draft-rule" }),
        }),
      },
    }),
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | changePastActor(evidence?.acceptedVersion?.acceptedBy, reader) → changePastActor(undefined, reader)
it("WK14: A colleague's accepted work names the acceptor from the version and keeps the reader's Merge", () => {
  for (const [fixture, acceptor] of [
    [changeBarFixtures["bar-accepted"], "you"],
    [changeBarFixtures["bar-colleague"], "Theo"],
  ] as const) {
    const bar = changeWorkBar(fixture);
    expect(bar.state).toContain(acceptor);
    expect(bar.state).toContain(formatWorkTime(fixture.change.acceptedVersion!.acceptedAt));
    expect(bar.primary?.intent).toMatchObject({
      action: {
        press: "merge",
        write: {
          expectedVersion: fixture.change.acceptedVersion?.number,
        },
      },
    });
    const readOnly = changeWorkBar({
      ...fixture,
      change: { ...fixture.change, ...standingLiterals.mergeableReader },
    });
    expect(readOnly.state).toBe(bar.state.replace(/ · your turn$/u, ""));
    expect(intents(readOnly)).toEqual([]);
  }
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | `ask:${action.write.userId}` → action.press
it("WK15: A merge ask keeps the other recipients in the menu and targets only the chosen recipient", () => {
  const fixture = changeBarFixtures["bar-ask-merge"];
  const bar = changeWorkBar(fixture);
  const rhea = bar.menu[0]?.intent;
  expect(bar.primary?.intent).toMatchObject({ action: { write: { userId: "theo" } } });
  expect(rhea).toMatchObject({ action: { write: { userId: "rhea" } } });
  expect(bar.secondary).toBeUndefined();
  if (rhea?.kind !== "press" || !("write" in rhea.action))
    throw new Error("Rhea must have a merge ask");
  const sending = changeWorkBar({
    ...fixture,
    request: {
      action: rhea.action,
      id: "ask-rhea",
      progress: { stage: "unknown" },
    },
  });
  expect(sending.pending).toBe(sending.menu[0]?.id);
  expect(sending.pending).not.toBe(sending.primary?.id);
  expect(intents(sending).every((intent) => intent === null)).toBe(true);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | writesWith(undefined, write("take-back")) → writesWith()
it("WK16: The reader can take back an existing merge ask directly and still ask another recipient", () => {
  const bar = changeWorkBar(changeBarFixtures["bar-asked"]);
  expect(bar.state).toContain("Theo");
  expect(inline(bar).map(({ id }) => id)).toEqual(["take-back"]);
  expect(bar.menu.map(({ id }) => id)).toEqual(["ask:rhea", "ask:luis", "drop"]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (change?.kind === "merging") return cell("C11"); → if (change?.kind === "merging") return cell("C3");
it("WK17: While a merge is running the bar reports activity and carries no repeat Merge", () => {
  const accepted = changeBarFixtures["bar-accepted"];
  const press = changeWorkBar(accepted).primary?.intent;
  expect(press?.kind).toBe("press");
  if (press?.kind !== "press" || !("write" in press.action))
    throw new Error("The accepted work must offer Merge");
  const sending = changeWorkBar({
    ...accepted,
    request: { action: press.action, id: "merge-request", progress: { stage: "submitting" } },
  });
  expect(sending).toMatchObject({
    pending: "merge",
    state: changeWorkBar(accepted).state,
    primary: { intent: null },
  });

  const bar = changeWorkBar(changeBarFixtures["bar-merging"]);
  expect(bar.state).toBeTruthy();
  expect(bar.tone).toBe("busy");
  expect(intents(bar)).toEqual([]);
  const landed = changeBarFixtures["bar-stage-needs-fix"];
  const staging = changeWorkBar({
    ...landed,
    row: { ...landed.row, ask: null, busy: ["stage"], failed: [] },
  });
  expect(staging.state).toBe("in main · going to Stage");
  expect(staging.explain).toContain("Stage is building it");
  expect(staging.primary).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | writesWith(taken ? undefined : write("ask-mate")) → writesWith()
it("WK18: The author can ask their Mate to resolve a conflict directly and a reader cannot", () => {
  const fixture = changeBarFixtures["bar-conflict"];
  const author = changeWorkBar(fixture);
  const reader = changeWorkBar({
    ...fixture,
    change: { ...fixture.change, ...standingLiterals.conflictReader },
  });
  expect(author.state).toBe(`${reader.state} · your turn`);
  expect(intents(reader)).toEqual([]);
  expect(author.primary?.intent).toMatchObject({
    action: {
      press: "ask-mate",
      write: {
        kind: "ask-mate",
        expectedVersion: fixture.change.acceptedVersion?.number,
      },
    },
  });
  const taken = changeWorkBar({
    ...fixture,
    change: { ...fixture.change, ...standingLiterals.conflictTold },
  });
  expect(taken.primary).toBeUndefined();
  expect(taken.explain).toContain("Anya is bringing main in");
  const revised = changeWorkBar(changeBarFixtures["bar-ready"]);
  expect(revised.primary?.id).toBe("accept");
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | closedWhen: workMoment(change.closedAt ?? undefined), → closedWhen: undefined,
it("WK19: Dropped work displays its closing time and leaves no available press", () => {
  const fixture = changeBarFixtures["bar-dropped"];
  const bar = changeWorkBar(fixture);
  expect(bar.state).toContain(formatWorkTime(fixture.change.closedAt!));
  expect(bar.state).toContain("Dropped by Anya");
  expect(intents(bar)).toEqual([]);
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | receipt !== undefined && receipt.kind !== "refused" → receipt !== undefined
it("WK20: An HQ refusal shows its reason and leaves the still offered press available", () => {
  const fixture = changeBarFixtures["bar-refused"];
  const reason = "GitHub's required check declined the merge.";
  const bar = changeWorkBar({
    ...fixture,
    request: { ...fixture.request!, progress: { stage: "refused", reason } },
  });
  expect(bar).toMatchObject({ state: reason, tone: "failed", pending: null });
  expect(bar.primary?.intent).toMatchObject({ action: { press: "merge" } });
  const recorded = changeWorkBar({
    ...fixture,
    request: undefined,
    change: {
      ...fixture.change,
      ...standingLiterals.notMergedRefusedMerger,
    },
  });
  expect(recorded).toMatchObject({ tone: "failed", primary: { id: "merge" } });
  expect(recorded.state).not.toBe(changeWorkBar(changeBarFixtures["bar-accepted"]).state);
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | const writes = actions.filter((action) => action.press !== "review"); → const writes = actions.filter((action) => action.press !== "review" && action.press !== "rebuild");
it("WK21: Trying on today's main belongs in the menu when the review offers it", () => {
  const fixture = changeBarFixtures["bar-menu"];
  const bar = changeWorkBar(fixture);
  expect(inline(bar).map(({ id }) => id)).toEqual(["merge"]);
  expect(bar.menu.map(({ id }) => id)).toEqual(["rebuild", "drop"]);
  expect(bar.menu[0]?.intent).toMatchObject({
    action: {
      write: {
        kind: "rebuild-version",
        expectedVersion: fixture.change.acceptedVersion?.number,
      },
    },
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | press.id !== primary?.id && press.id !== secondary?.id → press.id !== "not-now" && press.id !== primary?.id && press.id !== secondary?.id
it("WK22: The offered Not now stays behind the menu and stops only the accepted version's automatic merge", () => {
  const fixture = changeBarFixtures["bar-not-now"];
  const bar = changeWorkBar(fixture);
  expect(inline(bar)).toEqual([]);
  expect(bar.menu[0]?.intent).toMatchObject({
    action: {
      press: "not-now",
      write: {
        kind: "stop-automatic-merge",
        expectedVersion: fixture.change.acceptedVersion?.number,
      },
    },
  });
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | id, label, sentence, destructive, intent: → id, label, sentence: undefined, destructive, intent:
it("WK23: Each Accept choice carries the sentence that describes its own consequence", () => {
  const { primary, secondary } = changeWorkBar(changeBarFixtures["bar-tooltip"]);
  expect(primary?.sentence).toBe(changePressWords("accept").sentence);
  expect(secondary?.sentence).toBe(changePressWords("accept-merge").sentence);
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | menu: menu.map(button), → menu: [],
it("WK24: Takes stand beside the task's state and the task's menu keeps its offered order", () => {
  for (const fixture of [offeredBarFixtures["bar-asks"], offeredBarFixtures["bar-not-started"]]) {
    const bar = workBar(fixture);
    expect(bar.state).toBe(fixture.state);
  }
  expect(workBar(offeredBarFixtures["bar-asks"]).primary).toBeUndefined();
  expect(workBar(offeredBarFixtures["bar-not-started"]).primary?.id).toBe("take");
  const menu = workBar(offeredBarFixtures["bar-task-menu"]);
  expect(menu.menu.map(({ id }) => id)).toEqual(["done", "release", "stop"]);
  expect(menu.menu[2]?.destructive).toBe(true);
  expect(inline(menu)).toEqual([]);
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | receipt?.kind === "pending" || receipt?.kind === "read" → receipt?.kind === "read"
it("WK25: A sent press spins in its own place and turns off every press until HQ answers", () => {
  const fixture = changeBarFixtures["bar-pending"];
  for (const progress of [
    fixture.request!.progress,
    { stage: "unknown" },
    { stage: "uncertain", next: "asking-owner" },
  ] as const) {
    const bar = changeWorkBar({ ...fixture, request: { ...fixture.request!, progress } });
    expect(bar.pending).toBe("accept");
    expect(bar.state).toBe(changeWorkBar(changeBarFixtures["bar-ready"]).state);
    expect(intents(bar)).toEqual([null, null, null]);
  }
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | requestId: request.id → requestId: id
it("WK26: Retrying an unsent or uncertain press uses the same slot and original request identity", () => {
  const fixture = changeBarFixtures["bar-unsent"];
  for (const progress of [
    fixture.request!.progress,
    { stage: "uncertain", next: "ask-owner-again" },
  ] as const) {
    const bar = changeWorkBar({ ...fixture, request: { ...fixture.request!, progress } });
    expect(bar.primary?.id).toBe(fixture.request!.action.press);
    expect(intents(bar)).toEqual([{ kind: "retry", requestId: fixture.request!.id }, null, null]);
    expect(bar.pending).toBeNull();
  }
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | receipt.kind !== "refused" → receipt.kind !== "refused" && receipt.kind !== "unanswered"
it("WK27: An unresolved request keeps the presses off and passes along its reason", () => {
  const fixture = changeBarFixtures["bar-unresolved"];
  const reason = "The repository has yet to answer.";
  const bar = changeWorkBar({
    ...fixture,
    request: {
      ...fixture.request!,
      progress: {
        stage: "unresolved",
        operationId: null,
        nextActor: "HQ",
        reason,
      },
    },
  });
  expect(intents(bar)).toEqual([null, null, null]);
  expect(bar).toMatchObject({ pending: null, state: reason, tone: "quiet" });
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | receipt.kind !== "refused" → receipt.kind !== "refused" && receipt.kind !== "moved"
it("WK28: A moved revision keeps the stale presses disabled until the bar receives the newer read", () => {
  const fixture = changeBarFixtures["bar-revision-moved"];
  const stale = changeWorkBar(fixture);
  expect(stale.tone).toBe("failed");
  expect(intents(stale)).toEqual([null, null, null]);
  const revision = { head: "c".repeat(40), text: "new description", state: "ready" } as const;
  const fresh = changeWorkBar({
    ...fixture,
    request: undefined,
    change: { ...fixture.change, revision },
  });
  expect(fresh.state).not.toBe(stale.state);
  expect(fresh.primary?.intent).toMatchObject({
    action: {
      write: {
        expectedHead: revision.head,
        expectedText: revision.text,
      },
    },
  });
});

// witness: apps/web/src/components/zerops/work/workBar.logic.ts | || receipt?.kind === "read" → || receipt?.kind === "retry"
it("WK29: Acknowledgement keeps the pressed slot waiting for the refreshed standing", () => {
  const fixture = changeBarFixtures["bar-pending"];
  for (const progress of [
    { stage: "accepted", operationId: "op" },
    { stage: "reflected", operationId: "op" },
    { stage: "done", operationId: "op", outcome: "succeeded" },
  ] as const) {
    const bar = changeWorkBar({ ...fixture, request: { ...fixture.request!, progress } });
    expect(bar.pending).toBe("accept");
    expect(intents(bar)).toEqual([null, null, null]);
  }
  const updated = changeWorkBar(changeBarFixtures["bar-checking"]);
  expect(inline(updated).map(({ id }) => id)).toEqual(["stop"]);
  expect(updated.pending).toBeNull();
});
