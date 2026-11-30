import { expect, it } from "vite-plus/test";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { DraftId } from "~/composerDraftStore";
import {
  advanceMatePageOpening,
  initialMatePageOpening,
  matePageDoor,
  type MatePageOpening,
  type MatePageOpeningEvent,
} from "~/zerops/matePageOpening";

type Evidence = Extract<MatePageOpeningEvent, { kind: "read" }>["evidence"];
const environmentId = EnvironmentId.make("wren");
const project = { environmentId, projectId: ProjectId.make("dev") };
const thread = { environmentId, threadId: ThreadId.make("main") };
const draft = {
  kind: "draft",
  id: DraftId.make("draft-wren"),
  thread: { environmentId, threadId: ThreadId.make("first") },
} as const;
const signedIn = { kind: "signed-in", viewerCanRun: true } as const;
const needsSignIn = {
  kind: "signed-in-outside-mate",
  canSignIn: true,
  waitsOnViewer: true,
  need: "outside-mate",
  replace: ["claude-code"],
  line: "Claude Code was signed in from a terminal.",
} as const;
const linked: Evidence = {
  route: "linked",
  project,
  shellLive: true,
  thread: null,
  detailReady: false,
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

// witness: apps/web/src/zerops/matePageOpening.ts | if (!input.shellLive) return waiting; → if (!input.shellLive && input.project === null) return waiting;
it("MN+20: A linked Mate waits for a complete shell and its project before preparing a first conversation", () => {
  const rows = [
    [{ route: "loading" }, "loading"],
    [{ shellLive: false }, "loading"],
    [{ project: null }, "loading"],
    [{}, "starting-first-conversation"],
  ] as const;
  for (const [facts, kind] of rows) expect(read(initialMatePageOpening, facts).kind).toBe(kind);
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (input.route !== "linked") { → if (input.route === "loading" || input.route === "blocked") {
it("MN+21: A lost link or a blocked Mate takes the page during first conversation preparation", () => {
  const starting = start();
  for (const route of ["link", "blocked"] as const) {
    expect(read(starting, { route })).toEqual({ kind: route, draft: null });
  }
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (conversation !== null || !input.signIn.canSignIn) { → if (existing !== null || !input.signIn.canSignIn) {
it("MN+22: A linked Mate that needs sign-in offers it with the prepared draft before handing the viewer over", () => {
  const starting = read(initialMatePageOpening, { signIn: needsSignIn });
  expect(starting.kind).toBe("starting-first-conversation");
  const stage = read(prepared(starting), { signIn: needsSignIn });
  expect(stage).toMatchObject({ kind: "needs-sign-in", conversation: draft });
  expect(read(stage)).toMatchObject({ kind: "ready", conversation: draft });
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (!input.write) { → if (!input.write && input.project === null) {
it("MN+23: A watcher of a Mate without a conversation waits for an operator and prepares no draft", () => {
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

// witness: apps/web/src/zerops/matePageOpening.ts | if (!input.authSettled) return waiting; → if (!input.authSettled && input.thread === null) return waiting;
it("MN+24: An existing conversation takes over only once its detail and the Mate's sign-in have been read", () => {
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

// witness: apps/web/src/zerops/matePageOpening.ts | const conversation = existing ?? heldDraft; → const conversation = heldDraft ?? existing;
it("MN+25: A first conversation that arrives from the Mate takes precedence over the local draft", () => {
  const stage = read(prepared(start()), { thread, detailReady: true });
  expect(stage).toMatchObject({ kind: "ready", conversation: { kind: "existing", thread } });
});

// witness: apps/web/src/zerops/matePageOpening.ts | return state === event.from && state.kind === "starting-first-conversation" → return state.kind === "starting-first-conversation"
it("MN+26: A draft receipt from before a disconnect cannot finish the new opening attempt", () => {
  const before = start();
  const after = read(read(before, { route: "link" }));
  expect(after.kind).toBe("starting-first-conversation");
  const stage = advanceMatePageOpening(after, { kind: "prepared", from: before, draft });
  expect(stage).toBe(after);
});

// witness: apps/web/src/zerops/matePageOpening.ts | if (state.kind === "failed") return state; → if (state.kind === "failed" && input.project === null) return state;
it("MN+27: A failed first opening stays visible until retry and then prepares a new attempt", () => {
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

// witness: apps/web/src/zerops/matePageOpening.ts | return input.going ? { kind: "going" } : { kind: "page" }; → return { kind: "page" };
it("MN+29: Every menu door for a Mate not being deleted enters its page, where an existing conversation opens for any viewer, an operator starts the first and a watcher waits without a draft or sees the required sign-in", () => {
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
