import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import type { ProcessRunInput } from "../../processRunner.ts";
import type { ZeropsRepository } from "../ZeropsRepositorySource.ts";
import type { ZeropsWorkspaceObservation } from "../ZeropsWorkspaceObserver.ts";
import { laneStands, makeCrewShell, script } from "./CrewShell.ts";

const OBSERVED_AT = "2026-12-14T10:00:00.000Z";

const mount = (host: string): ZeropsRepository => ({
  host,
  mountPath: `/var/www/${host}`,
  remotePath: "/var/www",
});

/** A shell over the given mounts with nothing remembered, as after a restart; ssh calls are kept. */
const freshShell = (
  mounts: ReadonlyArray<ZeropsRepository>,
  observe: (repository: ZeropsRepository) => ZeropsWorkspaceObservation,
) => {
  const ran: Array<ProcessRunInput> = [];
  const shell = makeCrewShell({
    runner: {
      run: (input) =>
        Effect.sync(() => {
          ran.push(input);
          return {
            stdout: "head\tabc\n",
            stderr: "",
            code: ChildProcessSpawner.ExitCode(0),
            timedOut: false,
            stdoutTruncated: false,
            stderrTruncated: false,
            stdoutInvalidUtf8: false,
            stderrInvalidUtf8: false,
          };
        }),
    },
    known: Effect.succeed([]),
    mounted: Effect.succeed({ _tag: "available", repositories: mounts }),
    observe: (repository) => Effect.succeed(observe(repository)),
  });
  return { shell, ran };
};

// witness: apps/server/src/zerops/crew/CrewShell.ts | ? mounts.repositories.find((entry) => entry.host === host) → ? mounts.repositories.find((entry) => entry.mountPath === host)
it.effect(
  "CM-OBSERVEHOST: A crew script on a mounted host nothing has verified yet, as every host is after a restart, runs once the host's identity is observed and is guarded by that identity; breaks: after a restart the crew refuses the Mate's own Draft copy for good",
  () =>
    Effect.gen(function* () {
      const { shell, ran } = freshShell([mount("app-1")], (repository) => ({
        _tag: "available",
        repository: {
          ...repository,
          identity: { projectId: "project-a", serviceId: "service-b" },
          rootId: "zerops:root",
        },
        git: { state: "ready", shallow: false },
        observedAt: OBSERVED_AT,
      }));

      const result = yield* shell
        .run("app-1", script("git rev-parse HEAD"), { timeout: "10 seconds" })
        .pipe(Effect.match({ onFailure: (error) => error.reason, onSuccess: (out) => out.code }));

      expect(result).toBe(0);
      expect(ran.map((input) => input.args.at(-2))).toEqual(["app-1"]);
      expect(ran[0]?.args.at(-1)).toContain("project-a");
      expect(ran[0]?.args.at(-1)).toContain("service-b");
    }),
);

// witness: apps/server/src/zerops/crew/CrewShell.ts |       if (seen?._tag === "available") return seen.repository; →       if (seen !== undefined) return seen.repository;
it.effect(
  "CM-UNVERIFIED: A host that is not mounted, or whose identity the observation cannot confirm, is refused as unverified and no crew script runs on it; breaks: a reused hostname receives a crew write",
  () =>
    Effect.gen(function* () {
      const { shell, ran } = freshShell([mount("app-1")], (repository) => ({
        _tag: "unavailable",
        repository,
        reason: "Remote project/service identity mismatch",
        observedAt: OBSERVED_AT,
      }));
      const outcome = (host: string) =>
        shell.repository(host).pipe(
          Effect.match({
            onFailure: (error) => `${error.reason}: ${error.detail}`,
            onSuccess: (repository) => `resolved ${repository.host}`,
          }),
        );

      expect([yield* outcome("app-1"), yield* outcome("gone-2")]).toEqual([
        "unverified: Remote project/service identity mismatch",
        "unverified: it is not mounted",
      ]);
      const runs = yield* Effect.forEach(["app-1", "gone-2"], (host) =>
        shell
          .run(host, script("true"), { timeout: "10 seconds" })
          .pipe(Effect.match({ onFailure: (error) => error.reason, onSuccess: () => "ran" })),
      );
      expect(runs).toEqual(["unverified", "unverified"]);
      expect(ran).toEqual([]);
    }),
);

// witness: apps/server/src/zerops/crew/CrewShell.ts | ${laneDirectory(seat)}/.git → ${laneDirectory(seat)}
it("CM-COPYSTANDS: A copy stands only with its own link to git; breaks: a folder an unfinished removal left counts as a copy, and its builder's git reads and commits the tree around it", () => {
  expect(laneStands({ crew: "crew1", handle: "ada" })).toBe("[ -e .crew/crew1-ada/.git ]");
});
