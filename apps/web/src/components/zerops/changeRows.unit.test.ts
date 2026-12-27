import { MessageId, TurnId } from "@t3tools/contracts";
import { assert, expect, it } from "vite-plus/test";

import {
  mergedAutomaticallyReport,
  partsRunningReport,
  previewBuildingReport,
  previewFailedReport,
  standupStoppedReport,
  standupWaitsOnSetupReport,
  twoDraftReport,
} from "../../design/change-rows.fixtures";
import type { TimelineEntry } from "../../session-logic";
import {
  conversationWorkPlacement,
  deriveConversationStructure,
  deriveOutcome,
} from "../chat/conversation.logic";
import { resultRows } from "../chat/runResult.logic";

// witness: apps/web/src/components/chat/runResult.logic.ts | const label = askToMerge ?? button; → const label = askToMerge ?? "Review";
it("MN314: The turn result shows the reported Preview build progress with View.", () => {
  const { facts, outcome } = previewBuildingReport;
  const change = facts.changes.reading.changes[0]!;
  const build = change.previewBuild;
  assert(build !== undefined);
  expect(resultRows(outcome)).toEqual([]);
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      change: {
        status: {
          place: "preview",
          kind: "building",
          build: { progress: { number: 1, total: 3 } },
        },
      },
      action: {
        kind: "review",
        label: "View",
        target: {
          kind: "change",
          groupId: facts.changes.groupId,
          number: change.number,
        },
      },
    },
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | label: review && askToMerge === undefined ? "Review" : (label ?? "Review"), → label: review && askToMerge === undefined ? "View" : (label ?? "Review"),
it("MN315: The turn result shows the failed Preview's reason and offers Review for that change.", () => {
  const { facts, outcome } = previewFailedReport;
  const change = facts.changes.reading.changes[0]!;
  const reason = change.previewBuild?.parts?.[0]?.reason;
  assert(reason !== undefined);
  expect(resultRows(outcome, facts)).toMatchObject([
    {
      change: {
        status: { place: "preview", kind: "failed", sentence: expect.stringContaining(reason) },
      },
      action: {
        kind: "review",
        label: "Review",
        target: { kind: "change", number: change.number },
      },
    },
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | off: "muted", → off: "attention",
it("MN316: A ready Draft stays neutral in the turn result.", () => {
  const { facts, outcome } = twoDraftReport;
  expect(resultRows(outcome, facts).map((row) => row.tone)).toEqual(["muted", "muted"]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | ok: "ok", → ok: "muted",
it("MN317: The turn result marks a merged change as complete when navigation has dropped it.", () => {
  const { facts, outcome } = mergedAutomaticallyReport;
  expect(resultRows(outcome, facts)).toMatchObject([{ tone: "ok", action: null }]);
});

function handover(
  turnId: TurnId,
  action: "open-change" | "describe-change",
  number: number,
  createdAt = "2026-01-15T08:15:00.000Z",
): TimelineEntry {
  const id = `${turnId}:${number}:${action}`;
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: "zerops_workflow",
      tone: "tool",
      toolInput: action === "describe-change" ? { action, handover: true } : { action },
      toolLifecycleStatus: "completed",
      detail: JSON.stringify({
        pullRequest: number,
        pullRequestUrl: `https://hq.example.test/changes/project/${number}`,
      }),
    },
  };
}

/** A call of the turn that names no change: what a turn reworking a Draft does before it pushes. */
function reading(turnId: TurnId): TimelineEntry {
  const id = `${turnId}:read`;
  const createdAt = "2026-01-15T08:20:00.000Z";
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: "zerops_logs",
      tone: "tool",
      toolInput: {},
      toolLifecycleStatus: "completed",
    },
  };
}

// witness: apps/web/src/components/chat/runResult.logic.ts | return (outcome.cards ?? []).flatMap((own) => { → return outcome.changes.flatMap((own) => {
it("MN532: A turn draws the work cards placed at it, never every change it left: a Draft a later turn worked on again draws its one card at that later turn, and the turn that opened it draws only the others; breaks: a Draft has two cards, or its card stays above the turn that last worked on it", () => {
  const first = TurnId.make("two-drafts");
  const next = TurnId.make("update-one-draft");
  const { turns } = deriveConversationStructure({
    runCards: {},
    timelineEntries: [
      handover(first, "open-change", 5),
      handover(first, "describe-change", 5),
      handover(first, "open-change", 6),
      handover(first, "describe-change", 6),
      handover(next, "describe-change", 6),
    ],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const [turn, later] = turns;
  assert(turn !== undefined && later !== undefined);
  const { cards } = conversationWorkPlacement(
    turns,
    () => false,
    () => undefined,
    "project",
  );
  const drawn = (at: typeof turn, after: ReadonlyArray<typeof turn>) => {
    const outcome = deriveOutcome({
      turn: at,
      landed: [],
      later: after,
      cards: cards.get(at.key),
      stoodBy: [],
    });
    return outcome === null
      ? []
      : resultRows(outcome, twoDraftReport.facts).map((row) => row.change?.link.number);
  };
  expect({ first: drawn(turn, [later]), later: drawn(later, []) }).toEqual({
    first: [5],
    later: [6],
  });
});

/** A turn's group-recipe call for `service`, completed with zcp's answer `answer`. */
function proposal(
  turnId: TurnId,
  service: string,
  answer: object,
  createdAt = "2026-01-15T08:16:00.000Z",
): TimelineEntry {
  const id = `${turnId}:${service}:group-recipe`;
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: "zerops_workflow",
      tone: "tool",
      toolInput: { action: "group-recipe", service },
      toolLifecycleStatus: "completed",
      detail: JSON.stringify(answer),
    },
  };
}

// witness: packages/shared/src/changeHandover.ts | return action !== undefined && (isDraftAction(action, input) || action === SETUP_ACTION); → return action !== undefined && isDraftAction(action, input);
it("MN-SETUPLEFT: A turn whose group-recipe call zcp answers with the setup change it proposed holds that change's card, of the application its address names, beside the Draft it handed over; breaks: a setup change a Mate proposed has no card under its turn, though its words link it", () => {
  const turnId = TurnId.make("adds-cache");
  const { turns } = deriveConversationStructure({
    runCards: {},
    timelineEntries: [
      handover(turnId, "describe-change", 33),
      proposal(turnId, "cache", {
        groupRepo: "group",
        branch: "mate/shop/34",
        tiers: ["AI Agent: adds cache", "Stage: adds cache"],
        change: 34,
        changeUrl: "https://hq.example.test/changes/setup-app/34",
        message: 'Proposed cache to the recipe repository "group" as change #34.',
      }),
    ],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const [turn] = turns;
  assert(turn !== undefined);
  const { cards } = conversationWorkPlacement(
    turns,
    () => false,
    () => undefined,
    "project",
  );
  expect(cards.get(turn.key)).toEqual([
    { number: 33, appId: "project" },
    { number: 34, appId: "setup-app", setup: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workPlacement.ts | (turn, index) => index < first && turn.left.some((change) => !setup.has(change)), → (turn, index) => index < first && turn.left.length > 0,
it("MN-SETUPWORK: A setup change's card stands at the turn that proposed it, its work that turn's own, and it never ends a Draft's earlier work: a Draft described after it counts its work from the turn that changed the files; breaks: a Draft's Worked time and what it took start at a setup proposal, leaving out the turn that built it", () => {
  const edit = TurnId.make("edits-files");
  const propose = TurnId.make("proposes-cache");
  const describe = TurnId.make("describes-draft");
  const { turns } = deriveConversationStructure({
    runCards: {},
    timelineEntries: [
      said(edit),
      reading(edit),
      proposal(
        propose,
        "cache",
        {
          groupRepo: "group",
          change: 34,
          changeUrl: "https://hq.example.test/changes/project/34",
        },
        "2026-01-15T08:22:00.000Z",
      ),
      handover(describe, "describe-change", 33, "2026-01-15T08:24:00.000Z"),
    ],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const keyOf = new Map(turns.map((turn) => [turn.turnId, turn.key]));
  const { cards, since } = conversationWorkPlacement(
    turns,
    (turn) => turn.turnId === edit,
    () => undefined,
    "project",
  );
  const numbers = (turnId: TurnId) => cards.get(keyOf.get(turnId)!)?.map((card) => card.number);
  expect({
    proposed: numbers(propose),
    described: numbers(describe),
    proposedSince: since.get(keyOf.get(propose)!),
    describedSince: since.get(keyOf.get(describe)!),
  }).toEqual({
    proposed: [34],
    described: [33],
    proposedSince: keyOf.get(propose),
    describedSince: keyOf.get(edit),
  });
});

/** The person's message that opens a turn. */
function said(turnId: TurnId): TimelineEntry {
  const id = `${turnId}:said`;
  const createdAt = "2026-01-15T08:18:00.000Z";
  return {
    id,
    kind: "message",
    createdAt,
    message: {
      id: MessageId.make(id),
      role: "user",
      text: "The loading states are poorly done",
      turnId,
      streaming: false,
      createdAt,
      updatedAt: createdAt,
    },
  };
}

/** The Drafts numbered, of the application the hand-overs above name. */
const inApp = (numbers: ReadonlyArray<number>) =>
  numbers.map((number) => ({ appId: "project", number }));

/**
 * The Drafts each turn names on its head, by turn: `about`, what the server says each turn's runs
 * were about; `workingOn`, the turn at work and its own share of what its row says its runs at
 * work are about (`EngineRunCard.workingOn`); `helpers`, what each turn's helpers left.
 */
function headDrafts(
  entries: ReadonlyArray<TimelineEntry>,
  given: {
    readonly about?: Readonly<Record<string, ReadonlyArray<number>>>;
    readonly workingOn?: Readonly<Record<string, ReadonlyArray<number>>>;
    readonly helpers?: Readonly<Record<string, ReadonlyArray<number>>>;
  } = {},
) {
  const { turns } = deriveConversationStructure({
    runCards: {},
    timelineEntries: entries,
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const { drafts } = conversationWorkPlacement(
    turns,
    () => false,
    (turn) => {
      const working = given.workingOn?.[turn.turnId ?? ""];
      return {
        about: inApp(given.about?.[turn.turnId ?? ""] ?? []),
        // A helper's push names no application: the Mate's.
        helpersLeft: (given.helpers?.[turn.turnId ?? ""] ?? []).map((number) => ({ number })),
        ...(working === undefined ? {} : { workingOn: inApp(working) }),
      };
    },
    "project",
  );
  return turns.map((turn) => drafts.get(turn.key)?.map((draft) => draft.number) ?? []);
}

// witness: apps/web/src/components/chat/conversation.logic.ts |       card?.workingOn !== undefined → false
it("MN-HEADKNOWN: A turn names on its head only the Drafts it is known to work on: while it works, its card's share of what its row says its runs at work are about, so a message aimed at one names it from its first second; once over, what its runs were about and each it or a helper of it handed over or pushed to; a turn about none whose calls left none names none, though Drafts the conversation opened stand open beside it; breaks: a free message about something else heads its working card with a Draft it has nothing to do with, a turn aimed at one of two open Drafts names both, or a working head names a Draft its card offers to accept", () => {
  const opened = TurnId.make("opens-two");
  const next = TurnId.make("next");
  const before = [handover(opened, "open-change", 5), handover(opened, "open-change", 6)];
  const heads = (entries: ReadonlyArray<TimelineEntry>, given: Parameters<typeof headDrafts>[1]) =>
    headDrafts([...before, said(next), reading(next), ...entries], given);
  const pushed = [handover(next, "describe-change", 6)];
  expect({
    free: heads([], {}),
    aimed: heads([], { about: { [next]: [6] } }),
    pushes: heads(pushed, {}),
    helper: heads([], { helpers: { [next]: [6] } }),
    working: heads([], { workingOn: { [next]: [6] } }),
    workingFree: heads(pushed, { workingOn: { [next]: [] } }),
  }).toEqual({
    free: [[5, 6], []],
    aimed: [[5, 6], [6]],
    pushes: [[5, 6], [6]],
    helper: [[5, 6], [6]],
    working: [[5, 6], [6]],
    workingFree: [[5, 6], []],
  });
});

// witness: apps/web/src/components/chat/conversation.logic.ts |             ...(card?.about ?? []), →             ...(card?.about ?? []).map((d) => ({ ...d, appId: appId ?? d.appId })),
it("MN-HEADAPP: A turn names on its head each Draft its runs were about in that Draft's own application, one of the application its Mate has since left included, beside the Draft it handed over in its Mate's application now; breaks: the chip of a turn that worked on the old application's #8 before its Mate moved presses this application's #8", () => {
  const turn = TurnId.make("before-the-move");
  const { turns } = deriveConversationStructure({
    runCards: {},
    timelineEntries: [said(turn), reading(turn), handover(turn, "describe-change", 9)],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const { drafts } = conversationWorkPlacement(
    turns,
    () => false,
    () => ({ about: [{ appId: "before-the-move", number: 8 }] }),
    "project",
  );
  expect(turns.map((one) => drafts.get(one.key))).toEqual([
    [
      { appId: "before-the-move", number: 8 },
      { appId: "project", number: 9 },
    ],
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | if (opensNothing && service.word === DEV_SERVER_RUNS) continue; → if (opensNothing && service.word === "") continue;
it('MN292: A dev server that only runs, with no address to open, is not told as what a turn left; breaks: every answer ends on a "Dev server running" line the reader can do nothing with', () => {
  const [service] = partsRunningReport.props.outcome.live;
  assert(service !== undefined);
  const { outcome } = partsRunningReport.props;
  expect(resultRows({ ...outcome, live: [{ ...service, url: null }] })).toEqual([]);
  expect(resultRows({ ...outcome, live: [service] }).map((row) => row.key)).toEqual([
    "service:docsdev",
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | .filter((change) => isRecipeChange(change) && !isDesignChange(change)) → .filter(() => false)
it("MN295: A stand-up stopped because something it needs is missing offers Review of the project's open setup change where the result reads one, and no press where it reads none; breaks: the person is not led to the change the setup waits on", () => {
  const waits = standupWaitsOnSetupReport.props;
  expect(resultRows(waits.outcome, waits.facts).map((row) => row.action)).toMatchObject([
    {
      kind: "review",
      target: { kind: "change", groupId: "acme-docs", number: 1 },
    },
  ]);
  const stopped = standupStoppedReport.props;
  expect(resultRows(stopped.outcome, stopped.facts).map((row) => row.action)).toEqual([null]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |         found === null || →         false ||
it("MN-DEVLOGS: A dev server's log read in a turn says nothing about whether it runs: the turn's report keeps what the turn last found of it, and a turn that only read its logs reports nothing of it; breaks: a turn that read the logs of a running dev server ends on \"appdev Dev server not running\"", () => {
  const call = (key: string, action: string, running?: boolean) =>
    ({
      kind: "operation",
      operation: {
        key,
        kind: "devServer",
        phase: "done",
        anchorAt: "2026-12-07T13:00:00Z",
        settledAt: "2026-12-07T13:00:00Z",
        target: { hostname: "appdev" },
        subject: "appdev",
        statusWord: "Done",
        steps: [],
        links: [{ url: "https://appdev.example.app" }],
        devServer: { action, ...(running === undefined ? {} : { running }) },
      },
    }) as const;
  const report = (entries: ReadonlyArray<ReturnType<typeof call>>) => {
    const turn = {
      key: "t1",
      live: false,
      limitOnly: false,
      span: { opener: null },
      stretches: [{ entries }],
    } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
    return (
      deriveOutcome({ turn, landed: [], stoodBy: [] })?.live.map((service) => service.word) ?? []
    );
  };
  expect(report([call("start", "start", true), call("logs", "logs")])).toEqual([
    "Dev server running",
  ]);
  expect(report([call("logs", "logs")])).toEqual([]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | ? null : failureOf(operation) → ? failureOf(operation) : failureOf(operation)
it('MN-CANCELLEDREPORT: A deploy somebody cancelled is reported as cancelled, alone and in a batch, and gives no failure; breaks: the turn ends on "Deploy failed" for a build a person stopped', () => {
  const deploy = {
    kind: "deploy",
    phase: "failed",
    anchorAt: "2026-12-07T13:00:00Z",
    settledAt: "2026-12-07T13:00:00Z",
    subject: "api",
    links: [],
    explanation: { reason: "The deploy was cancelled." },
  };
  const step = { id: "api", label: "api", state: "failed", stateLabel: "Failed" };
  for (const operation of [
    { ...deploy, key: "one", target: { hostname: "api" }, statusWord: "Cancelled", steps: [] },
    {
      ...deploy,
      key: "two",
      batch: true,
      statusWord: "Failed",
      steps: [{ ...step, cancelled: true }],
    },
  ]) {
    const turn = {
      key: "t1",
      live: false,
      limitOnly: false,
      span: { opener: null },
      stretches: [{ entries: [{ kind: "operation", operation }] }],
    } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
    expect(deriveOutcome({ turn, landed: [], stoodBy: [] })?.live).toMatchObject([
      { hostname: "api", word: "Deploy cancelled", failure: null },
    ]);
  }
});

// witness: apps/web/src/components/chat/conversation.logic.ts |         (!found && !devServerWasUp.has(host)) || →         false ||
it('MN-DEVLOOK: A turn that only looked whether a dev server runs reports nothing of one that does not; one the turn had up and left down is reported; breaks: a turn whose server was started by hand, and answers, ends on "appdev Dev server not running"', () => {
  const call = (action: string, running: boolean) =>
    ({
      kind: "operation",
      operation: {
        key: `${action}:${String(running)}`,
        kind: "devServer",
        phase: "done",
        anchorAt: "2026-12-07T13:00:00Z",
        settledAt: "2026-12-07T13:00:00Z",
        target: { hostname: "appdev" },
        subject: "appdev",
        statusWord: "Done",
        steps: [],
        links: [],
        devServer: { action, running },
      },
    }) as const;
  const report = (entries: ReadonlyArray<ReturnType<typeof call>>) => {
    const turn = {
      key: "t1",
      live: false,
      limitOnly: false,
      span: { opener: null },
      stretches: [{ entries }],
    } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
    return (
      deriveOutcome({ turn, landed: [], stoodBy: [] })?.live.map((service) => service.word) ?? []
    );
  };
  expect([
    report([call("status", false)]),
    report([call("start", true), call("status", false)]),
  ]).toEqual([[], ["Dev server not running"]]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | times.settledAt ?? times.returnedAt ?? times.anchorAt → times.settledAt ?? times.anchorAt
it("MN-HANDEDDEPLOY: A deploy zcp answered before its end stands in the turn's report once its build is live, by the version that build made; one a later version replaced does not; breaks: a turn that deployed ends without its service, as if someone else had deployed over it", () => {
  const deploy = {
    kind: "operation",
    operation: {
      key: "deploy",
      kind: "deploy",
      phase: "done",
      anchorAt: "2026-12-24T03:00:00Z",
      returnedAt: "2026-12-24T03:00:20Z",
      target: { hostname: "apipool" },
      subject: "apipool",
      statusWord: "Deployed",
      steps: [],
      links: [],
    },
  } as const;
  const turn = {
    key: "t1",
    live: false,
    limitOnly: false,
    span: { opener: null },
    stretches: [{ entries: [deploy] }],
  } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
  const outcome = deriveOutcome({ turn, landed: [], stoodBy: [] });
  assert(outcome !== null);
  const shown = (versionAt: string) =>
    resultRows(outcome, {
      services: new Map([["apipool", { status: "ACTIVE", since: null, versionAt, pool: true }]]),
    }).map((row) => row.service);
  expect(shown("2026-12-24T03:00:05Z")).toEqual(["apipool"]);
  expect(shown("2026-12-24T03:20:00Z")).toEqual([]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | operation.phase === "failed" ? "uncertain" : operation.phase → operation.phase
it("MN-HANDEDBATCH: A service of a batch deploy whose own end is not known stands unconfirmed in the turn's report beside one whose build failed; breaks: the report says Deploy failed for a service nobody saw fail", () => {
  const step = (id: string, state: "failed" | "queued") => ({ id, label: id, state });
  const batch = {
    kind: "operation",
    operation: {
      key: "batch",
      kind: "deploy",
      batch: true,
      phase: "failed",
      anchorAt: "2026-12-24T03:00:00Z",
      subject: "api, web",
      statusWord: "Failed",
      steps: [step("api", "failed"), step("web", "queued")],
      links: [],
    },
  } as const;
  const turn = {
    key: "t1",
    live: false,
    limitOnly: false,
    span: { opener: null },
    stretches: [{ entries: [batch] }],
  } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
  const outcome = deriveOutcome({ turn, landed: [], stoodBy: [] });
  expect(outcome?.live.map(({ hostname, tone }) => [hostname, tone])).toEqual([
    ["api", "failed"],
    ["web", "attention"],
  ]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |   return status !== null && status >= 400 && status < 500; →   return status !== null && status >= 400 && status < 600;
it("MN-ANSWERED4XX: A health check whose addresses the running server answered with a 4xx, as an API with no home page answers `/` 404, reports the service healthy; one answered with a server error, or refused, reports it not healthy; breaks: an API stage whose every request works reads Not healthy with Ask its Mate to fix it, or a stage answering 502 reads Healthy", () => {
  const check = (id: string, note?: string) => ({
    id,
    label: id,
    state: note === undefined ? "done" : "failed",
    stateLabel: note === undefined ? "Passed" : "Failed",
    ...(note === undefined ? {} : { note }),
  });
  const verify = (answer: string) =>
    ({
      kind: "operation",
      operation: {
        key: `verify:${answer}`,
        kind: "verify",
        phase: "failed",
        anchorAt: "2026-12-17T13:00:00Z",
        settledAt: "2026-12-17T13:00:00Z",
        target: { hostname: "apistage" },
        subject: "apistage",
        statusWord: "Failed",
        closing: "2 of 4 checks failed.",
        steps: [
          check("service_running"),
          check("error_logs"),
          check("http_internal", answer),
          check("http_public", answer),
        ],
        links: [],
      },
    }) as const;
  const report = (answer: string) => {
    const turn = {
      key: "t1",
      live: false,
      limitOnly: false,
      span: { opener: null },
      stretches: [{ entries: [verify(answer)] }],
    } as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
    return (
      deriveOutcome({ turn, landed: [], stoodBy: [] })?.live.map((service) => service.word) ?? []
    );
  };
  expect({
    noHomePage: report(
      "404 · HTTP 404: 404 page not found (server reachable but / not serving a 2xx/3xx — verify a real endpoint or accept as cosmetic)",
    ),
    signInFirst: report("401 · HTTP 401: Unauthorized"),
    serverError: report("502 · HTTP 502: Bad Gateway"),
    refused: report("request failed: dial tcp 10.0.0.5:8080: connect: connection refused"),
  }).toEqual({
    noHomePage: ["Healthy"],
    signInFirst: ["Healthy"],
    serverError: ["Not healthy"],
    refused: ["Not healthy"],
  });
});

// witness: apps/web/src/components/chat/conversation.logic.ts |     if (placeholders.has(host)) continue; →     if (placeholders.size < 0) continue;
it("MN-ONMAIN: A setup that stood a repository's main up leaves the turn its answer came in one part of main, a check of it after or none, and the turn that only began it nothing; a later turn that only checked it adds none, and one that deployed to it does; a stage that shows zcp's own placeholder leaves none, though a check finds its page answering; breaks: code brought in and running has no tile under its answer or two, or the not built yet page stands there as the person's app", () => {
  const at = "2026-12-21T13:16:00Z";
  const operation = (kind: string, patch: object) =>
    ({
      kind: "operation",
      operation: {
        key: `${kind}:1`,
        kind,
        phase: "done",
        anchorAt: at,
        settledAt: at,
        subject: "appstage",
        statusWord: "Done",
        steps: [],
        links: [],
        ...patch,
      },
    }) as const;
  const turnOf = (key: string, from: string, to: string, entries: ReadonlyArray<object>) =>
    ({
      key,
      live: false,
      limitOnly: false,
      ranFrom: null,
      startMs: Date.parse(from),
      endMs: Date.parse(to),
      span: { opener: null },
      stretches: [{ entries }],
    }) as unknown as Parameters<typeof deriveOutcome>[0]["turn"];
  // The setup begins in the turn that asks where the code lives, and stands its stage up in the next.
  const left = (serves: "main" | "placeholder") => {
    const turns = [
      turnOf("asked", "2026-12-21T13:10:00Z", "2026-12-21T13:12:00Z", [
        operation("bootstrap", { stood: [{ hostname: "appstage", serves, at }] }),
      ]),
      turnOf("answered", "2026-12-21T13:14:00Z", "2026-12-21T13:20:00Z", [
        operation("verify", { target: { hostname: "appstage" } }),
      ]),
      turnOf("unchecked", "2026-12-21T13:14:00Z", "2026-12-21T13:20:00Z", []),
      turnOf("checked later", "2026-12-21T13:30:00Z", "2026-12-21T13:31:00Z", [
        operation("verify", { target: { hostname: "appstage" } }),
      ]),
      turnOf("deployed later", "2026-12-21T13:40:00Z", "2026-12-21T13:42:00Z", [
        operation("deploy", { target: { hostname: "appstage" } }),
        operation("verify", { target: { hostname: "appstage" } }),
      ]),
    ];
    return turns.map((turn) =>
      (deriveOutcome({ turn, landed: [], stoodBy: turns })?.live ?? []).map((service) => [
        service.hostname,
        service.main,
      ]),
    );
  };
  expect([left("main"), left("placeholder").slice(0, 3)]).toEqual([
    [[], [["appstage", true]], [["appstage", true]], [], [["appstage", undefined]]],
    [[], [], []],
  ]);
});
