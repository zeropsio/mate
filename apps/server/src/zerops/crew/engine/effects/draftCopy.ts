/**
 * `crew.draft.copy` (replay-safe): the Mate's own copies of a run's Draft, the leases its
 * conversations hold on the Draft's branch, brought to a head the crew just handed the Draft, so
 * the Draft's address shows the Draft as it is while the crew works.
 *
 * Each copy fetches the Draft's branch through zcp, as a builder's tree does, then moves to the head
 * under its landing lock (`CrewIntegration.followCopy`): a fast-forward of a clean tree only, so a
 * copy holding the Mate's own edits or commits is left as it is and named. A copy that moved has its
 * dev servers restarted through its supervisor (`zcp-devsup ctl`, spec-mate §2.8a.2), each declared
 * server the Mate runs, so a server whose command or files changed runs the Draft's code. Its
 * evidence is the copy's head: run again, a copy at the head moves nothing and restarts nothing.
 *
 * @module zerops/crew/engine/effects/draftCopy
 */
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { EffectHandler } from "../../../../engine/outbox/EffectWorker.ts";
import { ZeropsCli } from "../../../ZeropsCli.ts";
import { shellQuote } from "../../../ZeropsWorkspaceAccess.ts";
import { CrewIntegration } from "../../CrewIntegration.ts";
import { decideDraft, type MateCopyFollow } from "../../crewDraft.ts";
import { CrewShell, script, type CrewShellError, type CrewShellService } from "../../CrewShell.ts";
import type { CrewEffectPayload, CrewEffectValues } from "../command.ts";
import { CrewDeliveryContext } from "../CrewDeliveryContext.ts";
import { CREW_EFFECT_KINDS, done, payloadOf, settled } from "./shared.ts";

type DraftCopyPayload = Extract<CrewEffectPayload, { readonly kind: "crew.draft.copy" }>;

/** `zcp-devsup ctl`'s exit when the service runs no supervisor, and for a name it does not know. */
const CTL_NO_SUPERVISOR = 2;
const CTL_UNKNOWN_NAME = 3;

/** One `ctl` answer waits up to 60 s; a copy restarts a handful of servers one after another. */
const RESTART_TIMEOUT = Duration.minutes(3);

const DevServers = Schema.Struct({
  servers: Schema.Record(
    Schema.String,
    Schema.Struct({
      source: Schema.optionalKey(Schema.String),
      desired: Schema.optionalKey(Schema.String),
    }),
  ),
});
const decodeDevServers = Schema.decodeUnknownOption(Schema.fromJsonString(DevServers));

/** A copy's dev servers after its move: restarted (none to restart, or no supervisor), or why not. */
type DevServersRestart =
  | { readonly kind: "restarted" }
  | { readonly kind: "failed"; readonly detail: string };

const RESTARTED: DevServersRestart = { kind: "restarted" };
const restartFailed = (detail: string): DevServersRestart => ({ kind: "failed", detail });

/**
 * The servers a copy's declaration names that the Mate keeps running, restarted one by one: a
 * restart reads the declaration first, so a server the Draft's code changed runs as changed, and a
 * name the Draft's declaration dropped is gone, not a failure. A copy whose service runs no
 * supervisor has nothing to restart.
 */
const restartDevServers = (shell: CrewShellService, host: string) =>
  Effect.gen(function* (): Effect.fn.Return<DevServersRestart, CrewShellError> {
    const status = yield* shell.run(
      host,
      script(
        `command -v zcp-devsup >/dev/null 2>&1 || exit ${CTL_NO_SUPERVISOR}\n` +
          `exec zcp-devsup ctl --json status\n`,
      ),
      { timeout: RESTART_TIMEOUT },
    );
    if (status.code === CTL_NO_SUPERVISOR) return RESTARTED;
    const read = decodeDevServers(status.stdout.trim());
    if (status.code !== 0 || Option.isNone(read)) {
      return restartFailed(
        `Its supervisor did not answer: ${status.stderr.trim() || `exit ${status.code}`}`,
      );
    }
    const names = Object.entries(read.value.servers).flatMap(([name, server]) =>
      server.source === "declared" && server.desired === "running" ? [name] : [],
    );
    if (names.length === 0) return RESTARTED;
    const restarted = yield* shell.run(
      host,
      script(
        names
          .map(
            (name) =>
              `zcp-devsup ctl --json restart ${shellQuote(name)} >/dev/null 2>&1 || ` +
              `{ [ $? -eq ${CTL_UNKNOWN_NAME} ] || printf '%s\\n' ${shellQuote(name)}; }\n`,
          )
          .join(""),
      ),
      { timeout: RESTART_TIMEOUT },
    );
    const failed = restarted.stdout.split("\n").filter((line) => line !== "");
    if (restarted.timedOut) return restartFailed("Its restart outlasted its bound.");
    return failed.length === 0 ? RESTARTED : restartFailed(`${failed.join(", ")} did not restart.`);
  }).pipe(
    Effect.catchTags({ CrewShellError: (error) => Effect.succeed(restartFailed(error.message)) }),
  );

export const makeDraftCopy = Effect.gen(function* () {
  const cli = yield* ZeropsCli;
  const integration = yield* CrewIntegration;
  const shell = yield* CrewShell;
  const context = yield* CrewDeliveryContext;

  const follow = (alias: string, branch: string, head: string) =>
    Effect.gen(function* () {
      const fetched = yield* cli.gitFetch({ alias, branch });
      const copy =
        fetched.outcome === "refused"
          ? decideDraft("copy", { kind: "pool", fetched: false, detail: fetched.detail })
          : yield* integration.followCopy(alias, head, (objects) =>
              cli.gitFetchContents({ alias, objects }),
            );
      if (copy.kind !== "fast-forwarded") return { alias, copy } satisfies MateCopyFollow;
      const restart = yield* restartDevServers(shell, alias);
      return {
        alias,
        copy,
        ...(restart.kind === "failed" ? { devServers: restart.detail } : {}),
      } satisfies MateCopyFollow;
    });

  return {
    kind: CREW_EFFECT_KINDS.draftCopy,
    run: (row) =>
      settled(
        Effect.gen(function* () {
          const { branch, head } = payloadOf<DraftCopyPayload>(row);
          const copies = yield* Effect.forEach(yield* context.mateCopies(branch), (alias) =>
            follow(alias, branch, head),
          );
          return done({ copies } satisfies CrewEffectValues["crew.draft.copy"]);
        }),
      ),
  } satisfies EffectHandler;
});
