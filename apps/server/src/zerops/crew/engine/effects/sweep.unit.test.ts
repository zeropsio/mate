import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { ZeropsRepositories } from "../../../ZeropsRepositorySource.ts";
import { CrewShell } from "../../CrewShell.ts";
import { CrewStore } from "../../CrewStore.ts";
import { CrewWorkspace, type SweepLane } from "../../CrewWorkspace.ts";
import {
  copyReads,
  copyUnreadable,
  makeSweep,
  SWEEP_SUBJECT,
  sweepHostGone,
  sweptUnrecorded,
} from "./sweep.ts";

const mounts = (hosts: ReadonlyArray<string>, limitations?: ReadonlyArray<string>) =>
  ({
    _tag: "available",
    repositories: hosts.map((host) => ({
      host,
      mountPath: `/var/www/${host}`,
      remotePath: "/var/www",
    })),
    ...(limitations === undefined ? {} : { limitations }),
  }) satisfies ZeropsRepositories;

// witness: apps/server/src/zerops/crew/engine/effects/sweep.ts |   !mounts.repositories.some((repo) => repo.host === host); →   false;
it("CE-SWEEPGONE: A boot's sweep ends once a whole read of the mounts lacks its host past the first tries; one still mounted, a read that is not whole, and the first tries are asked again; breaks: a service unmounted for good is retried for minutes after every boot and holds the Mate's update and the crewmate's next turn", () => {
  const gone = (read: ZeropsRepositories, attempt = 5) => sweepHostGone(read, "appdev", attempt);
  expect({
    gone: gone(mounts(["apidev"])),
    booting: gone(mounts(["apidev"]), 1),
    mounted: gone(mounts(["appdev"])),
    partial: gone(mounts([], ["Some attachments could not be identified."])),
    unread: gone({ _tag: "unavailable", reason: "no table" }),
  }).toEqual({ gone: true, booting: false, mounted: false, partial: false, unread: false });
});

// witness: apps/server/src/zerops/crew/engine/effects/sweep.ts |           Effect.catchTags({ CrewGitError: () => Effect.succeed(undefined) }), →           Effect.catchTags({}),
it.effect(
  "CE-SWEEPOTHERS: A copy git can't read doesn't stop the others on its service from being read, and is told as unread; breaks: one broken copy, and no copy of that service is swept after a restart",
  () =>
    Effect.gen(function* () {
      const lane = (name: string) =>
        ({
          crew: "main",
          lane: name,
          host: "appdev",
          recordedTip: "old",
          frozenSince: null,
        }) as never;
      const clean: SweepLane = { handle: "quinn", _tag: "clean", tip: "own" };
      const unread: SweepLane = {
        handle: "pip",
        _tag: "parked",
        reason: "unreadable-ref",
        paths: [],
      };
      const recorded: Array<string> = [];
      const handler = yield* makeSweep.pipe(
        Effect.provideService(CrewWorkspace, {
          sweep: () => Effect.succeed({ lanes: [unread, clean], brokenRefs: [] }),
        } as never),
        Effect.provideService(CrewStore, {
          lanesOnHost: () => Effect.succeed([lane("pip"), lane("quinn")]),
          updateLane: (_crew: string, name: string) => Effect.sync(() => recorded.push(name)),
        } as never),
        Effect.provideService(CrewShell, {
          run: (_host: string, script: string) =>
            Effect.succeed(
              script.includes("main-pip")
                ? { stdout: "", stderr: "fatal: bad object HEAD", code: 128, timedOut: false }
                : {
                    stdout: `present\tyes\ntip\town\nparent\told\nsubject\t${SWEEP_SUBJECT}\n`,
                    stderr: "",
                    code: 0,
                    timedOut: false,
                  },
            ),
        } as never),
      );
      const outcome = yield* handler.run({
        conversationId: "crew/main",
        payload: { host: "appdev", checked: [] },
      } as never);
      const lanes = (outcome as { outcome?: { value?: { lanes: ReadonlyArray<SweepLane> } } })
        .outcome?.value?.lanes;
      expect([recorded, lanes?.map(({ handle, _tag }) => [handle, _tag])]).toEqual([
        ["quinn"],
        [
          ["pip", "parked"],
          ["quinn", "committed"],
        ],
      ]);
      expect(lanes?.map(copyUnreadable)).toEqual([true, false]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/sweep.ts | CrewGitError: () => Effect.succeed(false) → CrewGitError: () => Effect.succeed(true)
it.effect(
  "CE-COPYREADS: The look at an unread copy tells one git can't read from one that reads, and writes nothing in it; breaks: a broken copy is swept each minute, or the look commits what stands in a copy",
  () =>
    Effect.gen(function* () {
      const scripts: Array<string> = [];
      const looked = (code: number) =>
        copyReads(
          {
            run: (_host: string, script: string) => {
              scripts.push(script);
              return Effect.succeed({ stdout: "", stderr: "", code, timedOut: false });
            },
          } as never,
          "appdev",
          { crew: "main", handle: "pip" } as never,
        );
      expect([yield* looked(0), yield* looked(128)]).toEqual([true, false]);
      expect(scripts[0]).not.toMatch(/commit|mktemp|gitdir|add/u);
    }),
);

// witness: apps/server/src/zerops/crew/engine/effects/sweep.ts | copy: reads ? ({ _tag: "clean" } as const) → copy: !reads ? ({ _tag: "clean" } as const)
it.effect(
  "CE-UNRECORDED: A copy the crew has no record of is told as reading or not; breaks: once its lease is back, the need about it stands for good and Try again changes nothing",
  () =>
    Effect.gen(function* () {
      const told = (code: number) =>
        Effect.map(
          sweptUnrecorded(
            {
              run: () => Effect.succeed({ stdout: "", stderr: "", code, timedOut: false }),
            } as never,
            "tinypool-1",
            { crew: "main", handle: "pip" } as never,
          ),
          (told) => ("copy" in told ? told.copy._tag : undefined),
        );
      expect([yield* told(0), yield* told(128)]).toEqual(["clean", "unread"]);
    }),
);
