import { expect, it } from "vite-plus/test";
import {
  environmentSheetSubmit,
  newProjectMateName,
  offeredBotName,
  type RecipeOption,
} from "./ZeropsEnvironmentCreationDialog.logic.ts";

const empty: RecipeOption = {
  id: "none",
  label: "Empty",
  detail: "Nothing yet",
  choice: { kind: "none" },
};
const seeing = [
  { clientUserId: "member-ada", roleCode: "DEVELOPER" },
  { clientUserId: "member-bo", roleCode: "GUEST" },
];

// witness: apps/web/src/components/zerops/ZeropsEnvironmentCreationDialog.logic.ts | ...(userRoles.length === 0 ? {} : { userRoles }), → ...(userRoles.length === 0 ? { userRoles } : {}),
it("MN9: A new stage keeps the people who could see its project", () => {
  const sent = environmentSheetSubmit({
    name: "bakery-stage",
    withAgent: true,
    options: [empty],
    recipe: "present",
    people: { kind: "ready", userRoles: seeing },
  });
  expect(sent.kind).toBe("create");
  expect(sent.kind === "create" ? sent.choice.userRoles : undefined).toEqual(seeing);

  expect(
    environmentSheetSubmit({
      name: "bakery-stage",
      withAgent: true,
      options: [empty],
      recipe: "present",
      people: { kind: "reading" },
    }).kind,
  ).toBe("held");
});

// witness: apps/web/src/components/zerops/ZeropsEnvironmentCreationDialog.logic.ts | judge(proposal).kind === "refuse" ? another?.(proposal) : proposal → proposal
it("MN69: New project offers a Mate name only once every name is read and the refusal would take it; breaks: the form proposes a taken name, refuses it, and Create sends nothing", () => {
  const ask = { tier: undefined, tierLoading: false, another: () => "Ada" };

  const unread = offeredBotName({
    ...ask,
    typed: null,
    proposal: "Heidi",
    takenBotNames: { names: [], complete: false },
  });
  expect(unread.botName).toBe("");
  expect(unread.submit).toEqual({ kind: "wait", on: "names" });

  const typedMeanwhile = offeredBotName({
    ...ask,
    typed: "Vera",
    proposal: "Heidi",
    takenBotNames: { names: [], complete: false },
  });
  expect(typedMeanwhile.botName).toBe("Vera");

  const read = offeredBotName({
    ...ask,
    typed: null,
    proposal: "Heidi",
    takenBotNames: { names: ["heidi"], complete: true },
  });
  expect(read.botName).toBe("Ada");
  expect(read.submit.kind).toBe("create");
});

// witness: apps/web/src/components/zerops/ZeropsEnvironmentCreationDialog.logic.ts | checking: waiting && submit.kind === "wait", → checking: submit.kind === "wait",
it("MN-QUIETNAMES: New project says nothing of the Mates' names until a press waits on them or a typed name is taken; breaks: Checking which names are taken shows under an empty form before anything is typed", () => {
  const ask = { tier: undefined, tierLoading: false, another: () => "Ada" };
  const say = (
    named: ReturnType<typeof offeredBotName>,
    typed: boolean,
    press: { readonly pressed: boolean; readonly waiting: boolean },
  ) => newProjectMateName({ submit: named.submit, typed, ...press });
  const unpressed = { pressed: false, waiting: false };
  const unread = { names: ["Heidi"], complete: false };

  const empty = offeredBotName({ ...ask, typed: null, proposal: "Wren", takenBotNames: unread });
  expect(say(empty, false, unpressed)).toEqual({ refusal: undefined, checking: false, go: false });

  const typing = offeredBotName({ ...ask, typed: "Vera", proposal: "Wren", takenBotNames: unread });
  expect(say(typing, true, unpressed)).toEqual({ refusal: undefined, checking: false, go: false });
  expect(say(typing, true, { pressed: true, waiting: true })).toEqual({
    refusal: undefined,
    checking: true,
    go: false,
  });

  const taken = offeredBotName({ ...ask, typed: "heidi", proposal: "Wren", takenBotNames: unread });
  expect(say(taken, true, unpressed).refusal).toBe("Another Mate already has that name.");

  const read = { names: ["Heidi"], complete: true };
  const free = offeredBotName({ ...ask, typed: "Vera", proposal: "Wren", takenBotNames: read });
  expect(say(free, true, unpressed)).toEqual({ refusal: undefined, checking: false, go: false });
  expect(say(free, true, { pressed: true, waiting: true })).toEqual({
    refusal: undefined,
    checking: false,
    go: true,
  });

  const blank = offeredBotName({ ...ask, typed: "", proposal: "Wren", takenBotNames: read });
  expect(say(blank, true, unpressed).refusal).toBeUndefined();
  expect(say(blank, true, { pressed: true, waiting: false }).refusal).toBe("Give the Mate a name.");
});

// witness: apps/web/src/components/zerops/ZeropsEnvironmentCreationDialog.logic.ts | judge(proposal).kind === "refuse" ? another?.(proposal) : proposal → judge(proposal).kind !== "create" ? another?.(proposal) : proposal
it("MN70: New Mate keeps a free proposal while its recipe is read and replaces one read as taken; breaks: the name changes under the person, or Add waits on a name it will refuse", () => {
  const ask = {
    typed: null,
    appName: "Acme",
    tier: undefined,
    tierLoading: true,
    another: () => "Ada",
  };

  const free = offeredBotName({
    ...ask,
    proposal: "Wren",
    takenBotNames: { names: ["Heidi"], complete: true },
  });
  expect(free.botName).toBe("Wren");
  expect(free.submit).toEqual({ kind: "wait", on: "recipe" });

  const taken = offeredBotName({
    ...ask,
    proposal: "Heidi",
    takenBotNames: { names: ["Heidi"], complete: true },
  });
  expect(taken.botName).toBe("Ada");
  expect(taken.submit).toEqual({ kind: "wait", on: "recipe" });
});
