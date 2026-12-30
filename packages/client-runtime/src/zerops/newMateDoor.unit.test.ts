import { expect, it } from "vite-plus/test";
import type { ZeropsCandidate } from "./candidates.ts";
import type { ZeropsGroupPendingMember } from "./groups.ts";
import type { HqPlacement } from "./hq/placement.ts";
import { newMateDoor, newMateDoorMates, newMateGate, newMateRecipeChange } from "./newMateDoor.ts";
import type { FlowPullRequest } from "./projectFlow.ts";

const CLEO = { projectId: "cleo-project", name: "Cleo" };
const JUNO = { projectId: "juno-project", name: "Juno" };
const doorInput = {
  groupName: "Fernwood",
  recipe: "absent",
  mates: [CLEO],
  change: undefined,
  rereading: false,
} as const;

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | if (mates.length === 0) return { kind: "open", recipe: "none" }; → if (mates.length === 1) return { kind: "open", recipe: "none" };
it("ZV22: A project takes another Mate while its recipe is being read or stands on main, an open change to it or not, and a project with no Mate yet takes its first without a recipe", () => {
  const present = { ...doorInput, recipe: "present" } as const;
  expect(newMateDoor(present)).toMatchObject({ kind: "open", recipe: "recipe" });
  expect(newMateDoor({ ...present, change: { number: 11, mate: "Cleo" } })).toMatchObject({
    kind: "open",
    recipe: "recipe",
  });
  expect(newMateDoor({ ...doorInput, recipe: "loading" })).toMatchObject({
    kind: "open",
    recipe: "reading",
  });
  const first = { ...doorInput, mates: [] };
  expect(newMateDoor(first)).toMatchObject({ kind: "open", recipe: "none" });
  expect(newMateDoor({ ...first, change: { number: 11, mate: undefined } })).toMatchObject({
    kind: "open",
    recipe: "none",
  });
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | action: { kind: "retry", label: "Try again", busy: input.rereading }, → action: { kind: "retry", label: "Try again", busy: false },
it("ZV23: A project whose recipe cannot be read takes no Mate, not even its first, and offers only to read it again, shown busy while that read runs", () => {
  const unreadable = { ...doorInput, recipe: "unreadable" } as const;
  expect(newMateDoor(unreadable)).toMatchObject({
    kind: "closed",
    action: { kind: "retry", busy: false },
  });
  expect(newMateDoor({ ...unreadable, rereading: true })).toMatchObject({
    kind: "closed",
    action: { kind: "retry", busy: true },
  });
  expect(newMateDoor({ ...unreadable, mates: [] })).toMatchObject({
    kind: "closed",
    action: { kind: "retry", busy: false },
  });
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | setup files can't be read right now. → setup files can't be read right now. Mate tries again by itself.
it("ZV-RECIPE-UNREADABLE: When setup files cannot be read, New Mate offers Try again without promising an automatic retry; breaks: a person waits for a retry that may never happen", () => {
  for (const mates of [[CLEO], []])
    expect(newMateDoor({ ...doorInput, recipe: "unreadable", mates })).toMatchObject({
      reason: expect.not.stringMatching(/by itself|automatically/i),
      action: { kind: "retry", label: "Try again" },
    });
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | too large for Mate to read. → out of reach.
it("ZV-RECIPE-TOO-LARGE: A project whose setup files are too large to read says so and offers no second try, even for its first Mate; breaks: Try again is offered for a read that ends the same way every time", () => {
  for (const mates of [[CLEO], []])
    expect(newMateDoor({ ...doorInput, recipe: "too_large", mates })).toEqual({
      kind: "closed",
      reason:
        "Fernwood's setup files are too large for Mate to read. Its Mate can make them smaller.",
      action: undefined,
    });
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | if (change !== undefined) { → if (change !== undefined && change.number < 0) {
it("ZV24: Without a recipe on main, a project whose Mates have one waiting in an open change takes no Mate and offers that change", () => {
  expect(newMateDoor({ ...doorInput, change: { number: 11, mate: "Cleo" } })).toMatchObject({
    kind: "closed",
    action: { kind: "change", number: 11 },
  });
  expect(
    newMateDoor({ ...doorInput, mates: [CLEO, JUNO], change: { number: 12, mate: undefined } }),
  ).toMatchObject({
    kind: "closed",
    action: { kind: "change", number: 12 },
  });
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | if (writer !== undefined && others.length === 0) { → if (writer !== undefined) {
it("ZV25: Without a recipe on main or a change holding it, the one Mate setting the project up is offered to open; while several are, nothing is offered", () => {
  expect(newMateDoor(doorInput)).toMatchObject({
    kind: "closed",
    action: { kind: "mate", projectId: "cleo-project" },
  });
  expect(newMateDoor({ ...doorInput, mates: [CLEO, JUNO] })).toMatchObject({
    kind: "closed",
    action: undefined,
  });
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | if (input.recipe !== "absent" || changes === undefined) return null; → if (changes === undefined) return null;
it("ZV26: Add a Mate stands off before it is pressed only where the recipe is read as absent, the project's changes are read and the door is closed; while either is unread, or the recipe cannot be read, Add stays on", () => {
  const NOVA = { projectId: "nova-project", name: "Nova" };
  const TEA = { projectId: "tea-project", name: "Tea" };
  const gate = {
    groupName: "Shop Front",
    recipe: "absent",
    mates: [NOVA],
    changes: [],
    mateName: () => undefined,
  } as const;
  expect(newMateGate(gate)).toBeTypeOf("string");
  expect(newMateGate({ ...gate, mates: [NOVA, TEA] })).toContain("setup files are merged");
  expect(newMateGate({ ...gate, mates: [{ ...NOVA, stopped: true }] })).toContain("Start Nova");
  expect(
    newMateGate({
      ...gate,
      mates: [
        { ...NOVA, stopped: true },
        { ...TEA, awaitsYourSignIn: true },
      ],
    }),
  ).toMatch(/start a stopped mate or sign in.*setup files are merged/i);
  expect(newMateGate({ ...gate, recipe: "present" })).toBeNull();
  expect(newMateGate({ ...gate, recipe: "loading" })).toBeNull();
  expect(newMateGate({ ...gate, recipe: "unreadable" })).toBeNull();
  expect(newMateGate({ ...gate, changes: undefined })).toBeNull();
  expect(newMateGate({ ...gate, mates: [] })).toBeNull();
});

/** An open change on the project's repositories, as HQ streams it. */
function change(overrides: Partial<FlowPullRequest> = {}): FlowPullRequest {
  return {
    repos: [{ repo: "group", headSha: "abc1234" }],
    number: 11,
    title: "Set up the app's environments",
    kind: "recipe",
    mateProjectId: "cleo-project",
    url: "https://hq.example.test/changes/fernwood/group/11",
    merged: false,
    mergedAt: undefined,
    baseBranch: "main",
    line: "#11",
    updatedAt: "2026-09-30T10:00:00Z",
    ...overrides,
  };
}

const names: Readonly<Record<string, string>> = { "cleo-project": "Cleo" };
const mateName = (id: string) => names[id];

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | if (first === undefined || pull.number < first.number) first = pull; → if (first === undefined || pull.number > first.number) first = pull;
it("ZV27: The change the recipe waits in is the open recipe proposal opened first; a code change or another change to the recipe is never it", () => {
  const proposal = (pullRequests: ReadonlyArray<FlowPullRequest>) =>
    newMateRecipeChange({ flow: { changesKnown: true, pullRequests }, mateName });
  expect(
    proposal([
      change({ repos: [{ repo: "appdev" }], kind: "code", number: 4, title: "Add a due date" }),
      change(),
    ]),
  ).toEqual({ number: 11, mate: "Cleo" });
  expect(proposal([change({ number: 14 }), change({ number: 12 })])).toEqual({
    number: 12,
    mate: "Cleo",
  });
  expect(proposal([change({ title: "Add a stage tier" })])).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | if (flow === undefined || !flow.changesKnown) return undefined; → if (flow === undefined) return undefined;
it("ZV28: No change is known to hold the recipe before the forge has answered for the project", () => {
  expect(
    newMateRecipeChange({ flow: { changesKnown: false, pullRequests: [change()] }, mateName }),
  ).toBeUndefined();
  expect(newMateRecipeChange({ flow: undefined, mateName })).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | .filter((member) => member.kind === "mate" && !held.has(member.projectId)) → .filter((member) => member.kind === "mate")
it("ZV29: A project's Mates are its listed Mates in the listing's order, then those still coming up that the listing does not hold yet, each once; its stage and production are not Mates", () => {
  /** A project of Fernwood, placed by HQ as `kind`; a Mate under the name HQ records, if any. */
  function listed(
    id: string,
    kind: HqPlacement["kind"],
    name = `Fernwood - ${id}`,
  ): { readonly item: ZeropsCandidate } {
    const hq: HqPlacement = {
      appId: "fernwood",
      appName: "Fernwood",
      kind,
      mate: kind === "mate" ? { face: "" } : null,
    };
    return {
      item: {
        key: `${id}:zcp`,
        project: {
          id,
          name,
          status: "ACTIVE",
          tagList: kind === "mate" ? ["mate"] : [],
          hq,
        },
        group: "ready",
        service: { id: "zcp", name: "zcp", status: "ACTIVE" },
      },
    };
  }
  function coming(
    projectId: string,
    kind: ZeropsGroupPendingMember["kind"],
    name: string,
  ): ZeropsGroupPendingMember {
    return { projectId, kind, name, startedAt: 0 };
  }

  const mates = newMateDoorMates({
    birthOn: () => false,
    stopped: () => false,
    environments: [
      listed("cleo-project", "mate", "Cleo"),
      listed("stage-project", "stage"),
      listed("fernwood-project", "mate"),
    ],
    pending: [
      coming("wren-project", "mate", "Wren"),
      coming("cleo-project", "mate", "Cleo"),
      coming("prod-project", "production", "Fernwood - production"),
    ],
  });
  expect(mates).toEqual([
    { projectId: "cleo-project", name: "Cleo" },
    { projectId: "fernwood-project", name: "fernwood-project" },
    { projectId: "wren-project", name: "Wren" },
  ]);
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | mateMovedAwaySince(item) === undefined → item !== undefined
it("ZV-MOVEDDOOR: A Mate another organization has does not hold Add a Mate back, though a list this tab kept still names it as coming up; breaks: the person waits for a Mate that never sets the project up here", () => {
  const item = {
    key: "p",
    group: "ready",
    project: {
      id: "p",
      name: "Quinn",
      hq: {
        appId: "a",
        appName: "Shop",
        kind: "mate",
        mate: { face: "", elsewhereSince: "2026-12-30T10:00:00.000Z" },
      },
      tagList: ["mate"],
    },
    service: { id: "zcp", name: "zcp", status: "ACTIVE" },
  } as unknown as ZeropsCandidate;
  expect(
    newMateDoorMates({
      environments: [{ item }],
      pending: [{ projectId: "p", kind: "mate", name: "Quinn", startedAt: 0 }],
      birthOn: () => false,
      stopped: () => false,
    }),
  ).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/newMateDoor.ts | const working = mates.filter((mate) => mate.noContainer !== true); → const working = mates;
it("ZV166: The Add a Mate door names no Mate with no container as setting its project up: while no birth brings one it stands off asking for that Mate's Set up, and one a birth brings counts as at work; breaks: Add tells the person to wait for a setup nobody is running", () => {
  const item = {
    key: "p",
    group: "unavailable",
    missingContainer: true,
    project: {
      id: "p",
      name: "Quinn",
      hq: { appId: "a", appName: "Shop", kind: "mate", mate: { face: "" } },
    },
  } as unknown as ZeropsCandidate;
  const door = (birthOn: (projectId: string) => boolean) =>
    newMateDoor({
      ...doorInput,
      mates: newMateDoorMates({
        environments: [{ item }],
        pending: [],
        birthOn,
        stopped: () => false,
      }),
    });
  expect(door(() => false)).toMatchObject({ kind: "closed", action: undefined });
  expect(door(() => true)).toMatchObject({
    kind: "closed",
    action: { kind: "mate", projectId: "p" },
  });
});
