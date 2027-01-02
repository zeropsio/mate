import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { crewOwnerId } from "@t3tools/contracts";

import { ZeropsCli } from "../../../ZeropsCli.ts";
import { ZeropsRepositorySource } from "../../../ZeropsRepositorySource.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { makeCopyGiveBack } from "./copyGiveBack.ts";

/**
 * One copy with a clean lane, on a lease unless `asked` says otherwise; every step that ends
 * something is told in order. `holds`: the files zcp says it alone has, `null` for no answer.
 */
const givingBack = (
  answer: unknown,
  discardUnlanded = false,
  mounted = true,
  holds: ReadonlyArray<string> | null = [],
  asked: {
    readonly letGo?: ReadonlyArray<string> | null;
    readonly onService?: true;
    readonly writtenSince?: true;
    readonly unmarked?: true;
    readonly letGoCommits?: number;
    /** The commits its removal counts, which went in nowhere. */
    readonly commits?: number | null;
  } = {},
) =>
  Effect.gen(function* () {
    const steps: Array<string> = [];
    const stoodAs: Array<unknown> = [];
    const giveBack = yield* makeCopyGiveBack.pipe(
      Effect.provideService(CrewStore, {
        getLane: () => Effect.succeed(Option.some({})),
        deleteLane: () => Effect.sync(() => void steps.push("row")),
      } as never),
      Effect.provideService(CrewWorkspace, {
        standsOn: (_key: unknown, options: { stop?: boolean }) =>
          Effect.sync(() => {
            if (options.stop) steps.push("stop");
            return Option.some({
              host: "tinypool-1",
              ...(asked.unmarked ? {} : { stoodAs: "m1" }),
            });
          }),
        cleanup: (
          _key: unknown,
          options: { goesWithLease?: boolean; stoodAs?: unknown; letGoCommits?: number },
        ) =>
          Effect.sync(() => {
            if (options.goesWithLease) return { _tag: "clear" };
            if (asked.commits === null || (asked.commits ?? 0) > (options.letGoCommits ?? Infinity))
              return { _tag: "kept", unlanded: asked.commits, dirty: false };
            stoodAs.push(options.stoodAs);
            if (asked.writtenSince) return { _tag: "kept", unlanded: 0, dirty: true };
            steps.push("files", "row");
            return { _tag: "removed" };
          }),
      } as never),
      Effect.provideService(ZeropsCli, {
        leaseHolds: () =>
          Effect.succeed(
            holds === null
              ? { outcome: "unread", reason: "older zcp" }
              : { outcome: "holds", files: holds },
          ),
        leaseReleaseCopy: () =>
          Effect.sync(() => {
            steps.push("zcp");
            return answer;
          }),
      } as never),
      Effect.provideService(ZeropsRepositorySource, {
        refresh: Effect.succeed({
          _tag: "available",
          repositories: mounted ? [{ host: "tinypool-1" }] : [],
        }),
      } as never),
    );
    const result = yield* giveBack({ conversationId: crewOwnerId("main") } as never, {
      handle: "bob",
      discardUnlanded,
      ...(asked.letGo === undefined ? {} : { letGo: asked.letGo }),
      ...(asked.letGoCommits === undefined ? {} : { letGoCommits: asked.letGoCommits }),
      ...(asked.onService ? {} : { lease: { id: "lease-1" }, host: "tinypool-1" }),
    });
    const outcome = result._tag === "Done" && result.outcome.kind === "ok" && result.outcome.value;
    return { steps, outcome, stoodAs, tag: result._tag };
  });

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | const goesWithLease = leased && !asked.discardUnlanded && asked.letGo === undefined; → const goesWithLease = false;
it.effect(
  "CE-ZCPFIRST: A copy on a lease goes only once zcp released the lease, and one zcp keeps stays whole with its files named; on Discard it goes at once; breaks: Mate deletes the copy before zcp reads what only it holds, and files git ignores are lost",
  () =>
    Effect.gen(function* () {
      const kept = yield* givingBack({
        outcome: "refused",
        leases: [
          {
            lease: "tinypool-1",
            unsaved: {
              files: ["!! /var/www/.crew/main-bob/uploads/", "?? notes.md"],
              commits: ["abc123 Draft"],
            },
          },
        ],
      });
      expect(kept.steps).toEqual(["zcp"]);
      expect(kept.outcome).toMatchObject({
        _tag: "lease-kept",
        copyStands: true,
        unsaved: { files: 2, names: ["uploads/", "notes.md"], commits: 1 },
      });
      expect((yield* givingBack({ outcome: "failed", reason: "no answer" })).steps).toEqual([
        "zcp",
      ]);
      expect((yield* givingBack({ outcome: "released" })).steps).toEqual(["zcp", "row"]);
      expect((yield* givingBack({ outcome: "ended" })).steps).toEqual(["zcp", "row"]);
      expect((yield* givingBack({ outcome: "released" }, true)).steps).toEqual([
        "stop",
        "files",
        "row",
        "zcp",
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | if (needsCleanup || unmounted) yield* → if (needsCleanup) yield*
it.effect(
  "CE-UNMOUNTEDBACK: A copy whose lease isn't mounted keeps its record until zcp ended the lease; breaks: zcp refuses, and the copy that stays is one the crew no longer knows",
  () =>
    Effect.gen(function* () {
      const steps = (answer: unknown) =>
        Effect.map(givingBack(answer, false, false), (g) => g.steps);
      expect([
        yield* steps({ outcome: "failed", reason: "no answer" }),
        yield* steps({ outcome: "released" }),
      ]).toEqual([["zcp"], ["zcp", "row"]]);
      const kept = yield* givingBack({ outcome: "failed", reason: "no answer" }, false, false);
      expect(kept.outcome).toMatchObject({ _tag: "lease-kept", copyStands: true });
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | if (held !== null && !isLetGo(held, asked.letGo)) → if (false)
it.effect(
  "CE-HELDFILES: A copy that goes here, on a lease or on a dev service, is read once more with its processes stopped, and goes only with files its person let go by name; breaks: an upload written while the question stood, or one nobody was told of, is deleted",
  () =>
    Effect.gen(function* () {
      const released = { outcome: "released" };
      const uploads = ["uploads/a.png"];
      for (const onService of [{}, { onService: true }] as const) {
        const named = yield* givingBack(released, true, true, uploads, {
          ...onService,
          letGo: ["uploads/"],
        });
        expect(named.steps.slice(0, 3)).toEqual(["stop", "files", "row"]);
        // Written between that read and the removal: the next try reads it and names it.
        const written = yield* givingBack(released, true, true, uploads, {
          ...onService,
          letGo: ["uploads/"],
          writtenSince: true,
        });
        expect([written.steps, written.stoodAs, written.tag]).toEqual([["stop"], ["m1"], "Retry"]);
        const unnamed = yield* givingBack(released, true, true, [...uploads, "dev.db"], {
          ...onService,
          letGo: ["uploads/"],
        });
        expect(unnamed.steps).toEqual(["stop"]);
        expect(unnamed.outcome).toMatchObject({
          _tag: "lease-kept",
          copyStands: true,
          unsaved: { files: 2, names: ["uploads/a.png", "dev.db"] },
        });
        // Not read, it is tried again: nothing asks once its crewmate is gone.
        const unread = yield* givingBack(released, true, true, null, onService);
        const unmarked = { ...onService, letGo: ["uploads/"], unmarked: true } as const;
        const ungit = yield* givingBack(released, true, true, uploads, unmarked);
        for (const each of [unread, ungit])
          expect([each.steps, each.tag]).toEqual([["stop"], "Retry"]);
        const toldUnread = yield* givingBack(released, true, true, null, {
          ...onService,
          letGo: null,
        });
        expect(toldUnread.steps.slice(0, 3)).toEqual(["stop", "files", "row"]);
        expect(toldUnread.stoodAs).toEqual([null]);
        const readSince = yield* givingBack(released, true, true, uploads, {
          ...onService,
          letGo: null,
        });
        expect(readSince.steps).toEqual(["stop"]);
      }
      // Nobody was asked and nobody discards: on a dev service there is no zcp release to refuse it.
      const quiet = yield* givingBack(released, false, true, uploads, { onService: true });
      expect(quiet.steps).toEqual(["stop"]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | letGoCommits: asked.letGoCommits, → letGoCommits: undefined,
it.effect(
  "CE-HELDCOMMITS: A dropped copy holding more commits that went in nowhere than its Drop named stays with all of them counted, and one holding no more goes; breaks: commits its person was never shown are deleted with the files they let go",
  () =>
    Effect.gen(function* () {
      const drop = (commits: number) =>
        givingBack({ outcome: "released" }, true, true, ["a.ts"], {
          onService: true,
          letGo: ["a.ts"],
          letGoCommits: 1,
          commits,
        });
      const more = yield* drop(3);
      expect([more.steps, more.outcome]).toEqual([
        ["stop"],
        { _tag: "unlanded-commits", commits: 3, files: ["a.ts"] },
      ]);
      expect((yield* drop(1)).outcome).toEqual({ _tag: "removed" });
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | cleaned.unlanded !== null && → true &&
it.effect(
  "CE-UNCOUNTED: A dropped copy whose commits git can't count stays at once, its answer saying they weren't counted; breaks: the Drop is tried again without end and its person hears nothing",
  () =>
    Effect.gen(function* () {
      const kept = yield* givingBack({ outcome: "released" }, true, true, ["a.ts"], {
        onService: true,
        letGo: ["a.ts"],
        letGoCommits: 1,
        commits: null,
      });
      expect(kept.outcome).toEqual({ _tag: "unlanded-commits", commits: null, files: ["a.ts"] });
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | commits: asked.letGoCommits === undefined ? 0 : asked.letGoCommits, → commits: 0,
it.effect(
  "CE-COMMITSSTAND: A dropped copy that stays for a file nobody let go still tells of the commits its Drop named; breaks: its row says the copy holds no commits while it does",
  () =>
    Effect.gen(function* () {
      const kept = yield* givingBack({ outcome: "released" }, true, true, ["a.ts"], {
        onService: true,
        letGo: null,
        letGoCommits: 2,
      });
      expect(kept.outcome).toMatchObject({
        _tag: "lease-kept",
        unsaved: { files: 1, names: ["a.ts"], commits: 2 },
      });
    }),
);
