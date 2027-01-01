import { expect, it } from "vite-plus/test";

import { mayWithin, pressRight, projectPress, UNREAD_PRESS } from "./projectPress.ts";

const press = (not?: string, line = "Why.") =>
  projectPress(
    { may: [{ act: "app_deletion", ...(not === undefined ? {} : { not, line }) }] },
    "app_deletion",
  );

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | HOLDS.has(answer.not) → !HOLDS.has(answer.not)
it("HQE-PRESS-HOLD: A press has one ready answer: offered, held in its place with the reason that passes, or absent where the right is not the reader's; breaks: an Owner loses Delete while a rename runs, or a reader is shown a press that is never theirs", () => {
  expect(press()).toEqual({ kind: "offered" });
  for (const hold of ["operation_in_flight", "project_write_in_flight", "slot_taken"])
    expect(press(hold), hold).toEqual({ kind: "held", why: "Why." });
  expect(press("not_project_admin")).toEqual({ kind: "absent", why: "Why." });
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | { kind: "held", why: line, unread: true } → { kind: "absent", why: line }
it("HQE-PRESS-UNREAD: Before anyone has said whether the press is the reader's, it stays in its place and says so without naming our own parts; breaks: a slow answer takes the press away, or a person reads HQ", () => {
  expect(press("unread")).toEqual({ kind: "held", why: "Why.", unread: true });
  expect(projectPress(undefined, "app_deletion")).toEqual(UNREAD_PRESS);
  expect(projectPress({ may: [] }, "app_deletion")).toEqual(UNREAD_PRESS);
  expect(press("operation_in_flight", " ")).toEqual(UNREAD_PRESS);
  expect(UNREAD_PRESS.why).toBe("Mate's servers haven't answered yet.");
  expect([press(), press("not_project_admin"), press("unread")].map(pressRight)).toEqual([
    "yes",
    "no",
    "unknown",
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | const why = line ?? hqOfferWords({ kind: "refused", reason: answer.not }); → const why = line ?? ""; if (!line) return UNREAD_PRESS;
it("HQE-PRESS-RIGHT-CODE: A right that is not the reader's comes from HQ as its code alone: the press is gone and our words say who can; breaks: a reader sees Delete grey for ever, waiting for an answer that came", () => {
  const bare = (not: string) =>
    projectPress({ may: [{ act: "app_deletion", not }] }, "app_deletion");
  expect(bare("not_structure_writer")).toEqual({
    kind: "absent",
    why: "Only an owner or admin of the organization can do this.",
  });
  expect(bare("unread")).toEqual(UNREAD_PRESS);
  expect(bare("operation_in_flight")).toEqual(UNREAD_PRESS);
});

// witness: packages/client-runtime/src/zerops/hq/projectPress.ts | (answer) => answer.act === carrier && answer.not !== undefined && answer.not !== "unread" → (answer) => answer.act === act && answer.not !== undefined && answer.not !== "unread"
it("HQE-PRESS-ORG-CARRIES: A refusal the whole organization shares is said on it alone and stands for each of its projects and Mates, whose own answer wins; breaks: a reader without the right sees grey presses that never answer", () => {
  const org = [
    { act: "structure", not: "not_structure_writer" },
    { act: "add_stage", not: "cannot_create_projects" },
    { act: "hand_over", not: "not_owner_or_admin" },
  ];
  const project = { may: mayWithin([{ act: "add_mate" }], org) };
  for (const act of [
    "app_rename",
    "app_deletion",
    "create_production",
    "put_live",
    "add_stage",
  ] as const)
    expect(projectPress(project, act).kind, act).toBe("absent");
  expect(projectPress(project, "add_mate")).toEqual({ kind: "offered" });
  expect(projectPress({ may: mayWithin([], org) }, "mate_handover").kind).toBe("absent");
  const own = [{ act: "app_rename" }];
  expect(projectPress({ may: mayWithin(own, org) }, "app_rename")).toEqual({ kind: "offered" });
  expect(mayWithin(undefined, org)).toBeUndefined();
  expect(
    projectPress({ may: mayWithin([], [{ act: "structure", not: "unread" }]) }, "app_rename"),
  ).toEqual(UNREAD_PRESS);
  expect(projectPress({ may: mayWithin([], [{ act: "structure" }]) }, "app_rename")).toEqual(
    UNREAD_PRESS,
  );
});
