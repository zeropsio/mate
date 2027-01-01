import type { HqProjectMay } from "@t3tools/shared/hqStream";
import { PRESS_UNCONFIRMED, setUpOffer, UNCONFIRMED } from "@t3tools/client-runtime/data";
import { NOT_SET_UP_LINE, waitingWords } from "@t3tools/client-runtime/data";
import {
  deriveZeropsCandidates,
  mateHasNoContainer,
} from "@t3tools/client-runtime/zerops/candidates";
import { mateState } from "@t3tools/client-runtime/data/mateState";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { MAY_NOT_CREATE } from "~/design/evidence-may.fixtures";
import { addMateDoor } from "../../zerops/addMateDoor.ts";
import { createDialogReplies } from "../../zerops/useDialogState.ts";
import { Dialog } from "../ui/dialog.tsx";
import { openBirthLeft } from "./ZeropsDeleteMateDialog.logic.ts";
import { pressAttemptFor } from "../../zerops/pressAttempt.ts";
import { mateLineOf } from "./mateFaceLine.logic.ts";
import { moveAwaitsPlacement, movePlacementOf } from "./ZeropsMoveToGroupDialog.logic.ts";
import { appRenameView, renameAttemptFor } from "./ZeropsRenameProjectDialog.logic.ts";
import { ZeropsRenameForm } from "./ZeropsRenameDialog.tsx";
import {
  deriveZeropsRowAction,
  plainSetUpCandidates,
  deriveZeropsRowPresentation,
  mateCardHoldsMenu,
  mateCardOwnWords,
  mateLineHoldsVerb,
  mateRowCan,
  setUpMateEffect,
  type ZeropsRowCandidate,
  type ZeropsRowInput,
} from "./ZeropsProjectRow.logic.ts";
import { cardSecondWords } from "./projects/projectCard.logic.ts";

const every: ZeropsRowInput["can"] = {
  open: true,
  enable: true,
  setUpMate: true,
  start: true,
  remove: true,
};

const running: ZeropsRowCandidate = {
  key: "Z_RYE:mate",
  project: { id: "Z_RYE", name: "bakery-rye", status: "ACTIVE", tagList: [] },
  group: "connected",
  service: { id: "S_MATE", name: "mate", status: "ACTIVE" },
  containerOrigin: "https://mate-1-8080.prg1.zerops.app",
};
const failedBirth: ZeropsRowCandidate = {
  ...running,
  group: "unavailable",
  creationFailed: { message: undefined },
};

const stateOf = (
  candidate: ZeropsRowCandidate,
  link: "live" | "offline" | null = null,
  role: "OWNER" | "READ_ONLY" = "OWNER",
) =>
  mateState({
    candidate,
    link,
    level: undefined,
    coming: undefined,
    deletionGoing: false,
    placementKnown: true,
    taken: [],
    viewer: { role, visibility: "open", offers: undefined, handsOver: false },
  });

const row = (
  candidate: ZeropsRowCandidate,
  can: ZeropsRowInput["can"],
  visibility: ZeropsRowInput["visibility"],
): ZeropsRowInput => ({
  candidate,
  power: stateOf(candidate).power,
  health: "ready",
  nowMs: 0,
  can,
  visibility,
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | offers?.held === true && offers.edit.kind === "allowed"; → true;
it("MN39: Remove of a setup that failed is offered only where HQ offers the person the Mate's record; breaks: a person HQ would refuse, or a project HQ does not hold, is offered a Remove that cannot work", () => {
  const allowed = { kind: "allowed" } as const;
  const refused = { kind: "refused", reason: "not yours" } as const;
  const unknown = { kind: "unknown" } as const;
  const cases = [
    [{ held: true, edit: allowed, detach: allowed, setUp: allowed }, true],
    [{ held: true, edit: refused, detach: allowed, setUp: allowed }, false],
    [{ held: true, edit: unknown, detach: allowed, setUp: allowed }, false],
    [{ held: false, createRecord: allowed }, false],
    [undefined, false],
  ] as const;
  for (const [offers, remove] of cases) {
    expect(mateRowCan(offers, stateOf(running)).remove).toBe(remove);
  }
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (input.visibility === "listed") return { kind: "none" }; → if (input.visibility === "hidden") return { kind: "none" };
it("MN10: A Mate the person may see but not open offers no verb, not even a restart, and no row offers a verb its caller cannot perform", () => {
  expect(deriveZeropsRowAction(row(running, every, "open")).kind).toBe("open");
  expect(deriveZeropsRowAction(row(running, every, "listed")).kind).toBe("none");
  // Its menu and its page: the same Mate, seen but not opened, offers no restart either.
  const { verbs } = mateState({
    candidate: running,
    link: null,
    level: { level: "ready", overdue: false },
    coming: undefined,
    deletionGoing: false,
    placementKnown: false,
    taken: ["restart", "stop"],
    viewer: { role: "READ_ONLY", visibility: "listed", offers: undefined, handsOver: false },
  });
  expect(verbs).toMatchObject({ start: false, restart: false });

  expect(deriveZeropsRowAction(row(running, { ...every, open: false }, "open")).kind).toBe("none");
  const readyToRemove: ZeropsRowInput = {
    ...row(
      {
        ...failedBirth,
        project: {
          ...failedBirth.project,
          hq: {
            appId: "app",
            appName: "Shop",
            kind: "mate",
            mate: { may: [{ act: "mate_deletion" }] },
          },
        },
      },
      every,
      "open",
    ),
    coming: { kind: "failed", verb: "remove", line: NOT_SET_UP_LINE },
  };
  expect(deriveZeropsRowAction(readyToRemove).kind).toBe("remove");
  expect(deriveZeropsRowAction({ ...readyToRemove, can: { ...every, remove: false } }).kind).toBe(
    "none",
  );
  expect(deriveZeropsRowAction({ ...readyToRemove, visibility: "listed" }).kind).toBe("none");
  const failed = row(failedBirth, { ...every, start: stateOf(failedBirth).verbs.start }, "open");
  expect(deriveZeropsRowAction(failed).kind).toBe("none");
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | start: verbs.start, → start: operates,
it("MN-LIVE-START: The Projects card drops Start when HQ hears the Mate again, even before the listing catches up", () => {
  const candidate: ZeropsRowCandidate = {
    ...running,
    group: "unavailable",
    project: {
      ...running.project,
      hq: {
        appId: "bakery",
        appName: "Bakery",
        kind: "mate",
        mate: { may: [{ act: "mate_start" }] },
      },
    },
    service: { id: "s-zcp", name: "zcp", status: "STOPPED" },
    reason: "container is STOPPED",
  };
  const action = (link: "offline" | "live") => {
    const state = stateOf(candidate, link);
    const input = {
      ...row(candidate, mateRowCan(undefined, state), "open"),
      power: state.power,
      stop: state.power.stop,
    };
    return [deriveZeropsRowAction(input).kind, deriveZeropsRowPresentation(input).detail];
  };
  expect(action("offline")).toEqual(["start", "Stopped"]);
  expect(action("live")).toEqual(["none", undefined]);
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (!can.start) return { kind: "none" }; → void can.start;
it("MN66: A stopped project's row offers Start only to a person who operates it, grey with its reason while something holds it; breaks: a Read-only person's row offers a Start Zerops refuses, or Start vanishes while the Mate is renamed", () => {
  const stopped = (answer: {
    readonly act: string;
    readonly not?: string;
    readonly line?: string;
  }): ZeropsRowCandidate => ({
    ...running,
    group: "unavailable",
    project: {
      ...running.project,
      status: "STOPPED",
      hq: {
        appId: "bakery",
        appName: "Bakery",
        kind: "mate",
        mate: { may: [answer] },
      },
    },
    service: { id: "s-zcp", name: "zcp", status: "STOPPED" },
  });
  const action = (role: "OWNER" | "READ_ONLY", answer: Parameters<typeof stopped>[0]) => {
    const candidate = stopped(answer);
    return deriveZeropsRowAction(
      row(candidate, mateRowCan(undefined, stateOf(candidate, null, role)), "open"),
    );
  };
  const free = { act: "mate_start" };
  expect(action("OWNER", free)).toEqual({ kind: "start", label: "Start" });
  expect(action("READ_ONLY", free).kind).toBe("none");
  const line = "Renaming the Mate is under way.";
  expect(action("OWNER", { ...free, not: "operation_running", line })).toMatchObject({
    kind: "start",
    held: line,
  });
  expect(action("OWNER", { ...free, not: "admin", line }).kind).toBe("none");
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (input.stop === "starting") { → if (false) {
it("MN77: A Mate whose container starts again after a stop reads Starting… on its projects-screen line, as its menu row does, and one never deployed before reads Coming up; breaks: its card says Coming up. A few minutes. beside a menu row that says Starting… (live check, 2026-11-24)", () => {
  const starting: ZeropsRowCandidate = {
    ...running,
    group: "provisioning",
    service: { id: "s-zcp", name: "zcp", status: "STARTING" },
  };
  // Its row says it starts again where its container ran before (`mateRow.stop`), nothing where
  // it never deployed.
  const detail = (stop: ZeropsRowInput["stop"]) =>
    deriveZeropsRowPresentation({ ...row(starting, every, "open"), stop }).detail;
  expect(detail("starting")).toBe("Starting…");
  expect(detail(undefined)).toBe("Coming up. A few minutes.");
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | return coming?.kind === "coming"; → return coming?.kind === "failed";
it("MN13: A coming Mate's row on its project's card in the overview holds its menu, where Delete is, and any other Mate's row its one verb; breaks: a Mate whose setup stalls offers no Delete on its project's card (live check, 2026-11-20)", () => {
  expect(mateCardHoldsMenu({ kind: "coming", line: "Coming up" })).toBe(true);
  expect(
    mateCardHoldsMenu({ kind: "coming", line: "Coming up", birth: { attention: false } }),
  ).toBe(true);
  expect(mateCardHoldsMenu({ kind: "failed", line: "It did not come", verb: "remove" })).toBe(
    false,
  );
  expect(mateCardHoldsMenu(undefined)).toBe(false);
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (awaitsEnable(input)) return enable; →
it("MN21: A Mate whose container has Zerops Mate off offers Enable on its line, connected or with activity, to a viewer who may enable it; breaks: its card says it is not enabled and offers no Enable (whole check, 2026-11-22)", () => {
  const mateOff = (candidate: ZeropsRowCandidate): ZeropsRowInput => ({
    candidate,
    power: stateOf(candidate).power,
    health: "predates-mate",
    nowMs: 0,
    mateFlag: false,
    can: every,
    visibility: "open",
  });
  const connected = deriveZeropsRowAction(mateOff(running));
  expect(connected.kind).toBe("enable");
  expect(mateLineHoldsVerb(connected)).toBe(true);
  expect(deriveZeropsRowAction(mateOff({ ...running, group: "ready" })).kind).toBe("enable");

  expect(deriveZeropsRowAction({ ...mateOff(running), mateFlag: true }).kind).toBe("open");
  expect(
    deriveZeropsRowAction({ ...mateOff(running), can: { ...every, enable: false } }).kind,
  ).toBe("none");
  expect(deriveZeropsRowAction({ ...mateOff(running), visibility: "listed" }).kind).toBe("none");
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (word === "no_computer") → if (false)
it("MN22: A Mate whose project holds no container says so on its menu row in the words its card says, over anything asked of it before; breaks: its menu row reads Nothing asked yet beside a card that says it has no container (whole check, 2026-11-22)", () => {
  const containerless: ZeropsRowCandidate = {
    key: "Z_RYE",
    project: running.project,
    group: "unavailable",
    missingContainer: true,
    presence: "known",
  };
  for (const askLine of [
    { kind: "nothing-asked" },
    { kind: "ask", text: "Fix the oven" },
  ] as const) {
    const second = mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "age" } },
      askLine,
      outsideHq: false,
      standing: {
        word: "no_computer",
        label: "No computer",
        line: "This Mate has no computer.",
      },
      mine: true,
      change: undefined,
    });
    expect(second.kind).toBe("no-container");
    expect(
      cardSecondWords({ second, reply: undefined, askLine, pausedUntil: (at) => at }).text,
    ).toBe(deriveZeropsRowPresentation(row(containerless, every, "open")).detail);
  }
  // Services not read yet are no missing container.
  expect(mateHasNoContainer({ group: "unavailable" })).toBe(false);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (move?.kind === "moving" || move?.kind === "move-stopped") → if (move !== undefined)
it("MN27: A move HQ still runs outranks its Mate's own line, and the preview returns when the move ends; breaks: a colleague's old rename replaces \"needs your answer\" on the row and card indefinitely", () => {
  const line = (state: "idle" | "needs", kind: "going" | "renamed-since") => {
    const view = { state, reply: undefined, slot: { kind: "age" } } as const;
    const standing =
      kind === "going"
        ? ({ kind, id: "op-1", yours: true } as const)
        : ({ kind: "renamed-since" } as const);
    return mateLineOf({
      view,
      askLine: { kind: "ask", text: "Fix the oven" },
      move: { standing, name: "Shop - web" },
      outsideHq: false,
      mine: true,
      asks: true,
      change: undefined,
    });
  };
  expect(line("needs", "going").kind).toBe("moving");
  expect(line("needs", "renamed-since")).toEqual({ kind: "ask" });
  expect(line("idle", "renamed-since").kind).toBe("ask");
});

// witness: apps/web/src/components/zerops/ZeropsRenameDialog.tsx | disabled={pending || held !== undefined} → disabled={true}
it("MN117: A failed application rename, whatever its projects' results, still offers a name; breaks: a person cannot rename an application after Zerops refused one project", () => {
  const renamesLeft = {
    step: "rename_projects",
    code: "renames_left",
    at: "2026-11-22T10:00:05Z",
    origin: "hq",
  };
  const standings = [
    { kind: "none" },
    { kind: "going", id: "op" },
    {
      kind: "waiting",
      id: "op",
      continueBy: "person",
      yours: true,
      ...waitingWords("token_expired"),
    },
    { kind: "failed", id: "op", failure: renamesLeft },
  ] as const;
  const results = [
    { projects: undefined, words: [] },
    {
      projects: [
        { projectId: "p1", result: "renamed" },
        { projectId: "p2", result: "renamed" },
      ],
      words: [
        { projectId: "p1", words: "Old - web: renamed", failed: false },
        { projectId: "p2", words: "Old - api: renamed", failed: false },
      ],
    },
    {
      projects: [
        { projectId: "p1", result: "renamed" },
        { projectId: "p2", result: "refused:conflict" },
      ],
      words: [
        { projectId: "p1", words: "Old - web: renamed", failed: false },
        {
          projectId: "p2",
          words: "Old - api: keeps its old name, Zerops did not rename it (conflict)",
          failed: true,
        },
      ],
    },
    {
      projects: [
        { projectId: "p1", result: "renamed" },
        { projectId: "p2", result: "gone" },
      ],
      words: [
        { projectId: "p1", words: "Old - web: renamed", failed: false },
        { projectId: "p2", words: "Old - api: gone from Zerops", failed: false },
      ],
    },
    {
      projects: [{ projectId: "p1", result: "renamed_since" }],
      words: [
        {
          projectId: "p1",
          words: "Old - web: renamed since in Platform, so it keeps that name",
          failed: true,
        },
      ],
    },
    {
      projects: [{ projectId: "p1", result: "kept" }],
      words: [
        {
          projectId: "p1",
          words: "Old - web: its name does not start with the application's, so it keeps it",
          failed: false,
        },
      ],
    },
    {
      projects: [{ projectId: "p1", result: "moved" }],
      words: [
        {
          projectId: "p1",
          words: "Old - web: moved to another application, not renamed",
          failed: false,
        },
      ],
    },
  ] as const;
  const operation = {
    id: "op",
    kind: "app_rename",
    phase: "failed",
    at: "2026-11-22T10:00:05Z",
    acceptedAt: "2026-11-22T10:00:00Z",
  };
  const nameOf = (projectId: string) => (projectId === "p1" ? "Old - web" : "Old - api");
  for (const standing of standings) {
    for (const result of results) {
      const view = appRenameView(
        standing,
        { ...operation, ...(result.projects === undefined ? {} : { projects: result.projects }) },
        nameOf,
      );
      expect(view.projects).toEqual(standing.kind === "none" ? [] : result.words);
      const markup = renderToStaticMarkup(
        createElement(
          Dialog,
          { open: true, onOpenChange: () => {} },
          createElement(
            ZeropsRenameForm,
            {
              title: "Rename the project",
              label: "Project name",
              initialValue: "New application",
              submitLabel: "Rename",
              validate: () => undefined,
              onCancel: () => {},
              onSubmit: () => {},
            },
            view.projects.map((project) =>
              createElement("p", { key: project.projectId }, project.words),
            ),
          ),
        ),
      );
      const input = markup.match(/<input\b[^>]*>/)?.[0];
      const submit = markup.match(/<button\b(?=[^>]*\btype="submit")[^>]*>/)?.[0];
      expect(input).toContain('value="New application"');
      expect(input).not.toMatch(/\s(?:disabled|readonly)(?:=|\s|>)/i);
      expect(submit).toBeDefined();
      expect(submit).not.toMatch(/\sdisabled(?:=|\s|>)/);
    }
  }
});

// witness: apps/web/src/components/zerops/ZeropsRenameProjectDialog.logic.ts | held?.name === name && held.after === after → held?.name === name
it("MN31: Rename again starts a new application operation after a failure but keeps its id after a lost answer; breaks: a retry replays the failed operation or duplicates an uncertain start", () => {
  const first = renameAttemptFor(null, "Shop", "failed-1", () => "retry-1");
  expect(renameAttemptFor(first, "Shop", "failed-1", () => "unused").id).toBe("retry-1");
  const next = renameAttemptFor(first, "Shop", "failed-2", () => "retry-2");
  expect(next.id).toBe("retry-2");
  expect(renameAttemptFor(next, "Garden", "failed-2", () => "rename-3").id).toBe("rename-3");
});

// witness: apps/web/src/zerops/useDialogState.ts | if (isCurrent()) action(); → action();
it("MN32: A move refusal reads destinations again only while the dialog that sent it remains open; breaks: a late held-changed answer reopens Move or replaces another dialog", () => {
  let visible: string | null = null;
  let destinations: "unread" | "reading" = "unread";
  const replies = createDialogReplies<string>((next) => {
    visible = next;
  });
  replies.setDialog("move");
  const oldMove = replies.captureReply();
  replies.setDialog(null);
  oldMove.ifCurrent(() => {
    destinations = "reading";
    replies.setDialog("move");
  });
  expect({ visible, destinations }).toEqual({ visible: null, destinations: "unread" });
  replies.setDialog("rename");
  oldMove.ifCurrent(() => {
    destinations = "reading";
    replies.setDialog("move");
  });
  expect({ visible, destinations }).toEqual({ visible: "rename", destinations: "unread" });
  replies.setDialog("move");
  replies.captureReply().ifCurrent(() => {
    destinations = "reading";
    replies.setDialog("move:reading");
  });
  expect({ visible, destinations }).toEqual({ visible: "move:reading", destinations: "reading" });
});

// witness: apps/web/src/zerops/pressAttempt.ts | return held?.body === body && open(held.id) ? held : { body, id: newId() }; → return held ?? { body, id: newId() };
it("MN29: A project's move sends its id again only for the same body, and any other body replaces it; breaks: a later move replays an old operation and reports success without moving anything", () => {
  const first = pressAttemptFor(undefined, "A to B", () => "id-1");
  expect(pressAttemptFor(first, "A to B", () => "id-2").id).toBe("id-1");
  const back = pressAttemptFor(first, "B to A", () => "id-2");
  expect(back.id).toBe("id-2");
  expect(pressAttemptFor(back, "A to B", () => "id-3").id).toBe("id-3");
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | return now === undefined || (now.appId === refused.appId && now.kind === refused.kind); → return now === undefined;
it("MN30: After HQ refuses a move because the placement changed, a press waits until navigation shows a different application or kind; breaks: every later press sends the old placement and HQ refuses it again, so the Move dialog can never succeed", () => {
  const refused = { appId: "app-a", kind: "stage" } as const;
  const cases = [
    ["no refusal", undefined, { appId: "app-a", kind: "stage" }, false],
    ["navigation still old", refused, { appId: "app-a", kind: "stage" }, true],
    ["placement unread", refused, movePlacementOf("app-a", "unknown"), true],
    ["another application", refused, { appId: "app-b", kind: "stage" }, false],
    ["another kind", refused, { appId: "app-a", kind: "devstage" }, false],
    ["out of its application", refused, movePlacementOf(undefined, "none"), false],
  ] as const;
  for (const [state, from, now, waits] of cases)
    expect({ state, waits: moveAwaitsPlacement(from, now) }).toEqual({ state, waits });
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (word === "restarting") → if (false)
it("MN33: A failed Mate's restart HQ runs reads restarting on its row and card on every device, over the Mate's own line, and its preview returns after a failure; breaks: a second device shows the failed Mate as if nothing restarts it, or an old failed restart hides what the Mate asks", () => {
  const line = (state: "idle" | "needs", restart: Parameters<typeof mateLineOf>[0]["restart"]) =>
    mateLineOf({
      view: { state, reply: undefined, slot: { kind: "age" } },
      askLine: { kind: "ask", text: "Fix the oven" },
      restart,
      standing:
        restart?.kind === "going" || restart?.kind === "waiting"
          ? { word: "restarting", label: "Restarting…", line: null }
          : { word: "free", label: "Running", line: null },
      outsideHq: false,
      mine: true,
      asks: true,
      change: undefined,
    }).kind;
  const failed = {
    kind: "failed",
    id: "op",
    failure: {
      step: "start",
      code: "restart_failed",
      at: "2026-11-23T10:00:00Z",
      origin: "zerops_process",
    },
  } as const;
  const cases = [
    ["going, the Mate asks", "needs", { kind: "going", id: "op" }, "restarting"],
    [
      "waiting on its maker",
      "needs",
      {
        kind: "waiting",
        id: "op-1",
        continueBy: "eva",
        yours: false,
        ...waitingWords("token_expired"),
      },
      "restarting",
    ],
    ["failed, the Mate asks", "needs", failed, "ask"],
    ["failed, at rest", "idle", failed, "ask"],
    ["none", "idle", { kind: "none" }, "ask"],
  ] as const;
  for (const [standing, state, restart, kind] of cases)
    expect({ standing, kind: line(state, restart) }).toEqual({ standing, kind });
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (candidate.project.hq?.setUpOffered === true) { → if (candidate.project.hq?.setUpOffered !== true && can.setUpMate) {
it("MN42: A Mate's row offers Set up Mate exactly where HQ offers it, whatever its container reads; breaks: a deleted setup's project with a zcp still coming up has no way on, or the verb is drawn where HQ would refuse it", () => {
  const hq = { appId: "app", appName: "Shop", kind: "plain", mate: null } as const;
  const withHq = (group: ZeropsRowCandidate["group"], setUpOffered: boolean) =>
    ({
      ...running,
      group,
      project: { ...running.project, hq: setUpOffered ? { ...hq, setUpOffered } : hq },
    }) satisfies ZeropsRowCandidate;
  const cases = [
    ["ready", true, "set-up-mate"],
    ["provisioning", true, "set-up-mate"],
    ["unavailable", true, "set-up-mate"],
    ["ready", false, "open"],
    ["provisioning", false, "none"],
  ] as const;
  for (const [group, offered, kind] of cases) {
    const said = deriveZeropsRowAction({
      candidate: withHq(group, offered),
      power: stateOf(withHq(group, offered)).power,
      health: "ready",
      nowMs: 0,
      can: every,
    });
    expect({ group, offered, kind: said.kind }).toEqual({ group, offered, kind });
  }
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | (candidate.missingContainer === true || candidate.unasked === true) && → candidate.unasked === true &&
it("MN-SETUPOWNLIST: A Mate whose project lists no container offers Set up Mate though HQ offers nothing itself, and none while that list is unread; breaks: a Mate whose computer was deleted has no way back, or a second computer is offered beside one not seen yet", () => {
  const project = {
    ...running.project,
    hq: { appId: null, appName: null, kind: "mate", mate: { face: "" } },
  } as const;
  const kind = (services: [] | null, setUpMate = true) => {
    const candidate = deriveZeropsCandidates(project, services, new Map())[0]!;
    return deriveZeropsRowAction({
      candidate,
      power: stateOf(candidate).power,
      health: undefined,
      nowMs: 0,
      can: { ...every, start: false, setUpMate },
    }).kind;
  };
  expect(kind([])).toBe("set-up-mate");
  expect(kind([], false)).toBe("none");
  expect(kind(null)).toBe("none");
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | return plainSetUpOffered(input, role) && → return
it("MN254: A Mate container on a project HQ holds no record of offers Set up Mate to a person HQ offers its record, and its menu opens the project in Zerops; breaks: a person who may take it in has no verb, or the verb is drawn where HQ refuses it", () => {
  const allowed = { kind: "allowed" } as const;
  const refused = { kind: "refused", reason: "not yours" } as const;
  const unknown = { kind: "unknown" } as const;
  const plain = { hqRecords: new Set<string>(), local: new Set<string>() };
  const row = (over: Partial<ZeropsRowInput> = {}): ZeropsRowInput => ({
    candidate: running,
    power: stateOf(running).power,
    outsideHq: true,
    health: "ready",
    nowMs: 0,
    can: mateRowCan({ held: false, createRecord: allowed }, stateOf(running)),
    plainEvidence: plain,
    ...over,
  });
  const cases: ReadonlyArray<readonly [string, ZeropsRowInput, string]> = [
    ["offered", row(), "set-up-mate"],
    ["offered, its container not connected", row({ health: "unreachable" }), "set-up-mate"],
    ["dev role", row({ role: "dev" }), "set-up-mate"],
    ["stage role", row({ role: "stage" }), "not-in-hq"],
    ["prod role", row({ role: "prod" }), "not-in-hq"],
    ...[refused, unknown].map(
      (createRecord) =>
        [
          `record ${createRecord.kind}`,
          row({ can: mateRowCan({ held: false, createRecord }, stateOf(running)) }),
          "not-in-hq",
        ] as const,
    ),
    ["no offers", row({ can: mateRowCan(undefined, stateOf(running)) }), "not-in-hq"],
    ["structure unknown", row({ plainEvidence: undefined }), "not-in-hq"],
    [
      "HQ's record",
      row({ plainEvidence: { ...plain, hqRecords: new Set([running.project.id]) } }),
      "not-in-hq",
    ],
    [
      "this tab's own",
      row({ plainEvidence: { ...plain, local: new Set([running.project.id]) } }),
      "not-in-hq",
    ],
    ["a setup coming", row({ coming: { kind: "coming", line: "Setting up" } }), "not-in-hq"],
    [
      "leaving Zerops",
      row({
        candidate: { ...running, project: { ...running.project, status: "DELETING" } },
        deleting: true,
      }),
      "not-in-hq",
    ],
    ["awaits Enable", row({ health: "predates-mate", nowMs: 0, mateFlag: false }), "enable"],
  ];
  for (const [why, input, kind] of cases) {
    expect({ why, kind: deriveZeropsRowAction(input).kind }).toEqual({ why, kind });
  }
  expect(
    mateState({
      candidate: running,
      link: null,
      level: { level: "ready", overdue: false },
      coming: undefined,
      deletionGoing: false,
      placementKnown: true,
      taken: ["restart", "stop"],
      viewer: { role: "READ_ONLY", visibility: "open", offers: undefined, handsOver: false },
    }).menu,
  ).toBe("outside");
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | candidate.project.hq.appId === groupId && → candidate.project.hq.appId !== groupId &&
it("MN43: A project held plain draws Set up Mate on its card only where HQ offers it on that project of that application; breaks: its card holds only an Add that makes a second project beside it", () => {
  const row = (
    id: string,
    appId: string,
    setUpOffered: boolean,
    mate: { face: string } | null,
  ) => ({
    key: id,
    project: {
      id,
      hq: {
        appId,
        appName: "Shop",
        kind: mate === null ? ("plain" as const) : ("mate" as const),
        mate,
        ...(setUpOffered ? { setUpOffered } : {}),
      },
    },
  });
  const candidates = [
    row("other-app", "elsewhere", true, null),
    row("not-offered", "app", false, null),
    row("kept-mate", "app", true, { face: "" }),
    row("held-plain", "app", true, null),
  ];
  expect(plainSetUpCandidates(candidates, "app").map((row) => row.key)).toEqual(["held-plain"]);
  expect(plainSetUpCandidates(candidates.slice(0, 3), "app")).toEqual([]);
});

// witness: apps/web/src/zerops/addMateDoor.ts | input.reach === "work" || input.reach === "administer" → input.reach === "administer"
it("MN177: Add a Mate follows the offer and yields to Set up Mate, with HQ's reason for a refused person who works on projects; breaks: a worker is told nothing or the wrong cause, a reader sees a refused press, or Add duplicates Set up Mate", () => {
  for (const [reach, refused] of [
    ["none", "none"],
    ["read", "none"],
    ["work", "off"],
    ["administer", "off"],
  ] as const) {
    for (const [offer, add, setUp] of [
      [{ kind: "allowed" }, "offered", "none"],
      [{ kind: "refused", reason: "A setup is running." }, refused, "none"],
      [{ kind: "unknown" }, "unknown", "unknown"],
    ] as const) {
      for (const [setUpOffered, kind] of [
        [false, add],
        [true, setUp],
      ] as const) {
        expect(
          addMateDoor({ offer, reach, setUpOffered }),
          `${reach}, ${offer.kind}, ${setUpOffered}`,
        ).toEqual(kind === "off" ? { kind, why: "A setup is running." } : { kind });
      }
    }
  }
});

// witness: apps/web/src/zerops/addMateDoor.ts | why = input.createProject.reason; → why = "Ask an Owner or Admin.";
it("MN178: New project explains to a person who works on projects what holds a creation, a refusal or an unanswered press, and leaves readers without a press; breaks: the plus disappears for a worker, or a refused person can open New project", () => {
  for (const [reach, kind] of [
    ["none", "none"],
    ["read", "none"],
    ["work", "off"],
    ["administer", "off"],
  ] as const) {
    for (const reason of [MAY_NOT_CREATE, PRESS_UNCONFIRMED])
      expect(addMateDoor({ createProject: { kind: "refused", reason }, reach }), reach).toEqual(
        kind === "off" ? { kind, why: reason } : { kind },
      );
    expect(addMateDoor({ createProject: { kind: "allowed" }, reach }), reach).toEqual({
      kind: "offered",
    });
  }
});

// witness: apps/web/src/components/zerops/ZeropsDeleteMateDialog.logic.ts | births.find((birth) => birth.id === birthId) → births.find((birth) => birth.id !== birthId)
it("MN47: An adopted birth's Delete reads what it left from HQ's current birth by its id, and knows when HQ no longer holds that birth open; breaks: the dialog confirms the list it opened with while the setup writes more to the project", () => {
  const now = [
    { id: "other", left: ["mate_tag"] },
    { id: "b1", left: ["mate_tag", "zcp_service"] },
    { id: "bare" },
  ] as const;
  expect(openBirthLeft(now, "b1")).toEqual(["mate_tag", "zcp_service"]);
  expect(openBirthLeft(now, "bare")).toEqual([]);
  expect(openBirthLeft(now, "gone")).toBeUndefined();
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (candidate.service !== undefined) return "restarts-container"; → if (candidate.service !== undefined) return "adds-container";
it("MN48: Set up Mate's confirmation says what the press does to this project: adds a container where none is listed, restarts the zcp service it holds, and claims neither while its services are unread; breaks: a person confirms a promise that nothing restarts and their zcp service restarts", () => {
  expect(setUpMateEffect({ missingContainer: true })).toBe("adds-container");
  expect(setUpMateEffect({ service: { id: "s", name: "zcp", status: "ACTIVE" } })).toBe(
    "restarts-container",
  );
  expect(setUpMateEffect({})).toBe("unread");
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | if (candidate.project.hq?.setUpOffered === true) { → if (candidate.project.hq?.setUpOffered === true && input.visibility !== "listed") {
it("MN49: HQ's Set up Mate offer is drawn on a Mate the person may only see listed, and without the offer such a Mate has no verb; breaks: an Admin with a read-only override has no way to recover a project HQ lets them set up again", () => {
  const hq = { appId: "app", appName: "Shop", kind: "mate", mate: { face: "" } } as const;
  const listed = (setUpOffered: boolean) =>
    deriveZeropsRowAction({
      power: stateOf(running).power,
      candidate: {
        ...running,
        project: { ...running.project, hq: setUpOffered ? { ...hq, setUpOffered } : hq },
      },
      health: "ready",
      nowMs: 0,
      visibility: "listed",
      can: every,
    }).kind;
  expect(listed(true)).toBe("set-up-mate");
  expect(listed(false)).toBe("none");
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | return answer.why === PRESS_UNCONFIRMED ? { setUpOffered: true, setUpHeld: answer.why } : {}; → return {};
it("MN-PRESS-SET-UP: Set up Mate whose answer was lost stays on its row, held with that reason, and offered again with why once refused; breaks: the press vanishes and nobody says whether the Mate is being made", () => {
  const hq = { appId: "app", appName: "Shop", kind: "plain", mate: null } as const;
  const action = (may: HqProjectMay) =>
    deriveZeropsRowAction({
      power: stateOf(running).power,
      candidate: {
        ...running,
        project: { ...running.project, hq: { ...hq, ...setUpOffer({ may }) } },
      },
      health: "ready",
      nowMs: 0,
      visibility: "listed",
      can: every,
    });
  const act = "set_up_mate";
  expect(action([{ act, not: UNCONFIRMED, line: PRESS_UNCONFIRMED }])).toMatchObject({
    kind: "set-up-mate",
    held: PRESS_UNCONFIRMED,
  });
  expect(action([{ act, line: "Zerops is busy." }])).toMatchObject({
    kind: "set-up-mate",
    note: "Zerops is busy.",
  });
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | return candidates.filter( → return candidates.slice(0, 1).filter(
it("MN50: Every project of an application HQ offers Set up Mate on has its own Set up; breaks: with two recoverable projects the second cannot be set up until the first is", () => {
  const row = (id: string) => ({
    key: id,
    project: {
      id,
      hq: { appId: "app", appName: "Shop", kind: "plain" as const, mate: null, setUpOffered: true },
    },
  });
  expect(plainSetUpCandidates([row("one"), row("two")], "app").map((row) => row.key)).toEqual([
    "one",
    "two",
  ]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | standing.line ?? standing.label }; → standing.label };
it("MN-NOCOMPUTER: A deleted computer has the same explanation on the menu and the overview", () => {
  const line = "Its computer was deleted in Zerops.";
  const second = mateLineOf({
    view: { state: "idle", reply: undefined, slot: { kind: "age" } },
    askLine: undefined,
    outsideHq: false,
    standing: { word: "no_computer", label: "No computer", line },
    mine: true,
  });
  expect(second).toEqual({ kind: "no-container", text: line });
  expect(
    cardSecondWords({ second, reply: undefined, askLine: undefined, pausedUntil: String }).text,
  ).toBe(line);
});

// witness: apps/web/src/components/zerops/ZeropsProjectRow.logic.ts | input.action.kind !== "set-up-mate" → true
it("MN-CARDSTANDS: A card that offers Set up Mate leaves the missing computer to the Mate's standing, and keeps its own words for a closed Mate and one not turned on; breaks: the menu says the Mate has no computer yet and its card says it has none", () => {
  const words = (kind: "set-up-mate" | "enable" | "retry-probe" | "none", closed = false) =>
    mateCardOwnWords({
      closed,
      action: { kind } as ReturnType<typeof deriveZeropsRowAction>,
      detail: "Own words",
    });
  expect(words("set-up-mate")).toBeUndefined();
  expect(words("none")).toBeUndefined();
  expect(words("enable")).toBe("Own words");
  expect(words("retry-probe")).toBe("Own words");
  expect(words("set-up-mate", true)).toBe("Own words");
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (word === "key_refused") → if (false)
it("MN-ZEROPSKEYREFUSED: A refused key explains why the Mate cannot connect on the row and its card", () => {
  const second = mateLineOf({
    view: { state: "idle", reply: undefined, slot: { kind: "age" } },
    askLine: undefined,
    outsideHq: false,
    standing: { word: "key_refused", label: "Can't connect", line: null },
    mine: true,
  });
  expect(second.kind).toBe("zerops-key-refused");
  expect(
    cardSecondWords({
      second,
      reply: undefined,
      askLine: undefined,
      pausedUntil: (at) => at,
    }).text,
  ).toBe("Can't connect: Zerops refused its key.");
});
