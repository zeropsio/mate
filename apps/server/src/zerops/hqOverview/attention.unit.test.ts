import { assert, it } from "@effect/vitest";
import {
  EnvironmentId,
  MATE_ATTENTION_IDS_MAX,
  MateAttention,
  OrchestrationThreadShell,
  ThreadId,
} from "@t3tools/contracts";
import { linkFrameBytes, MATE_LINK_FRAME_MAX } from "@t3tools/shared/mateLink";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import * as Schema from "effect/Schema";

import type { EngineChat } from "../engineOverview.ts";
import { mateAttentionOf } from "../zeropsAttentionValue.ts";

const decodeShell = Schema.decodeUnknownSync(OrchestrationThreadShell);
/** Every value here must be one the link and the client stream can send. */
const decodeAttention = Schema.decodeUnknownSync(MateAttention);

const SOURCE = { environmentId: EnvironmentId.make("env-1"), epoch: 1, incarnation: "boot-1" };

const chat = (
  id: string,
  extra: object = {},
  state: EngineChat["state"] = { kind: "idle" },
): EngineChat => ({
  state,
  shell: decodeShell({
    id,
    projectId: "project-1",
    title: id,
    modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5" },
    runtimeMode: "approval-required",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    session: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...extra,
  }),
});

const turn = (turnId: string, state: string, completedAt: string | null = null) => ({
  turnId,
  state,
  requestedAt: "2026-10-01T00:00:00Z",
  startedAt: "2026-10-01T00:00:00Z",
  completedAt,
  assistantMessageId: null,
});

const WORKING = { kind: "working", waitsOnHelpers: false, since: 1 } satisfies EngineChat["state"];
const APPROVAL = { kind: "waiting", on: "approval", words: null } satisfies EngineChat["state"];
const INPUT = { kind: "waiting", on: "question", words: null } satisfies EngineChat["state"];
const FAILED = { kind: "failed", errorLine: "Turn broke off" } satisfies EngineChat["state"];

const CREWMATE = { crew: "crew-1", crewmate: "lead", stint: 1 };

const attentionOf = (threads: ReadonlyArray<EngineChat>) =>
  decodeAttention(mateAttentionOf(threads, undefined, SOURCE));

const minute = (index: number) => `2026-10-01T00:${String(index).padStart(2, "0")}:00Z`;

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | thread.archivedAt === null && thread.crew === undefined; → thread.archivedAt === null;
it("HO29: Archived conversations and crewmates' conversations count for nothing in the person's attention", () => {
  const attention = attentionOf([
    chat("archived", { latestTurn: turn("t-a", "running"), archivedAt: minute(1) }, WORKING),
    chat("crewmate", { hasPendingApprovals: true, crew: CREWMATE }, APPROVAL),
  ]);
  assert.deepStrictEqual([attention.working, attention.waiting, attention.questions], [0, 0, []]);
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | .toSorted((left, right) => right.at - left.at) → .toSorted((left, right) => left.at - right.at)
it("HO30: Attention lists questions and results newest first. A failed turn appears in both lists.", () => {
  const attention = attentionOf([
    chat("older-done", {
      latestTurn: turn("t-1", "completed", "2026-10-01T00:01:00Z"),
      updatedAt: "2026-10-01T00:01:00Z",
    }),
    chat("newer-done", {
      latestTurn: turn("t-2", "completed", "2026-10-01T00:02:00Z"),
      updatedAt: "2026-10-01T00:02:00Z",
    }),
    chat(
      "asks",
      {
        hasPendingUserInput: true,
        latestTurn: turn("t-3", "running"),
        updatedAt: "2026-10-01T00:03:00Z",
      },
      INPUT,
    ),
    chat("approves", { hasPendingApprovals: true, updatedAt: "2026-10-01T00:04:00Z" }, APPROVAL),
    chat(
      "failed",
      {
        latestTurn: turn("t-5", "error", "2026-10-01T00:05:00Z"),
        updatedAt: "2026-10-01T00:05:00Z",
      },
      FAILED,
    ),
    chat(
      "works",
      { latestTurn: turn("t-6", "running"), updatedAt: "2026-10-01T00:06:00Z" },
      WORKING,
    ),
    chat("never-ran"),
  ]);
  assert.deepStrictEqual(
    { results: attention.results, questions: attention.questions },
    {
      results: [
        { threadId: "failed", turnId: "t-5", completedAt: "2026-10-01T00:05:00Z" },
        { threadId: "newer-done", turnId: "t-2", completedAt: "2026-10-01T00:02:00Z" },
        { threadId: "older-done", turnId: "t-1", completedAt: "2026-10-01T00:01:00Z" },
      ],
      questions: [
        { threadId: "failed", kind: "failed", turnId: "t-5" },
        { threadId: "approves", kind: "approval", turnId: null },
        { threadId: "asks", kind: "input", turnId: "t-3" },
      ],
    },
  );
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | lastThreadId: chats.at(-1)?.shell.id ?? null, → lastThreadId: chats.at(0)?.shell.id ?? null,
it("HO31: The attention's main chat is the one the person spoke to, and its last chat the last of the person's in the order the Mate learned of them, whatever time its creation is stamped with", () => {
  const none = attentionOf([]);
  assert.deepStrictEqual([none.mainThreadId, none.lastThreadId], [null, null]);

  const spoken = attentionOf([
    chat("spoken", { latestUserMessageAt: "2026-10-01T00:05:00Z" }),
    chat("newest", { createdAt: "2026-10-02T00:00:00Z" }),
    chat("crewmate", { createdAt: "2026-10-03T00:00:00Z", crew: CREWMATE }),
  ]);
  assert.deepStrictEqual([spoken.mainThreadId, spoken.lastThreadId], ["spoken", "newest"]);

  const stamped = attentionOf([
    chat("a", { createdAt: "2026-10-05T00:00:00Z" }),
    chat("b", { createdAt: "2026-10-01T00:00:00Z" }),
  ]);
  assert.strictEqual(stamped.lastThreadId, "b");
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | [results, questions, sends, repos, schedules, releases, proposals].some( → [results].some(
it("HO32: Each attention list holds at most its bound of entries and the value is marked cut when either list is longer, while the waiting count counts every one", () => {
  const rows: ReadonlyArray<readonly [number, number, boolean]> = [
    [MATE_ATTENTION_IDS_MAX, 0, false],
    [MATE_ATTENTION_IDS_MAX + 1, 0, true],
    [0, MATE_ATTENTION_IDS_MAX + 2, true],
  ];
  for (const [done, asking, truncated] of rows) {
    const attention = attentionOf([
      ...Array.from({ length: done }, (_, index) =>
        chat(`done-${index}`, { latestTurn: turn(`t-${index}`, "completed", minute(index)) }),
      ),
      ...Array.from({ length: asking }, (_, index) =>
        chat(`asks-${index}`, { hasPendingUserInput: true, updatedAt: minute(index) }, INPUT),
      ),
    ]);
    assert.deepStrictEqual(
      {
        results: attention.results.length,
        newestResult: attention.results[0]?.threadId,
        questions: attention.questions.length,
        waiting: attention.waiting,
        truncated: attention.truncated,
      },
      {
        results: Math.min(done, MATE_ATTENTION_IDS_MAX),
        newestResult: done === 0 ? undefined : `done-${done - 1}`,
        questions: Math.min(asking, MATE_ATTENTION_IDS_MAX),
        waiting: asking,
        truncated,
      },
    );
  }
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | (refused.get(refusedKey.provider)?.since ?? "") < refusedKey.since → (refused.get(refusedKey.provider)?.since ?? "") > refusedKey.since
it("HO-PROPOSED: The attention lists the schedules its chats propose, and each provider that refused the organization's key once, at the last refusal; breaks: Needs you says nothing of a proposed schedule, or the organization's dead key stands as good because an older refusal is older than the key", () => {
  const rule = { every: "day" as const, at: "03:00" };
  const provider = OPENCODE_KEY_PROVIDERS[0]!.id;
  const refusedAt = (id: string, since: string) => ({
    ...chat(id),
    refusedKey: { provider, since },
  });
  const { schedules, refusedKeys } = attentionOf([
    refusedAt("newer", minute(5)),
    refusedAt("older", minute(3)),
    {
      ...chat("proposes", {}),
      schedules: [{ key: "k1", name: "Nightly", rule, since: minute(1) }],
    },
  ]);
  assert.deepStrictEqual(refusedKeys, [{ provider, since: minute(5) }]);
  assert.deepStrictEqual(schedules, [
    { id: "k1", threadId: ThreadId.make("proposes"), name: "Nightly", rule, since: minute(1) },
  ]);
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | (proposals.length === 0 && chats.some((chat) => chat.proposals === undefined) → (false
it("HO-PROPOSALFIT: The attention lists the newest fifty changes the person's chats propose, marks the list cut over that or over one frame, and says none only once every chat's cards were read; breaks: HQ takes a card off Needs you because the Mate could not read its record, or the link closes over a long list", () => {
  const card = (id: string, minutes: number) => ({
    id,
    itemId: `i-${id}`,
    kind: "service.restart" as const,
    projectId: "shop",
    serviceId: "api",
    since: minute(minutes),
  });
  const cards = (count: number, pad = "") =>
    Array.from({ length: count }, (_, n) => card(`p-${n}${pad}`, n));
  const many = attentionOf([{ ...chat("asks"), proposals: cards(MATE_ATTENTION_IDS_MAX + 1) }]);
  assert.deepStrictEqual(many.proposals?.[0], {
    ...card(`p-${MATE_ATTENTION_IDS_MAX}`, MATE_ATTENTION_IDS_MAX),
    threadId: ThreadId.make("asks"),
  });
  assert.deepStrictEqual(
    [many.proposals?.length, many.proposals?.at(-1)?.id, many.truncated],
    [MATE_ATTENTION_IDS_MAX, "p-1", true],
  );

  const wide = attentionOf([{ ...chat("wide"), proposals: cards(50, "x".repeat(2_000)) }]);
  const frame = JSON.stringify({ type: "attention", attention: wide });
  assert.deepStrictEqual(
    [linkFrameBytes(frame) <= MATE_LINK_FRAME_MAX, wide.truncated],
    [true, true],
  );
  assert.strictEqual(wide.proposals?.[0]?.id, `p-49${"x".repeat(2_000)}`);

  const unread = chat("unread");
  const none = { ...chat("none"), proposals: [] };
  const one = { ...chat("one"), proposals: [card("p", 1)] };
  assert.deepStrictEqual(
    [[none], [none, unread], [one, unread]].map((chats) =>
      attentionOf(chats).proposals?.map(({ id }) => id),
    ),
    [[], undefined, ["p"]],
  );
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | releases.push({ ...chat.release, threadId: thread.id }) → releases.push({ ...chat.release, threadId: chats[0]!.shell.id })
it("HO-RELEASEASK: The attention lists the release each of the person's chats asks for, none of the archive's or a crew's; breaks: HQ rings nobody for a release a Mate waits on, or opens another chat than the one that asks", () => {
  const asks = (id: string, since: string, over = {}) => ({
    ...chat(id, over),
    release: { id: `ask-${id}`, since },
  });
  const { releases } = attentionOf([
    asks("older", minute(1)),
    asks("newer", minute(5)),
    asks("away", minute(6), { archivedAt: minute(7) }),
    chat("silent"),
  ]);
  assert.deepStrictEqual(releases, [
    { id: "ask-newer", threadId: ThreadId.make("newer"), since: minute(5) },
    { id: "ask-older", threadId: ThreadId.make("older"), since: minute(1) },
  ]);
  assert.isUndefined(attentionOf([chat("silent")]).releases);
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | if (JSON.stringify(heldBody) === JSON.stringify(body)) return previous; → if (JSON.stringify(heldBody) !== JSON.stringify(body)) return previous;
it("HO33: An incarnation's attention starts at revision 0, keeps its revision while nothing the attention carries changed, and raises it by one when anything did", () => {
  assert.deepStrictEqual(attentionOf([]).source, { ...SOURCE, revision: 0 });

  const before = [chat("a", { latestTurn: turn("t-a", "running") }, WORKING)];
  const first = mateAttentionOf(before, undefined, SOURCE);
  const previous = { ...first, source: { ...first.source, revision: 4 } };
  const rows: ReadonlyArray<readonly [ReadonlyArray<EngineChat>, number]> = [
    [before, 4],
    [[chat("a", { latestTurn: turn("t-a", "running"), title: "renamed" }, WORKING)], 4],
    [[...before, chat("b", { createdAt: "2026-10-02T00:00:00Z" })], 5],
    [[chat("a", { latestTurn: turn("t-a", "completed", "2026-10-01T00:01:00Z") })], 5],
  ];
  for (const [after, revision] of rows) {
    assert.deepStrictEqual(mateAttentionOf(after, previous, SOURCE).source, {
      ...SOURCE,
      revision,
    });
  }
});

// witness: apps/server/src/zerops/zeropsAttentionValue.ts | [longest]: list.slice(0, -1) → [longest]: list.slice(1)
it("HO34: An attention over one frame of the link drops the oldest entries of its longer list, marked cut, until it fits", () => {
  const long = (prefix: string, n: number) => `${prefix}-${n}-${"x".repeat(1_500)}`;
  const attention = attentionOf([
    ...Array.from({ length: 30 }, (_, n) =>
      chat(long("done", n), {
        latestTurn: turn(long("turn", n), "completed", minute(n)),
        updatedAt: minute(n),
      }),
    ),
    ...Array.from({ length: 30 }, (_, n) =>
      chat(long("asks", n), { hasPendingUserInput: true, updatedAt: minute(n) }, INPUT),
    ),
  ]);
  const frame = JSON.stringify({ type: "attention", attention });
  assert.deepStrictEqual(
    {
      fits: linkFrameBytes(frame) <= MATE_LINK_FRAME_MAX,
      truncated: attention.truncated,
      newestResult: attention.results[0]?.threadId,
      newestQuestion: attention.questions[0]?.threadId,
      waiting: attention.waiting,
    },
    {
      fits: true,
      truncated: true,
      newestResult: long("done", 29),
      newestQuestion: long("asks", 29),
      waiting: 30,
    },
  );
});
