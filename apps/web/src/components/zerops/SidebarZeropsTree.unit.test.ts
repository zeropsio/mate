import { waitingWords } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { mateDeletionOf, mateGoing, type MateDeletion } from "@t3tools/client-runtime/data";
import { HqOperation } from "@t3tools/client-runtime/data/fixtures";
import { ASK_TO_CREATE_PROJECTS } from "../../zerops/addMateDoor.ts";
import {
  menuEmptyOffer,
  rowGear,
  rowPointer,
  rowTagsBefore,
  rowTitleEnd,
  type MenuEmptyOffer,
  type RowDevice,
  type RowGesture,
  type RowPointer,
} from "./SidebarZeropsTree.logic.ts";

const decodeHqOperation = Schema.decodeUnknownSync(HqOperation);

// witness: packages/client-runtime/src/data/projections/mateDeletion.ts | if (deletion.kind === "going") return DELETING; → if (deletion.kind === "going") return NONE;
it("MN2: A Mate whose deletion HQ runs shows deleting on every device until HQ releases it, and cannot be opened", () => {
  const at = "2026-11-22T10:00:00.000Z";
  const open = (phase: string) => ({
    id: "op-1",
    kind: "mate_deletion",
    phase,
    at,
    acceptedAt: at,
  });
  // HQ's navigation of the Mate's project: what one device reads is what every device reads.
  const phases = {
    accepted: open("accepted"),
    delete_requested: open("delete_requested"),
    delete_accepted: open("delete_accepted"),
    project_gone: open("project_gone"),
    key_requested: open("key_requested"),
    ended: undefined,
    failed: {
      ...open("delete_requested"),
      failure: {
        step: "delete_project",
        code: "project_delete_failed",
        at,
        origin: "zerops_process",
      },
    },
    token_expired: {
      ...open("accepted"),
      failure: { step: "delete_project", code: "token_expired", at, origin: "hq" },
      continueBy: "ada",
    },
    restart: { ...open("restart_requested"), kind: "mate_restart" },
  } as const;
  const listings = { listed: "ACTIVE", DELETING: "DELETING", gone: undefined } as const;
  const failed = { kind: "failed", failure: phases.failed.failure } as const;
  const deleting = { kind: "deleting" } as const;
  const none = { kind: "none" } as const;
  const waiting = {
    kind: "waiting",
    id: "op-1",
    operationKind: "mate_deletion",
    continueBy: "ada",
    yours: false,
    ...waitingWords("token_expired"),
  } as const;
  const expected: Record<keyof typeof phases, Record<keyof typeof listings, MateDeletion>> = {
    accepted: { listed: deleting, DELETING: deleting, gone: deleting },
    delete_requested: { listed: deleting, DELETING: deleting, gone: deleting },
    delete_accepted: { listed: deleting, DELETING: deleting, gone: deleting },
    project_gone: { listed: deleting, DELETING: deleting, gone: deleting },
    key_requested: { listed: deleting, DELETING: deleting, gone: deleting },
    ended: { listed: none, DELETING: deleting, gone: none },
    failed: { listed: failed, DELETING: deleting, gone: failed },
    token_expired: { listed: waiting, DELETING: waiting, gone: waiting },
    restart: { listed: none, DELETING: deleting, gone: none },
  };
  for (const phase of Object.keys(phases) as Array<keyof typeof phases>)
    for (const listing of Object.keys(listings) as Array<keyof typeof listings>) {
      const read = mateDeletionOf({
        operation: phases[phase],
        status: listings[listing],
      });
      expect({ phase, listing, read }).toEqual({ phase, listing, read: expected[phase][listing] });
    }
  // Deleting, or waiting for its maker: it opens nowhere; a failed one, or none, opens.
  expect(mateGoing(deleting)).toBe(true);
  expect(mateGoing(waiting)).toBe(true);
  expect(mateGoing(failed)).toBe(false);
  expect(mateGoing(none)).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/hqOperation.ts | failure: operation.failure, → failure: { step: operation.failure.step, code: operation.failure.code, at: operation.failure.at, origin: operation.failure.origin },
it("MN24: A Mate whose deletion stopped on its maker's lapsed sign-in is theirs to continue by HQ's operation id and waits for them to everyone else, and a failed one carries HQ's failure as sent, with who stopped it; breaks: the maker has no way out of a stopped deletion, or a failed one hides who stopped it and why", () => {
  const at = "2026-11-22T10:00:00.000Z";
  // HQ reads navigation for one person: it offers the deletion's Continue to its maker alone.
  const stopped = (failure: unknown, continueBy?: string, offers: ReadonlyArray<string> = []) =>
    decodeHqOperation({
      id: "op-7",
      kind: "mate_deletion",
      phase: "delete_requested",
      at,
      acceptedAt: at,
      failure,
      offers,
      ...(continueBy === undefined ? {} : { continueBy }),
    });
  const tokenExpired = { step: "delete_project", code: "token_expired", at, origin: "hq" };
  const zeropsFailure = {
    step: "delete_project",
    code: "insufficientPermissions",
    at,
    origin: "zerops",
    zerops: {
      words: "Insufficient permissions",
      status: 403,
      error: { code: "insufficientPermissions", message: "Insufficient permissions" },
      request: { method: "DELETE", path: "/project/v4/example" },
    },
  };
  const hqFailure = { step: "delete_project", code: "mate_not_found", at, origin: "hq" };
  const cases: ReadonlyArray<[string, ReturnType<typeof stopped>, MateDeletion]> = [
    [
      "its maker reads",
      stopped(tokenExpired, "ada", ["continue"]),
      {
        kind: "waiting",
        id: "op-7",
        operationKind: "mate_deletion",
        continueBy: "ada",
        yours: true,
        ...waitingWords("token_expired"),
      },
    ],
    [
      "someone else reads",
      stopped(tokenExpired, "ada"),
      {
        kind: "waiting",
        id: "op-7",
        operationKind: "mate_deletion",
        continueBy: "ada",
        yours: false,
        ...waitingWords("token_expired"),
      },
    ],
    ["Zerops refused", stopped(zeropsFailure), { kind: "failed", failure: zeropsFailure }],
    ["HQ stopped it", stopped(hqFailure), { kind: "failed", failure: hqFailure }],
  ];
  for (const [state, operation, expected] of cases)
    expect({ state, read: mateDeletionOf({ operation, status: "ACTIVE" }) }).toEqual({
      state,
      read: expected,
    });
});

// witness: apps/web/src/components/zerops/SidebarZeropsTree.logic.ts | input.reason === "no-projects" || input.state !== "known" → input.reason === "no-projects"
it("MN252: The menu's empty place offers the organization's New project as its door answers, says why where it is refused, and draws nothing under an organization HQ refuses or with no project at all; breaks: a person whose list draws no Mate is offered a press that creates nothing or that HQ will refuse, or the menu says No Mate yet over Mates HQ refuses to list", () => {
  const doors = {
    offered: { kind: "offered" },
    off: { kind: "off", why: ASK_TO_CREATE_PROJECTS },
    none: { kind: "none" },
  } as const;
  const nothing: MenuEmptyOffer = { kind: "nothing" };
  const cases = [
    ["no-mate", "known", "offered", { kind: "new-project" }],
    ["no-mate", "known", "off", { kind: "new-project-off", why: ASK_TO_CREATE_PROJECTS }],
    ["no-mate", "known", "none", { kind: "line" }],
    ["no-mate", "refused", "offered", nothing],
    ["no-mate", "refused", "off", nothing],
    ["no-mate", "refused", "none", nothing],
    ["no-projects", "known", "offered", nothing],
    ["no-projects", "known", "off", nothing],
    ["no-projects", "known", "none", nothing],
  ] as const;
  for (const [reason, state, door, expected] of cases)
    expect({
      reason,
      state,
      door,
      offer: menuEmptyOffer({ reason, state, door: doors[door] }),
    }).toEqual({ reason, state, door, offer: expected });
});

// witness: apps/web/src/components/zerops/SidebarZeropsTree.logic.ts | if (input.mate !== undefined) return { kind: "mate", ...input.mate }; → if (input.mate !== undefined && !input.projectsRow) return { kind: "mate", ...input.mate };
it("MN525: A menu row draws one mark, a ⚙: a project's head opens the project's page, a Mate's row opens its Mate's page under that head wherever HQ lists it among the project's Mates, a project's only Mate's row opens the project's page only where HQ lists it not, and an unlisted Mate in no project has none; breaks: a project's only Mate's ⚙ opens the project's page instead of the Mate's, or a row draws a ⚙ and a project page mark side by side", () => {
  const listed = { groupId: "app-1", mateKey: "mate-ada" };
  const mateGear = { kind: "mate", groupId: "app-1", mateKey: "mate-ada" } as const;
  const projectGear = { kind: "project" } as const;
  expect(rowGear({ row: "project" })).toEqual(projectGear);
  const cases = [
    ["under its project's open head", listed, false, mateGear],
    ["its project's only Mate", listed, true, mateGear],
    ["its project's only Mate, not listed", undefined, true, projectGear],
    ["in no project, not listed", undefined, false, undefined],
  ] as const;
  for (const [row, mate, projectsRow, expected] of cases)
    expect({ row, gear: rowGear({ row: "mate", mate, projectsRow }) }).toEqual({
      row,
      gear: expected,
    });
});

// witness: apps/web/src/components/zerops/SidebarZeropsTree.logic.ts | return device === "touch" ? "touch" : gesture; → return device === "touch" && gesture === "rest" ? "touch" : gesture;
it("MN526: A menu row's title line ends at rest with its time and no mark, under the mouse or the keyboard's focus with its ⚙ in the time's place on that line, on touch with the time and the ⚙ after it even while a keyboard moves the focus there, and a row with no control keeps its time; breaks: on a phone the ⚙ covers the time, on a tablet with a keyboard the focus blanks the time before its ⚙, or the ⚙ stands on a line of its own under the time", () => {
  // Nothing hovers on a touch screen, so touch has no hover.
  const expected: ReadonlyArray<readonly [RowDevice, RowGesture, string, string]> = [
    ["mouse", "rest", "time", "time"],
    ["mouse", "hover", "controls", "time"],
    ["mouse", "focus", "controls", "time"],
    ["touch", "rest", "time-then-controls", "time"],
    ["touch", "focus", "time-then-controls", "time"],
  ];
  for (const [device, gesture, withControls, without] of expected) {
    const pointer = rowPointer(device, gesture);
    expect({
      device,
      gesture,
      ends: [rowTitleEnd(true, pointer), rowTitleEnd(false, pointer)],
    }).toEqual({ device, gesture, ends: [withControls, without] });
  }
});

// witness: apps/web/src/components/zerops/SidebarZeropsTree.logic.ts | return "time-and-controls"; → return "wider-of-time-and-controls";
it("MN527: A project's places' tag stands before everything that ends its row's title line: at rest before the time, under the mouse or the keyboard's focus before the wider of the time and the controls with their fade, on touch before the time and all of the row's controls after it, Stop and ⚙; breaks: on a phone a running Mate's Stop and ⚙ cover the tag, or under the mouse the ⚙ covers the tag's end", () => {
  const expected: Record<RowPointer, string> = {
    rest: "time",
    hover: "wider-of-time-and-controls",
    focus: "wider-of-time-and-controls",
    touch: "time-and-controls",
  };
  for (const pointer of Object.keys(expected) as Array<RowPointer>)
    expect({ pointer, before: rowTagsBefore(pointer) }).toEqual({
      pointer,
      before: expected[pointer],
    });
});
