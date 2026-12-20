import { personMenu } from "@t3tools/client-runtime/zerops/projectPeople";
import { expect, it } from "vite-plus/test";

import {
  draftChoose,
  draftNames,
  draftReach,
  draftView,
  searchEnterPick,
  type DraftInput,
} from "./projects/accessDraft.logic.ts";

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
  app: { projects: [], grants: {}, owners: {} },
  pictures: {},
  creator: { membershipId: "cu-me", userId: "u-me" },
};

/** One person's menu on the draft, as labels and what each does. */
const menuOf = (list: DraftInput["list"], key: string) => {
  const view = draftView({ ...DRAFT, list });
  if (view.kind !== "people") throw new Error(view.kind);
  const change = view.people.find((person) => person.key === key)?.change;
  return change == null ? null : personMenu(change).map(({ kind, label }) => ({ kind, label }));
};

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | person.change === null || person.change.end !== "withdraw" → person.change === null
it("MN-DRAFTEND: A new project's access offers Remove access only for someone added who reaches no project otherwise, and removing them takes them off it; anyone whose role reaches every project is only given back their role's level", () => {
  const withRex = draftChoose([], MEMBERS, "cu-rex", "full");
  expect(menuOf(withRex, "cu-rex")).toEqual([
    { kind: "action", label: "Make read only" },
    { kind: "action", label: "Hide this project" },
    { kind: "action", label: "Back to Edit (their role)" },
  ]);
  const withAda = draftChoose([], MEMBERS, "cu-ada", "read");
  expect(menuOf(withAda, "cu-ada")).toEqual([
    { kind: "action", label: "Back to Full (their role)" },
  ]);

  const withSal = draftChoose([], MEMBERS, "cu-sal", "full");
  expect(menuOf(withSal, "cu-sal")).toContainEqual({ kind: "end", label: "Remove access" });
  const removed = draftView({ ...DRAFT, list: draftChoose(withSal, MEMBERS, "cu-sal", "remove") });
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
  const reach = (list: DraftInput["list"]) => draftReach(draftView({ ...DRAFT, list }), "Acme");
  expect(reach([])).toEqual({
    who: "3 people from the Acme",
    rest: " organization can access it.",
  });
  expect(reach(draftChoose([], MEMBERS, "cu-sal", "read"))).toEqual({
    who: "4 people from the Acme",
    rest: " organization can access it.",
  });
  expect(reach(draftChoose([], MEMBERS, "cu-rex", "none"))).toEqual({
    who: "2 people from the Acme",
    rest: " organization can access it.",
  });
  expect(draftReach({ kind: "reading" }, "Acme")).toBeNull();
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | const named = openers.slice(0, few).map((person) => (person.you ? "You" : person.short)); → const named = openers.map((person) => (person.you ? "You" : person.short));
it("MN-DRAFTNAMES: Who opens a Stage is said in one line, how many and the first few by name with the rest counted, only the people who will open it; breaks: eighteen people's chips fill a narrow dialog, or the line names someone it stays hidden from", () => {
  const names = (list: DraftInput["list"], few?: number) =>
    draftNames(draftView({ ...DRAFT, list }), few);
  expect(names([])).toBe("3 people: You, ada and rex");
  expect(names([], 1)).toBe("3 people: You and 2 more");
  expect(names(draftChoose([], MEMBERS, "cu-rex", "none"), 1)).toBe("2 people: You and 1 more");
  expect(draftNames({ kind: "reading" })).toBeNull();
});
