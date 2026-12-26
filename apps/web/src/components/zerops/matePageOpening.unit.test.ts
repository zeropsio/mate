import { expect, it } from "vite-plus/test";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { DraftId } from "~/composerDraftId";
import {
  advanceMatePageOpening,
  initialMatePageOpening,
  matePageDoor,
  type MatePageOpening,
  type MatePageOpeningEvent,
} from "~/zerops/matePageOpening";
import { readyConversationPlace } from "~/zerops/mateAddress";

type Evidence = Extract<MatePageOpeningEvent, { kind: "read" }>["evidence"];
const environmentId = EnvironmentId.make("wren");
const project = { environmentId, projectId: ProjectId.make("dev") };
const thread = { environmentId, threadId: ThreadId.make("main") };
const draft = {
  kind: "draft",
  id: DraftId.make("draft-wren"),
  thread: { environmentId, threadId: ThreadId.make("first") },
} as const;
const signedIn = {
  kind: "signed-in",
  viewerCanRun: true,
  signedInAgents: ["codex"],
  keyAgents: [],
} as const;
const needsSignIn = {
  kind: "needs-sign-in",
  canSignIn: true,
  waitsOnViewer: true,
  need: "first-sign-in",
  line: "Waiting for your sign-in",
} as const;
const linked: Evidence = {
  route: "linked",
  project,
  listed: true,
  thread: null,
  ahead: null,
  firstWords: null,
  detailReady: false,
  held: false,
  emptyConversation: false,
  named: true,
  authSettled: true,
  write: true,
  signIn: signedIn,
};
const read = (state: MatePageOpening, evidence: Partial<Evidence> = {}) =>
  advanceMatePageOpening(state, { kind: "read", evidence: { ...linked, ...evidence } });

const start = () => read(initialMatePageOpening);
const prepared = (from: MatePageOpening) =>
  advanceMatePageOpening(from, { kind: "prepared", from, draft });

// witness: apps/web/src/zerops/matePageOpening.ts | if (!input.listed) return waiting; → if (!input.listed && input.project === null) return waiting;
it("MN280: A linked Mate waits for its whole conversation list and its project before preparing a first conversation", () => {
  const rows = [
    [{ route: "loading" }, "loading"],
    [{ listed: false }, "loading"],
    [{ project: null }, "loading"],
    [{}, "starting-first-conversation"],
    [{ authSettled: false }, "starting-first-conversation"],
    [{ authSettled: false, signIn: needsSignIn }, "loading"],
  ] as const;
  for (const [facts, kind] of rows) expect(read(initialMatePageOpening, facts).kind).toBe(kind);
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (input.route !== "linked") { → if (input.route === "loading" || input.route === "blocked") {
it("MN281: A lost link or a blocked Mate takes the page during first conversation preparation", () => {
  const starting = start();
  for (const route of ["link", "blocked"] as const) {
    expect(read(starting, { route })).toEqual({ kind: route, draft: null });
  }
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (conversation !== null || !input.signIn.canSignIn) { → if (existing !== null || !input.signIn.canSignIn) {
it("MN282: A linked Mate that needs sign-in offers it with the prepared draft before handing the viewer over", () => {
  const starting = read(initialMatePageOpening, { signIn: needsSignIn });
  expect(starting.kind).toBe("starting-first-conversation");
  const stage = read(prepared(starting), { signIn: needsSignIn });
  expect(stage).toMatchObject({ kind: "needs-sign-in", conversation: draft });
  expect(read(stage)).toMatchObject({ kind: "ready", conversation: draft });
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (!input.write) { → if (!input.write && input.project === null) {
it("MN283: A watcher of a Mate without a conversation waits for an operator and prepares no draft", () => {
  expect(read(initialMatePageOpening, { write: false })).toEqual({
    kind: "waiting-for-operator",
    draft: null,
  });
  expect(
    read(initialMatePageOpening, {
      write: false,
      signIn: { ...needsSignIn, canSignIn: false, waitsOnViewer: false },
    }),
  ).toMatchObject({ kind: "needs-sign-in", conversation: null });
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (!signInSettled) return waiting; → if (!signInSettled && input.thread === null) return waiting;
it("MN284: An existing conversation takes over only once its detail and the Mate's sign-in have been read", () => {
  const rows = [
    [{ route: "link", authSettled: true, detailReady: true }, "link"],
    [{ authSettled: false, detailReady: true }, "loading"],
    [{ authSettled: true, detailReady: false }, "loading"],
  ] as const;
  for (const [facts, kind] of rows)
    expect(read(initialMatePageOpening, { thread, ...facts }).kind).toBe(kind);

  const unnamed = read(initialMatePageOpening, { thread, detailReady: true, named: false });
  expect(unnamed.kind).toBe("loading");
  expect(read(unnamed, { thread, detailReady: true }).kind).toBe("ready");
});

// witness: apps/web/src/zerops/matePageOpening.ts | : input.ahead; → : null;
it("MN-AHEADOPENS: A conversation HQ names is opened at once, unless its Mate is blocked", () => {
  for (const route of ["loading", "link", "linked"] as const)
    expect(read(initialMatePageOpening, { route, listed: false, ahead: thread })).toMatchObject({
      kind: "ready",
      conversation: { kind: "existing", thread },
    });
  expect(read(initialMatePageOpening, { route: "blocked", ahead: thread }).kind).toBe("blocked");
});

// witness: apps/web/src/zerops/matePageOpening.ts | const conversation = existing ?? heldDraft; → const conversation = heldDraft ?? existing;
it("MN285: A first conversation that arrives from the Mate takes precedence over the local draft", () => {
  const stage = read(prepared(start()), { thread, detailReady: true });
  expect(stage).toMatchObject({ kind: "ready", conversation: { kind: "existing", thread } });
});

// witness: apps/web/src/zerops/matePageOpening.ts | return state === event.from && state.kind === "starting-first-conversation" → return state.kind === "starting-first-conversation"
it("MN286: A draft receipt from before a disconnect cannot finish the new opening attempt", () => {
  const before = start();
  const after = read(read(before, { route: "link" }));
  expect(after.kind).toBe("starting-first-conversation");
  const stage = advanceMatePageOpening(after, { kind: "prepared", from: before, draft });
  expect(stage).toBe(after);
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (state.kind === "failed") return state; → if (state.kind === "failed" && input.project === null) return state;
it("MN287: A failed first opening stays visible until retry and then prepares a new attempt", () => {
  const starting = start();
  const failed = advanceMatePageOpening(starting, {
    kind: "failed",
    from: starting,
    words: "Timed out.",
  });
  expect(failed).toMatchObject({ kind: "failed", words: "Timed out." });
  expect(read(failed)).toBe(failed);
  const retry = advanceMatePageOpening(failed, { kind: "retry" });
  expect(read(retry).kind).toBe("starting-first-conversation");
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (input.going) return { kind: "going" }; → if (input.going) return { kind: "page" };
it("MN289: Every menu door for a Mate not being deleted asks its page, where an existing conversation opens for any viewer, an operator starts the first and a watcher waits without a draft or sees the required sign-in", () => {
  expect(matePageDoor({ going: true }).kind).toBe("going");
  expect(matePageDoor({ going: false }).kind).toBe("page");

  const rows = [
    [{}, "starting-first-conversation"],
    [{ write: false }, "waiting-for-operator"],
    [
      {
        write: false,
        signIn: { ...needsSignIn, canSignIn: false, waitsOnViewer: false },
      },
      "needs-sign-in",
    ],
    [{ write: false, thread, detailReady: true }, "ready"],
  ] as const;
  for (const [facts, kind] of rows) expect(read(initialMatePageOpening, facts).kind).toBe(kind);
});

// witness: apps/web/src/zerops/matePageOpening.ts | input.held && → input.held && input.route === "linked" &&
it("MN-HELD-RETURN: A return to a Mate whose conversation the page holds opens it at once, before its link is up and before its sign-in is read, while a blocked Mate or a conversation the page does not hold still waits for the link; breaks: returning to a parked Mate's conversation shows its opening stage until the Mate's socket is ready", () => {
  const rows = [
    [{ route: "link", held: true }, "ready"],
    [{ route: "loading", held: true, authSettled: false, signIn: needsSignIn }, "ready"],
    [{ route: "blocked", held: true }, "blocked"],
    [{ route: "link", held: false, detailReady: true }, "link"],
    [{ route: "link", held: true, named: false }, "link"],
  ] as const;
  for (const [facts, kind] of rows)
    expect(read(initialMatePageOpening, { thread, ...facts }).kind).toBe(kind);
  expect(read(initialMatePageOpening, { route: "link", held: true, thread })).toMatchObject({
    conversation: { kind: "existing", thread },
  });
});

// witness: apps/web/src/zerops/matePageOpening.ts | ? { kind: "conversation", thread: opened.conversation.thread } → ? { kind: "page" as const }
it("MN-DOOR-ASKS: A door opens a Mate's conversation without its page only where the page's own machine, given what the door holds, hands over to it at once — a return to a conversation this tab holds, named, not blocked — and enters the page for anything else; breaks: reopening a Mate from its menu row unmounts the conversation on screen and the kept ones, and mounts the Mate's page between", () => {
  const door: Evidence = {
    ...linked,
    route: "loading",
    project: null,
    listed: false,
    thread,
    authSettled: false,
    write: undefined,
  };
  expect(matePageDoor({ going: false, evidence: { ...door, held: true } })).toEqual({
    kind: "conversation",
    thread,
  });
  const rows = [
    [{ held: false }, "page"],
    [{ held: true, route: "blocked" }, "page"],
    [{ held: true, named: false }, "page"],
    [{ held: true, thread: null }, "page"],
  ] as const;
  for (const [facts, kind] of rows)
    expect(matePageDoor({ going: false, evidence: { ...door, ...facts } }).kind).toBe(kind);
  expect(matePageDoor({ going: false, evidence: null }).kind).toBe("page");
  expect(matePageDoor({ going: true, evidence: { ...door, held: true } }).kind).toBe("going");
});

// witness: apps/web/src/zerops/mateAddress.ts |     ? { kind: "in-place", draftId: conversation.id, thread: conversation.thread } → ? { kind: "its-address", thread: conversation.thread }
it("MN-DRAFT-ADDRESS: A new Mate's first conversation, a draft only this browser holds, is shown under the Mate's own address until its server holds it, while a conversation its server holds opens at its own address; breaks: reloading a new Mate's page between ready and its first ask, or opening it in another browser, lands on a draft address nobody else resolves", () => {
  const ready = read(prepared(start()));
  expect(ready).toMatchObject({ kind: "ready", conversation: draft });
  if (ready.kind !== "ready") throw new Error("not ready");
  expect(readyConversationPlace(ready.conversation)).toEqual({
    kind: "in-place",
    draftId: draft.id,
    thread: draft.thread,
  });
  const existing = read(start(), { thread, detailReady: true });
  if (existing.kind !== "ready") throw new Error("not ready");
  expect(readyConversationPlace(existing.conversation)).toEqual({ kind: "its-address", thread });
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (firstWords !== null && input.route !== "blocked" && state.kind !== "failed") { → if (firstWords !== null && input.route === "linked") {
it("MN-FIRST-WORDS: A Mate nobody has written to gives its composer before its link is made, one draft kept through the wait and the link; breaks: a person who opens a sleeping Mate has nothing to write in until it is up", () => {
  const asleep = { route: "link", listed: false, firstWords: project } as const;
  const starting = read(initialMatePageOpening, asleep);
  expect(starting).toEqual({ kind: "starting-first-conversation", project, draft: null });
  const ready = read(prepared(starting), asleep);
  expect(ready).toEqual({ kind: "ready", conversation: draft, draft });
  expect(read(ready, asleep)).toBe(ready);
  expect(read(ready)).toMatchObject({ kind: "ready", conversation: draft });
  expect(read(ready, { ...asleep, route: "blocked" }).kind).toBe("blocked");
});
