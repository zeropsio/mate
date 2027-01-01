import { expect, it } from "vite-plus/test";
import * as Option from "effect/Option";
import { AtomRegistry } from "effect/reactivity";
import * as Schema from "effect/Schema";
import {
  type ConversationRow,
  type ConversationStands,
  type Item,
  Request,
  type RunRecord,
} from "@t3tools/contracts";
import {
  engineConversationId,
  engineConversationScopes,
  engineFactId,
  engineRowsScope,
  type EngineConversationKey,
} from "../families/mateEngine.ts";
import { emptyAccount, type AccountState, type Revision } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import {
  callItem,
  engineHeader,
  engineRequest,
  engineRow,
  engineRun,
  noteItem,
  personItem,
  workItem,
} from "../__fixtures__/mateEngine.ts";
import {
  engineHeldTurn,
  engineHeldTurns,
  engineRows,
  engineRunCards,
  engineSendStandingOf,
  engineSendWaits,
  engineStopTarget,
  engineThread,
  overlayEngineShell,
  personStoryAt,
} from "./mateEngine.ts";
import { engineWordsBack } from "./mate/index.ts";
import { threadAgentActivity } from "./mate/agentActivity.ts";
import { NO_MATE_LIMIT } from "./mateLimit.ts";
import type { EnvironmentThreadShell } from "../../state/models.ts";
import { derivePendingRequests } from "../../pendingRequests.ts";
import { engineCardPagingOfRecords } from "../__fixtures__/engineThread.ts";
const ENV = "env-ada";
const key: EngineConversationKey = { environmentId: ENV, conversationId: "thread-ada" };
const run1 = "thread-ada/r/1";

const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const revision = (seq: number): Revision => ({
  kind: "mate-conversation",
  environmentId: ENV,
  epoch: 1,
  seq,
});

function held(
  records: {
    readonly runs?: ReadonlyArray<RunRecord>;
    readonly items?: ReadonlyArray<Item>;
    readonly requests?: ReadonlyArray<Request>;
    readonly header?: Parameters<typeof engineHeader>[1];
  },
  extra: ReadonlyArray<AccountInput> = [],
  at: EngineConversationKey = key,
): AccountState {
  const scopes = Object.values(engineConversationScopes(at));
  const active = records.runs?.findLast((run) => run.turnState === "running");
  const latest = active ?? records.runs?.findLast((run) => run.state === "ended");
  const rows: Row[] = [
    {
      family: "mateEngineConversation",
      id: engineConversationId(at),
      value: {
        environmentId: ENV,
        header: engineHeader(at.conversationId, {
          activeRunId: active?.id ?? null,
          latestRunId: latest?.id ?? null,
          runStatus:
            active !== undefined ? "running" : latest?.turnState === "error" ? "error" : "ready",
          ...records.header,
        }),
        window: { oldestOrdinal: 1, earlier: false },
      },
      revision: revision(99),
    },
    ...(records.runs ?? []).map((run): Row => ({
      family: "mateEngineRun",
      id: engineFactId(ENV, run.id),
      value: { ...run, environmentId: ENV },
      revision: revision(run.rev),
    })),
    ...(records.items ?? []).map((item): Row => ({
      family: "mateEngineItem",
      id: engineFactId(ENV, item.id),
      value: { ...item, environmentId: ENV },
      revision: revision(item.rev),
    })),
    ...(records.requests ?? []).map((request): Row => ({
      family: "mateEngineRequest",
      id: engineFactId(ENV, request.id),
      value: { ...request, environmentId: ENV },
      revision: revision(request.rev),
    })),
  ];
  return apply(emptyAccount, [
    // Held: a view demands it, so its records are observed.
    ...scopes.map((scope): AccountInput => ({
      kind: "stream",
      key: scope,
      now: 0,
      event: { kind: "demand", demanded: true },
    })),
    {
      kind: "delivery",
      via: "mate-direct",
      scopes: scopes.map((scope) => ({ scope, generation: 0 })),
      reset: true,
      partial: true,
      rows,
      removals: [],
    },
    ...extra,
  ]);
}

const thread = (state: AccountState, at: EngineConversationKey = key) =>
  Option.getOrNull(engineThread.derive(readsOfState(state), at).data);

const decodeRequest = Schema.decodeUnknownSync(Request);
const valueRequest = engineRequest(run1, 1, {
  kind: "vault",
  key: "OPTIONAL_X",
  scope: { kind: "shared" },
  sensitive: true,
  reason: "The mailer reads it.",
});
const valueCard = (
  summary: string,
  ended?: NonNullable<Request["answer"]>["ended"] | { how: "future" },
  state: Request["state"] = "declined",
) =>
  thread(
    held({
      runs: [engineRun(key.conversationId, 1)],
      requests: [
        decodeRequest({
          ...valueRequest,
          state,
          answer: {
            by: valueRequest.principal,
            at: 9,
            summary,
            ...(ended === undefined ? {} : { ended }),
          },
        }),
      ],
    }),
  )?.activities.find(({ id }) => id === `${run1}/q/1#vault`)?.payload;

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | answer.ended ?? legacyValueEnding(answer.summary) → legacyValueEnding(answer.summary)
it("PJ-VALUEENDING: A value card keeps its ending when the summary changes and treats an unfamiliar ending as closed", () => {
  expect(valueCard("Changed", { how: "left-empty" })).toMatchObject({ answer: { empty: true } });
  expect(valueCard("Changed", { how: "recipe" })).toMatchObject({ answer: { recipe: true } });
  expect(valueCard("Changed", { how: "was-there" }, "answered")).toMatchObject({
    state: "saved",
    answer: { there: true },
  });
  expect(valueCard("Changed", { how: "given", notRestarted: "api" }, "answered")).toMatchObject({
    state: "saved",
    answer: { notRestarted: "api" },
  });
  const refused = valueCard("Left empty in Shared; api didn't restart", { how: "declined" });
  expect(refused).not.toHaveProperty("answer.empty");
  expect(refused).not.toHaveProperty("answer.notRestarted");
  expect(valueCard("Already in Shared", { how: "future" }, "answered")).toMatchObject({
    state: "closed",
  });
  expect(valueCard("Already in Shared; api didn't restart", undefined, "answered")).toMatchObject({
    answer: { there: true, notRestarted: "api" },
  });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const LEFT_EMPTY = "Left empty in "; → const LEFT_EMPTY = "Empty in ";
it("PJ-VAULT-LEFT-EMPTY: An asked value the person left empty, or the recipe gives now, reads so on its card, and one merely put off does neither; breaks: the card says Not now over a value that was settled", () => {
  expect(valueCard("Left empty in Shared/OPTIONAL_X")).toMatchObject({
    state: "declined",
    answer: { empty: true },
  });
  expect(valueCard("Given by the recipe in Production · Shared/OPTIONAL_X")).toMatchObject({
    state: "declined",
    answer: { recipe: true },
  });
  expect(valueCard("Declined")).toMatchObject({
    answer: { at: 9, by: { kind: "person", subject: "user-ada" } },
  });
  for (const mark of ["empty", "recipe"])
    expect(valueCard("Declined")).not.toHaveProperty(`answer.${mark}`);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const goesBack = waits !== null && ownWords(item.from); → const goesBack = waits !== null;
it("PJ71: A person's own message no agent has yet can be taken back: one that waits, and one whose session still opens, which waits no more; one the agent took, one joined with another, another Mate's message and a brief cannot; breaks: Don't send is missing while a session opens, or is offered for what is refused", () => {
  const run2 = "thread-ada/r/2";
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { end: { kind: "usage-limit", resetsAt: 9 } }),
      engineRun("thread-ada", 2, { state: "queued", end: null, endedAt: null, startedAt: null }),
    ],
    items: [
      personItem(run1, 1, "Deploy the api"),
      personItem(run2, 1, "Still there?", { delivery: { state: "queued", at: null } }),
    ],
    header: { pausedUntil: 9 },
  });
  expect(
    thread(state)?.messages.map((message) => [
      message.text,
      (message as { readonly heldRunId?: string }).heldRunId ?? null,
    ]),
  ).toEqual([
    ["Deploy the api", null],
    ["Still there?", run2],
  ]);

  const run3 = "thread-ada/r/3";
  const opening = (over: Parameters<typeof engineRun>[2] = {}, from?: unknown, folded = false) => {
    const held3 = held({
      runs: [
        engineRun("thread-ada", 1),
        ...(folded
          ? [engineRun("thread-ada", 2, { end: { kind: "folded", into: run3 as never } })]
          : []),
        engineRun("thread-ada", 3, {
          state: "admitted",
          end: null,
          endedAt: null,
          startedAt: null,
          ...over,
        }),
      ],
      items: [
        personItem(run1, 1, "Deploy the api"),
        ...(folded
          ? [personItem(run2, 1, "And this", { delivery: { state: "queued", at: null } })]
          : []),
        personItem(run3, 1, "Not that one", {
          delivery: { state: "queued", at: null },
          ...(from === undefined ? {} : { from: from as never }),
        }),
      ],
    });
    const last = thread(held3)?.messages.at(-1) as {
      readonly heldRunId?: string;
      readonly queued?: true;
    };
    return [last.heldRunId ?? null, last.queued ?? null];
  };
  expect(opening()).toEqual([run3, null]);
  expect(opening({ state: "sending" })).toEqual([null, null]);
  expect(opening({}, undefined, true)).toEqual([null, null]);
  expect(opening({}, { kind: "task", taskId: "t-1" })).toEqual([null, null]);
  // Waiting in the queue, only a person's own words are theirs to take back.
  const behind = { state: "queued" as const };
  expect(opening(behind)).toEqual([run3, true]);
  const from = { projectId: "p-b", projectName: "Notes", mateName: "Bee" };
  const message = { id: "m-1", kind: "ask", inReplyTo: null, from };
  expect(opening(behind, { kind: "mate", message })).toEqual([null, true]);
  expect(opening(behind, { kind: "task", taskId: "t-1" })).toEqual([null, true]);
});

const ms = (value: number) => value as RunRecord["queuedAt"];
/** A try the usage wake `ordinal` made that the limit refused again, started at `startedAt`. */
const refusedTry = (ordinal: number, startedAt: number) =>
  engineRun("thread-ada", ordinal, {
    trigger: { kind: "wake", cause: "usage-probe", wakeId: null },
    joins: run1 as RunRecord["joins"],
    startedAt: ms(startedAt),
    endedAt: ms(startedAt + 1),
    end: { kind: "usage-limit", resetsAt: 9 },
    summary: { items: 1, calls: {}, answerItemId: null, lastItemSeq: ordinal + 1 },
  });

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | run.end?.kind === "usage-limit" && → run.end?.kind !== "usage-limit" &&
it("PJ-RETRIED: A try the usage limit refused again adds nothing to the conversation; its first refusal stays; breaks: a spend limit tried every hour fills the card with the same refusal", () => {
  const limit = "You've hit your monthly spend limit.";
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { end: { kind: "usage-limit", resetsAt: 9 } }),
      refusedTry(2, 2_000),
      refusedTry(3, 3_000),
    ],
    items: [
      personItem(run1, 1, "Deploy the api"),
      noteItem(run1, 2, limit),
      noteItem("thread-ada/r/2", 1, limit, { seq: 3 }),
      noteItem("thread-ada/r/3", 1, limit, { seq: 4 }),
    ],
  });
  expect(thread(state)?.messages.map((message) => message.text)).toEqual(["Deploy the api", limit]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const next = runs.slice(index + 1).find((later) => !refusedUsageTry(later)); → const next = runs[index + 1];
it("PJ-ONEWAIT: A usage limit's wait runs from the run it ended to the run that went on, the tries it refused again inside it; breaks: the card says another wait for every hourly try", () => {
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { endedAt: ms(1_000), end: { kind: "usage-limit", resetsAt: 9 } }),
      refusedTry(2, 2_000),
      refusedTry(3, 3_000),
      engineRun("thread-ada", 4, {
        trigger: { kind: "wake", cause: "usage-probe", wakeId: null },
        joins: run1 as RunRecord["joins"],
        startedAt: ms(4_000),
        endedAt: ms(9_000),
      }),
    ],
    items: [personItem(run1, 1, "Deploy the api")],
  });
  expect(engineRunCards.derive(readsOfState(state), key)?.[run1]?.limitWaits).toEqual([
    { runId: "thread-ada/r/4", from: 1_000, to: 4_000 },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (wordsBack && item.delivery.state === "refused" && cameBack) return null; → if (wordsBack && item.delivery.state === "queued" && cameBack) return null;
it("PJ72: A message whose admission was refused before anything ran goes back to its sender, never into the conversation", () => {
  const state = held({
    runs: [
      engineRun("thread-ada", 1, {
        startedAt: null,
        end: {
          kind: "failed",
          reason: "Claude's sign-in has expired.",
          next: null,
          admission: { loginId: "claude-code", reason: "expired-login" },
        },
      }),
    ],
    items: [personItem(run1, 1, "Start work", { delivery: { state: "refused", at: null } })],
  });
  expect(thread(state)?.messages.map((message) => message.text)).toEqual([]);
  expect(engineWordsBack.derive(readsOfState(state), key)).toEqual([
    { messageId: `send-${run1}-1`, text: "Start work", withdrawn: false, attachments: [] },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ? saidAgain(next, again, runs, items) → ? undefined
it("PJ-WORDSBACK-RETRIED: A refused message stands in the conversation, and goes back to no composer, from the moment a Try again carries it; when that try is refused too, only the message goes back, never the press's own words; a slash command, which no try says again, goes back all the same; breaks: a message the agent answered comes back as a draft and is sent twice", () => {
  const failed = {
    startedAt: null,
    end: { kind: "failed" as const, reason: "Claude's sign-in has expired.", next: null },
  };
  const refused = { state: "refused" as const, at: null };
  const standing = (
    tries: ReadonlyArray<"refused" | "queued" | "delivered">,
    text = "Fix the footer",
  ) => {
    const state = held({
      runs: [
        engineRun("thread-ada", 1, failed),
        ...tries.map((end, index) =>
          engineRun("thread-ada", index + 2, {
            joins: `thread-ada/r/${index + 1}` as never,
            ...(end === "refused" ? failed : {}),
            ...(end === "queued"
              ? { state: "queued", startedAt: null, endedAt: null, end: null }
              : {}),
          }),
        ),
      ],
      items: [
        personItem(run1, 1, text, { delivery: refused }),
        ...tries.map((end, index) =>
          personItem(`thread-ada/r/${index + 2}`, 1, "Try again.", {
            seq: index + 2,
            delivery: end === "refused" ? refused : { state: end, at: null },
          }),
        ),
      ],
    });
    return {
      back: engineWordsBack
        .derive(readsOfState(state), key)
        .map((message) => (message.saidAgain ? { again: message.text } : message.text)),
      said: thread(state)?.messages.map((message) => message.text),
      undelivered: thread(state)?.messages.some((message) => "notDelivered" in message),
    };
  };
  const gone = {
    back: [{ again: "Fix the footer" }],
    said: ["Fix the footer", "Try again."],
    undelivered: false,
  };
  expect(standing(["queued"])).toEqual(gone);
  expect(standing(["delivered"])).toEqual(gone);
  expect(standing(["refused", "delivered"])).toEqual(gone);
  expect(standing(["refused"])).toMatchObject({ back: ["Fix the footer"], said: [] });
  expect(standing(["delivered"], "/review")).toMatchObject({
    back: ["/review"],
    said: ["Try again."],
  });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (next.startedAt !== null) return { state: "delivered", at: next.startedAt }; → if (next.startedAt !== null) return undefined;
it("PJ-WORDSBACK-SIGNEDIN: A brief an expired sign-in refused stands where the run that starts it again after the new sign-in began, and goes back to no composer; refused again, it goes back; breaks: the Mate works on a task whose brief the conversation never shows", () => {
  const failed = {
    startedAt: null,
    end: { kind: "failed" as const, reason: "Claude's sign-in has expired.", next: null },
  };
  const standing = (again: Parameters<typeof engineRun>[2]) => {
    const state = held({
      runs: [
        engineRun("thread-ada", 1, failed),
        engineRun("thread-ada", 2, {
          joins: run1 as RunRecord["joins"],
          trigger: { kind: "wake", cause: "signed-in", wakeId: null },
          ...again,
        }),
      ],
      items: [personItem(run1, 1, "Fix the footer", { delivery: { state: "refused", at: null } })],
    });
    return {
      back: engineWordsBack
        .derive(readsOfState(state), key)
        .map(({ text, saidAgain }) => [text, saidAgain]),
      said: thread(state)?.messages.map((message) => [message.text, "notDelivered" in message]),
    };
  };
  const goesOn = { back: [["Fix the footer", true]], said: [["Fix the footer", false]] };
  expect(standing({ startedAt: ms(4_000) })).toEqual(goesOn);
  expect(standing({ state: "queued", startedAt: null, endedAt: null, end: null })).toEqual(goesOn);
  expect(standing(failed)).toEqual({ back: [["Fix the footer", undefined]], said: [] });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (withdrawn && !tookBack(run, item)) return → if (withdrawn && tookBack(run, item)) return
it("PJ-WORDSBACK-OTHERS: A message taken back while it waited says when someone other than its sender took it back; breaks: Ben's words land in the composer of Ana, whose Stop cancelled them", () => {
  const by = (subject: string) => ({
    kind: "stopped" as const,
    by: { kind: "person" as const, subject },
  });
  const run = (ordinal: number, stoppedBy: string) =>
    engineRun("thread-ada", ordinal, {
      end: by(stoppedBy),
      admittedAt: null,
      startedAt: null,
    });
  const refused = { delivery: { state: "refused" as const, at: null } };
  const state = held({
    runs: [engineRun("thread-ada", 1), run(2, "user-ada"), run(3, "user-ben")],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem("thread-ada/r/2", 1, "Also the header", { seq: 2, ...refused }),
      personItem("thread-ada/r/3", 1, "And the menu", { seq: 3, ...refused }),
    ],
  });
  const back = engineWordsBack.derive(readsOfState(state), key);
  expect(back.map(({ text, byAnother }) => [text, byAnother])).toEqual([
    ["Also the header", undefined],
    ["And the menu", true],
  ]);
  expect(back.map(({ sentId }) => sentId)).toEqual([undefined, undefined]);

  const sent = personItem(run1, 2, "And the menu", {
    seq: 2,
    sendId: "ada-sent",
    movedTo: "thread-ada/r/3/i/1" as never,
    delivery: { state: "steered", at: null },
  } as never);
  const moved = held({
    runs: [engineRun("thread-ada", 1), run(3, "user-ben")],
    items: [
      personItem(run1, 1, "Fix the footer"),
      sent,
      personItem("thread-ada/r/3", 1, "And the menu", {
        seq: 3,
        sendId: "requeue-1",
        ...refused,
      } as never),
    ],
  });
  expect(engineWordsBack.derive(readsOfState(moved), key)).toMatchObject([
    { messageId: "requeue-1", sentId: "ada-sent", byAnother: true },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | (stopped || wentBack(item.runId)); → wentBack(item.runId);
it("PJ-WORDSBACK-INTURN: A message stopped as it waited in the agent's own turn goes back to its author and stands in no conversation, though that turn ran; breaks: it stands both in the box and under the stopped card, and the person sends it twice", () => {
  const stopped = held({
    runs: [
      engineRun("thread-ada", 1, {
        end: { kind: "stopped", by: { kind: "person", subject: "user-ada" } } as never,
      }),
    ],
    items: [
      personItem(run1, 1, "Also the header", {
        delivery: { state: "refused", at: null },
        back: { why: "withdrawn", by: { kind: "person", subject: "user-ada" }, at: 1 },
      } as never),
    ],
  });
  expect(thread(stopped)?.messages.map((message) => message.text)).toEqual([]);
  expect(engineWordsBack.derive(readsOfState(stopped), key)).toMatchObject([
    { text: "Also the header", withdrawn: true },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | (stoppedUnstarted(run) && → (false &&
it("PJ-WORDSBACK-ADMITTED: A message stopped as it was let in goes back to its author and leaves no card, and one whose turn is older than the window is offered too; breaks: the words stand nowhere, or an empty stopped card stands where they were", () => {
  const by = { kind: "person" as const, subject: "user-ben" };
  const returned = {
    delivery: { state: "refused", at: null },
    back: { why: "stopped", by, at: 1 },
  } as never;
  const run2 = "thread-ada/r/2";
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, {
        admittedAt: 1,
        startedAt: null,
        end: { kind: "stopped", by } as never,
      }),
    ],
    items: [
      personItem("thread-ada/r/0", 1, "The oldest", { seq: 0, ...(returned as object) }),
      personItem(run1, 1, "Fix the footer", { seq: 1 }),
      personItem(run2, 1, "Also the header", { seq: 2, ...(returned as object) }),
    ],
  });
  expect(engineWordsBack.derive(readsOfState(state), key)).toMatchObject([
    { text: "The oldest", withdrawn: true, byAnother: true },
    { text: "Also the header", withdrawn: true, byAnother: true },
  ]);
  expect(thread(state)?.messages.map(({ text }) => text)).toEqual(["Fix the footer"]);
  expect(thread(state)?.latestTurn).toMatchObject({ turnId: run1, state: "completed" });
  expect(Object.keys(engineRunCards.derive(readsOfState(state), key) ?? {})).toEqual([run1]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ? { stoppedBy: back.by.subject } → ? {}
it("PJ-WORDSBACK-KEPT: A message its Mate keeps says whose it is and what brought it back: who stopped it, or why it was refused, by its own delivery or its run's end; breaks: the line on the author's phone cannot say why the words came back", () => {
  const ana = { kind: "person" as const, principal: { kind: "person", subject: "user-ana" } };
  const kept = (back: object, delivery: object = {}) =>
    engineWordsBack.derive(
      readsOfState(
        held({
          runs: [
            engineRun("thread-ada", 1, {
              startedAt: null,
              end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
            }),
          ],
          items: [
            personItem(run1, 1, "Start work", {
              by: ana,
              delivery: { state: "refused", at: null, ...delivery },
              back: { by: null, at: 1, ...back },
            } as never),
          ],
        }),
      ),
      key,
    )[0]?.kept;
  expect(kept({ why: "refused" })).toEqual({
    author: "user-ana",
    why: "Claude's sign-in has expired.",
  });
  expect(kept({ why: "refused" }, { why: "No access." })?.why).toBe("No access.");
  expect(kept({ why: "stopped", by: { kind: "person", subject: "user-ben" } })).toEqual({
    author: "user-ana",
    stoppedBy: "user-ben",
  });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (wordsBack && item.takenBack !== undefined && item.back?.why !== "refused") return null; → if (wordsBack && item.takenBack !== undefined) return null;
it("PJ-WORDSBACK-INTURN-REFUSED: A message refused in the agent's own turn goes back to its author while that turn runs on, and stays where it was sent with why, also once a composer took it; a Try again takes it up; breaks: the words stand in no composer, or nobody reads why they were not delivered", () => {
  const why = "Your sign-in has expired.";
  const refused = (patch: object, retried = false) =>
    held({
      runs: [
        engineRun("thread-ada", 1, retried ? {} : { state: "running", end: null }),
        ...(retried ? [engineRun("thread-ada", 2, { joins: run1 as never })] : []),
      ],
      items: [
        personItem(run1, 1, "Also the header", {
          delivery: { state: "refused", at: null, why },
          ...patch,
        } as never),
        ...(retried ? [personItem("thread-ada/r/2", 1, "Try again.", { seq: 2 })] : []),
      ],
    });
  const back = (state: ReturnType<typeof refused>) =>
    engineWordsBack.derive(readsOfState(state), key);
  const drawn = (state: ReturnType<typeof refused>) => thread(state)?.messages[0];
  const kept = { back: { why: "refused", by: null, at: 1 } };
  expect(back(refused(kept))).toMatchObject([{ text: "Also the header", withdrawn: false }]);
  const taken = refused({ ...kept, takenBack: true });
  expect(back(taken)).toMatchObject([{ taken: true }]);
  for (const state of [refused(kept), taken])
    expect(drawn(state)).toMatchObject({ text: "Also the header", notDelivered: { why } });
  for (const patch of [kept, {}])
    expect(back(refused(patch, true))).toMatchObject([{ saidAgain: true }]);
  expect(back(refused({}))).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (item.delivery.state !== "refused" || item.delivery.crew === true) return []; → if (item.delivery.state !== "refused") return [];
it("PJ-WORDSBACK-CREW: A crewmate's message whose session could not resume, or left unread in a stopped turn, says its crew sends it again and goes back to nobody; breaks: the author's box offers the words the crew sends too", () => {
  const failed = { kind: "failed", reason: "Invalid params", next: null } as const;
  const state = (run: object, delivery: object) =>
    held({
      runs: [engineRun("thread-ada", 1, run)],
      items: [
        personItem(run1, 1, "Carry on", {
          delivery: { at: null, crew: true, ...delivery },
        } as never),
      ],
    });
  const unread = state({ startedAt: null, end: failed }, { state: "refused" });
  const steered = state({}, { state: "steered" });
  for (const each of [unread, steered]) {
    expect(engineWordsBack.derive(readsOfState(each), key)).toEqual([]);
    expect(thread(each)?.messages.find(({ text }) => text === "Carry on")).toMatchObject({
      notDelivered: { state: "crew" },
    });
  }
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (item.takenBack === true && item.back === undefined) → if (item.takenBack === true)
it("PJ-WORDSBACK-TAKEN: A message whose words came back names its run and item, and says when a composer took them, still refused or cancelled by another as before; one from a Mate that keeps none of that names neither; breaks: a page asks an older Mate for what it refuses, or a refused message taken in one window reads as withdrawn in the next", () => {
  const back = (patch: object) =>
    engineWordsBack.derive(
      readsOfState(
        held({
          runs: [
            engineRun("thread-ada", 1, {
              startedAt: null,
              end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
            }),
          ],
          items: [
            personItem(run1, 1, "Start work", {
              delivery: { state: "refused", at: null },
              ...patch,
            }),
          ],
        }),
      ),
      key,
    );
  const said = {
    messageId: `send-${run1}-1`,
    text: "Start work",
    withdrawn: false,
    attachments: [],
  };
  const kept = { back: { why: "refused", by: null, at: 1 } };
  const ids = { runId: run1, itemId: `${run1}/i/1` };
  expect(back({})).toEqual([said]);
  expect(back(kept)).toMatchObject([{ ...said, ...ids }]);
  expect(back({ ...kept, takenBack: true })).toMatchObject([{ ...said, ...ids, taken: true }]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | text: item.own?.text ?? item.text, → text: item.text,
it("PJ-WORDSBACK-OWN: A message its crew sent something along with goes back to its author as they wrote it, while the conversation shows the whole; breaks: the author's box fills with a teammate's words, and sending them says those twice", () => {
  const picture = (id: string) =>
    ({ type: "image", id, name: `${id}.png`, mimeType: "image/png", sizeBytes: 3 }) as const;
  const whole = "Ada asked: which colour?\n\nBlue";
  const state = (patch: object) =>
    held({
      runs: [
        engineRun("thread-ada", 1, {
          startedAt: null,
          end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
        }),
      ],
      items: [
        personItem(run1, 1, whole, {
          attachments: [picture("theirs"), picture("mine")],
          own: { text: "Blue", attachments: [picture("mine")] },
          ...patch,
        } as never),
      ],
    });
  expect(
    engineWordsBack.derive(
      readsOfState(
        state({
          delivery: { state: "refused", at: null },
          back: { why: "refused", by: null, at: 1 },
        }),
      ),
      key,
    ),
  ).toMatchObject([{ text: "Blue", attachments: [{ id: "mine" }] }]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (!carried) return undefined; → void carried;
it("PJ-STEER-RETRIED: A message its agent never took while the turn ran stays marked not delivered when a Try again goes on with that turn, for the retry says only the turn's own message and those folded into it; breaks: the mark goes and nobody learns the agent never read those words", () => {
  const run2 = "thread-ada/r/2";
  const failed = { kind: "failed" as const, reason: "The session ended.", next: null };
  const refused = { state: "refused" as const, at: null, why: "The session ended." } as never;
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { end: { kind: "folded", into: run2 as never } }),
      engineRun("thread-ada", 2, { end: failed }),
      engineRun("thread-ada", 3, { joins: run2 as never }),
    ],
    items: [
      personItem(run1, 1, "Survey the workspace", { delivery: refused }),
      personItem(run2, 1, "And the uptime", { seq: 2, delivery: refused }),
      personItem(run2, 2, "Use pnpm", { seq: 3, delivery: refused }),
      personItem("thread-ada/r/3", 1, "Try again.", { seq: 4 }),
    ],
  });
  const marks = thread(state)?.messages.map((message) => [
    message.text,
    (message as { readonly notDelivered?: unknown }).notDelivered ?? null,
  ]);
  expect(marks).toEqual([
    ["Survey the workspace", null],
    ["And the uptime", null],
    ["Use pnpm", { state: "refused", why: "The session ended." }],
    ["Try again.", null],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (item.cut?.part === "text") return []; → if (item.cut?.part === "text") void 0;
it("PJ-WORDSBACK-WHOLE: A refused message of which only the start was read goes back once its words are read whole; breaks: the composer gets the first 16 KB of a long message and the rest is gone", () => {
  const refused = (cut: object) =>
    held({
      runs: [
        engineRun("thread-ada", 1, {
          startedAt: null,
          end: { kind: "failed", reason: "Claude's sign-in has expired.", next: null },
        }),
      ],
      items: [
        personItem(run1, 1, "Start work", { delivery: { state: "refused", at: null }, ...cut }),
      ],
    });
  const back = (cut: object) => engineWordsBack.derive(readsOfState(refused(cut)), key);
  const startOnly = { cut: { part: "text", total: 20_000 } };
  expect(back(startOnly)).toEqual([]);
  // It stands in one place meanwhile, never in none.
  expect(thread(refused(startOnly))?.messages.map(({ text }) => text)).toEqual(["Start work"]);
  expect(back({})).toHaveLength(1);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ? { about: item.from.about } → ? {}
it("PJ-WORDSBACK-AIM: Messages taken back by one Stop go back oldest first, each with the Draft it was aimed at; breaks: a fix asked of a Draft comes back as plain words and its next send names no Draft", () => {
  const stopped = {
    kind: "stopped" as const,
    by: { kind: "person" as const, subject: "user-ada" },
  };
  const run2 = "thread-ada/r/2";
  const run3 = "thread-ada/r/3";
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, { end: stopped, admittedAt: null, startedAt: null }),
      engineRun("thread-ada", 3, { end: stopped, admittedAt: null, startedAt: null }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem(run2, 1, "Also the header", { delivery: { state: "refused", at: null } }),
      personItem(run3, 1, "Fix its check", {
        delivery: { state: "refused", at: null },
        from: { kind: "aimed", about },
      }),
    ],
    header: { latestRunId: run3 as never },
  });
  expect(engineWordsBack.derive(readsOfState(state), key)).toEqual([
    { messageId: `send-${run2}-1`, text: "Also the header", withdrawn: true, attachments: [] },
    { messageId: `send-${run3}-1`, text: "Fix its check", withdrawn: true, about, attachments: [] },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(from.take === undefined ? {} : { taskTake: from.take }), → ...{},
it("PJ-BRIEFTAKE: A task's brief gives its message the take it came with; breaks: the card's Mark done cannot name its take", () => {
  const state = held({
    runs: [engineRun("thread-ada", 1)],
    items: [
      personItem(run1, 1, "Count the guestbook entries", {
        from: { kind: "task", taskId: "task-1", take: 41 },
      }),
    ],
  });
  expect(thread(state)?.messages[0]).toMatchObject({ taskId: "task-1", taskTake: 41 });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | item.delivery.inTurn !== true && started !== null → item.delivery.inTurn !== true && started === null
it("PJ168: A message whose own run started waits no more though its delivery still says queued: it stands where its run started, never as waiting; breaks: a Board brief into an idle Mate stands as next under its own run's card, then jumps above it", () => {
  const state = held({
    runs: [
      engineRun("thread-ada", 1, {
        state: "running",
        end: null,
        endedAt: null,
        startedAt: ms(1_760_000_000_500),
      }),
    ],
    items: [
      personItem(run1, 1, "Count the guestbook entries", {
        from: { kind: "task", taskId: "task-1" },
        delivery: { state: "queued", at: null },
      }),
    ],
  });
  const message = thread(state)?.messages[0] as
    | { readonly queued?: true; readonly createdAt: string }
    | undefined;
  expect(message?.queued).toBeUndefined();
  expect(message?.createdAt).toBe("2025-10-09T08:53:20.500Z");
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | || run.end.by.kind === "mate") && run.admittedAt === null)); → || run.end.by.kind === "mate")));
it("PJ-WITHDRAWN: A message taken back while it waited draws no message and no card, the turn before stays the latest, and its words go back to the composer; one stopped once admitted stays", () => {
  const run2 = "thread-ada/r/2";
  const stopped = {
    kind: "stopped" as const,
    by: { kind: "person" as const, subject: "user-ada" },
  };
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, { end: stopped, admittedAt: null, startedAt: null }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem(run2, 1, "Also the header", { delivery: { state: "refused", at: null } }),
    ],
    header: { latestRunId: run2 as never },
  });
  expect(thread(state)?.messages.map((message) => message.text)).toEqual(["Fix the footer"]);
  expect(thread(state)?.latestTurn?.turnId).toBe(run1);
  expect(Object.keys(engineRunCards.derive(readsOfState(state), key) ?? {})).toEqual([run1]);
  expect(engineWordsBack.derive(readsOfState(state), key)).toEqual([
    { messageId: `send-${run2}-1`, text: "Also the header", withdrawn: true, attachments: [] },
  ]);
  const admitted = held({
    runs: [engineRun("thread-ada", 1, { end: stopped, startedAt: null })],
    items: [personItem(run1, 1, "Fix the footer", { delivery: { state: "refused", at: null } })],
  });
  expect(thread(admitted)?.messages.map((message) => message.text)).toEqual(["Fix the footer"]);
  expect(engineWordsBack.derive(readsOfState(admitted), key)).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | (run.end.by.kind === "person" || run.end.by.kind === "mate") && → run.end.by.kind === "person" &&
it("PJ-NOTICE-SETTLED: A notice settled before its Mate read it draws no card, and the answer before it stays the latest turn; breaks: the conversation says the Mate didn't start under its finished answer", () => {
  const run2 = "thread-ada/r/2";
  const by = { kind: "mate" as const, messageId: "message-1", ownerUserId: "user-ada" };
  const about = { appId: "app-1", repo: "app", number: 60, branch: "fix", head: "a".repeat(40) };
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, {
        end: { kind: "stopped", by },
        queuedAt: ms(1_760_000_009_000),
        endedAt: ms(1_760_000_019_000),
        admittedAt: null,
        startedAt: null,
      }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem(run2, 1, "Merged #60", {
        from: {
          kind: "mate",
          message: {
            id: "message-1",
            kind: "notice",
            about: { ...about, conflict: { version: 1, paths: ["a.txt"] } },
            settled: "merged",
          },
        } as never,
      }),
    ],
    header: { latestRunId: run2 as never },
  });
  expect(thread(state)?.latestTurn?.turnId).toBe(run1);
  expect(Object.keys(engineRunCards.derive(readsOfState(state), key) ?? {})).toEqual([run1]);
  expect(engineWordsBack.derive(readsOfState(state), key)).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(from.crewRefused === undefined ? {} : { crewRefused: from.crewRefused }), → ...{},
it("PJ-TASK-NOTTAKEN: A task's brief carries why the crew its Take named did not take it; breaks: the card that heads the task cannot say why the Mate does it alone", () => {
  const crewRefused = { crewId: "crew2", crew: "Color", reason: "off-main" } as const;
  const state = held({
    runs: [engineRun("thread-ada", 1)],
    items: [
      personItem(run1, 1, "Brief", {
        from: {
          kind: "task",
          taskId: "t1",
          source: { kind: "board", putBy: "ana", title: "Fix the footer" },
          crewRefused,
        },
      }),
    ],
  });
  expect(thread(state)?.messages[0]).toMatchObject({ taskId: "t1", crewRefused });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | (run.end.by.kind === "engine" && run.principal.kind === "mate") → false
it("PJ-NOTICE-HELD: HQ's notice the engine sent back to wait as its turn came draws no card, and the answer before it stays the latest turn; breaks: a repair nobody asks for now reads as a turn that failed to start", () => {
  const run2 = "thread-ada/r/2";
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, {
        end: { kind: "stopped", by: { kind: "engine" } },
        principal: { kind: "mate", messageId: "message-1", ownerUserId: "user-ada" },
        queuedAt: ms(1_760_000_009_000),
        endedAt: ms(1_760_000_019_000),
        startedAt: null,
      }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem(run2, 1, "The accepted version of #60 clashes with main", {
        delivery: { state: "refused", at: null },
        from: {
          kind: "mate",
          message: {
            id: "message-1",
            kind: "notice",
            about: {
              appId: "app-1",
              repo: "app",
              number: 60,
              branch: "fix",
              head: "a".repeat(40),
              conflict: { version: 1, paths: ["a.txt"] },
            },
          },
        } as never,
      }),
    ],
    header: { latestRunId: run2 as never },
  });
  expect(thread(state)?.latestTurn?.turnId).toBe(run1);
  expect(Object.keys(engineRunCards.derive(readsOfState(state), key) ?? {})).toEqual([run1]);
  expect(thread(state)?.messages.map(({ text }) => text)).toEqual(["Fix the footer"]);
  expect(engineWordsBack.derive(readsOfState(state), key)).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (run?.state === "queued") return "queued"; → if (run?.state !== "ended") return "queued";
it("PJ-QUEUED-WAITS: A message reads queued only while its run waits in the queue; once admitted, while the Mate saves its snapshot and starts its session, it waits no more", () => {
  const waiting = { delivery: { state: "queued" as const, at: null } };
  const queued = held({
    runs: [
      engineRun("thread-ada", 1, { state: "running", end: null, endedAt: null }),
      engineRun("thread-ada", 2, {
        state: "queued",
        end: null,
        admittedAt: null,
        startedAt: null,
        endedAt: null,
      }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem("thread-ada/r/2", 1, "Also", waiting),
    ],
  });
  const admitted = held({
    runs: [
      engineRun("thread-ada", 1, { state: "admitted", end: null, startedAt: null, endedAt: null }),
    ],
    items: [personItem(run1, 1, "Fix the footer", waiting)],
  });
  const queuedOf = (state: AccountState) =>
    thread(state)?.messages.map((message) => (message as { readonly queued?: true }).queued);
  expect(queuedOf(queued)).toEqual([undefined, true]);
  expect(queuedOf(admitted)).toEqual([undefined]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(movedHere.has(item.id as string) → ...(!movedHere.has(item.id as string)
it("PJ-MOVED-BY-AGENT: A queued message the agent moved out of its turn as a separate task says the agent moved it; one the person sent while it worked says nothing of the kind; breaks: the queued line gives a person's message the agent's reason, or the agent's move reads as the person's", () => {
  const run2 = "thread-ada/r/2";
  const run3 = "thread-ada/r/3";
  const waiting = { delivery: { state: "queued" as const, at: null } };
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { state: "running", end: null, endedAt: null }),
      engineRun("thread-ada", 2, { state: "queued", end: null, startedAt: null, endedAt: null }),
      engineRun("thread-ada", 3, { state: "queued", end: null, startedAt: null, endedAt: null }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem(run1, 2, "Also write the blog post", {
        delivery: { state: "steered", at: null },
        movedTo: `${run2}/i/1` as never,
      }),
      personItem(run2, 1, "Also write the blog post", waiting),
      personItem(run3, 1, "Then the logo", waiting),
    ],
  });
  expect(
    thread(state)
      ?.messages.filter((message) => (message as { readonly queued?: true }).queued === true)
      .map((message) => [
        message.text,
        (message as { readonly movedByAgent?: true }).movedByAgent ?? null,
      ]),
  ).toEqual([
    ["Also write the blog post", true],
    ["Then the logo", null],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (item.movedTo !== undefined && item.delivery.state !== "steered") return null; → if (item.movedTo !== undefined && item.delivery.state === "steered") return null;
it("PJ-SENT-AGAIN: A message whose session ended before the agent read it stands once, as its sender's own message waiting for a turn, with no word of the agent moving it; breaks: it stands twice, or the unread copy reads as sent into the ended turn", () => {
  const run2 = "thread-ada/r/2";
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, { state: "queued", end: null, startedAt: null, endedAt: null }),
    ],
    items: [
      personItem(run1, 1, "Fix the footer"),
      personItem(run1, 2, "Also the logo", {
        delivery: { state: "unknown", at: 5_000 },
        movedTo: `${run2}/i/1` as never,
      }),
      personItem(run2, 1, "Also the logo", { delivery: { state: "queued", at: null } }),
    ],
  });
  expect(
    thread(state)
      ?.messages.filter((message) => message.text === "Also the logo")
      .map((message) => {
        const { queued, movedByAgent } = message as {
          readonly queued?: true;
          readonly movedByAgent?: true;
        };
        return { queued, movedByAgent };
      }),
  ).toEqual([{ queued: true, movedByAgent: undefined }]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | (item.kind === "person" ? item.first?.seq : undefined) ?? item.seq → item.seq
it("PJ-SENT-AGAIN-PLACE: A message that goes again after a restart stands where it was first sent, before one sent since, and both go back to the composer in that order; breaks: the restart turns the conversation around", () => {
  const run2 = "thread-ada/r/2";
  const run3 = "thread-ada/r/3";
  const waits = { state: "queued", end: null, startedAt: null, endedAt: null } as const;
  const sentAt = 1_760_000_000_000;
  const cut = engineRun("thread-ada", 1, {
    endedAt: sentAt + 9,
    end: { kind: "cut-by-restart", continuation: null } as never,
  });
  const items = (delivery: "queued" | "refused") => [
    personItem(run1, 1, "Fix the footer", { at: sentAt }),
    personItem(run1, 2, "Also the logo", {
      at: sentAt + 1,
      delivery: { state: "unknown", at: sentAt + 9 },
      movedTo: `${run3}/i/1` as never,
    }),
    personItem(run2, 1, "Now the header", {
      seq: 3,
      at: sentAt + 2,
      delivery: { state: delivery, at: null },
    }),
    personItem(run3, 1, "Also the logo", {
      seq: 4,
      at: sentAt + 9,
      first: { seq: 2, at: sentAt + 1 },
      delivery: { state: delivery, at: null },
    }),
  ];
  const state = held({
    runs: [
      cut,
      engineRun("thread-ada", 2, { ...waits, queuedAt: sentAt + 2 }),
      engineRun("thread-ada", 3, { ...waits, queuedAt: sentAt + 9 }),
    ],
    items: items("queued"),
  });
  expect(
    thread(state)?.messages.map(({ text, createdAt }) => [text, Date.parse(createdAt) - sentAt]),
  ).toEqual([
    ["Fix the footer", 0],
    ["Also the logo", 1],
    ["Now the header", 2],
  ]);
  const refused = {
    state: "ended",
    startedAt: null,
    end: {
      kind: "failed",
      reason: "Claude's sign-in has expired.",
      next: null,
      admission: { loginId: "claude-code", reason: "expired-login" },
    },
  } as const;
  const back = held({
    runs: [cut, engineRun("thread-ada", 2, refused), engineRun("thread-ada", 3, refused)],
    items: items("refused"),
  });
  expect(engineWordsBack.derive(readsOfState(back), key).map(({ text }) => text)).toEqual([
    "Also the logo",
    "Now the header",
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(item.delivery.takenAt === undefined ? {} : { takenAt: iso(item.delivery.takenAt) }), → ...{},
it("PJ-STEER-TAKEN: A message steered into a running turn carries the time its agent's model took it, once the engine recorded one, and a message the agent moved behind the turn says it moved; one not yet taken carries no time; breaks: the card says Read with no time, or never says Read", () => {
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const state = held({
    runs: [engineRun("thread-ada", 1, { state: "running", end: null, endedAt: null })],
    items: [
      personItem(run1, 1, "Survey the workspace", { at: T }),
      personItem(run1, 2, "How long?", {
        at: T + 1_000,
        delivery: { state: "steered", at: T + 1_000, takenAt: T + 40_000 } as never,
      }),
      personItem(run1, 3, "And the uptime", {
        at: T + 2_000,
        delivery: { state: "steered", at: T + 2_000 },
      }),
      personItem(run1, 4, "Write a poem", {
        at: T + 3_000,
        delivery: { state: "steered", at: T + 3_000 },
        movedTo: "thread-ada/r/2/i/1" as never,
      }),
    ],
  });
  const of = (text: string) =>
    thread(state)?.messages.find((message) => message.text === text) as
      | { readonly createdAt: string; readonly takenAt?: string; readonly movedBehind?: true }
      | undefined;
  const asked = of("How long?");
  expect(Date.parse(asked?.takenAt ?? "") - Date.parse(asked?.createdAt ?? "")).toBe(39_000);
  expect(of("And the uptime")?.takenAt).toBeUndefined();
  expect(of("Write a poem")?.movedBehind).toBe(true);
  expect(of("And the uptime")?.movedBehind).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | : item.delivery.state === "refused" || item.delivery.state === "unknown" → : item.delivery.state === "never" || item.delivery.state === "unknown"
it("PJ-STEER-REFUSED: A message whose steer never reached its agent carries refused with the driver's reason, one of unknown arrival carries unknown, and one steered carries neither; breaks: a refused message reads as waiting for the agent or as sent", () => {
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const state = held({
    runs: [engineRun("thread-ada", 1, { state: "running", end: null, endedAt: null })],
    items: [
      personItem(run1, 1, "Survey the workspace", { at: T }),
      personItem(run1, 2, "Use pnpm", {
        at: T + 1_000,
        delivery: { state: "refused", at: T + 2_000, why: "The session ended." } as never,
      }),
      personItem(run1, 3, "And the uptime", {
        at: T + 3_000,
        delivery: { state: "unknown", at: T + 4_000 },
      }),
      personItem(run1, 4, "How long?", {
        at: T + 5_000,
        delivery: { state: "steered", at: T + 5_000 },
      }),
    ],
  });
  const of = (text: string) =>
    (
      thread(state)?.messages.find((message) => message.text === text) as
        | { readonly notDelivered?: unknown }
        | undefined
    )?.notDelivered;
  expect(of("Use pnpm")).toEqual({ state: "refused", why: "The session ended." });
  expect(of("And the uptime")).toEqual({ state: "unknown" });
  expect(of("How long?")).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | stream.fault?.outcome === "authoritative-denial"; → stream.fault?.outcome === "definitive-refusal";
it("PJ73: An engine conversation shows nothing it held while its Mate withholds access", () => {
  const scope = engineConversationScopes(key).item;
  const state = held({ runs: [engineRun("thread-ada", 1)] }, [
    { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
    {
      kind: "stream",
      key: scope,
      now: 0,
      event: {
        kind: "fault",
        jitter: 0,
        fault: { outcome: "authoritative-denial", message: "No longer yours." },
      },
    },
  ]);
  expect(engineThread.derive(readsOfState(state), key).data).toEqual(Option.none());
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const onCard = (run: RunRecord) => rootOf(run).id === card; → const onCard = (run: RunRecord) => run.id === card;
it("PJ74: Stop on a card that a continuing run shares ends the run that works", () => {
  const state = held({
    runs: [
      engineRun("thread-ada", 1),
      engineRun("thread-ada", 2, {
        joins: run1 as never,
        trigger: { kind: "wake", cause: "self", wakeId: null } as never,
        state: "running",
        end: null,
        endedAt: null,
      }),
    ],
  });
  expect(thread(state)?.session?.activeTurnId).toBe(run1);
  expect(engineStopTarget(readsOfState(state), key, run1)).toBe("thread-ada/r/2");
  expect(engineStopTarget(readsOfState(state), key, "thread-ada/r/9")).toBe("thread-ada/r/9");
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const active = runs.find((run) => run.id === activeId); → const active = runs.findLast((run) => run.state !== "ended");
it("PJ107: A message queued behind a working run leaves the working run the turn Stop ends; breaks: Stop withdraws the queued message while the work it should stop goes on", () => {
  const working = engineRun("thread-ada", 1, { state: "running", end: null, endedAt: null });
  const state = held({
    runs: [
      working,
      engineRun("thread-ada", 2, {
        state: "queued",
        end: null,
        endedAt: null,
        startedAt: null,
        queuedAt: (working.startedAt ?? 0) + 500,
      }),
    ],
  });
  expect(thread(state)?.latestTurn).toMatchObject({ turnId: run1, state: "running" });
  expect(thread(state)?.session).toMatchObject({ status: "running", activeTurnId: run1 });
  expect(engineStopTarget(readsOfState(state), key, run1)).toBe(run1);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       const storyAt = iso(place?.at ?? personStoryAt({ ...item, delivery }) ?? item.at); →       const storyAt = iso(personStoryAt({ ...item, delivery }) ?? item.at);
it("PJ187: A message queued behind a working run draws its run on that run's card until that run ends with an answer; then its run is a card of its own under the answer, and the message heads that card where its turn begins; breaks: the working card stands above a finished answer and its asks, or the message stands above an answer that never read it while its own turn's head stands alone below", () => {
  const run2 = "thread-ada/r/2";
  const first = engineRun("thread-ada", 1);
  const items = [
    personItem(run1, 1, "Look into the component catalogue"),
    personItem(run2, 1, "Add some state tracking too", { at: (first.startedAt ?? 0) + 500 }),
    noteItem(run1, 2, "Here is the analysis.", { at: (first.startedAt ?? 0) + 900 }),
  ];
  const queued = { queuedAt: (first.startedAt ?? 0) + 500 };
  const working = held({
    runs: [
      { ...first, state: "running", turnState: "running", end: null, endedAt: null },
      engineRun("thread-ada", 2, { ...queued, state: "queued", startedAt: null, endedAt: null }),
    ],
    items,
  });
  const answered = held({
    runs: [
      engineRun("thread-ada", 1, {
        summary: { items: 2, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        ...queued,
        startedAt: (first.endedAt ?? 0) + 3,
        state: "running",
        end: null,
        endedAt: null,
      }),
    ],
    items,
  });
  const cards = (state: AccountState) =>
    Object.entries(engineRunCards.derive(readsOfState(state), key) ?? {}).map(([card, held]) => [
      card,
      held.runs.map((run) => run.id),
    ]);
  expect(cards(working)).toEqual([[run1, [run1, run2]]]);
  expect(cards(answered)).toEqual([
    [run1, [run1]],
    [run2, [run2]],
  ]);
  const story = (state: AccountState) =>
    [...(thread(state)?.messages ?? [])]
      .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
      .map((message) => [message.text, message.turnId]);
  // It says when it was sent too: what changed while it waited came after that.
  const waited = thread(answered)?.messages.find(
    ({ text }) => text === "Add some state tracking too",
  );
  expect(Date.parse((waited as { readonly sentAt?: string } | undefined)?.sentAt ?? "")).toBe(
    (first.startedAt ?? 0) + 500,
  );
  expect(story(answered)).toEqual([
    ["Look into the component catalogue", run1],
    ["Here is the analysis.", run1],
    ["Add some state tracking too", run2],
  ]);
  expect(thread(answered)?.session?.activeTurnId).toBe(run2);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       if (taker !== undefined) steeredPast.set(item.id, { at: takenAt, runId: taker.id }); →       if (false) steeredPast.set(item.id, { at: takenAt, runId: taker.id });
it("PJ-STEERED-NO-CLAIM: A message steered into a turn that ended with no word from the engine that the agent took it, and no unread mark, stays in its turn where it was sent, whether or not the agent did anything after it and whatever turn began next; the agent's pickup time is what says it was read; breaks: item order or a later turn passes for the agent having read it", () => {
  const run2 = "thread-ada/r/2";
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const ended = T + 10_000;
  const asked = "Why does the build say 32 vCPUs here?";
  const steered = (takenAt?: number) =>
    personItem(run1, 3, asked, {
      at: ended - 700,
      delivery: {
        state: "steered",
        at: ended - 700,
        ...(takenAt === undefined ? {} : { takenAt }),
      } as never,
    });
  const items = [
    personItem(run1, 1, "Rebuild the site", { at: T }),
    noteItem(run1, 2, "My part is done; checking the build next.", { at: T + 9_000 }),
    steered(),
  ];
  const first = engineRun("thread-ada", 1, {
    endedAt: ended,
    summary: { items: 3, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 3 },
  });
  const next = engineRun("thread-ada", 2, {
    trigger: { kind: "wake", cause: "compaction", wakeId: null },
    joins: run1 as never,
    queuedAt: ended,
    admittedAt: ended,
    startedAt: ended + 1_200,
    state: "running",
    end: null,
    endedAt: null,
  });
  const story = (state: AccountState) =>
    [...(thread(state)?.messages ?? [])]
      .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
      .map((message) => [message.text, message.turnId, Date.parse(message.createdAt)]);
  const where = [asked, run1, ended - 700];
  // A later turn began: it does not say it read the message.
  const later = held({
    runs: [first, next],
    items: [
      ...items,
      noteItem(run2, 1, "Builds run on their own machine.", { seq: 4, at: ended + 2_000 }),
    ],
  });
  expect(story(later).find(([text]) => text === asked)).toEqual(where);
  // Nothing began since, nothing of the agent's after it: where it was sent.
  expect(story(held({ runs: [first], items })).find(([text]) => text === asked)).toEqual(where);
  const of = (state: AccountState) =>
    thread(state)?.messages.find((message) => message.text === asked) as
      | { readonly takenAt?: string; readonly stoppedUnread?: unknown }
      | undefined;
  expect(of(later)?.takenAt).toBeUndefined();
  expect(of(later)?.stoppedUnread).toBeUndefined();
  // Taken, as the driver told the engine: that is the read.
  const taken = held({ runs: [first], items: [...items.slice(0, 2), steered(ended - 300)] });
  expect(Date.parse(of(taken)?.takenAt ?? "")).toBe(ended - 300);
  expect(story(taken).find(([text]) => text === asked)).toEqual(where);
  // Taken after its turn ended, by the next turn (Claude, a message that came as the turn
  // ended): it stands in the turn that took it, when it took it.
  const taker = engineRun("thread-ada", 2, {
    queuedAt: ended + 1_000,
    admittedAt: ended + 1_000,
    startedAt: ended + 1_200,
    state: "running",
    end: null,
    endedAt: null,
  });
  const late = held({
    runs: [first, taker],
    items: [...items.slice(0, 2), steered(ended + 1_500)],
  });
  expect(story(late).find(([text]) => text === asked)).toEqual([asked, run2, ended + 1_500]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       stoppedIn: run.id, →
it("PJ-STOPPED-UNREAD: A message the engine marked unread at a Stop stands alone under the stopped card, marked unread with its turn and item, who pressed that Stop and whether it may still be taken back, even when the agent did something after it and a later turn began; an unmarked one stays where it was sent; taken back it is drawn nowhere and its words go back; breaks: the stopped turn's message reads as read or as one the Mate reads at its next step, or its buttons stay after a later run lapsed it", () => {
  const run2 = "thread-ada/r/2";
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const ended = T + 10_000;
  const asked = "And the docs";
  const unread = (mark: "waits" | "lapsed" | undefined) =>
    personItem(run1, 2, asked, {
      at: ended - 3_000,
      delivery: {
        state: "steered",
        at: ended - 3_000,
        ...(mark === undefined ? {} : { unread: mark }),
      } as never,
    });
  const first = engineRun("thread-ada", 1, {
    endedAt: ended,
    end: { kind: "stopped", by: { kind: "person", subject: "ana" } } as never,
  });
  const later = engineRun("thread-ada", 2, {
    queuedAt: ended + 60_000,
    admittedAt: ended + 60_000,
    startedAt: ended + 61_000,
    state: "running",
    end: null,
    endedAt: null,
  });
  const head = personItem(run1, 1, "Rebuild the site", { at: T });
  // The model wrote on after it arrived, before the Stop: the order alone would say read.
  const after = noteItem(run1, 3, "Checking the build.", { at: ended - 1_000 });
  const of = (state: AccountState) =>
    thread(state)?.messages.find((message) => message.text === asked) as
      | {
          readonly turnId: string | null;
          readonly createdAt: string;
          readonly stoppedUnread?: unknown;
        }
      | undefined;
  const waits = held({ runs: [first], items: [head, unread("waits"), after] });
  expect(of(waits)?.turnId).toBeNull();
  expect(Date.parse(of(waits)?.createdAt ?? "")).toBe(ended);
  expect(of(waits)?.stoppedUnread).toEqual({
    runId: run1,
    itemId: `${run1}/i/2`,
    waits: true,
    by: "ana",
  });
  const lapsed = held({
    runs: [first, later],
    items: [
      head,
      unread("lapsed"),
      after,
      personItem(run2, 1, "Now the footer", { at: ended + 60_000 }),
    ],
  });
  expect(of(lapsed)?.turnId).toBeNull();
  expect(of(lapsed)?.stoppedUnread).toEqual({
    runId: run1,
    itemId: `${run1}/i/2`,
    waits: false,
    by: "ana",
  });
  // Unmarked (an older record, or an agent that reports no pickup): where it was sent, no claim.
  const unmarked = held({ runs: [first], items: [head, unread(undefined), after] });
  expect(of(unmarked)?.stoppedUnread).toBeUndefined();
  expect(of(unmarked)?.turnId).toBe(run1);
  const back = held({
    runs: [first],
    items: [head, { ...unread("waits"), takenBack: true } as never],
  });
  expect(of(back)).toBeUndefined();
  expect(engineWordsBack.derive(readsOfState(back), key)).toMatchObject([
    { text: asked, withdrawn: true, pressed: true },
  ]);
  // Sent to be put on the Board: its words go back as the person wrote them, `/board` first.
  const boardBack = held({
    runs: [first],
    items: [
      head,
      { ...unread("waits"), from: { kind: "aimed", board: true }, takenBack: true } as never,
    ],
  });
  expect(engineWordsBack.derive(readsOfState(boardBack), key)).toMatchObject([
    { text: asked, withdrawn: true, forBoard: true },
  ]);
});

type Standing = Partial<
  Record<
    | "waitsFor"
    | "delivered"
    | "inTurn"
    | "pickupUnreported"
    | "takenAt"
    | "queued"
    | "movedBehind"
    | "movedByAgent"
    | "stoppedUnread"
    | "notDelivered",
    unknown
  >
>;
const standingOf = (state: AccountState, text: string) =>
  (thread(state)?.messages.filter((message) => message.role === "user" && message.text === text) ??
    []) as ReadonlyArray<Standing>;

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |     const wait = waits.get(runId) ?? waits.get(turnRun); →     const wait = waits.get(runId);
it("PJ-LINE-WAITS: A message its agent does not have carries what the header says it waits for, one folded into another's turn that turn's reason, one the header names no reason for only that none is said; one whose run began carries none, and an older engine's says nothing; breaks: a message waiting on a limit reads as behind the work, or one already with its agent as waiting", () => {
  const waiting = (n: number, more: object = {}) =>
    engineRun("thread-ada", n, {
      state: "queued",
      admittedAt: null,
      startedAt: null,
      endedAt: null,
      end: null,
      ...more,
    });
  const asked = (n: number, text: string) =>
    personItem(`thread-ada/r/${n}`, 1, text, { delivery: { state: "queued", at: null } as never });
  const runs = [
    engineRun("thread-ada", 1),
    waiting(2),
    waiting(3),
    waiting(4, { state: "ended", end: { kind: "folded", into: "thread-ada/r/2" }, endedAt: 5 }),
  ];
  const items = [
    personItem(run1, 1, "first"),
    asked(2, "limited"),
    asked(3, "unexplained"),
    asked(4, "folded"),
  ];
  const until = Date.parse("2026-12-30T21:00:00.000Z");
  const said = held({
    runs,
    items,
    header: { waits: [{ runId: "thread-ada/r/2", on: "limit", until }] as never },
  });
  const limit = { on: "limit", until: "2026-12-30T21:00:00.000Z" };
  expect(standingOf(said, "limited")[0]?.waitsFor).toEqual(limit);
  expect(standingOf(said, "folded")[0]?.waitsFor).toEqual(limit);
  expect(standingOf(said, "unexplained")[0]?.waitsFor).toEqual({ on: "unsaid" });
  expect(standingOf(said, "first")[0]).toMatchObject({ delivered: true });
  expect(standingOf(said, "first")[0]?.waitsFor).toBeUndefined();
  expect(standingOf(held({ runs, items }), "limited")[0]?.waitsFor).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |         item.delivery.state === "queued" && item.delivery.inTurn !== true && started !== null →         item.delivery.state === "queued" && started !== null
it("PJ-LINE-TAKEN: A message sent into a turn is with its agent only once the agent reports taking it: untold, an agent that reports is waited on and one that does not is never; one whose words wait to enter the agent's own turn is not delivered though that turn began; a Stop's unread one stays unread; one moved behind its turn is one queued message beside its mark, with no second reading of it; breaks: a page says read or promises a read nobody reports, or offers a moved message to be sent twice", () => {
  const live = { state: "running", turnState: "running", endedAt: null, end: null } as const;
  const sentWith = (delivery: object, more: object = {}) =>
    personItem(run1, 2, "And the docs", { delivery: delivery as never, ...more });
  const standing = (delivery: object, steerTaken: boolean | undefined, run: object = live) =>
    standingOf(
      held({
        runs: [engineRun("thread-ada", 1, run)],
        items: [personItem(run1, 1, "first"), sentWith(delivery)],
        header: {
          waits: [],
          session: {
            driver: "codex",
            model: null,
            steer: true,
            ...(steerTaken === undefined ? {} : { steerTaken }),
          },
        } as never,
      }),
      "And the docs",
    )[0]!;
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const untold = standing({ state: "steered", at: T + 10 }, undefined);
  expect(untold.pickupUnreported).toBe(true);
  expect(untold.delivered).toBeUndefined();
  expect(untold.takenAt).toBeUndefined();
  expect(standing({ state: "steered", at: T + 10 }, true).pickupUnreported).toBeUndefined();
  const taken = standing({ state: "steered", at: T + 10, takenAt: T + 20 }, undefined);
  expect(taken.takenAt).toBeDefined();
  expect(taken.pickupUnreported).toBeUndefined();
  const outside = standing({ state: "queued", at: null, inTurn: true }, true);
  expect(outside).toMatchObject({ inTurn: true });
  expect(outside.delivered).toBeUndefined();
  expect(outside.waitsFor).toBeUndefined();
  const stopped = standing({ state: "steered", at: T + 10, unread: "waits" }, true, {
    end: { kind: "stopped", by: { kind: "person", subject: "ana" } },
  });
  expect(stopped.stoppedUnread).toMatchObject({ waits: true });
  expect(stopped.delivered).toBeUndefined();
  // The move races the turn's end: the mark in the turn and its copy, which alone waits.
  const moved = standingOf(
    held({
      runs: [
        engineRun("thread-ada", 1, live),
        engineRun("thread-ada", 2, {
          state: "queued",
          admittedAt: null,
          startedAt: null,
          endedAt: null,
          end: null,
        }),
      ],
      items: [
        personItem(run1, 1, "first"),
        sentWith({ state: "steered", at: T + 10 }, { movedTo: "thread-ada/r/2/i/1" }),
        personItem("thread-ada/r/2", 1, "And the docs", {
          delivery: { state: "queued", at: null } as never,
        }),
      ],
      header: { waits: [{ runId: "thread-ada/r/2", on: "work", until: null }] } as never,
    }),
    "And the docs",
  );
  expect(moved.filter((one) => one.movedBehind === true)).toHaveLength(1);
  expect(moved.filter((one) => one.queued === true)).toEqual([
    expect.objectContaining({ movedByAgent: true, waitsFor: { on: "work" } }),
  ]);
  expect(moved.some((one) => one.notDelivered !== undefined)).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |         ? waitsBehind(run) →         ? queuedBehind(runs, run)
it("PJ-QUEUE-ORDER: Two messages queued behind a working turn keep their order once that turn answers: the first heads the run that took it, the second waits behind that run, under its head and a line of its card, and after that run answers it stands under that answer; breaks: the message still waiting jumps above the one taken before it, under an answer a later turn already followed", () => {
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const run2 = "thread-ada/r/2";
  const run3 = "thread-ada/r/3";
  const sec = (n: number) => T + n * 1000;
  const items = [
    personItem(run1, 1, "Fix the header", { at: sec(0), seq: 1 }),
    personItem(run2, 1, "Also the footer", { at: sec(2), seq: 2 }),
    personItem(run3, 1, "And the logo", {
      at: sec(4),
      seq: 3,
      delivery: { state: "queued", at: null },
    }),
    noteItem(run1, 2, "Header fixed.", { at: sec(9), seq: 4 }),
  ];
  const working = engineRun("thread-ada", 1, {
    endedAt: sec(10),
    summary: { items: 2, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 2 },
  });
  const waiting = engineRun("thread-ada", 3, {
    queuedAt: sec(4),
    state: "queued",
    admittedAt: null,
    startedAt: null,
    endedAt: null,
    end: null,
  });
  const taken = held({
    runs: [
      working,
      engineRun("thread-ada", 2, {
        queuedAt: sec(2),
        admittedAt: sec(11),
        startedAt: sec(11),
        state: "running",
        end: null,
        endedAt: null,
      }),
      waiting,
    ],
    items,
  });
  const answered = held({
    runs: [
      working,
      engineRun("thread-ada", 2, {
        queuedAt: sec(2),
        admittedAt: sec(11),
        startedAt: sec(11),
        endedAt: sec(20),
        summary: { items: 2, calls: {}, answerItemId: `${run2}/i/2` as never, lastItemSeq: 2 },
      }),
      waiting,
    ],
    items: [...items, noteItem(run2, 2, "Footer done.", { at: sec(19), seq: 5 })],
  });
  const story = (state: AccountState) =>
    [...(thread(state)?.messages ?? [])]
      .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt))
      .map((message) => [message.text, message.turnId]);
  expect(story(taken)).toEqual([
    ["Fix the header", run1],
    ["Header fixed.", run1],
    ["Also the footer", run2],
    ["And the logo", run2],
  ]);
  expect(story(answered)).toEqual([
    ["Fix the header", run1],
    ["Header fixed.", run1],
    ["Also the footer", run2],
    ["Footer done.", run2],
    ["And the logo", run3],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |     return { ...place, at: place.at + before }; →     return place;
it("PJ-FOLD-ORDER: Two messages queued behind a working turn and folded into one run when it answered stand in the order they were sent, the first first; breaks: both stand at the run's start and the conversation draws the second above the first", () => {
  const T = engineRun("thread-ada", 1).startedAt ?? 0;
  const run2 = "thread-ada/r/2";
  const run3 = "thread-ada/r/3";
  const sec = (n: number) => T + n * 1000;
  const state = held({
    runs: [
      engineRun("thread-ada", 1, {
        endedAt: sec(10),
        summary: { items: 2, calls: {}, answerItemId: `${run1}/i/2` as never, lastItemSeq: 2 },
      }),
      engineRun("thread-ada", 2, {
        queuedAt: sec(2),
        admittedAt: null,
        startedAt: null,
        endedAt: sec(11),
        end: { kind: "folded", into: run3 as never },
      }),
      engineRun("thread-ada", 3, {
        queuedAt: sec(4),
        admittedAt: sec(11),
        startedAt: sec(11),
        state: "running",
        end: null,
        endedAt: null,
      }),
    ],
    items: [
      personItem(run1, 1, "Fix the header", { at: sec(0), seq: 1 }),
      personItem(run2, 1, "Also the footer", { at: sec(2), seq: 2 }),
      personItem(run3, 1, "And the logo", { at: sec(4), seq: 3 }),
      noteItem(run1, 2, "Header fixed.", { at: sec(9), seq: 4 }),
    ],
  });
  const at = (text: string) =>
    Date.parse(thread(state)?.messages.find((message) => message.text === text)?.createdAt ?? "");
  expect(at("Header fixed.")).toBeLessThan(at("Also the footer"));
  expect(at("Also the footer")).toBeLessThan(at("And the logo"));
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const status = header?.runStatus === "unknown" ? "stopped" : (header?.runStatus ?? "stopped"); → const status = header?.runStatus === "unknown" ? "stopped" : (header?.runStatus ?? "running");
it("PJ106: A missing or unknown run verdict from the server reads stopped, and no turn is guessed from the run records; breaks: a conversation on a Mate that does not say its run state reads as working, with a Stop that ends nothing", () => {
  for (const runStatus of [undefined, "unknown"] as const) {
    const view = thread(
      held({
        runs: [engineRun("thread-ada", 1, { state: "running", end: null, endedAt: null })],
        header: { runStatus, activeRunId: null, latestRunId: null },
      }),
    );
    expect([view?.session?.status, view?.session?.activeTurnId, view?.latestTurn]).toEqual([
      "stopped",
      null,
      null,
    ]);
  }
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | settled && run.turnState === "error" ? "interrupted" → settled && run.turnState === "error" ? "error"
it("PJ-REPAIRED: An open conversation whose last run broke off reads broken while its header says so, and rests with no error once the header reads ready; breaks: a Mate reads Work stopped in its open conversation over a clash that was repaired", () => {
  const end = { kind: "failed", reason: "No subscription.", next: null } as const;
  const runs = [engineRun("thread-ada", 1, { end, turnState: "error" })];
  const read = (runStatus: "error" | "ready") => {
    const view = thread(held({ runs, header: { runStatus } }));
    return [view?.session?.status, view?.latestTurn?.state, view?.session?.lastError];
  };
  expect(read("error")).toEqual(["error", "error", end.reason]);
  expect(read("ready")).toEqual(["ready", "interrupted", null]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (end === undefined) → if (end !== undefined)
it("PJ105: Background work reads by its kind and its status: a running helper is a helper on the run, and one that finished has ended; breaks: a finished helper keeps reading as working, or a running one as ended", () => {
  const activities = (status: "running" | "completed") =>
    (
      thread(
        held({
          runs: [engineRun("thread-ada", 1)],
          items: [workItem(run1, 2, { workKind: "helper", status })],
        }),
      )?.activities ?? []
    ).map((activity) => ({
      kind: activity.kind,
      taskType: (activity.payload as { readonly taskType?: string }).taskType,
      status: (activity.payload as { readonly status?: string }).status,
    }));
  expect(activities("running")).toEqual([
    { kind: "task.started", taskType: "local_agent", status: undefined },
  ]);
  expect(activities("completed")).toEqual([
    { kind: "task.started", taskType: "local_agent", status: undefined },
    { kind: "task.completed", taskType: "local_agent", status: "completed" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const restedAt = item.endedAt ?? item.at; → const restedAt = item.at;
it("PJ-RESTEDAT: A subagent at rest came to rest when the engine says it finished, never when it started; breaks: Codex's subagents of a long turn read as finished before the turn that watched them finish began, so the row under the reply drops them as they finish", () => {
  const at = Date.parse("2026-12-23T10:00:00.000Z");
  const rested = thread(
    held({
      runs: [engineRun("thread-ada", 1)],
      items: [workItem(run1, 2, { status: "idle", at, endedAt: at + 90_000 })],
    }),
  )?.activities.find((activity) => activity.kind === "task.updated");
  expect(rested?.createdAt).toBe("2026-12-23T10:01:30.000Z");
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | (item.value.workKind === "helper" || item.value.by.kind === "helper") → (item.value.workKind !== "monitor")
it("PJ-LEFTCOMMAND: A card whose runs are over waits on the helpers they left working, never on a command its Mate left running in the background; breaks: Finn's `zcp work`, moved to the background at its timeout, held Draft #1's Accept as waiting while Finn works, after he said it was ready", () => {
  const waitsOn = (workKind: "helper" | "shell") =>
    engineRunCards.derive(
      readsOfState(
        held({
          runs: [engineRun("thread-ada", 1)],
          items: [workItem(run1, 2, { workKind, status: "running" })],
        }),
      ),
      key,
    )?.[run1]?.waitsOn;
  expect({ helper: waitsOn("helper"), shell: waitsOn("shell") }).toEqual({
    helper: { helpers: 1 },
    shell: undefined,
  });
});

const shellOf = (threads: ReadonlyArray<Record<string, unknown>>) =>
  ({
    snapshot: Option.some({
      snapshotSequence: 1,
      projects: [{ id: "project-ada" }],
      threads: threads.map((each) => ({
        id: "thread-ada",
        projectId: "project-ada",
        title: "Ada",
        modelSelection: { instanceId: "codex", model: "gpt-5" },
        runtimeMode: "full-access",
        interactionMode: "default",
        latestTurn: null,
        archivedAt: null,
        updatedAt: "2026-10-01T00:00:00.000Z",
        session: null,
        ...each,
      })),
      updatedAt: "2026-10-01T00:00:00.000Z",
    }),
    status: "live",
    error: Option.none(),
  }) as unknown as Parameters<typeof overlayEngineShell>[0];
const threadsOf = (shell: Parameters<typeof overlayEngineShell>[0]) =>
  Option.getOrNull(shell.snapshot)?.threads ?? [];

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const runtimeMode = held?.runtimeMode ?? known(row.runtimeMode) ?? thread.runtimeMode; → const runtimeMode = thread.runtimeMode ?? held?.runtimeMode ?? known(row.runtimeMode);
it("PJ104: An engine conversation its V1 shell already lists stays one thread, whose access is the engine's record over the shell's and the shell's only where the engine holds none; breaks: the menu lists the conversation twice, or shows Full access on one a person set to Supervised", () => {
  const reads = (v1: string, engine: "full-access" | "approval-required" | undefined) =>
    threadsOf(
      overlayEngineShell(shellOf([{ title: "Ada (V1)", runtimeMode: v1 }]), [
        engineRow(ENV, "thread-ada", engine === undefined ? {} : { runtimeMode: engine }),
      ]),
    ).map((each) => [each.id, each.title, each.runtimeMode, each.session?.runtimeMode]);
  expect([
    reads("full-access", "approval-required"),
    reads("approval-required", "full-access"),
    reads("approval-required", undefined),
  ]).toEqual([
    [["thread-ada", "Ada (V1)", "approval-required", "approval-required"]],
    [["thread-ada", "Ada (V1)", "full-access", "full-access"]],
    [["thread-ada", "Ada (V1)", "approval-required", "approval-required"]],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(marker.reason === "cleared" && → ...(marker.reason !== "cleared" &&
it("PJ162: A crewmate's conversation names the person who cleared it on that line, and no one on a new session the crew opened by itself; breaks: a colleague's Start fresh, or the crew's own, reads as the person looking having cleared it", () => {
  const rotated = (ordinal: number, reason: string): Item =>
    ({
      id: `thread-ada/b/${ordinal}`,
      conversationId: "thread-ada",
      runId: null,
      seq: ordinal,
      rev: ordinal,
      at: ordinal,
      by: { kind: "person", principal: { kind: "person", subject: "user-ada" } },
      kind: "marker",
      marker: { kind: "session-rotated", reason },
    }) as Item;
  const state = held({
    runs: [engineRun("thread-ada", 1)],
    items: [personItem(run1, 1, "Build it"), rotated(10, "cleared"), rotated(11, "context")],
  });
  expect(
    thread(state)
      ?.activities.filter((activity) => activity.kind === "crew.seam")
      .map((activity) => (activity.payload as { readonly by?: string }).by ?? null),
  ).toEqual(["user-ada", null]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | return taken === null || taken < item.at ? item.at : taken; → return item.at;
it("PJ167: A task's brief stands in the story where its run took it, under the turn before's end, and nowhere while it waits; a person's own message stands where it was sent, steered or queued; breaks: a second task's brief is drawn inside the first task's run, or a message sent while the Mate works leaves the work it joined", () => {
  const sent = 1_000;
  const brief = { from: { kind: "task", taskId: "task-1" } } as const;
  const typed = { from: { kind: "person" } } as const;
  const cases = [
    { item: { ...brief, delivery: { state: "delivered", at: 9_000 } }, storyAt: 9_000 },
    { item: { ...brief, delivery: { state: "delivered", at: sent + 4 } }, storyAt: sent + 4 },
    { item: { ...brief, delivery: { state: "queued", at: null } }, storyAt: null },
    { item: { ...brief, delivery: { state: "unknown", at: null } }, storyAt: sent },
    { item: { ...typed, delivery: { state: "delivered", at: 9_000 } }, storyAt: sent },
    { item: { ...typed, delivery: { state: "queued", at: null } }, storyAt: sent },
    { item: { ...typed, delivery: { state: "steered", at: sent } }, storyAt: sent },
  ] as const;
  for (const { item, storyAt } of cases) {
    expect(personStoryAt({ at: sent, ...item })).toBe(storyAt);
  }
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       : row.subjectNotice === true →       : row.subjectNotice === false
it("PJ170: A conversation's row overlaid on its thread keeps whose words its subject is: a task's brief named by its title, another Mate's message, HQ's notice, or the person's own; breaks: a Mate's menu row followed off its own socket reads \"You: <task>\", \"You: <Mate>: …\" or \"You: <notice>\"", () => {
  const preview = (patch: Partial<ConversationRow>) =>
    threadsOf(
      overlayEngineShell(shellOf([]), [
        engineRow(ENV, "thread-ada", { subject: "Say how many entries there are", ...patch }),
      ]),
    )[0]?.latestUserMessagePreview;
  expect({
    task: preview({ subjectTask: true })?.from,
    mate: preview({
      subject: "Berry: The build is green",
      subjectFrom: { projectId: "p-berry", mateName: "Berry" },
    })?.from,
    notice: preview({ subject: "#8 changed after its checks failed", subjectNotice: true })?.from,
    typed: preview({})?.from,
  }).toEqual({ task: "task", mate: "mate", notice: "notice", typed: undefined });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(to?.followUp === true ? { mateFollowUp: true as const } : {}), → ...(to?.followUp !== true ? { mateFollowUp: true as const } : {}),
it("PJ-FOLLOW-UP-NAMED: A note that went to another Mate as a later follow-up to its answer is named a follow-up, and the answer itself is not; breaks: the sending Mate's thread says it answered the asker again where it followed its answer up", () => {
  const marked = (ordinal: number, note: number, followUp: boolean): Item =>
    ({
      id: `${run1}/m/${ordinal}`,
      conversationId: "thread-ada",
      runId: run1,
      seq: ordinal,
      rev: ordinal,
      at: ordinal,
      by: { kind: "mate" },
      kind: "marker",
      marker: {
        kind: "mate.answer",
        answer: {
          messageId: "ask-1",
          item: `${run1}/i/${note}`,
          to: { projectId: "p-ugo", projectName: "t1", mateName: "Ugo" },
          ...(followUp ? { followUp: true } : {}),
        },
      },
    }) as Item;
  const state = held({
    runs: [engineRun("thread-ada", 1)],
    items: [
      personItem(run1, 1, "Start it"),
      noteItem(run1, 2, "started"),
      noteItem(run1, 3, "finished"),
      marked(4, 2, false),
      marked(5, 3, true),
    ],
  });
  expect(
    thread(state)
      ?.messages.filter((message) => message.role === "assistant")
      .map((message) => {
        const sent = message as {
          readonly mateAnswerTo?: { readonly mateName: string };
          readonly mateFollowUp?: true;
        };
        return [message.text, sent.mateAnswerTo?.mateName, sent.mateFollowUp];
      }),
  ).toEqual([
    ["started", "Ugo", undefined],
    ["finished", "Ugo", true],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       const agent = ranOn !== undefined && switched ? agentNameOf(ranOn.driver) : null; →       const agent = ranOn !== undefined ? agentNameOf(ranOn.driver) : null;
it("PJ-RUNAGENT: A run's card names the agent its runs ran on only where they ran on another agent than the run before them, as their record says, whichever runs are loaded; a card on the same agent, or whose runs name none, names none; breaks: after a reload a turn written on Claude Code reads only its time, and after Load earlier turns the same turn reads on Claude Code", () => {
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { agent: { driver: "claudeAgent", switched: false } }),
      engineRun("thread-ada", 2, { agent: { driver: "claudeAgent", switched: true } }),
      engineRun("thread-ada", 3),
    ],
    items: [
      personItem(run1, 1, "Add a footer"),
      personItem("thread-ada/r/2", 1, "Make it darker", { seq: 2 }),
      personItem("thread-ada/r/3", 1, "And the header", { seq: 3 }),
    ],
  });
  const cards = engineRunCards.derive(readsOfState(state), key) ?? {};
  expect(Object.entries(cards).map(([card, held]) => [card, held.agent])).toEqual([
    [run1, undefined],
    ["thread-ada/r/2", "Claude Code"],
    ["thread-ada/r/3", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |   return send.own || !(send.attachments ? standing.steersAttachments : standing.steers); →   return send.own;
it('PJ-SENDWAITS: A message sent while a run works waits behind it, queued from its first frame, unless the session takes it into that run, pictures and files only where its steer carries them; with nothing at work it never waits, unless a usage limit holds the queue until a reset it knows; breaks: a message sent into a Mate out of its plan until Wednesday reads for 0.3 s as picked up, its card working, and the "Queued" line arrives a second after the message and pushes the conversation down, or a message steered into the run reads Queued', () => {
  const paused = (pausedUntil: number | "unknown" | null) =>
    engineSendStandingOf(readsOfState(held({ header: { pausedUntil } })), key);
  const working = {
    working: "run-1",
    steers: true,
    steersAttachments: false,
    held: false,
  } as const;
  const cases = [
    [paused(null), false, false, false],
    [paused("unknown"), false, false, false],
    [paused(ms(9)), false, false, true],
    [{ ...working, steers: false }, false, false, true],
    [working, false, false, false],
    [working, true, false, true],
    [{ ...working, steersAttachments: true }, true, false, false],
    [working, false, true, true],
  ] as const;
  expect(
    cases.map(([standing, attachments, own]) => engineSendWaits(standing, { attachments, own })),
  ).toEqual(cases.map((row) => row[3]));
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       const ranOn = card.runs.findLast((run) => run.agent !== undefined)?.agent; →       const ranOn = card.runs.find((run) => run.agent !== undefined)?.agent;
it("PJ-RANON: A card a usage limit held on one agent that went on with another names the agent that ran, and its wait names it too; breaks: Codex answers under a head that reads on Claude Code, and the limit reads as waited out", () => {
  const state = held({
    runs: [
      engineRun("thread-ada", 1, {
        agent: { driver: "claudeAgent", switched: true },
        endedAt: ms(1_000),
        end: { kind: "usage-limit", resetsAt: 9 },
      }),
      engineRun("thread-ada", 2, {
        agent: { driver: "codex", switched: true },
        trigger: { kind: "wake", cause: "usage-resume", wakeId: null },
        joins: run1 as RunRecord["joins"],
        startedAt: ms(4_000),
        endedAt: ms(9_000),
      }),
    ],
    items: [personItem(run1, 1, "Greet me")],
  });
  const card = engineRunCards.derive(readsOfState(state), key)?.[run1];
  expect([card?.agent, card?.limitWaits]).toEqual([
    "Codex",
    [{ runId: "thread-ada/r/2", from: 1_000, to: 4_000, on: "Codex" }],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       const heldModel = held.kind === "known" && sameAgent ? held.value.header.model : null; →       const heldModel = held.kind === "known" ? held.value.header.model : null;
it("PJ-ROWMODEL: A conversation's row reads the model its held header names only while both name one agent; a row already on another agent keeps its own model; breaks: a pick of GPT-6.2-Sol on Codex reads Codex's default model for a frame, from Claude's model on Codex", () => {
  const rowOn = (agent: ConversationRow["agent"]) =>
    held({}, [
      {
        kind: "delivery",
        via: "mate-direct",
        scopes: [{ scope: engineRowsScope(ENV), generation: 0 }],
        reset: false,
        removals: [],
        rows: [
          {
            family: "mateEngineRow",
            id: engineFactId(ENV, key.conversationId),
            value: { ...engineRow(ENV, key.conversationId, { agent }), environmentId: ENV },
            revision: revision(5),
          },
        ],
      },
    ]);
  const models = (agent: ConversationRow["agent"]) =>
    engineRows.derive(readsOfState(rowOn(agent)), ENV).map((row) => row.agent?.model);
  const claude = engineRow(ENV, key.conversationId).agent!;
  expect([
    models({ ...claude, model: "claude-opus-5" }),
    models({ instanceId: "codex", driver: "codex", model: "gpt-sol", profile: { kind: "mate" } }),
  ]).toEqual([["claude-sonnet-4-5"], ["gpt-sol"]]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |       ...(hasWork → ...(true
it("PJ-NOWORKPAGES: A card whose runs a usage limit and then a failure ended before any work has nothing to read, and one whose going on worked reads its runs in order; breaks: its card reads the first run's note and says its work didn't load", () => {
  const pagingWith = (calls: Readonly<Record<string, number>>) =>
    engineCardPagingOfRecords(key, {
      runs: [
        engineRun("thread-ada", 1, {
          endedAt: ms(1_000),
          end: { kind: "usage-limit", resetsAt: 9 },
          summary: { items: 2, calls: {}, answerItemId: null, lastItemSeq: 2 },
        }),
        engineRun("thread-ada", 2, {
          trigger: { kind: "wake", cause: "usage-resume", wakeId: null },
          joins: run1 as RunRecord["joins"],
          startedAt: ms(4_000),
          endedAt: ms(9_000),
          end: { kind: "failed", reason: "The plan has ended", next: null },
          summary: { items: 1, calls, answerItemId: null, lastItemSeq: 3 },
        }),
      ],
      items: [personItem(run1, 1, "Greet me")],
      spans: [run1, "thread-ada/r/2"].map((runId) => ({ runId, from: null, to: 0, reading: null })),
    })[run1];
  expect([pagingWith({}), pagingWith({ command: 1 })]).toMatchObject([
    { hasWork: false, pageRuns: { earlier: null, later: null }, since: null, through: null },
    { hasWork: true, pageRuns: { earlier: null, later: run1 }, holdsLines: false },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |             item.value.by.kind === "helper" && →             item.value.by.kind === "nobody" &&
it("PJ-CARDDRAFTS: A card names the Drafts the server says its runs are about, the run that joins another included, and each Draft its helpers' calls handed over, which no card of theirs draws; the Mate's own hand-over is its timeline's, never counted twice; breaks: a turn whose helper described a Draft heads its card with nothing while that Draft's card offers Accept", () => {
  const handsOver = (ordinal: number, number: number, by: Item["by"]) =>
    callItem(run1, ordinal, {
      by,
      step: "mcp",
      tool: { name: "zerops_workflow" },
      words: "zerops_workflow",
      shows: { toolName: "zerops_workflow", input: { action: "describe-change", handover: true } },
      result: {
        toolName: "zerops_workflow",
        resultText: JSON.stringify({
          pullRequest: number,
          pullRequestUrl: `https://hq.example.test/changes/project/${String(number)}`,
        }),
      },
    } as never);
  const state = held({
    runs: [
      engineRun("thread-ada", 1, { about: [{ appId: "app-a", number: 5 }] }),
      engineRun("thread-ada", 2, {
        trigger: { kind: "wake", cause: "self", wakeId: null },
        joins: run1 as RunRecord["joins"],
        about: [{ appId: "app-a", number: 5 }],
      }),
    ],
    items: [
      personItem(run1, 1, "Fix the hydration flicker"),
      handsOver(2, 6, { kind: "helper", helperId: "h1" } as never),
      handsOver(3, 7, { kind: "mate" }),
    ],
  });
  const card = engineRunCards.derive(readsOfState(state), key)?.[run1];
  expect([card?.about, card?.helpersLeft]).toEqual([
    [{ appId: "app-a", number: 5 }],
    [{ appId: "project", number: 6 }],
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | : drewThen(earlier.how, then); → : then;
it("PJ-DREWOVER: A card several runs drew says of each design file what became of it over all of them, a page one run made and a later one took away not at all, and says nothing of how where one run is from before its Mate told it; breaks: a page drawn in the turn and finished in the run after a limit reads as one that was there before", () => {
  const drewIn = (ordinal: number, drew: RunRecord["summary"]["drew"]) => {
    const run = engineRun("thread-ada", ordinal);
    return {
      ...run,
      summary: { ...run.summary, ...(drew === undefined ? {} : { drew }) },
      ...(ordinal === 1 ? {} : { joins: run1 as RunRecord["joins"] }),
    };
  };
  const file = (name: string, how?: "added" | "changed" | "removed") => ({
    design: "shop",
    file: name,
    ...(how === undefined ? {} : { how }),
  });
  const state = held({
    runs: [
      drewIn(1, [file("home.html", "added"), file("cart.html", "added"), file("old.html")]),
      drewIn(2, [
        file("home.html", "changed"),
        file("cart.html", "removed"),
        file("old.html", "changed"),
        file("pay.html", "removed"),
      ]),
    ],
  });
  const cards = engineRunCards.derive(readsOfState(state), key);
  expect(cards[run1]?.drew).toEqual([
    file("home.html", "added"),
    file("old.html"),
    file("pay.html", "removed"),
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(ask.options === undefined ? {} : { options: ask.options }), → ...{},
it("PJ-ASKSCOPE: What an agent's approval offers reaches the person's screen word for word with its caution, and an ask that named no answers offers none; breaks: Allow for workspace is drawn as Always allow this session", () => {
  const options = [
    { decision: "accept", label: "Allow once" },
    { decision: "acceptAlways", label: "Allow for workspace", warning: "Reaches other sessions." },
  ] as const;
  const offered = (extra: object) =>
    derivePendingRequests(
      thread(
        held({
          runs: [engineRun("thread-ada", 1)],
          requests: [
            engineRequest(run1, 1, {
              kind: "approval",
              requestKind: "exec_command_approval",
              detail: "git push",
              ...extra,
            }),
          ],
        }),
      )?.activities ?? [],
    ).approvals[0];
  expect(offered({ options })?.options).toEqual(options);
  expect(offered({})).toMatchObject({ requestKind: "command" });
  expect(offered({})?.options).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | ...(answer.by.kind === "person" ? { by: answer.by.subject } : {}), →
it("PJ-ANSWEREDBY: A question's answer carries the person who gave it, and names no one where a Mate gave it; breaks: a colleague's conversation says the reader answered", () => {
  const answeredBy = (by: object) =>
    thread(
      held({
        runs: [engineRun("thread-ada", 1)],
        requests: [
          engineRequest(run1, 1, { kind: "question", questions: [], dismissible: false }, {
            state: "answered",
            answerable: false,
            answer: { by, at: 5, answers: { q: "Yes" }, summary: "Yes" },
          } as unknown as Partial<Request>),
        ],
      }),
    )?.activities.find((activity) => activity.kind === "user-input.resolved")?.payload;
  expect(answeredBy({ kind: "person", subject: "user-ben" })).toMatchObject({ by: "user-ben" });
  expect(answeredBy({ kind: "mate", projectId: "p" })).not.toHaveProperty("by");
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const turn = read.derived(engineHeldTurn, { environmentId, conversationId }); → const turn = engineHeldTurn.derive(read, { environmentId, conversationId });
it("PJ-HELDAPART: A new turn in one held conversation leaves the turn of another as it was, never read again; breaks: each word of a busy conversation reads through every record of a long one held beside it", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const scopesOf = (conversationId: string) =>
    Object.values(engineConversationScopes({ environmentId: ENV, conversationId }));
  const deliver = (conversationId: string, rows: ReadonlyArray<Row>) =>
    store.dispatch({
      kind: "delivery",
      via: "mate-direct",
      scopes: [...scopesOf(conversationId), engineRowsScope(ENV)].map((scope) => ({
        scope,
        generation: 0,
      })),
      reset: false,
      partial: true,
      rows,
      removals: [],
    });
  const runRow = (run: RunRecord): Row => ({
    family: "mateEngineRun",
    id: engineFactId(ENV, run.id),
    value: { ...run, environmentId: ENV },
    revision: revision(run.rev),
  });
  for (const conversationId of ["quiet", "busy"]) {
    for (const scope of scopesOf(conversationId))
      store.dispatch({
        kind: "stream",
        key: scope,
        now: 0,
        event: { kind: "demand", demanded: true },
      });
    deliver(conversationId, [
      {
        family: "mateEngineConversation",
        id: engineConversationId({ environmentId: ENV, conversationId }),
        value: {
          environmentId: ENV,
          header: engineHeader(conversationId, { latestRunId: engineRun(conversationId, 1).id }),
          window: { oldestOrdinal: 1, earlier: false },
        },
        revision: revision(1),
      },
      {
        family: "mateEngineRow",
        id: engineFactId(ENV, conversationId),
        value: { ...engineRow(ENV, conversationId), environmentId: ENV },
        revision: revision(1),
      },
      runRow(engineRun(conversationId, 1)),
    ]);
  }
  const atom = store.data.project(engineHeldTurns, ENV);
  const stop = registry.mount(atom);
  const before = registry.get(atom);
  expect(Object.keys(before).toSorted()).toEqual(["busy", "quiet"]);
  deliver("busy", [
    {
      family: "mateEngineConversation",
      id: engineConversationId({ environmentId: ENV, conversationId: "busy" }),
      value: {
        environmentId: ENV,
        header: engineHeader("busy", { latestRunId: engineRun("busy", 2).id }),
        window: { oldestOrdinal: 1, earlier: false },
      },
      revision: revision(50),
    },
    runRow(engineRun("busy", 2)),
  ]);
  const after = registry.get(atom);
  expect(after["busy"]).not.toEqual(before["busy"]);
  expect(after["quiet"]).toBe(before["quiet"]);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const stands = late ? held.stands : rowStands(row); → const stands = row.stands ?? held?.stands;
it("PJ-STANDS-NEWER: Where a conversation stands comes whole from the one record that names its newer turn: the open conversation's over a row still a turn behind, the row over records left from before a reconnect or a new epoch, and a Mate that says none keeps its row's state; breaks: the earlier run regains its control", () => {
  const stand = (word: string, runId: string | null): ConversationStands => ({
    says: { word, label: word, line: "", tone: "neutral", moving: true, since: null, seen: null },
    by: null,
    turn: "mate",
    may: runId === null ? [] : [{ act: "stop", basis: runId }],
    runsOn: runId === null ? null : { now: true, until: null },
    about: [],
  });
  type At = readonly [ordinal: number, runs: boolean];
  const rowAt = ([ordinal, runs]: At, says: boolean): ConversationRow => {
    const run = engineRun(key.conversationId, ordinal);
    return engineRow(ENV, key.conversationId, {
      state: runs ? { kind: "working", since: 1, waitsOnHelpers: false } : { kind: "idle" },
      activeRunId: runs ? run.id : null,
      latestRun: {
        id: run.id,
        end: runs ? null : { kind: "completed" },
        endedAt: runs ? null : 2,
        turnState: runs ? "running" : "completed",
      },
      ...(says ? { stands: stand(runs ? "working" : "done", runs ? run.id : null) } : {}),
    });
  };
  const read = (row: At, header: At, says = true) => {
    const [ordinal, runs] = header;
    const run = engineRun(
      key.conversationId,
      ordinal,
      runs ? { state: "running", turnState: "running", end: null, endedAt: null } : {},
    );
    const stands = stand(runs ? "working" : "done", runs ? run.id : null);
    const turn = engineHeldTurn.derive(
      readsOfState(held({ runs: [run], header: says ? { stands } : {} })),
      key,
    )!;
    const [thread] = threadsOf(
      overlayEngineShell(shellOf([{}]), [rowAt(row, says)], { [key.conversationId]: turn }),
    ) as ReadonlyArray<EnvironmentThreadShell>;
    const activity = threadAgentActivity(
      { ...thread!, environmentId: ENV as EnvironmentThreadShell["environmentId"] },
      undefined,
      {
        nowMs: 3,
        limit: NO_MATE_LIMIT,
        liveStepWords: () => ({ text: "" }) as never,
      },
    );
    return [activity?.kind, activity?.turnId, activity?.stoppable ?? false];
  };
  const r = (ordinal: number) => engineRun(key.conversationId, ordinal).id as string;
  expect({
    stopped: read([1, true], [1, false]),
    wentOn: read([1, true], [2, true]),
    reconnected: read([2, false], [1, true]),
    epoch: read([2, false], [2, true]),
    together: read([2, true], [2, true]),
    old: read([2, true], [2, true], false),
    oldOver: read([2, false], [1, true], false),
  }).toEqual({
    stopped: ["idle", r(1), false],
    wentOn: ["working", r(2), true],
    reconnected: ["idle", r(2), false],
    epoch: ["idle", r(2), false],
    together: ["working", r(2), true],
    old: ["working", r(2), true],
    oldOver: ["idle", r(2), false],
  });
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | const stands = rowStands({ ...header, latestRun: latestRun ?? null }); → const stands = header.stands;
it("PJ-STANDS-OPENREFUSED: The open conversation is at rest after a message refused over whose login the agent runs on, as its menu row is, and still says that a sign-in lapsed; breaks: the row turns broken for everyone while the conversation is open", () => {
  const wordOf = (word: string, reason: string) => {
    const end = { kind: "failed", reason: "no", next: null, admission: { loginId: "x", reason } };
    const stands: ConversationStands = {
      says: { word, label: word, line: "", tone: "danger", moving: false, since: null, seen: null },
      by: null,
      turn: "person",
      may: [],
      runsOn: null,
      about: [],
    };
    const run = engineRun(key.conversationId, 1, { end: end as never });
    return engineHeldTurn.derive(readsOfState(held({ runs: [run], header: { stands } })), key)
      ?.stands?.says.word;
  };
  expect(wordOf("not-yours", "not-permitted")).toBe("done");
  expect(wordOf("signed-out", "expired-login")).toBe("signed-out");
});
