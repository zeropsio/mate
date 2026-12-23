import { personMenu } from "@t3tools/client-runtime/zerops/projectPeople";
import { expect, it } from "vite-plus/test";

import {
  draftChanged,
  draftChoose,
  draftNames,
  draftPeople,
  draftReach,
  draftView,
  searchEnterPick,
  type DraftInput,
} from "./projects/accessDraft.logic.ts";
import { givenBeyond, levelsShown } from "../../zerops/accessGiven.logic.ts";
import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";

const MEMBERS = (
  [
    ["me", "OWNER"],
    ["rex", "BASIC_USER"],
    ["ada", "ADMIN"],
    ["sal", "NO_ACCESS"],
  ] as const
).map(([id, roleCode]) => ({
  id: `cu-${id}`,
  status: "ACTIVE",
  roleCode,
  user: { id: `u-${id}`, fullName: id },
}));
const DRAFT: Omit<DraftInput, "list"> = {
  members: { known: true, status: "ready", refused: false, list: MEMBERS },
  kind: "mate",
  pictures: {},
  creator: { membershipId: "cu-me", userId: "u-me" },
};

/** One person's menu on the draft, as labels and what each does. */
const menuOf = (list: ReadonlyArray<AccessChange>, key: string) => {
  const view = draftView({ ...DRAFT, list: draftChanged([], list) });
  if (view.kind !== "people") throw new Error(view.kind);
  const change = view.people.find((person) => person.key === key)?.change;
  return change == null ? null : personMenu(change).map(({ kind, label }) => ({ kind, label }));
};

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | person.change === null || person.change.end !== "withdraw" → person.change === null
it("MN-DRAFTEND: A new project's access offers Remove access only for someone added who reaches no project otherwise, and removing them takes them off it; anyone whose role reaches every project is only given back their role's level", () => {
  const withRex = draftChoose([], [], MEMBERS, "cu-rex", "full");
  expect(menuOf(withRex, "cu-rex")).toEqual([
    { kind: "action", label: "Make read only" },
    { kind: "action", label: "Hide this project" },
    { kind: "action", label: "Back to Edit (their role)" },
  ]);
  const withAda = draftChoose([], [], MEMBERS, "cu-ada", "read");
  expect(menuOf(withAda, "cu-ada")).toEqual([
    { kind: "action", label: "Back to Full (their role)" },
  ]);

  const withSal = draftChoose([], [], MEMBERS, "cu-sal", "full");
  expect(menuOf(withSal, "cu-sal")).toContainEqual({ kind: "end", label: "Remove access" });
  const removed = draftView({
    ...DRAFT,
    list: draftChanged([], draftChoose(withSal, [], MEMBERS, "cu-sal", "remove")),
  });
  expect(
    removed.kind === "people" && removed.people.some((person) => person.key === "cu-sal"),
  ).toBe(false);
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | return shown.find((candidate) => ticked[candidate.clientUserId] === undefined)?.clientUserId; → return shown[0]?.clientUserId;
it("MN-SEARCH-ENTER: Enter in Add people's search gives Read to the first person found who is not given access yet, and to nobody when all found are; breaks: a second Enter takes back the level the first gave", () => {
  const found = [{ clientUserId: "cu-rex" }, { clientUserId: "cu-sal" }];
  expect(searchEnterPick(found, {})).toBe("cu-rex");
  expect(searchEnterPick(found, { "cu-rex": "full" })).toBe("cu-sal");
  expect(searchEnterPick(found, { "cu-rex": "read", "cu-sal": "read" })).toBeUndefined();
  expect(searchEnterPick([], {})).toBeUndefined();
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | const openers = view.people.filter((person) => person.level !== "hidden").length; → const openers = view.people.length;
it("MN-DRAFTREACH: New project's shut access line counts only the people who will open the project: its creator and the roles that reach every project, and whoever is added; breaks: the line counts people the project stays hidden from", () => {
  const reach = (list: ReadonlyArray<AccessChange>) =>
    draftReach(draftView({ ...DRAFT, list: draftChanged([], list) }), "Acme");
  expect(reach([])).toBe("3 people from the Acme organization can access it.");
  expect(reach(draftChoose([], [], MEMBERS, "cu-sal", "read"))).toBe(
    "4 people from the Acme organization can access it.",
  );
  expect(reach(draftChoose([], [], MEMBERS, "cu-rex", "none"))).toBe(
    "2 people from the Acme organization can access it.",
  );
  expect(draftReach({ kind: "reading" }, "Acme")).toBeNull();
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | const named = openers.slice(0, few).map((person) => (person.you ? "You" : person.short)); → const named = openers.map((person) => (person.you ? "You" : person.short));
it("MN-DRAFTNAMES: Who opens a Stage is said in one line, how many and the first few by name with the rest counted, only the people who will open it; breaks: eighteen people's chips fill a narrow dialog, or the line names someone it stays hidden from", () => {
  const names = (list: ReadonlyArray<AccessChange>, few?: number) =>
    draftNames(draftView({ ...DRAFT, list: draftChanged([], list) }), few);
  expect(names([])).toBe("3 people: You, ada and rex");
  expect(names([], 1)).toBe("3 people: You and 2 more");
  expect(names(draftChoose([], [], MEMBERS, "cu-rex", "none"), 1)).toBe("2 people: You and 1 more");
  expect(draftNames({ kind: "reading" })).toBeNull();
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | return roleCode === started ? others : [...others, { clientUserId, roleCode }]; → return [...others, { clientUserId, roleCode }];
it("MN-BYHAND: A creation is told only whose access was changed by hand: nobody it began with, null for someone given back their role alone, and nothing for a change taken back; breaks: HQ is sent a list read at another time, or a change put back still lowers someone", () => {
  const began = [{ clientUserId: "cu-sal", roleCode: "BASIC_USER" as const }];
  const hidden = draftChoose([], began, MEMBERS, "cu-ada", "none");
  expect(hidden).toEqual([{ clientUserId: "cu-ada", roleCode: "NO_ACCESS" }]);
  const both = draftChoose(hidden, began, MEMBERS, "cu-sal", "remove");
  expect(both).toContainEqual({ clientUserId: "cu-sal", roleCode: null });
  expect(draftChanged(began, both)).toEqual([{ clientUserId: "cu-ada", roleCode: "NO_ACCESS" }]);
  expect(draftChoose(hidden, began, MEMBERS, "cu-ada", "full")).toEqual([]);
});

// witness: apps/web/src/zerops/accessGiven.logic.ts | RANK[level] > RANK[shown.levels[clientUserId] ?? "hidden"] → RANK[level] > 3
it("MN-GIVENMORE: The maker is told by name whom HQ let into a new project beyond what the dialog drew, someone it gave a higher level included, and of nobody the dialog had right nor of themselves; breaks: a person who joined the app since the dialog read it reaches the new project and its maker never learns", () => {
  const drawn = draftView({ ...DRAFT, list: [{ clientUserId: "cu-sal", roleCode: "READ_ONLY" }] });
  const shown = { name: "Atlas", maker: "cu-me", levels: levelsShown(drawn) };
  const nameOf = (id: string) => MEMBERS.find((member) => member.id === id)?.user.fullName;
  const right = [
    { clientUserId: "cu-me", roleCode: "OWNER" },
    { clientUserId: "cu-ada", roleCode: "ADMIN" },
    { clientUserId: "cu-sal", roleCode: "READ_ONLY" },
  ];
  expect(givenBeyond(shown, right, nameOf)).toBeNull();
  const raised = [{ clientUserId: "cu-sal", roleCode: "ADMIN" }];
  expect(givenBeyond(shown, raised, nameOf)).toBe("sal (Full) also has access to Atlas");
  const unread = { ...shown, levels: levelsShown({ kind: "reading" }) };
  expect(givenBeyond(unread, right, nameOf)).toBe(
    "ada (Full) and sal (Read) also have access to Atlas",
  );
  const many = ["a", "b", "c", "d", "e"].map((id) => ({ clientUserId: id, roleCode: "ADMIN" }));
  expect(givenBeyond(unread, many, (id) => id)).toBe(
    "a (Full), b (Full), c (Full) and 2 more also have access to Atlas",
  );
  // Nobody's name is known: they are counted, never "Someone" three times over.
  expect(givenBeyond(unread, many, () => undefined)).toBe("5 people also have access to Atlas");
  expect(givenBeyond(unread, raised, () => undefined)).toBe(
    "Someone (Full) also has access to Atlas",
  );
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | const roleCode = level === null || roleGives(orgRole, level) ? null : level; → const roleCode = level;
it("MN-HIDDENSTAYS: Someone HQ hides from the app's new project is drawn hidden on it, and giving them their role back is a change that is sent; breaks: the dialog shows Edit for a person who then cannot open the project, and Back to Edit sends nothing", () => {
  const hidden = [{ clientUserId: "cu-rex", roleCode: "NO_ACCESS" }];
  const people = draftPeople(DRAFT, { kind: "ready", access: hidden });
  if (people.kind !== "ready") throw new Error(people.kind);
  const view = draftView({ ...DRAFT, list: people.userRoles });
  expect(levelsShown(view)["cu-rex"]).toBe("hidden");
  expect(draftChoose([], people.userRoles, MEMBERS, "cu-rex", "remove")).toEqual([
    { clientUserId: "cu-rex", roleCode: null },
  ]);
  // Full is an admin's own role already: choosing it for one sends their role back, not a grant.
  const lowered = [{ clientUserId: "cu-ada", roleCode: "READ_ONLY" }];
  expect(draftChoose([], lowered, MEMBERS, "cu-ada", "full")).toEqual([
    { clientUserId: "cu-ada", roleCode: null },
  ]);
});
