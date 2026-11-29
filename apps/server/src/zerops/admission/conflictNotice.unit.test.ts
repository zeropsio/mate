import { expect, it } from "@effect/vitest";
import type { MateMessage } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { initialState } from "../../engine/domain/state.ts";
import { makeEngineStore } from "../../engine/store/EngineStore.ts";
import {
  T0,
  conversation,
  drive,
  envelope,
  r,
  send,
  sqliteWithEngineTables,
} from "../../engine/testing/fixtures.ts";
import { makeRecords } from "../../engine/wire/records.ts";
import { layerMemory, ZeropsMateMessageLedger } from "../ZeropsMateMessageLedger.ts";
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
  "TA15: A taken conflict notice for a merged, closed or superseded change opens no run and appears once as settled after replay; only known conflict at the notice's Accepted version admits a run; breaks: an obsolete conflict spends a turn and appears as open in chat",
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
