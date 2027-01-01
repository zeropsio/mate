import { ThreadId } from "@t3tools/contracts";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import { expect, it } from "vite-plus/test";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import {
  EMPTY_JUMP_INDEX,
  JUMP_FROM_NOWHERE,
  jumpActions,
  jumpChangesOf,
  jumpFirstMates,
  jumpEnterWaits,
  jumpGroups,
  jumpReads,
  jumpSharingGroups,
  jumpKey,
  jumpWritePlan,
  changeFoundLine,
  highlightParts,
  mateFoundLine,
  type JumpFrom,
  type JumpMate,
  type SidebarJumpIndex,
} from "./JumpBox.logic.ts";
import { mateFaceView, type MateFaceCandidate } from "./mateFaceLine.logic.ts";

function mate(projectId: string, name: string, owner: JumpMate["owner"]): JumpMate {
  return {
    projectId,
    name,
    tint: "sky",
    shape: MATE_SHAPE_OF_TINT.sky,
    face: "idle",
    free: true,
    projectName: "Shop",
    subject: undefined,
    snippet: undefined,
    environmentId: `env-${projectId}`,
    connected: true,
    conversation: { threadId: `thread-${projectId}`, kind: "idle" },
    owner,
    pausedUntil: undefined,
  };
}

const nova = mate("p-nova", "Nova", { called: "you", isViewer: true });
const noel = mate("p-noel", "Noel", { called: "Ada", isViewer: false });
const index: SidebarJumpIndex = {
  ...EMPTY_JUMP_INDEX,
  mates: [nova, noel],
  projects: [{ groupId: "g-shop", name: "Shop", mates: 2 }],
};
const othersSignedIn = new Set([noel.projectId]);

const list = (value: string, from: Partial<JumpFrom> = {}, of = index) =>
  jumpGroups(of, value, { ...JUMP_FROM_NOWHERE, readOnly: othersSignedIn, ...from });
const itemsOf = (groups: ReturnType<typeof jumpGroups>) =>
  groups.flatMap((group) => group.items.map((item) => item.value));

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | !from.readOnly.has(mate.projectId) && mate.conversation → mate.conversation
it("MN5: The jump box finds but never offers writing to a Mate somebody else signed in, and offers a new project only where the viewer's role offers one", () => {
  expect(itemsOf(list("No"))).toContain("mate:p-noel");
  const writable = itemsOf(list("@No"));
  expect(writable).toContain("write:p-nova");
  expect(writable).not.toContain("write:p-noel");
  expect(
    jumpWritePlan({
      name: noel.name,
      owner: noel.owner,
      conversation: { threadId: "thread-p-noel", kind: "idle" },
      pausedUntilLabel: undefined,
      started: true,
      readOnly: true,
      decision: undefined,
    }).action,
  ).toBe("none");

  expect(list("").flatMap((group) => group.items)).toContainEqual(
    expect.objectContaining({ kind: "write-to", title: "Write to Nova" }),
  );

  expect(itemsOf(list("new", { newProject: true }))).toContain("new-project");
  expect(itemsOf(list("new"))).not.toContain("new-project");
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | const base = mateLifeRowView(own(), life, coming); → const base = own();
it("MN62: A Mate's find in the jump box wears the face its menu row wears for its life: one coming up, stopped or on its way off Zerops wears that life's pose over its conversation and a change waiting on its review; breaks: the viewer's Mate being deleted, with its change waiting for review, reads needs-you in the jump box while its menu row sleeps", () => {
  const activity = (kind: "idle" | "working"): ZeropsAgentActivity => ({
    threadId: ThreadId.make("thread-nova"),
    threadKey: "env-p-nova:thread-nova",
    kind,
    status: null,
    face: kind,
    subject: undefined,
    task: undefined,
    at: "2026-11-21T15:24:00.000Z",
    unread: false,
    snippet: undefined,
    pausedUntil: undefined,
  });
  const coming = { kind: "coming", line: "Setting up…" } as const;
  const failed = { kind: "failed", line: "It did not come.", verb: "try-again" } as const;
  const rows = [
    { life: "up", status: "ACTIVE", coming: undefined, kind: "idle", face: "needs" },
    { life: "deleting", status: "DELETING", coming: undefined, kind: "idle", face: "sleep" },
    { life: "deleting", status: "DELETING", coming: undefined, kind: "working", face: "sleep" },
    { life: "coming", status: "ACTIVE", coming, kind: "idle", face: "waking" },
    { life: "failed", status: "ACTIVE", coming: failed, kind: "idle", face: "sleep" },
  ] as const;
  for (const row of rows) {
    const candidate = {
      group: "connected",
      project: { id: "p-nova", name: "Nova", status: row.status, hq: undefined },
    } as unknown as MateFaceCandidate;
    const { view } = mateFaceView({
      standing: undefined,
      row: { up: true, deleting: row.status === "DELETING", actsForViewer: true },
      activity: activity(row.kind),
      stopPress: null,
      candidate,
      nowMs: 0,
      coming: row.coming,
      reviewWaits: true,
    });
    expect({ life: row.life, face: view.face }).toEqual({ life: row.life, face: row.face });
  }
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | ...(mate.persona → ...(true
it("MN-JUMPACTIONS: The jump box's actions are only what works where the person is: the code's finders and a Mate's tools and persona only in that Mate's conversation where its panel draws; the tools and the persona, which have their own buttons, only when typed; breaks: a find offers a file search or a persona with no Mate's code or panel to open", () => {
  const titles = (input: Parameters<typeof jumpActions>[0]) =>
    jumpActions(input).map((action) => action.title);
  expect(titles(undefined)).toEqual([]);
  expect(
    titles({ name: "Nova", files: false, tools: true, persona: false, design: false }),
  ).toEqual(["Nova's tools"]);
  const actions = jumpActions({
    name: "Nova",
    files: true,
    tools: true,
    persona: true,
    design: false,
  });
  const inNova = { actions, here: "p-nova" };
  const listed = ["action:find-file", "action:search-code"];
  expect(itemsOf(list("", inNova))).toEqual(["mate:p-noel", ...listed]);
  const alone = { ...index, mates: [nova] };
  expect(itemsOf(list("", inNova, alone))).toEqual(listed);
  expect(itemsOf(list("tools", inNova))).toEqual(["action:tools"]);
  expect(itemsOf(list("persona", inNova))).toEqual(["action:persona"]);
  expect(itemsOf(list("code", inNova))).toEqual(["action:find-file", "action:search-code"]);
  expect(itemsOf(list("@No", inNova))).toEqual(["write:p-nova"]);
});

const team = ["Ada", "Bea", "Cyd", "Dan", "Eve", "Fay", "Gus"].map((name) =>
  mate(name, name, undefined),
);
const facing = (faces: Readonly<Record<string, JumpMate["face"]>>): SidebarJumpIndex => ({
  ...EMPTY_JUMP_INDEX,
  mates: team.map((one) => ({ ...one, face: faces[one.name] ?? "idle" })),
  projects: [{ groupId: "g-shop", name: "Shop", mates: 7 }],
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | return place === -1 ? opened.length : place; → return place;
it("MN-JUMPFIRST: Before anything is typed the box lists five Mates, the last opened first whoever asks, never the one the person is with, and nothing that arrives while it is open moves a row; no New project before it is typed; breaks: the first row is the conversation already open, or the row under the finger becomes another Mate", () => {
  const opened = ["Fay", "Ada"];
  const asOpened = facing({ Eve: "needs", Dan: "done" });
  const first = jumpFirstMates(asOpened.mates, opened);
  const from = { here: "Ada", first };
  const rows = ["mate:Fay", "mate:Bea", "mate:Cyd", "mate:Dan", "mate:Eve", "write-to"];
  expect(itemsOf(list("", from, asOpened))).toEqual(rows);
  expect(itemsOf(list("", from, facing({ Gus: "needs", Cyd: "needs" })))).toEqual(rows);
  expect(itemsOf(list("", { newProject: true }, EMPTY_JUMP_INDEX))).toEqual([]);
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | input.repeat ? "hold" : "send" → "send"
it("MN-JUMPWRITE: Writing to a Mate has one way in, never a row under the one found or a sentence that finds nothing; no first Enter sends, held down or not; breaks: a name found offers two rows to choose from, or the Enter that picked a Mate sends its words too", () => {
  const from = { here: "Ada" };
  const menu = facing({});
  expect(itemsOf(list("bea", from, menu))).toEqual(["mate:Bea"]);
  expect(itemsOf(list("write", from, menu))).toEqual(["write-to"]);
  expect(itemsOf(list("make the logo bigger", from, menu))).toEqual([]);
  const enter = { key: "Enter", shift: false, composing: false, value: "make the logo bigger" };
  expect(jumpKey({ ...enter, targeted: false, repeat: false })).toBeUndefined();
  expect(jumpKey({ ...enter, targeted: true, repeat: true })).toBe("hold");
  expect(jumpKey({ ...enter, targeted: true, repeat: false })).toBe("send");
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | mates.filter((mate) => mateNamed(mate, name)), → mates.filter((mate) => wordStarts(mate.name, name)),
it("MN-JUMPSHARING: The Mate that files shared to the app go to, and one @ writes to, is found by its project's name as by its own, one whose own name fits first; breaks: a person types the project their row shows and reads that no Mate is called so", () => {
  const shopper = { ...mate("p-shopper", "Shopper", nova.owner), projectName: "Blog" };
  const menu = { ...index, mates: [nova, noel, shopper] };
  const sharing = (typed: string) => itemsOf(jumpSharingGroups(menu, typed, othersSignedIn));
  expect(sharing("sho")).toEqual(["write:p-shopper", "write:p-nova"]);
  expect(sharing("nov")).toEqual(["write:p-nova"]);
  expect(sharing("log")).toEqual([]);
  expect(itemsOf(list("@blo", {}, menu))).toEqual(["write:p-shopper"]);
});

// witness: apps/web/src/lib/wordStart.ts | .normalize("NFKD") → .normalize("NFC")
it("MN-JUMPACCENT: A Mate is found by its name typed without its accents, and its row marks exactly the letters found, whether the name is written composed or decomposed; breaks: a person types uvod and reads that no Mate is called so, or the mark lands a letter off", () => {
  const composed = mate("p-composed", "Úvod", undefined);
  const decomposed = mate("p-decomposed", "U\u0301vod", undefined);
  const greek = mate("p-greek", "ΟΔΟΣ", undefined);
  const menu = { ...EMPTY_JUMP_INDEX, mates: [composed, decomposed, greek] };
  expect({
    uvod: itemsOf(list("uvod", {}, menu)),
    // A final sigma typed finds the capital one, and the reverse.
    odos: itemsOf(list("οδος", {}, menu)),
    reverse: itemsOf(list("ΟΔΟΣ", {}, { ...menu, mates: [mate("p-odos", "οδος", undefined)] })),
  }).toEqual({
    uvod: ["mate:p-composed", "mate:p-decomposed"],
    odos: ["mate:p-greek"],
    reverse: ["mate:p-odos"],
  });
  const marked = (text: string, typed: string) =>
    highlightParts(text, typed).flatMap((part) => (part.match ? [part.text] : []));
  expect([
    marked("Plan Úvod", "uvod"),
    marked("Plan U\u0301vod", "uvod"),
    // The accent after the last letter found is marked with it.
    marked("Plan U\u0301vod", "u"),
    // A character that folds to three is marked once.
    marked("Wait… now", "."),
    // The voicing left of が is part of its word: く starts none here.
    marked("がく", "く"),
  ]).toEqual([["Úvod"], ["U\u0301vod"], ["U\u0301"], ["…"], []]);
});

// witness: apps/web/src/lib/wordStart.ts | !WORD_PART.test(before) → true
it("MN-JUMPFOUND: A thing is found from the start of a word, and a Mate that only mentions it stands last, under everything found by name, its row quoting the words that say why; breaks: a few letters of Viola's name find every setting that has them inside a word, or persona typed in a conversation lists Mates whose rows never show it over the Mate's persona", () => {
  const viola = mate("p-viola", "Viola", undefined);
  const yves = { ...mate("p-yves", "Yves", undefined), subject: "Move the footer up" };
  const page = { ...mate("p-page", "Footer", undefined) };
  const menu = { ...EMPTY_JUMP_INDEX, mates: [yves, viola, page] };
  expect(itemsOf(list("vio", {}, menu))).toEqual(["mate:p-viola"]);
  expect(itemsOf(list("iol", {}, menu))).toEqual([]);
  expect(itemsOf(list("footer", {}, menu))).toEqual(["mate:p-page", "mate:p-yves"]);
  const said = "I moved the links, the opening hours and the map into the new footer.";
  const wren = { ...mate("p-wren", "Wren", undefined), subject: "Contact page", snippet: said };
  const mentioned = {
    ...EMPTY_JUMP_INDEX,
    mates: [{ ...wren, snippet: "The shop is in." }],
    projects: [{ groupId: "g-deli", name: "Shop two", mates: 0 }],
  };
  const groups = list(
    "sho",
    {},
    { ...mentioned, mates: [{ ...mentioned.mates[0]!, projectName: "Deli" }] },
  );
  expect(groups.at(-1)?.items.map(({ value }) => value)).toEqual(["mate:p-wren"]);
  expect(itemsOf(groups)[0]).toBe("project:g-deli");
  expect(mateFoundLine(wren, "")).toBe("Shop · Contact page");
  expect(mateFoundLine(wren, "wren")).toBe("Shop · Contact page");
  expect(mateFoundLine(wren, "footer")).toMatch(/^….{0,30}footer\.$/u);
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | mateProjectId == null || mateGone === true || mates.has(mateProjectId), → mates.has(mateProjectId ?? ""),
it("MN-JUMPCHANGES: The box finds every open change and Draft of the menu's projects by its title, whoever it waits on, and leaves out those of a Mate the menu's scope hides; breaks: a person's own Draft is not found by its title until it waits on them", () => {
  const change = (number: number, title: string, mateProjectId: string | null, gone = false) => ({
    number,
    title,
    mateProjectId,
    ...(gone ? { mateGone: true } : {}),
  });
  const found = jumpChangesOf(index, {
    "g-shop": [
      change(3, "Footer links", nova.projectId),
      change(9, "", null),
      change(4, "Old banner", "p-deleted", true),
      change(5, "Somebody's", "p-hidden"),
    ],
    "g-other": [change(1, "Elsewhere", null)],
  });
  expect(found.map(({ label, whose }) => [label, whose])).toEqual([
    ["#9", undefined],
    ["Old banner #4", undefined],
    ["Footer links #3", "Nova"],
  ]);
  expect(itemsOf(list("foot", {}, { ...index, changes: found }))).toContain("change:g-shop:#3");
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | ...foundChanges.filter(numbered), → ...[],
it("MN-JUMPCHANGENUMBER: A change's number typed whole finds that change first, however many newer ones start with it; breaks: #1 is missing from the list while #10 to #13 are open", () => {
  const changes = jumpChangesOf(index, {
    "g-shop": [1, 10, 11, 12, 13].map((number) => ({ number, title: `Page ${number}` })),
  });
  for (const typed of ["#1", "1"])
    expect(
      itemsOf(list(typed, {}, { ...index, changes })).find((item) => item.startsWith("change:")),
    ).toBe("change:g-shop:#1");
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | (change.ownTitle !== undefined && wordStarts(change.ownTitle, text)), → false,
it("MN-JUMPCHANGETITLES: A change whose work goes by its Board task's title is found by that title and by its own, which its row then quotes; breaks: the title Needs you shows finds nothing, or a row does not say why it was found", () => {
  const changes = jumpChangesOf(index, {
    "g-shop": [{ number: 14, title: "Weather dashboard", ownTitle: "Add forecast widget" }],
  });
  const [change] = changes;
  const found = (text: string) => [
    itemsOf(list(text, {}, { ...index, changes })).includes("change:g-shop:#14"),
    changeFoundLine(change!, text),
  ];
  expect(found("weather")).toEqual([true, "Shop"]);
  expect(found("forecast")).toEqual([true, "Add forecast widget"]);
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | at.reading && !at.moved → !at.moved
it("MN-JUMPENTERWAITS: Enter waits for Mates not read yet, once; breaks: a Mate's name typed at load opens a Settings page", () => {
  const at = { reading: true, value: "eve", moved: false, held: null };
  expect(jumpEnterWaits(at)).toBe(true);
  expect(jumpEnterWaits({ ...at, held: "eve" })).toBe(false);
  expect(jumpEnterWaits({ ...at, moved: true })).toBe(false);
  expect(jumpEnterWaits({ ...at, value: " " })).toBe(false);
  expect(jumpEnterWaits({ ...at, reading: false })).toBe(false);
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | query.text.length >= 3 && /\d/.test(query.text) → false
it("MN-JUMPREADS: The box finds a place nobody read yet by its name and reads the projects of the places it lists, and every project's once the words could be a version; breaks: typing a version finds only the projects a person scrolled past, or each opening of the box reads every project", () => {
  const unread = (groupId: string, title: string) => ({
    projectId: `stop-${groupId}`,
    groupId,
    title,
    projectName: groupId,
    line: "",
    unread: true,
    dot: "off" as const,
    word: title,
  });
  const of = {
    ...index,
    stops: [unread("g-shop", "Production"), unread("g-blog", "Stage")],
  };
  const reads = (value: string) =>
    jumpReads(
      of,
      value,
      list(value, {}, of).flatMap((group) => group.items),
    );
  expect(reads("")).toEqual([]);
  expect(reads("production")).toEqual(["g-shop"]);
  expect(reads("v1.4")).toEqual(["g-shop", "g-blog"]);
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | from.organizations.filter(({ name }) => wordStarts(name, text)) → from.organizations
it("MN-JUMPORGS: Typing the start of a word of another organization's name finds it, under the projects; breaks: the empty box or a Mate's name lists every organization", () => {
  const organizations = ["Harbor Works", "Garden"].map((name) => ({
    membershipId: name,
    name,
    picture: null,
    shortcut: null,
  }));
  expect(itemsOf(list("wor", { organizations }))).toEqual(["organization:Harbor Works"]);
  expect(itemsOf(list("", { organizations }))).not.toContain("organization:Garden");
  expect(itemsOf(list("nova", { organizations }))).toEqual(["mate:p-nova"]);
});

// witness: apps/web/src/components/zerops/JumpBox.logic.ts | return mate.free === true; → return mate.face === "idle";
it("MN-FREE-NOW: Only a known free Mate appears under Free now even when every face rests", () => {
  const mates = index.mates.map((item, i) => ({ ...item, free: i === 1 }));
  const groups = list("@", { readOnly: new Set() }, { ...index, mates });
  expect(itemsOf(groups.filter((group) => group.id === "free"))).toEqual([
    `write:${mates[1]!.projectId}`,
  ]);
});
