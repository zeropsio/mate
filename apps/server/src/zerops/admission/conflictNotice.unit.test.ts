import { expect, it } from "@effect/vitest";
import { ConversationId, mateMessageItemOf, type MateMessage } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { CLASHES_WITH_MAIN } from "@t3tools/shared/hqChanges";

import type { Command } from "../../engine/domain/command.ts";
import { initialState } from "../../engine/domain/state.ts";
import type { MateEngineService } from "../../engine/MateEngine.ts";
import { makeEngineStore } from "../../engine/store/EngineStore.ts";
import {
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
import { headerOf } from "../../engine/wire/EngineWire.ts";
import { makeRecords } from "../../engine/wire/records.ts";
import { Conversations } from "../../engine/Conversations.ts";
import { readConversationView } from "../../engine/read/conversationView.ts";
import { conversationRowOf } from "../../engine/read/conversationRow.ts";
import { settleBrokenNotice, stopSettledNotice } from "../work/MessageWork.ts";
import {
  checkNoticeDelivery,
  conflictNoticeDelivery,
  refusalNoticeDelivery,
} from "./conflictNotice.ts";

const revision = { environmentId: "env-1", epoch: 1 };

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
      const { id, about } = notice;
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
      const delivery = envelope({ _tag: "RecordSettledNotice", item: verdict }, options);
      const first = yield* drive(store, initialState(conversation), [delivery]);
      expect(first.last?.result).toMatchObject({ _tag: "Accepted" });
      expect(first.state.runs).toEqual({});
      const replay = yield* drive(store, first.state, [delivery]);
      expect(replay.last).toMatchObject({ duplicate: true, events: [] });
      expect(replay.state.runs).toEqual({});

      const records = yield* makeRecords;
      const window = yield* records.windowsOf(conversation, []);
      expect(window([], { oldestOrdinal: null, earlier: false }).items).toMatchObject([
        {
          kind: "person",
          runId: null,
          from: { kind: "mate", message: { id, kind: "notice", settled: "merged" } },
        },
      ]);
      yield* drive(store, replay.state, [send()]);
      const withRun = yield* records.windowsOf(conversation, [r(1)]);
      expect(withRun([r(1)], { oldestOrdinal: 1, earlier: false }).items[0]).toMatchObject({
        kind: "person",
        runId: null,
        from: { kind: "mate", message: { id, settled: "merged" } },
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
          changes: [{ number: about.number, state: "closed" }],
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
    }).pipe(Effect.provide(sqliteWithEngineTables)),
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
          linked: { appId, changes: [{ number, state: "closed" }] },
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
            {
              _tag: "Send",
              text: notice.words,
              from: { kind: "mate", message: mateMessageItemOf(notice) },
            },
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
          queued: Object.values(before.runs)
            .filter((run) => run.state === "queued")
            .map(({ stopAsked: _stopAsked, ...run }) => run),
        };
        const deliver: MateEngineService["deliver"] = (target, command, id, principal) =>
          Effect.gen(function* () {
            const { last } = yield* drive(store, yield* store.load(target), [
              envelope(command, { id, by: principal, conversation: target }),
            ]);
            return last!.result;
          }).pipe(Effect.orDie);
        const recheck = stopSettledNotice(
          notice,
          owner,
          view,
          {
            runId: repair,
            message: { opened: true, reached: starts === "before-read" },
          },
          (message) =>
            (starts === "during-read" ? startRepair : Effect.void).pipe(
              Effect.as(conflictNoticeDelivery(message.id, notice.about, branch, linked)),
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
          item.from.kind === "mate" &&
          item.from.message.kind === "notice" &&
          item.from.message.id === notice.id
            ? [{ sendId: item.sendId, settled: item.from.message.settled }]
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

// witness: apps/server/src/engine/domain/decide.ts | if (told?.state === "ended") return → if (told?.state === "queued") return
it.effect(
  "TA-REPAIRED: A conversation that broke off on a clash notice reads failed while HQ still says the clash or says nothing, and idle once it is repaired, its one notice settled in place; breaks: a Mate reads Work stopped over a clash that was repaired without it",
  () =>
    Effect.gen(function* () {
      const store = yield* makeEngineStore();
      const place = ConversationId.make("broken");
      const by = { kind: "mate", messageId: notice.id, ownerUserId: "author" } as const;
      yield* drive(store, initialState(place), [
        envelope(
          {
            _tag: "Send",
            text: notice.words,
            from: { kind: "mate", message: mateMessageItemOf(notice) },
          },
          { id: `mate-message:${notice.id}`, by, conversation: place },
        ),
        ...[
          prepared(1, place),
          opened(1, place),
          sent(1, place),
          signal({
            kind: "turn-ended",
            turn: turn(1, place),
            outcome: { kind: "failed", class: "permission", words: "No subscription." },
            source: "agent",
          }),
        ].map((command) => envelope(command, { conversation: place })),
      ]);
      const deliver: MateEngineService["deliver"] = (target, command, id, principal) =>
        Effect.gen(function* () {
          const { last } = yield* drive(store, yield* store.load(target), [
            envelope(command, { id, by: principal, conversation: target }),
          ]);
          return last!.result;
        }).pipe(Effect.orDie);
      const { appId, number, conflict } = notice.about;
      const at = (version: number) => ({
        appId,
        number,
        acceptedVersion: { number: version },
        standing: { draft: null, change: { kind: "conflict" as const } },
      });
      const readView = readConversationView(place).pipe(
        Effect.provideService(Conversations, { state: store.load } as never),
      );
      const look = (branch: Parameters<typeof conflictNoticeDelivery>[2]) =>
        Effect.gen(function* () {
          const view = (yield* readView)!;
          const settled = yield* settleBrokenNotice(
            view,
            (message) =>
              Effect.succeed(conflictNoticeDelivery(message.id, notice.about, branch, undefined)),
            deliver,
          );
          const after = (yield* readView)!;
          const { runs, ...rest } = yield* store.load(place);
          // A wake the notice's work left, broken as its own run was: it goes by the same notice.
          const own = Object.values(runs)[0]!;
          const woke = { ...own, id: r(2, place), ordinal: 2, personBody: null };
          return {
            settled,
            state: conversationRowOf(after, revision).state.kind,
            header: headerOf({ ...rest, runs }).runStatus,
            woke: headerOf({ ...rest, runs: { ...runs, [woke.id]: woke } }).runStatus,
          };
        });
      const broken = { settled: false, state: "failed", header: "error", woke: "error" };
      const mended = { settled: true, state: "idle", header: "ready", woke: "ready" };
      expect(yield* look(undefined)).toEqual(broken);
      expect(yield* look(at(conflict.version))).toEqual(broken);
      const people = { next: { who: ["ann"], move: "review" } } as const;
      expect(yield* look({ ...at(conflict.version), ...people })).toEqual(broken);
      expect(yield* look(at(conflict.version + 1))).toEqual(mended);
      expect(yield* look(at(conflict.version + 1))).toEqual({ ...mended, settled: false });
      const records = yield* makeRecords;
      const read = yield* records.windowsOf(place, [r(1, place)]);
      expect(
        read([r(1, place)], { oldestOrdinal: 1, earlier: false }).items.filter(
          (item) => item.kind === "person",
        ),
      ).toMatchObject([{ from: { message: { id: notice.id, settled: "obsolete" } } }]);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/zerops/admission/conflictNotice.ts | repos.some((entry) => entry.mergeability !== "clean") → repos[0]?.mergeability !== "clean"
it("TA-CLASHMERGE: A conflict notice for an Accepted version whose Merge a clash once stopped (not-merged, reason conflict) is settled once HQ has judged every repository of the change without a clash, and runs while one is not judged; breaks: a Mate starts repairing a clash that is gone, or one still there, in the change's second repository too, is settled or waits and nothing repairs it", () => {
  const { id, about } = notice;
  type Judged = "clean" | "unknown";
  const at = (reason: string, home?: Judged, second?: Judged) => ({
    appId: about.appId,
    number: about.number,
    acceptedVersion: { number: about.conflict.version },
    ...(home === undefined
      ? {}
      : {
          repos: [
            { repo: about.repo, head: about.head, mergeability: home },
            ...(second === undefined
              ? []
              : [{ repo: "api", head: about.head, mergeability: second }]),
          ],
        }),
    standing: { draft: null, change: { kind: "not-merged" as const, reason } },
  });
  const delivered = (reason: string, home?: Judged, second?: Judged) => {
    const verdict = conflictNoticeDelivery(id, about, at(reason, home, second), undefined);
    return typeof verdict === "string" ? verdict : verdict.settled;
  };
  expect({
    clean: delivered("conflict", "clean"),
    notJudged: delivered("conflict", "unknown"),
    secondNotJudged: delivered("conflict", "clean", "unknown"),
    unsaid: delivered("conflict"),
    another: delivered("refused", "unknown"),
  }).toEqual({
    clean: "obsolete",
    notJudged: "run",
    secondNotJudged: "run",
    unsaid: "run",
    another: "obsolete",
  });
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |   if (side === "accepted" && own.standing?.draft != null) return "wait"; →   if (side === "accepted" && own.next === null) return "wait";
it("TA-CLASHTURN: A clash's notice starts a run only while HQ names the merge of main as the Mate's next move for the side it tells: a Draft's for its own heads, an Accepted version's while no Draft stands on it; it waits while HQ or the other side holds the change, is settled where people review it, waits while this build cannot read the move HQ names, and an older HQ that names no next move starts it; breaks: a Mate starts a repair while the card asks a person, or repairs the Accepted version's clash in the middle of a Draft", () => {
  type Next = NonNullable<Parameters<typeof conflictNoticeDelivery>[2]>["next"];
  const { id, about } = notice;
  const mates: Next = { who: "mate", move: "merge-main" };
  const said = (side: "draft" | "accepted", next: Next, draftToo = false) => {
    const verdict = conflictNoticeDelivery(
      id,
      side === "draft" ? { ...about, conflict: { ...about.conflict, version: 0 } } : about,
      {
        appId: about.appId,
        number: about.number,
        acceptedVersion: { number: about.conflict.version },
        repos: [{ repo: about.repo, head: about.head }],
        standing: {
          draft: side === "draft" || draftToo ? { kind: "ready", note: CLASHES_WITH_MAIN } : null,
          change: side === "draft" ? null : { kind: "conflict" },
        },
        ...(next === undefined ? {} : { next }),
      },
      undefined,
    );
    return typeof verdict === "string" ? verdict : verdict.settled;
  };
  for (const side of ["draft", "accepted"] as const)
    expect(
      {
        mates: said(side, mates),
        describes: said(side, { who: "mate", move: "describe" }),
        waits: said(side, { who: null, move: "wait-build" }),
        people: said(side, { who: ["ann"], move: "review" }),
        disconnected: said(side, { who: "structure-writers", move: "reconnect" }),
        older: said(side, undefined),
        unread: said(side, null),
      },
      side,
    ).toEqual({
      mates: "run",
      describes: "wait",
      waits: "wait",
      people: "not-asked",
      disconnected: "wait",
      older: "run",
      unread: "wait",
    });
  expect(said("accepted", mates, true)).toBe("wait");
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |         ? "run" →         ? "wait"
it("TA-SENDINGCLASH: The clash notice of an Accepted version GitHub's branch is not in step with runs while HQ names the merge of main as the Mate's next move, and waits otherwise, under an older HQ and a Draft too; breaks: a clash beside commits on GitHub is never repaired, or a repair starts while HQ still sends the version", () => {
  type Next = NonNullable<Parameters<typeof conflictNoticeDelivery>[2]>["next"];
  const { id, about } = notice;
  const said = (next: Next, draft: { readonly kind: "ready" } | null = null) =>
    conflictNoticeDelivery(
      id,
      about,
      {
        appId: about.appId,
        number: about.number,
        acceptedVersion: { number: about.conflict.version },
        standing: { draft, change: { kind: "sending", reason: "diverged" } },
        ...(next === undefined ? {} : { next }),
      },
      undefined,
    );
  const mates: Next = { who: "mate", move: "merge-main" };
  expect(said(mates)).toBe("run");
  expect(said(mates, { kind: "ready" })).toBe("wait");
  expect(said({ who: null, move: "wait-github" })).toBe("wait");
  expect(said({ who: "mate", move: "describe" })).toBe("wait");
  expect(said({ who: ["ann"], move: "review" })).toBe("wait");
  expect(said(undefined)).toBe("wait");
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |       standing.kind === "rebuilding" || →       false ||
it("TA-UNSAID: While HQ cannot say whether an Accepted version still clashes (rebuilding it, GitHub disconnected, waiting for GitHub to judge it) its conflict notice waits, and one whose merge waits for a review is settled; breaks: a clash still there is settled and nothing repairs it", () => {
  const { id, about } = notice;
  const at = (
    change:
      | { readonly kind: "rebuilding" }
      | { readonly kind: "blocked"; readonly reason: "GitHub disconnected" }
      | { readonly kind: "merge-waits"; readonly reason: "checks" | "review" },
  ) => ({
    appId: about.appId,
    number: about.number,
    acceptedVersion: { number: about.conflict.version },
    standing: { draft: null, change },
  });
  const said = (change: Parameters<typeof at>[0]) =>
    conflictNoticeDelivery(id, about, at(change), undefined);
  expect(said({ kind: "rebuilding" })).toBe("wait");
  expect(said({ kind: "blocked", reason: "GitHub disconnected" })).toBe("wait");
  expect(said({ kind: "merge-waits", reason: "checks" })).toBe("wait");
  expect(said({ kind: "merge-waits", reason: "review" })).toMatchObject({ settled: "obsolete" });
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |     if (draft != null && "note" in draft && draft.note === CLASHES_WITH_MAIN && stands) →     if (draft != null && "note" in draft && draft.note === CLASHES_WITH_MAIN)
it("TA-DRAFTCLASH: A handed-over Draft's own conflict notice (version 0) runs while its Draft side still reads that it clashes with main at the notice's head; once a push moved that head, or the clash is gone, it settles without a run; breaks: a Mate spends a turn merging main into a Draft it already repaired", () => {
  const { id } = notice;
  const about = { ...notice.about, conflict: { version: 0, paths: ["nav.ts"] } };
  const at = (head: string, note?: typeof CLASHES_WITH_MAIN) => ({
    appId: about.appId,
    number: about.number,
    repos: [{ repo: about.repo, head }],
    standing: {
      draft: {
        kind: "ready" as const,
        ...(note === undefined ? {} : { note, repo: about.repo, notice: "taken" as const }),
      },
      change: null,
    },
  });
  expect(conflictNoticeDelivery(id, about, at(about.head, CLASHES_WITH_MAIN), undefined)).toBe(
    "run",
  );
  expect(
    conflictNoticeDelivery(id, about, at("b".repeat(40), CLASHES_WITH_MAIN), undefined),
  ).toMatchObject({ settled: "obsolete" });
  expect(conflictNoticeDelivery(id, about, at(about.head), undefined)).toMatchObject({
    settled: "obsolete",
  });
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts | about.conflict.heads ?? → false ||
it("TA-DRAFTCLASHREPOS: A Draft's conflict notice across repositories runs while the change stands at every head it was judged at, also where its opening repository holds none; a push to any of them settles it; breaks: a clash in the second repository alone never starts its Mate, or a Mate repairs a clash its push already ended", () => {
  const [api, web] = ["a".repeat(40), "c".repeat(40)];
  const about = {
    ...notice.about,
    repo: "web",
    head: web,
    conflict: {
      version: 0,
      paths: ["nav.ts"],
      heads: { api, web },
      clashes: [{ repo: "web", paths: ["nav.ts"] }],
    },
  };
  const at = (heads: Readonly<Record<string, string>>) =>
    conflictNoticeDelivery(
      notice.id,
      about,
      {
        appId: about.appId,
        number: about.number,
        repos: [
          { repo: "code", head: null },
          ...Object.entries(heads).map(([repo, head]) => ({ repo, head })),
        ],
        standing: {
          draft: { kind: "ready", note: CLASHES_WITH_MAIN, repo: "web", notice: "taken" },
          change: null,
        },
      },
      undefined,
    );
  expect(at({ api, web })).toBe("run");
  expect(at({ api: "b".repeat(40), web })).toMatchObject({ settled: "obsolete" });
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |   if (head === about.head) { →   if (head !== undefined) {
it("TA-REFUSALGATE: A refusal notice runs only while its open change stands at the head Core refused and HQ asks its Mate to repair it; it waits while HQ cannot say or merges it, and once a push moved the head, a merge or a close it settles without a run; breaks: a refusal of a head the Mate already pushed past spends a turn repairing what is gone", () => {
  const head = "b".repeat(40);
  const about = {
    appId: "app",
    repo: "group",
    number: 12,
    branch: "setup-api",
    head,
    refused: "files_past_bound",
  };
  type Branch = NonNullable<Parameters<typeof refusalNoticeDelivery>[2]>;
  const open = (
    at: string,
    standing: NonNullable<Branch["standing"]>["change"],
    who: "mate" | null,
  ): Branch => ({
    appId: "app",
    number: 12,
    standing: { draft: null, change: standing },
    repos: [{ repo: "group", head: at }],
    next: { who, move: who === null ? "wait-core" : "describe" },
  });
  const ended = (state: "merged" | "closed"): Parameters<typeof refusalNoticeDelivery>[3] => ({
    appId: "app",
    changes: [{ number: 12, state }],
  });
  const settled = (verdict: ReturnType<typeof refusalNoticeDelivery>) =>
    typeof verdict === "string" ? verdict : verdict.settled;
  expect(
    [
      refusalNoticeDelivery("r", about, open(head, null, "mate"), undefined),
      refusalNoticeDelivery("r", about, undefined, undefined),
      refusalNoticeDelivery(
        "r",
        about,
        open(head, { kind: "merging", reason: "claimed" }, null),
        undefined,
      ),
      refusalNoticeDelivery("r", about, open("c".repeat(40), null, "mate"), undefined),
      refusalNoticeDelivery("r", about, null, ended("merged")),
      refusalNoticeDelivery("r", about, null, ended("closed")),
    ].map(settled),
  ).toEqual(["run", "wait", "wait", "obsolete", "merged", "closed"]);
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |     settled: settled === "obsolete" && head === about.head ? "not-asked" : settled, →     settled,
it("TA-REFUSALNOTASKED: A refusal notice of the head its open change still stands at, whose repair HQ asks of someone other than its Mate or of nobody, settles as never its Mate's, never as a change that moved on, and waits while this build cannot read whom HQ asks, while one a push moved on settles as moved on; breaks: a Merge refused while its author holds the next move reads under its card that the change changed after HQ couldn't merge it", () => {
  const head = "b".repeat(40);
  const about = {
    appId: "app",
    repo: "web",
    number: 31,
    branch: "greeting",
    head,
    refused: "main_moved",
  };
  type Branch = NonNullable<Parameters<typeof refusalNoticeDelivery>[2]>;
  const at = (moved: string, next: Branch["next"]): Branch => ({
    appId: "app",
    number: 31,
    standing: { draft: null, change: { kind: "not-merged", reason: "refused" } },
    repos: [{ repo: "web", head: moved }],
    next,
  });
  const settled = (verdict: ReturnType<typeof refusalNoticeDelivery>) =>
    typeof verdict === "string" ? verdict : verdict.settled;
  expect(
    [
      refusalNoticeDelivery("r", about, at(head, { who: ["author-1"], move: "review" }), undefined),
      refusalNoticeDelivery("r", about, at(head, { who: null, move: "wait-core" }), undefined),
      refusalNoticeDelivery("r", about, at(head, null), undefined),
      refusalNoticeDelivery(
        "r",
        about,
        at("c".repeat(40), { who: ["author-1"], move: "review" }),
        undefined,
      ),
    ].map(settled),
  ).toEqual(["not-asked", "not-asked", "wait", "obsolete"]);
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts |     if (about.mergeStopped === true) { →     if (false) {
it("TA-MERGESTOPPED: A notice that a Merge of the Mate's change stopped runs while the change is open at the head it stopped at, whoever HQ names next, nobody or one this build cannot read included; it waits while HQ cannot say or merges it again, and a push, a merge or a close settles it without a run; breaks: a Merge stops at a file too large to merge, the card asks for a repair in the branch, and the Mate whose branch it is is never told", () => {
  const head = "b".repeat(40);
  const about = {
    appId: "app",
    repo: "web",
    number: 31,
    branch: "greeting",
    head,
    refused: "too_large",
    mergeStopped: true,
  } as const;
  type Branch = NonNullable<Parameters<typeof refusalNoticeDelivery>[2]>;
  type Standing = NonNullable<Branch["standing"]>["change"];
  const person: Branch["next"] = { who: ["author-1"], move: "review" };
  const at = (
    moved: string,
    next: Branch["next"],
    change: Standing = { kind: "not-merged", reason: "refused" },
  ): Branch => ({
    appId: "app",
    number: 31,
    standing: { draft: null, change },
    // The repository merged before the stop holds its own head and says nothing of this one.
    repos: [
      { repo: "api", head: "a".repeat(40) },
      { repo: "web", head: moved },
    ],
    next,
  });
  const ended = (state: "merged" | "closed"): Parameters<typeof refusalNoticeDelivery>[3] => ({
    appId: "app",
    changes: [{ number: 31, state }],
  });
  const delivered = (
    branch: Branch | null | undefined,
    linked?: Parameters<typeof refusalNoticeDelivery>[3],
  ) => {
    const verdict = refusalNoticeDelivery("r", about, branch, linked);
    return typeof verdict === "string" ? verdict : verdict.settled;
  };
  expect({
    person: delivered(at(head, person)),
    nobody: delivered(at(head, { who: null, move: "wait-core" })),
    unreadMove: delivered(at(head, null)),
    mate: delivered(at(head, { who: "mate", move: "describe" })),
    diverged: delivered(at(head, person, { kind: "sending", reason: "diverged" })),
    silent: delivered(undefined),
    mergingAgain: delivered(at(head, person, { kind: "merging", reason: "claimed" })),
    pushed: delivered(at("c".repeat(40), person)),
    merged: delivered(null, ended("merged")),
    closed: delivered(null, ended("closed")),
  }).toEqual({
    person: "run",
    nobody: "run",
    unreadMove: "run",
    mate: "run",
    diverged: "run",
    silent: "wait",
    mergingAgain: "wait",
    pushed: "obsolete",
    merged: "merged",
    closed: "closed",
  });
});

// witness: apps/server/src/zerops/admission/conflictNotice.ts | ? build.id === about.buildId && (build.state === "failed" || build.state === "unavailable") → ? true
it("TA-CHECKGATE: A failed-check notice runs only while the failure it tells is the change's own: for a preview build HQ names, that build still failed or ended unavailable, whatever head a restack or a partial merge left; else the change still at the notice's head; whoever HQ names next and while an Accepted version still sends to GitHub; it waits while HQ cannot say or merges it, and a later build, a push, a merge or a close settles it without a run; breaks: an Accept's failure told while its author holds the next move is dropped, a build the Mate could not run is told and settled unread, a restacked change's Rebuild failure or a newer Draft's beside a diverged GitHub branch is never repaired, or a failure a Retry already replaced spends a turn repairing what is gone", () => {
  const head = "b".repeat(40);
  const preview = {
    appId: "app",
    repo: "group",
    number: 12,
    branch: "setup-api",
    head,
    failed: ["preview-build"],
    buildId: "build-a",
  } as const;
  const { buildId: _, ...unnamed } = preview;
  const github = { ...unnamed, failed: ["github"] } as const;
  type Branch = NonNullable<Parameters<typeof checkNoticeDelivery>[2]>;
  const open = (
    at: string,
    build: { id: string; state: "failed" | "unavailable" | "building" } | undefined,
    who: "mate" | "author",
    standing: NonNullable<Branch["standing"]>["change"] = null,
  ): Branch => ({
    appId: "app",
    number: 12,
    standing: { draft: null, change: standing },
    repos: [{ repo: "group", head: at }],
    ...(build === undefined ? {} : { previewBuild: build }),
    next:
      who === "mate" ? { who: "mate", move: "describe" } : { who: ["author-1"], move: "describe" },
  });
  const ended = (state: "merged" | "closed"): Parameters<typeof checkNoticeDelivery>[3] => ({
    appId: "app",
    changes: [{ number: 12, state }],
  });
  const settled = (verdict: ReturnType<typeof checkNoticeDelivery>) =>
    typeof verdict === "string" ? verdict : verdict.settled;
  const failedA = { id: "build-a", state: "failed" } as const;
  expect(
    [
      checkNoticeDelivery("c", preview, open(head, failedA, "author"), undefined),
      checkNoticeDelivery("c", preview, open(head, failedA, "mate"), undefined),
      checkNoticeDelivery(
        "c",
        preview,
        open(head, { id: "build-b", state: "building" }, "mate"),
        undefined,
      ),
      checkNoticeDelivery("c", preview, open("c".repeat(40), failedA, "mate"), undefined),
      checkNoticeDelivery(
        "c",
        preview,
        open(head, { id: "build-a", state: "unavailable" }, "mate"),
        undefined,
      ),
      checkNoticeDelivery(
        "c",
        preview,
        open(head, { id: "build-b", state: "unavailable" }, "mate"),
        undefined,
      ),
      checkNoticeDelivery("c", preview, open(head, undefined, "mate"), undefined),
      checkNoticeDelivery("c", preview, open("c".repeat(40), undefined, "mate"), undefined),
      checkNoticeDelivery("c", { ...preview, head: "" }, open(head, failedA, "mate"), undefined),
      checkNoticeDelivery(
        "c",
        preview,
        open(head, failedA, "mate", { kind: "sending", reason: "diverged" }),
        undefined,
      ),
      checkNoticeDelivery(
        "c",
        unnamed,
        open(head, { id: "build-b", state: "building" }, "mate"),
        undefined,
      ),
      checkNoticeDelivery("c", github, open(head, undefined, "author"), undefined),
      checkNoticeDelivery("c", github, open("c".repeat(40), undefined, "author"), undefined),
      checkNoticeDelivery("c", preview, undefined, undefined),
      checkNoticeDelivery(
        "c",
        preview,
        open(head, failedA, "mate", { kind: "merging", reason: "claimed" }),
        undefined,
      ),
      checkNoticeDelivery("c", preview, null, ended("merged")),
      checkNoticeDelivery("c", preview, null, ended("closed")),
      checkNoticeDelivery("c", preview, null, undefined),
    ].map(settled),
  ).toEqual([
    "run",
    "run",
    "obsolete",
    "run",
    "run",
    "obsolete",
    "run",
    "obsolete",
    "run",
    "run",
    "run",
    "run",
    "obsolete",
    "wait",
    "wait",
    "merged",
    "closed",
    "obsolete",
  ]);
});
