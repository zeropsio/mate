import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { crewOwnerId } from "@t3tools/contracts";

import { ZeropsCli } from "../../../ZeropsCli.ts";
import { ZeropsRepositorySource } from "../../../ZeropsRepositorySource.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace } from "../../CrewWorkspace.ts";
import { makeCopyGiveBack } from "./copyGiveBack.ts";

/** One pool copy with a clean lane; every step that ends something is told in order. */
const givingBack = (answer: unknown, discardUnlanded = false, mounted = true) =>
  Effect.gen(function* () {
    const steps: Array<string> = [];
    const giveBack = yield* makeCopyGiveBack.pipe(
      Effect.provideService(CrewStore, {
        getLane: () => Effect.succeed(Option.some({})),
        deleteLane: () => Effect.sync(() => void steps.push("row")),
      } as never),
      Effect.provideService(CrewWorkspace, {
        cleanup: (_key: unknown, options: { goesWithLease?: boolean }) =>
          Effect.sync(() => {
            if (options.goesWithLease) return { _tag: "clear" };
            steps.push("files", "row");
            return { _tag: "removed" };
          }),
      } as never),
      Effect.provideService(ZeropsCli, {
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
      lease: { id: "lease-1" },
      host: "tinypool-1",
    });
    const outcome = result._tag === "Done" && result.outcome.kind === "ok" && result.outcome.value;
    return { steps, outcome };
  });

// witness: apps/server/src/zerops/crew/engine/effects/copyGiveBack.ts | goesWithLease: leased && !asked.discardUnlanded → goesWithLease: false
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
