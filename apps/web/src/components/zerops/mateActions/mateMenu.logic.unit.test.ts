import type { MateDeletion, SharedBirth } from "@t3tools/client-runtime/data";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { expect, it } from "vite-plus/test";

import { mateMenuOffers, mateOperationPresses, stageMenuOffers, stopAsked } from "./mateMenu.logic";

const mate: ZeropsCandidatePresentation = {
  key: "mate",
  project: { id: "p-1", name: "Rook", status: "ACTIVE" },
  group: "connected",
  presence: "known",
};
const tags = { groupId: "app-1" };
const noBirths = { open: [], candidates: [] };
const noDeletion = { kind: "none" } as const;
const row = { name: "Rook", version: undefined };
const viewer = {
  orgId: "org-1",
  state: {
    menu: "verbs",
    operates: true,
    verbs: {
      start: false,
      restart: true,
      stop: true,
      rename: true,
      face: "held",
      stage: "offered",
      assign: false,
      access: true,
      move: "offered",
      leave: "held",
      delete: true,
    },
  },
} as const;
const at = "2026-11-23T10:00:00Z";
const restart = {
  id: "restart-1",
  kind: "mate_restart",
  phase: "restart_requested",
  at,
  acceptedAt: at,
};
const app = { appId: "app-1", appName: "App", kind: "mate", mate: undefined } as const;

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | standing.kind === "waiting" && standing.yours && orgId !== undefined → standing.kind === "waiting" && orgId !== undefined
it("MMO1: While a Mate's deletion waits for its maker, only the maker's Continue and HQ's offered End can appear in its menu", () => {
  const deletion = {
    kind: "waiting",
    id: "delete-1",
    operationKind: "mate_deletion",
    continueBy: "maker",
    endable: true,
    press: "Continue",
    why: "sign-in expired",
    line: "Sign-in expired",
  } as const;
  const cases: ReadonlyArray<readonly [MateDeletion, ReadonlyArray<string>]> = [
    [{ ...deletion, yours: true }, ["continue-operation", "end-deletion"]],
    [{ ...deletion, yours: false }, ["end-deletion"]],
  ];
  for (const [standing, ids] of cases) {
    const menu = mateMenuOffers(
      mate,
      tags,
      standing,
      noBirths,
      null,
      { ...viewer, state: { ...viewer.state, menu: "none" } },
      row,
    );
    expect(menu.setupOnly).toBe(true);
    expect(menu.entries.map(({ id }) => id)).toEqual(ids);
  }
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | offerOperation(restarting, "mate_restart", "continue-restart", "end-restart"); → offerOperation(restarting, "project_move", "continue-restart", "end-restart");
it("MMO2: End for a waiting restart in the Mate's menu targets that restart on that Mate", () => {
  const candidate: ZeropsCandidatePresentation = {
    ...mate,
    project: {
      ...mate.project,
      hq: {
        ...app,
        operation: {
          ...restart,
          failure: { step: "restart", code: "token_expired", at, origin: "hq" },
          continueBy: "maker",
          offers: ["end"],
        },
      },
    },
  };
  const { entries } = mateMenuOffers(candidate, tags, noDeletion, noBirths, null, viewer, row);
  expect(entries.find(({ id }) => id === "end-restart")).toMatchObject({
    variant: "destructive",
    disabled: false,
    intent: {
      kind: "end-operation",
      id: "restart-1",
      operationKind: "mate_restart",
      candidate,
    },
  });
  expect(entries.some(({ id }) => id === "continue-restart")).toBe(false);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | birth.deletes === "project" && candidate !== undefined → birth.deletes === "birth" && candidate !== undefined
it("MMO3: A birth's offered project deletion opens the bound project's deletion from the Mate's menu", () => {
  const birth: SharedBirth = {
    id: "birth-1",
    appId: "app-1",
    appName: "App",
    face: "",
    projectId: "p-1",
    importProcessId: null,
    intent: undefined,
    startedAt: 0,
    progress: {
      phase: "project-created",
      next: { kind: "wait", for: "service-observation" },
      reason: null,
    },
    state: "failed",
    offers: [],
    deletes: "project",
  };
  const menu = mateMenuOffers(
    mate,
    tags,
    noDeletion,
    { open: [birth], candidates: [mate] },
    null,
    { ...viewer, state: { ...viewer.state, menu: "birth" } },
    row,
  );
  expect(menu.setupOnly).toBe(true);
  expect(menu.entries).toMatchObject([
    {
      id: "delete",
      variant: "destructive",
      disabled: false,
      intent: { kind: "delete-birth-project", candidate: mate },
    },
  ]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | if (verbs.restart) { → if (verbs.restart && matePress(candidate, state.held, "mate_restart").kind === "offered") {
it("MMO4: A Mate keeps Restart, Stop and Delete visible but disabled while a restart runs, above the quiet verbs", () => {
  const candidate = {
    ...mate,
    project: {
      ...mate.project,
      hq: {
        ...app,
        may: [{ act: "project_move" }],
        mate: { may: [{ act: "mate_rename" }] },
        operation: restart,
      },
    },
  };
  const menu = mateMenuOffers(candidate, tags, noDeletion, noBirths, null, viewer, {
    name: "Rook",
    version: "1.2.3",
  });
  expect(menu.setupOnly).toBe(false);
  expect(
    menu.entries.map((entry) => ("intent" in entry ? [entry.id, entry.disabled] : [entry.id])),
  ).toEqual([
    ["restart", true],
    ["stop", true],
    ["quick"],
    ["rename-agent", false],
    ["face", true],
    ["access", false],
    ["move", false],
    ["leave", true],
    ["delete-apart"],
    ["delete", true],
    ["version"],
    ["server-version", true],
  ]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | matePress(candidate, state.held, act) → matePress(candidate, undefined, act)
it("MMO-HQAWAY: While HQ is away what only HQ carries out stands disabled with the reason said once, on the first held, and a Restart Zerops takes is pressable; breaks: a hanging Mate cannot be restarted in an outage, or a press goes grey with no word why", () => {
  const why = "Mate's servers aren't reachable. Try again shortly.";
  const read = (held: { why: string; restarts?: true }) => {
    const state = { ...viewer.state, held };
    const offers = mateMenuOffers(
      mate,
      tags,
      noDeletion,
      noBirths,
      null,
      { ...viewer, state },
      row,
    );
    return offers.entries.flatMap((entry) =>
      "intent" in entry && ["restart", "stop", "rename-agent", "move", "delete"].includes(entry.id)
        ? [[entry.id, entry.disabled, entry.why]]
        : [],
    );
  };
  const rest = [
    ["rename-agent", true, undefined],
    ["move", true, undefined],
    ["delete", true, undefined],
  ];
  expect(read({ why })).toEqual([["restart", true, why], ["stop", true, undefined], ...rest]);
  expect(read({ why, restarts: true })).toEqual([
    ["restart", false, undefined],
    ["stop", true, why],
    ...rest,
  ]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | !entry.disabled && → true &&
it("MMO-PRESS: A stopped move's offered End and Continue are the presses beside its line, End first, and none while a press of the Mate is busy", () => {
  const candidate: ZeropsCandidatePresentation = {
    ...mate,
    project: {
      ...mate.project,
      hq: {
        ...app,
        operation: {
          id: "move-1",
          kind: "project_move",
          phase: "moving",
          at,
          acceptedAt: at,
          failure: { step: "move", code: "token_expired", at, origin: "hq" },
          continueBy: "maker",
          offers: ["continue", "end"],
        },
      },
    },
  };
  const presses = (busy: string | null) =>
    mateOperationPresses(
      mateMenuOffers(candidate, tags, noDeletion, noBirths, busy, viewer, row).entries,
    ).map(({ id, word }) => [id, word]);
  expect(presses(null)).toEqual([
    ["end-move", "End"],
    ["continue-move", "Continue"],
  ]);
  expect(presses(candidate.key)).toEqual([]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | const handOverAgain = handingOver.kind === "failed" && handingOver.again === true; → const handOverAgain = handingOver.kind === "failed";
it("MMO-AGAIN: A failed hand-over HQ offers again carries Hand over again beside its line, opening the hand-over dialog; without the offer, no press", () => {
  const handOver = (offers: ReadonlyArray<string>): ZeropsCandidatePresentation => ({
    ...mate,
    project: {
      ...mate.project,
      hq: {
        ...app,
        mate: { may: [{ act: "mate_handover" }] },
        // The navigation row HQ shows after Zerops refused the hand-over's service write.
        operation: {
          id: "handover-1",
          kind: "mate_handover",
          phase: "container_write",
          at,
          acceptedAt: at,
          failure: {
            step: "container_write",
            code: "serviceWriteRefused",
            at,
            origin: "zerops",
            zerops: { words: null, status: 403 },
          },
          offers,
        },
      },
    },
  });
  const assigning = {
    ...viewer,
    state: { ...viewer.state, verbs: { ...viewer.state.verbs, assign: true } },
  };
  const offered = handOver(["again"]);
  const entries = mateMenuOffers(offered, tags, noDeletion, noBirths, null, assigning, row).entries;
  expect(mateOperationPresses(entries)).toMatchObject([
    {
      id: "again-handover",
      word: "Hand over again",
      intent: { kind: "assign", candidate: offered },
    },
  ]);
  expect(entries.some(({ id }) => id === "assign")).toBe(false);
  const plain = mateMenuOffers(
    handOver([]),
    tags,
    noDeletion,
    noBirths,
    null,
    assigning,
    row,
  ).entries;
  expect(mateOperationPresses(plain)).toEqual([]);
  expect(plain.some(({ id }) => id === "assign")).toBe(true);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts |   if (stage.may.includes("hold")) → if (false)
it("MMO-STAGE: A Mate's menu offers the stage presses its stage's state allows: Hold on a stage that follows main, Update and Keep it on the latest main on a held one, Update saying behind main while a repository is, none where HQ names no stage; breaks: a person cannot hold or update a Mate's main preview", () => {
  const offered = (stage: Parameters<typeof stageMenuOffers>[0]) =>
    stageMenuOffers(stage, "offered", "mate", "org-1", "p-1", false).map((entry) => entry.label);
  expect([
    offered(undefined),
    offered({ follows: true, may: ["hold"], behind: false }),
    offered({ follows: false, may: ["follow", "update"], behind: false }),
    offered({ follows: false, may: ["follow", "update"], behind: true }),
  ]).toEqual([
    [],
    ["Keep its app as it is"],
    ["Update its app", "Keep its app up to date"],
    ["Update its app (out of date)", "Keep its app up to date"],
  ]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | orgId === undefined || verb === "no") return []; → orgId === undefined) return [];
it("MMO-STAGEWRITER: The merged app's presses are in a Mate's menu only for whoever may edit its record, drawn not pressable while HQ has not said; breaks: a colleague who may only work in the Mate's project presses Keep merged app as it is and HQ refuses it", () => {
  const stage = { follows: true, may: ["hold"], behind: false };
  const drawn = (verb: Parameters<typeof stageMenuOffers>[1]) =>
    stageMenuOffers(stage, verb, "mate", "org-1", "p-1", false).map((entry) => entry.disabled);
  expect([drawn("no"), drawn("held"), drawn("offered")]).toEqual([[], [true], [false]]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts |   return !pending && (stop === "stopping" || stop === "stopped"); →   return false;
it("MMO-STOPASKED: An open Stop dialog has nothing left to ask once its Mate stops or stands stopped, whoever pressed it, but a press on its way is answered first; breaks: a colleague already stopped the Mate, or the answer to the person's own press was lost, and the dialog still offers Stop over a stopped Mate", () => {
  expect([
    stopAsked(false, undefined),
    stopAsked(false, "starting"),
    stopAsked(false, "stopping"),
    stopAsked(false, "stopped"),
    stopAsked(true, "stopping"),
  ]).toEqual([false, false, true, true, false]);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | mateStartOwner(candidate) !== null → true
it("MMO-KEYSTART: A failed Start cannot offer another Start after Zerops refuses the key.", () => {
  const operation = {
    ...restart,
    kind: "mate_start",
    failure: { step: "start", code: "process_failed", at, origin: "hq" },
  } as const;
  const candidate = {
    ...mate,
    group: "unavailable",
    project: {
      ...mate.project,
      status: "STOPPED",
      hq: { ...app, mate: { keyRefused: true }, operation },
    },
  } as const;
  const menu = mateMenuOffers(candidate, tags, noDeletion, noBirths, null, viewer, row);
  expect(menu.entries.some((entry) => entry.id === "start")).toBe(false);
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | if (answer.kind === "absent") return []; → if (answer.kind === "offered") return [];
it("MMO-WEB-ABSENT: A Mate's verb that is never the reader's is not in its menu, nor its divider; breaks: a person who may not delete the Mate reads a grey Delete that never comes back", () => {
  const may = [{ act: "mate_deletion", not: "admin", line: "Only an Owner or an Admin can." }];
  const candidate = {
    ...mate,
    project: { ...mate.project, hq: { ...app, mate: { may } } },
  };
  const ids = mateMenuOffers(candidate, tags, noDeletion, noBirths, null, viewer, row).entries.map(
    (entry) => entry.id,
  );
  expect(ids).not.toContain("delete");
  expect(ids).not.toContain("delete-apart");
  expect(ids).toContain("stop");
});

// witness: apps/web/src/components/zerops/mateActions/mateMenu.logic.ts | pressed("mate_deletion", { → pressed("mate_start", {
it("MMO-WEB-HOLD: Delete shows the warning or refusal that HQ gave this Mate", () => {
  for (const [operation, answer, disabled] of [
    [restart, { act: "mate_deletion", line: "Deleting ends your move." }, false],
    [
      undefined,
      { act: "mate_deletion", not: "operation_in_flight", line: "Restart in progress." },
      true,
    ],
  ] as const) {
    const hq = { ...app, mate: { may: [answer] }, ...(operation ? { operation } : {}) };
    const candidate = { ...mate, project: { ...mate.project, hq } };
    const menu = mateMenuOffers(candidate, tags, noDeletion, noBirths, null, viewer, row);
    expect(menu.entries.find((entry) => entry.id === "delete")).toMatchObject({
      disabled,
      why: answer.line,
    });
  }
});

// witness: packages/client-runtime/src/data/projections/hqOperation.ts | word === "waiting" → word === "failed"
it("MMO-WEB-READER: Each reader sees only the recovery and name in their answer", () => {
  for (const [name, offers] of [
    ["First", ["continue"]],
    ["Second", ["end"]],
  ] as const) {
    const says = {
      word: "waiting",
      line: name,
      label: "Waiting",
      moving: false,
      tone: "warning",
      since: at,
      seen: null,
    };
    const operation = { ...restart, says, offers, continueBy: "maker" };
    const candidate = { ...mate, project: { ...mate.project, hq: { ...app, operation } } };
    const menu = mateMenuOffers(candidate, tags, noDeletion, noBirths, null, viewer, {
      ...row,
      name,
    });
    const presses = mateOperationPresses(menu.entries);
    expect(presses.map((entry) => entry.id)).toEqual([offers[0] + "-restart"]);
    if (offers[0] === "continue") expect(presses[0]).toMatchObject({ why: name });
    else expect(presses[0]).toMatchObject({ intent: { candidate } });
  }
});
