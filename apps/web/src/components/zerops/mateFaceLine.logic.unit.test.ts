import { RegistryContext } from "@effect/atom-react";
import {
  accountReadsAtom,
  makeAccountStore,
  type ZeropsAgentActivity,
} from "@t3tools/client-runtime/data";
import { fixtureOrganization, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import { projectMates } from "@t3tools/client-runtime/data/projections/mate";
import { AtomRegistry } from "effect/reactivity";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { useMateConfigurationReading } from "../settingsNext/mates/useMateConfigurationReading";
import { useMateFaceLine } from "./mateFaceLine";
import {
  askedMateWord,
  mateFaceView,
  mateLineOf,
  type MateFaceCandidate,
} from "./mateFaceLine.logic";
import { cardSecondWords } from "./projects/projectCard.logic";
import { railMateDot } from "./SidebarRail.logic";

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | return "needs"; → return "idle";
it("MN-SHARED-ASK: A question in another conversation marks the menu and rail while the overview keeps the last message", () => {
  const standing = { word: "needs_you", label: "Needs you", line: "Continue?" } as const;
  const { view } = mateFaceView({
    standing,
    row: { up: true, deleting: false, actsForViewer: false },
    candidate: { group: "connected", project: { id: "p" } } as MateFaceCandidate,
    activity: undefined,
    stopPress: null,
    nowMs: 0,
    coming: undefined,
    reviewWaits: false,
  });
  const askLine = { kind: "ask", text: "Check the draft" } as const;
  const second = mateLineOf({ standing, view, askLine, outsideHq: false, mine: true });
  const card = cardSecondWords({ second, reply: view.reply, askLine, pausedUntil: String });
  expect([view.face, railMateDot(view, false), card.text]).toEqual([
    "needs",
    "attention",
    askLine.text,
  ]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (word === "restarting") → if (input.restart !== undefined)
it("MN-RETURN-PREVIEW: A returned server restores the preview while HQ still holds its restart", () => {
  const second = mateLineOf({
    standing: { word: "working", label: "Working", line: null },
    view: { state: "working", reply: undefined, slot: { kind: "none" } },
    askLine: { kind: "ask", text: "Check the draft" },
    restart: { kind: "going", id: "op" },
    outsideHq: false,
    mine: true,
  });
  expect(second.kind).toBe("ask");
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | standing.word === "free" ? "Idle" : standing.label → standing.label
it("MN-ASKED-WORD: An asked Mate shows its shared state and says Idle only when free", () => {
  expect([
    askedMateWord({ word: "free", label: "Running", line: null }),
    askedMateWord({ word: "stopped", label: "Stopped", line: null }),
    askedMateWord({ word: "paused", label: "Paused", line: null }),
    askedMateWord(undefined),
  ]).toEqual(["Idle", "Stopped", "Paused", undefined]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | keyWithoutProject: input.keyWithoutProject → keyWithoutProject: undefined
it("MN-KEYLINE: The menu and card name the missing project of a refused key", () => {
  const second = mateLineOf({
    standing: { word: "key_refused", label: "Can't connect", line: null },
    view: { state: "idle", reply: undefined, slot: { kind: "age" } },
    askLine: { kind: "ask", text: "Check" },
    outsideHq: false,
    mine: true,
    keyWithoutProject: true,
  });
  expect(second).toEqual({ kind: "zerops-key-refused", keyWithoutProject: true });
  expect(
    cardSecondWords({ second, reply: undefined, askLine: undefined, pausedUntil: (at) => at }).text,
  ).toBe("This Mate's key has no access to its project.");
});

const free = (facts: { reviewWaits: boolean; face: "idle" | "working" }) =>
  mateFaceView({
    standing: { word: "free", label: "Running", line: null },
    row: { up: true, deleting: false, actsForViewer: true },
    candidate: { group: "connected", project: { id: "p" } } as MateFaceCandidate,
    activity: { face: facts.face, unread: false } as ZeropsAgentActivity,
    stopPress: null,
    nowMs: 0,
    coming: undefined,
    reviewWaits: facts.reviewWaits,
  });

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | at === "needs" || at === "working" ? at : rest → rest
it("MN-REVIEW-DOT: A change waiting on the reader's review marks the rail as it marks the face", () => {
  const { view } = free({ reviewWaits: true, face: "idle" });
  expect([view.face, railMateDot(view, false)]).toEqual(["needs", "attention"]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | word === "free" && (view.face === "idle" || view.face === "done") → word === "free"
it("MN-REVIEW-BUSY: A Mate whose change waits on the reader's review is not offered as free; breaks: the jump box lists it under Free now", () => {
  expect([true, false].map((reviewWaits) => free({ reviewWaits, face: "idle" }).free)).toEqual([
    false,
    true,
  ]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | input.startFailed && input.projectChange → false
it("MN-STARTFAILED: A Mate that stays stopped because its start failed says so on its row, and a stop's old failure says nothing; breaks: a pressed Start ends in Stopped with no reason", () => {
  const line = (startFailed: boolean) =>
    mateLineOf({
      standing: { word: "stopped", label: "Stopped", line: null },
      view: { state: "idle", reply: undefined, slot: { kind: "none" } },
      askLine: undefined,
      projectChange: {
        kind: "mate-change-failed",
        label: "Not started",
        text: "Not started · Zerops refused",
      },
      startFailed,
      outsideHq: false,
      mine: true,
    }).kind;
  expect([line(true), line(false)]).toEqual(["mate-change-failed", "stop"]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (input.inNoApp) { → if (false) {
it("MN-ALONEFAILED: A resting Mate in no application says on its row why its restart failed, never over a question, work or its stop; one in an application leaves that to its card", () => {
  const line = (
    inNoApp: boolean,
    state: "idle" | "needs" | "working" = "idle",
    standing?: Parameters<typeof mateLineOf>[0]["standing"],
  ) =>
    mateLineOf({
      standing,
      view: { state, reply: undefined, slot: { kind: "none" } },
      askLine: { kind: "ask", text: "Check the draft" },
      restart: { kind: "failed", id: "op", failure: { code: "zerops_unavailable" } } as never,
      outsideHq: false,
      inNoApp,
      mine: true,
    }).kind;
  expect([line(true), line(false)]).toEqual(["restart-failed", "ask"]);
  expect([line(true, "needs"), line(true, "working")]).toEqual(["ask", "ask"]);
  const stopped = { word: "stopped", label: "Stopped", line: "Stopped." } as never;
  expect(line(true, "idle", stopped)).toBe("ask");
});

function readRefusal() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  const projectId = "p";
  const candidate = {
    key: projectId,
    project: { id: projectId, name: "p", status: "ACTIVE" },
    service: { id: "s", status: "ACTIVE" },
    group: "ready",
    presence: "known",
  } as const;
  const readings: { line: string | undefined; detail: string | undefined }[] = [];
  function Readings() {
    const members = store.data.project(projectMates, { orgId: ORG, groupId: "app" });
    const member = registry.get(members)![0]!;
    const { chip } = useMateConfigurationReading(member, projectId, candidate, undefined);
    const { second } = useMateFaceLine({
      candidate,
      activity: undefined,
      coming: undefined,
      conversationsRead: true,
      owner: undefined,
      reviewWaits: false,
    });
    const line = cardSecondWords({
      second,
      reply: undefined,
      askLine: undefined,
      pausedUntil: (at) => at,
    });
    readings.push({ line: line.text, detail: chip.detail });
    return null;
  }
  try {
    for (const flags of [{ keyRefused: true, keyWithoutProject: true }, {}] as const) {
      const mate = { face: "", madeBy: null, standupRequestedBy: null, ...flags };
      seedHqNavigation(store, ORG, {
        structure: {
          apps: [
            { id: "app", name: "App", projects: [{ projectId, kind: "mate", name: "p", mate }] },
          ],
          ungrouped: [],
        },
        served: { p: { serviceId: "s" } },
      });
      renderToStaticMarkup(
        createElement(RegistryContext, { value: registry }, createElement(Readings)),
      );
    }
    return readings;
  } finally {
    registry.dispose();
  }
}

const reason = "This Mate's key has no access to its project.";

// witness: apps/web/src/components/zerops/mateFaceLine.ts | keyWithoutProject: hqPeople?.keyWithoutProject, → keyWithoutProject: undefined,
it("MN-KEYFACE: The menu and card explain the missing project until navigation clears the refusal", () => {
  const [refused, restored] = readRefusal();
  expect(refused?.line).toBe(reason);
  expect(restored?.line).not.toBe(reason);
});

// witness: packages/client-runtime/src/data/projections/mate/mateStanding.ts | keyWithoutProject: mate?.keyRefused && mate.keyWithoutProject, → keyWithoutProject: undefined,
it("MN-KEYSETTINGS: Settings explains the missing project until navigation clears the refusal", () => {
  const [refused, restored] = readRefusal();
  expect(refused?.detail).toContain(reason);
  expect(restored?.detail ?? "").not.toContain(reason);
});
