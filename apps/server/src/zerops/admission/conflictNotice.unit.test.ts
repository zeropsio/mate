import { expect, it } from "@effect/vitest";
import { ConversationId, mateMessageItemOf, type MateMessage } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { Command } from "../../engine/domain/command.ts";
import { initialState } from "../../engine/domain/state.ts";
import type { MateEngineService } from "../../engine/MateEngine.ts";
import { makeEngineStore } from "../../engine/store/EngineStore.ts";
import {
  T0,
  conversation,
  drive,
  envelope,
  opened,
  prepared,
  r,
  send,
  sent,
  signal,
  sqliteWithEngineTables,
  turn,
} from "../../engine/testing/fixtures.ts";
import { makeRecords } from "../../engine/wire/records.ts";
import { layerMemory, ZeropsMateMessageLedger } from "../ZeropsMateMessageLedger.ts";
import { stopSettledConflictNotice } from "../ZeropsMateMessages.ts";
import { conflictNoticeDelivery } from "./conflictNotice.ts";

const notice = {
  id: "notice-11",
  chainId: "notice-11",
  kind: "notice",
  hop: 0,
  about: {
    appId: "app",
    repo: "web",
    number: 11,
    branch: "fix-nav",
    head: "a".repeat(40),
    conflict: { version: 2, paths: ["nav.ts"] },
  },
  words: "Merge main into fix-nav and resolve nav.ts.",
  sentAt: "2026-11-29T03:33:43.000Z",
} satisfies MateMessage;

// witness: apps/server/src/zerops/admission/conflictNotice.ts | if (branch === undefined) return "wait"; → if (branch === undefined) return "wait"; if (branch === null) return "run";
it.effect(
  "TA15: A taken conflict notice for a merged, closed or superseded change opens no run and appears once as settled after replay; only known conflict at the notice's Accepted version admits a run, and merging or sending at it waits; breaks: an obsolete conflict spends a turn and appears as open in chat, or one HQ is still merging settles as obsolete",
  () =>
    Effect.gen(function* () {
      const ledger = yield* ZeropsMateMessageLedger;
      const taken = yield* ledger.entry(notice.id);
      if (taken?.message?.kind !== "notice" || !("conflict" in taken.message.about))
        throw new Error("Expected a taken conflict notice");
      const { id, about } = taken.message;
      const merged = {
        appId: about.appId,
        changes: [{ repo: about.repo, number: about.number, state: "merged" }],
      } as const;
      const verdict = conflictNoticeDelivery(id, about, null, merged);
      expect(verdict).toMatchObject({ id, settled: "merged" });
      if (typeof verdict === "string") throw new Error("Expected a settlement");

      const store = yield* makeEngineStore();
      const options = {
        id: `mate-message:${id}`,
        by: { kind: "mate", messageId: id, ownerUserId: "author" },
      } as const;
      const delivery = envelope({ _tag: "RecordSettledConflictNotice", item: verdict }, options);
      const first = yield* drive(store, initialState(conversation), [delivery]);
      expect(first.last?.result).toMatchObject({ _tag: "Accepted" });
      expect(first.state.runs).toEqual({});
      const replay = yield* drive(store, first.state, [delivery]);
      expect(replay.last).toMatchObject({ duplicate: true, events: [] });
      expect(replay.state.runs).toEqual({});

      const records = yield* makeRecords;
      const window = yield* records.windowsOf(conversation, []);
      expect(window([], { oldestOrdinal: null, earlier: false }).items).toMatchObject([
        { kind: "person", runId: null, mateMessage: { id, kind: "notice", settled: "merged" } },
      ]);
      yield* drive(store, replay.state, [send()]);
      const withRun = yield* records.windowsOf(conversation, [r(1)]);
      expect(withRun([r(1)], { oldestOrdinal: 1, earlier: false }).items[0]).toMatchObject({
        kind: "person",
        runId: null,
        mateMessage: { id, settled: "merged" },
      });

      const open = {
        appId: about.appId,
        number: about.number,
        acceptedVersion: { number: about.conflict.version },
        standing: { draft: null, change: { kind: "conflict" } },
      } as const;
      expect(conflictNoticeDelivery(id, about, open, undefined)).toBe("run");
      expect(conflictNoticeDelivery(id, about, undefined, undefined)).toBe("wait");
      expect(
        conflictNoticeDelivery(
          id,
          about,
          {
            ...open,
            standing: { draft: null, change: { kind: "unknown" } },
          },
          undefined,
        ),
      ).toBe("wait");
      for (const change of [
        { kind: "merging", reason: "claimed" },
        { kind: "sending", reason: "pending" },
      ] as const) {
        expect(
          conflictNoticeDelivery(
            id,
            about,
            { ...open, standing: { draft: null, change } },
            undefined,
          ),
        ).toBe("wait");
      }
      expect(
        conflictNoticeDelivery(id, about, null, {
          appId: about.appId,
          changes: [{ repo: about.repo, number: about.number, state: "closed" }],
        }),
      ).toMatchObject({ settled: "closed" });
      expect(
        conflictNoticeDelivery(
          id,
          about,
          {
            ...open,
            acceptedVersion: { number: about.conflict.version + 1 },
          },
          undefined,
        ),
      ).toMatchObject({ settled: "obsolete" });
      expect(
        conflictNoticeDelivery(
          id,
          about,
          {
            ...open,
            standing: { draft: null, change: { kind: "mergeable" } },
          },
          undefined,
        ),
      ).toMatchObject({ settled: "obsolete" });
    }).pipe(
      Effect.provide(
        Layer.merge(
          sqliteWithEngineTables,
          layerMemory(
            new Map([[notice.id, { message: notice, takenAt: T0, ownerUserId: "author" }]]),
          ),
        ),
      ),
    ),
);

// witness: apps/server/src/engine/domain/decide.ts | if (run?.state !== "queued") throw new Rejected("run-not-running"); → if (run === undefined) throw new Rejected("run-not-running");
it.effect(
  "TA16: A conflict notice queued behind a run is judged again before its run starts; one whose change merged, closed or was superseded is stopped and appears once as settled; breaks: a settled conflict spends a repair turn",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const records = yield* makeRecords;
      const owner = "author";
      const by = { kind: "mate", messageId: notice.id, ownerUserId: owner } as const;
      const { appId, repo, number, conflict } = notice.about;
      const open = {
        appId,
        number,
        acceptedVersion: { number: conflict.version },
        standing: { draft: null, change: { kind: "conflict" } },
      } as const;
      const merged = { appId, changes: [{ repo, number, state: "merged" }] } as const;
      const cases = [
        { name: "merged", branch: null, linked: merged, settled: "merged" },
        {
          name: "closed",
          branch: null,
          linked: { appId, changes: [{ repo, number, state: "closed" }] },
          settled: "closed",
        },
        {
          name: "superseded",
          branch: { ...open, acceptedVersion: { number: conflict.version + 1 } },
          settled: "obsolete",
        },
        { name: "same-version", branch: open },
        {
          name: "unknown-standing",
          branch: { ...open, standing: { draft: null, change: { kind: "unknown" } } },
        },
        { name: "unreadable", branch: undefined },
        { name: "already-started", branch: null, linked: merged, starts: "before-read" },
        { name: "starts-during-read", branch: null, linked: merged, starts: "during-read" },
      ] satisfies ReadonlyArray<{
        readonly name: string;
        readonly branch: Parameters<typeof conflictNoticeDelivery>[2];
        readonly linked?: Parameters<typeof conflictNoticeDelivery>[3];
        readonly settled?: "merged" | "closed" | "obsolete";
        readonly starts?: "before-read" | "during-read";
      }>;

      for (const { name, branch, linked, settled, starts } of cases) {
        const place = ConversationId.make(name);
        const repair = r(2, place);
        const first = r(1, place);
        const sendId = `mate-message:${notice.id}`;
        const { last } = yield* drive(store, initialState(place), [
          ...[send(), prepared(1, place), opened(1, place), sent(1, place)].map((command) =>
            envelope(command, { conversation: place }),
          ),
          envelope(
            { _tag: "Send", text: notice.words, mateMessage: mateMessageItemOf(notice) },
            { id: sendId, by, conversation: place },
          ),
        ]);
        expect(last?.result, name).toMatchObject({ _tag: "Accepted", runId: repair });

        const startRepair = Effect.gen(function* () {
          const commands: ReadonlyArray<Command> = [
            signal({
              kind: "turn-ended",
              turn: turn(1, place),
              outcome: { kind: "completed" },
              source: "agent",
            }),
            prepared(2, place),
            sent(2, place),
          ];
          yield* drive(
            store,
            yield* store.load(place),
            commands.map((command) => envelope(command, { conversation: place })),
          );
        });
        if (starts === "before-read") yield* startRepair;
        const before = yield* store.load(place);
        const view = {
          conversationId: place,
          seq: before.headSeq,
          queued: Object.values(before.runs).filter((run) => run.state === "queued"),
        };
        const deliver: MateEngineService["deliver"] = (target, command, id, principal) =>
          Effect.gen(function* () {
            const { last } = yield* drive(store, yield* store.load(target), [
              envelope(command, { id, by: principal, conversation: target }),
            ]);
            return last!.result;
          }).pipe(Effect.orDie);
        const recheck = stopSettledConflictNotice(
          notice,
          owner,
          view,
          { runId: repair, message: { opened: true, reached: starts === "before-read" } },
          (id, about) =>
            (starts === "during-read" ? startRepair : Effect.void).pipe(
              Effect.as(conflictNoticeDelivery(id, about, branch, linked)),
              Effect.orDie,
            ),
          deliver,
        );
        expect(yield* recheck, name).toBe(settled !== undefined);
        if (name === "merged") {
          // Retry the same Stop after its committed reply was lost.
          const { headSeq } = yield* store.load(place);
          expect(yield* recheck).toBe(true);
          expect((yield* store.load(place)).headSeq).toBe(headSeq);
        }
        const [run] = yield* records.runsById(place, [repair]);
        const read = yield* records.windowsOf(place, [first, repair]);
        const { items } = read([first, repair], { oldestOrdinal: 1, earlier: false });
        const notices = items.flatMap((item) =>
          item.kind === "person" &&
          item.mateMessage?.kind === "notice" &&
          item.mateMessage.id === notice.id
            ? [{ sendId: item.sendId, settled: item.mateMessage.settled }]
            : [],
        );
        expect(notices, name).toEqual([{ sendId, settled }]);
        if (settled !== undefined) {
          expect(run, name).toMatchObject({
            state: "ended",
            end: { kind: "stopped" },
            startedAt: null,
          });
          yield* startRepair;
          expect((yield* records.runsById(place, [repair]))[0], name).toMatchObject({
            state: "ended",
            end: { kind: "stopped" },
            startedAt: null,
          });
        } else if (starts !== undefined) {
          expect(run, name).toMatchObject({ state: "running", end: null });
        } else {
          expect(run, name).toMatchObject({ state: "queued", end: null, startedAt: null });
          if (name === "same-version") {
            yield* startRepair;
            expect((yield* records.runsById(place, [repair]))[0]).toMatchObject({
              state: "running",
              end: null,
            });
          }
        }
      }
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);
