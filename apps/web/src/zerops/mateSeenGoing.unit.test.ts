import {
  mateDeletionOfProject,
  mateGoing,
  seenDeletion,
  type SeenDeletion,
} from "@t3tools/client-runtime/data";
import { mateState } from "@t3tools/client-runtime/data/mateState";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { expect, it } from "vite-plus/test";

import { mateMenuOffers } from "../components/zerops/mateActions/mateMenu.logic";
import { mateDeletionLine } from "../components/zerops/SidebarMateRow.logic";
import { deletionNotice, mateNoticeVoice } from "./mateNoticeVoice";
import { stageRemovalSaid } from "./stage.logic";

const at = "2026-11-22T10:00:00.000Z";
const running = { id: "op-1", kind: "mate_deletion", phase: "accepted", at, acceptedAt: at };
const waiting = {
  ...running,
  failure: { step: "delete", code: "token_expired", at, origin: "hq" },
  continueBy: "maker",
  offers: ["continue", "end"],
} as const;
const placement = { appId: "app", appName: "App", kind: "mate", mate: {} } as const;
const placed = (operation: HqOperation) => new Map([["p", { ...placement, operation }]]);
const now = {
  environmentId: "env-wren",
  projectId: "p",
  name: "Wren",
  standing: { kind: "listed", project: { id: "p", name: "Wren", status: "ACTIVE" } },
  placements: new Map([["p", placement]]),
  placementStatus: { complete: true, live: true, reconnecting: false },
} as const;

const spoken = (seen: SeenDeletion, conversationShown = false) => {
  const mateName = "name" in seen ? (seen.name ?? "The Mate") : "The Mate";
  const voice = mateNoticeVoice({
    reachability: conversationShown
      ? { kind: "ready", notice: null }
      : { kind: "gone", because: "complete-scope-omits-verified" },
    conversationShown,
    mateName,
    nowMs: 0,
    deletion: deletionNotice(seen, mateName),
  });
  return voice.surface === "none" ? undefined : voice.text;
};

// witness: packages/client-runtime/src/data/projections/mateDeletion.ts | if (placement !== undefined || seen === null) return UNSEEN; → if (placement === undefined || seen === null) return UNSEEN;
it("CDS-MATE-SEEN-GOING: A Mate deleted while its conversation is open reads as being deleted and then as deleted, by its name, once HQ and Zerops name it no more; breaks: a colleague reads that Zerops has not confirmed their access beside a menu row that says Deleting", () => {
  const start = { ...now, placements: placed(running) };
  const stop = { ...now, placements: placed(waiting) };
  const failed = {
    ...now,
    placements: placed({
      ...running,
      phase: "delete_accepted",
      failure: { step: "watch", code: "project_delete_failed", at, origin: "zerops_process" },
    }),
  };
  const unread = {
    ...now,
    placements: null,
    placementStatus: { complete: false, live: false, reconnecting: true },
  };
  const missing = {
    ...now,
    placements: new Map(),
    name: undefined,
    standing: { kind: "unknown" },
  } as const;
  const going = seenDeletion(null, start);
  const gone = seenDeletion(going, { ...missing, projectId: undefined });
  const held = [
    seenDeletion(null, now),
    seenDeletion(null, unread),
    going,
    seenDeletion(going, stop),
    gone,
  ];
  const transitions = [
    [now, ["none", "none", "none", "none", "none"]],
    [start, ["deleting", "deleting", "deleting", "deleting", "deleting"]],
    [stop, ["waiting", "waiting", "waiting", "waiting", "waiting"]],
    [failed, ["none", "none", "none", "none", "none"]],
    [unread, ["not-known", "not-known", "deleting", "waiting", "deleted"]],
    [
      { ...unread, placements: new Map() },
      ["not-known", "not-known", "deleting", "waiting", "deleted"],
    ],
    [{ ...now, environmentId: null }, ["none", "none", "none", "none", "none"]],
    [missing, ["none", "none", "deleted", "deleted", "deleted"]],
    [{ ...missing, environmentId: "other" }, ["none", "none", "none", "none", "none"]],
  ] as const;
  for (const [event, expected] of transitions)
    expect(held.map((previous) => seenDeletion(previous, event).kind)).toEqual(expected);
  const platform = { ...now.standing.project, status: "DELETING" } as const;
  const deleting = { kind: "listed", project: platform } as const;
  expect(seenDeletion(null, { ...unread, standing: deleting }).kind).toBe("deleting");
  expect(seenDeletion(going, { ...stop, standing: deleting }).kind).toBe("waiting");
  expect(seenDeletion(gone, missing)).toBe(gone);
  expect(
    seenDeletion(null, { ...now, projectId: undefined, standing: { kind: "unknown" } }).kind,
  ).toBe("not-known");
  expect(spoken(going)).toMatch(/^Wren is being deleted\./);
  expect(spoken(gone)).toMatch(/^Wren's project was deleted\./);
  expect(spoken(seenDeletion(null, missing))).toMatch(/isn't listed for this account/);
});

// witness: apps/web/src/zerops/mateNoticeVoice.ts | if (seen.kind === "waiting") { → if (seen.kind === "waiting" && !seen.yours) {
it("CDS-MATE-DELETE-WAIT: The conversation says who must continue a stopped deletion. Otherwise the maker waits for a deletion that needs their sign-in.", () => {
  for (const yours of [true, false]) {
    const operation = { ...waiting, offers: yours ? waiting.offers : [] };
    const project = { ...now.standing.project, hq: { ...placement, operation } };
    const candidate = { key: "mate", project, group: "connected", presence: "known" } as const;
    const deletion = mateDeletionOfProject(project);
    const state = mateState({
      candidate,
      link: null,
      level: undefined,
      coming: undefined,
      deletionGoing: mateGoing(deletion),
      placementKnown: true,
      taken: [],
      viewer: null,
    });
    const menu = mateMenuOffers(
      candidate,
      { groupId: placement.appId },
      deletion,
      { open: [], candidates: [] },
      null,
      { orgId: "org", state },
      { name: now.name, version: undefined },
    );
    expect(menu.entries.map(({ id }) => id)).toEqual(
      yours ? ["continue-operation", "end-deletion"] : [],
    );
    const input = { ...now, placements: placed(operation) };
    const seen = seenDeletion(null, input);
    const app = { ...operation, kind: "app_deletion", phase: "deleting" };
    const appWait = seenDeletion(null, { ...input, placements: placed(app) });
    expect(appWait).toMatchObject({ kind: "waiting", operationKind: "app_deletion", yours });
    expect(seen).toMatchObject({ ...deletion, kind: "waiting", yours, press: "Continue" });
    expect(seenDeletion(seen, input)).toBe(seen);
    const text = yours
      ? "Deleting stopped: your Zerops sign-in ran out"
      : "Deleting stopped: waiting for the person who started it";
    expect(mateDeletionLine(deletion)).toMatchObject({
      kind: "deleting",
      text,
      ...(yours ? {} : { waitsOn: waiting.continueBy }),
    });
    expect(deletionNotice(seen, now.name)?.headline).toBe(text);
    expect(deletionNotice(seen, now.name, "Ada")?.headline).toBe(
      yours ? text : "Deleting stopped: waiting for Ada",
    );
    expect(spoken(appWait, true)).toBe(text);
    expect(spoken(seen, true)).toBe(text);
    expect(spoken(seen)).toBe(text);
  }
});

// witness: apps/web/src/zerops/stage.logic.ts | stage.mateDeletion?.kind === "waiting" → stage.mateDeletion?.kind === "waiting" && !stage.mateDeletion.yours
it("CDS-MATE-DELETE-STAGE: A Stage that holds its own Mate says when the Mate's deletion needs a sign-in. Otherwise the maker waits for removal.", () => {
  const stage = { name: "Stage", project: "stage", deleteProject: false, mate: now.name };
  for (const [operation, text] of [
    [running, "Being removed"],
    [waiting, "Deleting stopped: your Zerops sign-in ran out"],
    [{ ...waiting, offers: [] }, "Deleting stopped: waiting for the person who started it"],
  ] as const) {
    const hq = { ...placement, kind: "devstage", operation } as const;
    const mateDeletion = mateDeletionOfProject({ ...now.standing.project, hq });
    expect(stageRemovalSaid({ ...stage, mateDeletion }).going).toBe(text);
  }
});
