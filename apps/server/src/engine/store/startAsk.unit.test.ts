import { expect, it } from "@effect/vitest";
import { requestId, wakeId, type StartAskValue } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { ItemKey } from "../bridge/spi3.ts";
import * as Conversations from "../Conversations.ts";
import { initialState } from "../domain/state.ts";
import * as EngineSignals from "../EngineSignals.ts";
import { makeToCore } from "../pump/toCore.ts";
import { rowStateOf } from "../read/conversationRow.ts";
import { readConversationView } from "../read/conversationView.ts";
import {
  conversation,
  drive,
  ended,
  envelope,
  opened,
  prepared,
  r,
  s1,
  send,
  sent,
  signal,
  sqliteWithEngineTables,
  turn,
} from "../testing/fixtures.ts";
import { makeRecords } from "../wire/records.ts";
import { closeUnnamedStarts } from "../unnamedStarts.ts";
import { EngineStore, makeEngineStore } from "./EngineStore.ts";
import listUnnamedStarts from "./Migrations/0022_EngineUnnamedStart.ts";

const start: StartAskValue = {
  id: "start-choices",
  repo: "web",
  candidates: [
    {
      number: 12,
      version: 3,
      title: "Layout",
      authorUserId: null,
      acceptedAt: "2026-11-29T08:15:00Z",
    },
  ],
  likely: 12,
  reason: "same-files",
};

const starting = [send("Add a search box"), prepared(1), opened(1), sent(1)];
const id = requestId(r(1), 1);

function leaseCalls(...answers: ReadonlyArray<unknown>) {
  const core = makeToCore();
  return answers.map((answer, index) => {
    const seq = index + 1;
    return signal(
      ...core.step(
        {
          session: s1,
          seq,
          type: "item.upsert",
          turn: turn(1),
          item: `r1.i${seq}` as ItemKey,
          status: "completed",
          body: {
            kind: "tool",
            toolKind: "mcp_tool_call",
            call: { name: "zerops_lease", rawName: "zerops_lease", server: "zerops" },
            facts: { result: { toolName: "zerops_lease", resultText: JSON.stringify(answer) } },
          },
        },
        100,
      ).signals,
    );
  });
}

const requested = { requested: { start } };
const answer = (choice: string, device: string) =>
  envelope(
    {
      _tag: "Answer",
      requestId: id,
      answer: { answers: { [start.id]: choice } },
      summary: "Answered",
    },
    { id: device },
  );

const readRequests = Effect.gen(function* () {
  const records = yield* makeRecords;
  const window = yield* records.windowsOf(conversation, [r(1)]);
  return window([r(1)], { oldestOrdinal: 1, earlier: false }).requests;
});

const readRow = readConversationView(conversation).pipe(
  Effect.map((view) => (view === undefined ? undefined : rowStateOf(view))),
);

const engine = Conversations.layer().pipe(
  Layer.provideMerge(
    Layer.mergeAll(Layer.effect(EngineStore, makeEngineStore()), EngineSignals.layer),
  ),
  Layer.provideMerge(sqliteWithEngineTables),
);

// witness: apps/server/src/engine/pump/toCore.ts | key: `${asked.kind}:${asked.kind === "start" ? asked.start.id : signal.item}`, → key: `${asked.kind}:${signal.item}`,
it.effect(
  "ES12: A lease acquire that requests a starting choice opens one answerable card with the choices zcp gave, even if another tool item repeats that request id. Breaks: one question has two cards or asks from the wrong versions.",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls({ candidates: { start } }, requested, requested),
        ended(),
      ]);
      expect(yield* readRequests).toMatchObject([
        { id, state: "open", answerable: true, ask: { kind: "start", start } },
      ]);
      expect(yield* readRow).toMatchObject({ kind: "waiting", on: "start" });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.questions.ts | if (request.dismissible !== true && request.kind !== "start") → if (request.dismissible !== true)
it.effect(
  "ES-START-NOT-NOW: A person's Not now on a start card whose run ended closes it dismissed, tells the agent nothing and starts no run, and the conversation no longer waits on it; breaks: a card nothing waits on stays open on the Mate's questions for good",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const asked = yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested),
        ended(),
      ]);
      const closed = yield* drive(store, asked.state, [
        envelope({ _tag: "Dismiss", requestId: id }),
      ]);
      expect(closed.last?.result._tag).toBe("Accepted");
      expect(closed.last?.events.filter((event) => event._tag === "RunQueued")).toEqual([]);
      expect(closed.state.requests).toEqual({});
      expect(yield* readRequests).toMatchObject([{ id, state: "dismissed" }]);
      expect(yield* readRow).not.toMatchObject({ kind: "waiting", on: "start" });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | text: choice } → text: "main" }
it.effect(
  "ES13: Only the first answer to a starting choice settles it and tells the agent that exact choice. Breaks: two devices start the same work from different bases.",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const openedAsk = yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested),
        ended(),
      ]);
      const choice = "change:12@3";
      const first = answer(choice, "first-device");
      const accepted = yield* drive(store, openedAsk.state, [first]);
      expect(accepted.last?.result._tag).toBe("Accepted");
      const duplicate = yield* drive(store, accepted.state, [first]);
      expect(duplicate.last?.duplicate).toBe(true);
      const second = yield* drive(store, duplicate.state, [answer("main", "second-device")]);
      expect(second.last?.result).toMatchObject({
        _tag: "Rejected",
        rejection: { reason: "unknown-request" },
      });
      expect(second.state.requests).toEqual({});
      expect(yield* readRequests).toMatchObject([
        { id, state: "answered", answer: { summary: choice } },
      ]);
      const row = yield* readRow;
      expect(row).toBeDefined();
      expect(row).not.toMatchObject({ kind: "waiting", on: "start" });
      const fired = yield* drive(store, second.state, [
        { _tag: "WakeFired", wakeId: wakeId(conversation, "start-answer", id) },
      ]);
      expect(fired.last?.events.filter((event) => event._tag === "RunQueued")).toMatchObject([
        { runId: r(2), text: choice },
      ]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | start.candidates.some((candidate) => candidate.number === change.number) → start.candidates.some((candidate) => candidate.version === change.version)
it.effect(
  "ES15: A starting choice takes main or an offered change at whichever accepted version the answer names, and refuses any other change or words. Breaks: a person cannot build on a change accepted again since zcp listed it, or the Mate starts from a change it was never offered.",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      let state = (yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested),
        ended(),
      ])).state;
      for (const refused of ["change:13@3", "change:12@0", "again", "Main"]) {
        const step = yield* drive(store, state, [answer(refused, `device-${refused}`)]);
        expect(step.last?.result, refused).toMatchObject({
          _tag: "Rejected",
          rejection: { reason: "not-answerable" },
        });
        state = step.state;
      }
      const choice = "change:12@4";
      const taken = yield* drive(store, state, [answer(choice, "device-newer")]);
      expect(taken.last?.result._tag).toBe("Accepted");
      expect(yield* readRequests).toMatchObject([
        { id, state: "answered", answer: { summary: choice } },
      ]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | return into === place.change; → return into !== undefined;
it.effect(
  "ES-PLACE: A placement ask takes only a place zcp offered: adding to the Draft it names, a Draft of its own on the change it names at any accepted version, and main only where offered; breaks: the Mate adds new work to a Draft nobody chose, or starts it from main where zcp said main would leave out the work it needs",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const placed = {
        requested: {
          start: {
            ...start,
            why: "set-to-merge",
            places: [
              { place: "into", change: 12 },
              { place: "on", change: 12 },
            ],
          },
        },
      };
      let state = (yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(placed),
        ended(),
      ])).state;
      for (const refused of ["into:13", "main", "change:13@3", "into:12x"]) {
        const step = yield* drive(store, state, [answer(refused, `device-${refused}`)]);
        expect(step.last?.result, refused).toMatchObject({
          _tag: "Rejected",
          rejection: { reason: "not-answerable" },
        });
        state = step.state;
      }
      const taken = yield* drive(store, state, [answer("into:12", "device-into")]);
      expect(taken.last?.result._tag).toBe("Accepted");
      expect(yield* readRequests).toMatchObject([
        { id, state: "answered", answer: { summary: "into:12" } },
      ]);
    }).pipe(Effect.provide(engine)),
);

// witness: packages/contracts/src/engine.ts | without: Schema.optionalKey(Schema.Array(PositiveInt)), → without: Schema.optionalKey(PositiveInt),
it.effect(
  "ES-PLACE-SEAM: A placement ask as zcp sends it opens its card with every place, main naming each Draft it leaves out; breaks: zcp's ask opens no card or today's card, the agent ends its turn and the work waits on a question nobody sees",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      // zcp b69's leaseStartOffer: why same-files, into and on each open Draft, main without all of them.
      const places = [
        { place: "into", change: 12 },
        { place: "on", change: 12, version: 3 },
        { place: "main", without: [12, 14] },
      ];
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls({ requested: { start: { ...start, why: "same-files", places } } }),
        ended(),
      ]);
      expect(yield* readRequests).toMatchObject([
        { id, state: "open", ask: { kind: "start", start: { why: "same-files", places } } },
      ]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/pump/toCore.ts | return isStartAskValue(today) ? { kind: "start", start: today } : null; → return null;
it.effect(
  "ES-PLACE-LATER: A start ask whose places or reason this server cannot read (a newer zcp's) still opens the card of candidates and main; breaks: a newer zcp's ask opens no card and the work waits on a question nobody sees",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const later = { ...start, why: "later", places: [{ place: "beside", change: 12 }] };
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls({ requested: { start: later } }),
        ended(),
      ]);
      const [opened] = yield* readRequests;
      expect(opened).toMatchObject({ id, state: "open", ask: { kind: "start", start } });
      expect(opened).not.toHaveProperty("ask.start.places");
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.signals.ts | if (signal.ask.kind === "start") settleStarts(b, { asked: signal.ask.start }); → if (signal.ask.kind === "board") settleStarts(b, { asked: signal.ask.start });
it.effect(
  "ES-ASKED-AGAIN: A newer ask where to start a branch closes the conversation's older ask for that branch, unanswered, and leaves another branch's open; breaks: the Mate shows a question waiting that its agent no longer asks (Pipa, 2026-12-20)",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const ask = (id: string, branch?: string) => ({
        requested: { start: { ...start, id, ...(branch === undefined ? {} : { branch }) } },
      });
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(
          ask("export", "export"),
          ask("copy", "copy-revision"),
          ask("copy-again", "copy-revision"),
        ),
        ended(),
      ]);
      expect(yield* readRequests).toMatchObject([
        { id: requestId(r(1), 1), state: "open", ask: { start: { id: "export" } } },
        { id: requestId(r(1), 2), state: "dismissed", ask: { start: { id: "copy" } } },
        { id: requestId(r(1), 3), state: "open", ask: { start: { id: "copy-again" } } },
      ]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | ? open.branch !== undefined && → ? true &&
it.effect(
  "ES-ASKED-AGAIN-UNNAMED: Asks naming no branch (a zcp before it named one) stay open beside a newer ask in the same repository, as which work each asks about is unknown; breaks: a second work's ask dismisses the first work's card and its person's answer finds no request",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls({ requested: { start: { ...start, id: "older" } } }, requested),
        ended(),
      ]);
      expect(yield* readRequests).toMatchObject([
        { id: requestId(r(1), 1), state: "open" },
        { id: requestId(r(1), 2), state: "open" },
      ]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.lease.ts | if (command.task === undefined) settleStarts(b, { acquired: command.lease.branch }); → if (command.task === "never") settleStarts(b, { acquired: command.lease.branch });
it.effect(
  "ES-ACQUIRED: The conversation's own acquire of a branch closes its open ask where to start that branch, unanswered, and an acquire of another branch leaves it open; breaks: a Mate that started its work shows a question waiting on the person (Pipa and Fido, 2026-12-20)",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const asked = yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls({ requested: { start: { ...start, branch: "copy-revision" } } }),
        ended(),
      ]);
      const bind = (alias: string, branch: string) =>
        envelope({
          _tag: "BindLease",
          lease: { alias, pool: "apppool", branch, repo: "https://hq.example/git/app" },
        });
      const other = yield* drive(store, asked.state, [bind("apppool-1", "export")]);
      expect(yield* readRequests).toMatchObject([{ id, state: "open" }]);
      yield* drive(store, other.state, [bind("apppool-2", "copy-revision")]);
      expect(yield* readRequests).toMatchObject([{ id, state: "dismissed" }]);
      expect(yield* readRow).not.toMatchObject({ kind: "waiting", on: "start" });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | : open.branch !== undefined && open.branch === by.acquired; → : open.branch === undefined || open.branch === by.acquired;
it.effect(
  "ES-ACQUIRED-ANY: An ask where to start that names no branch (a zcp before it named one) stays open through the conversation's own acquires of other work; breaks: an unrelated lease dismisses the card and its person's answer finds no request (review of b88, Astra)",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const asked = yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested),
        ended(),
      ]);
      const bound = yield* drive(store, asked.state, [
        envelope({
          _tag: "BindLease",
          lease: { alias: "apppool-1", pool: "apppool", branch: "api-change" },
        }),
      ]);
      yield* drive(store, bound.state, [
        envelope({
          _tag: "BindLease",
          lease: { alias: "apppool-2", pool: "apppool", branch: null },
        }),
      ]);
      expect(yield* readRequests).toMatchObject([{ id, state: "open" }]);
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/updateAdmission.ts | case "CloseUnnamedStart": → case "Archive":
it.effect(
  "ES-UNNAMED-CLOSED: A release closes, while it is still a candidate, each ask where to start that names no branch and whose conversation went on without its answer, once, leaves one that names its branch open, and never closes one asked after it; breaks: a Mate waits for its person with nothing to answer (Pipa and Fido, 2026-12-20)",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      const named = { requested: { start: { ...start, id: "named", branch: "export" } } };
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested, named),
        ended(),
        send("Go on without it"),
      ]);
      yield* listUnnamedStarts;
      const conversations = yield* Conversations.Conversations;
      yield* conversations.updateAdmission!.begin;
      yield* closeUnnamedStarts;
      yield* conversations.updateAdmission!.cancel;
      expect(yield* readRequests).toMatchObject([
        { id: requestId(r(1), 1), state: "dismissed" },
        { id: requestId(r(1), 2), state: "open", ask: { start: { id: "named" } } },
      ]);

      const later = { requested: { start: { ...start, id: "later" } } };
      const [, , , laterAsk] = leaseCalls(requested, named, named, later);
      yield* conversations.tell(envelope(laterAsk!));
      yield* closeUnnamedStarts;
      expect((yield* readRequests).at(-1)).toMatchObject({
        state: "open",
        ask: { start: { id: "later" } },
      });
    }).pipe(Effect.provide(engine)),
);

// witness: apps/server/src/engine/domain/decide.asks.ts | if (request.runId === b.state.latestRunId) return; → if (request.runId === null) return;
it.effect(
  "ES-UNNAMED-STANDS: The release leaves open an ask where to start that names no branch while its conversation still stands at it; breaks: a question the person was about to answer in the morning is gone after the night's update, and the work never starts",
  () =>
    Effect.gen(function* () {
      const store = yield* EngineStore;
      yield* drive(store, initialState(conversation), [
        ...starting,
        ...leaseCalls(requested),
        ended(),
      ]);
      yield* listUnnamedStarts;
      yield* closeUnnamedStarts;
      expect(yield* readRequests).toMatchObject([{ id, state: "open" }]);
    }).pipe(Effect.provide(engine)),
);
