/**
 * agentCliRelease — on a Zerops Mate, the agent CLIs run the versions this release names.
 *
 * The release names an agent's CLI version as its compatibility policy's `recommendedVersion`
 * (`model-manifest.json`). A Mate's CLIs come from its image once, when its container is born,
 * and nothing moved them after: a Mate kept the Claude Code it was born with, refresh defects the
 * later versions fixed included. So at every start (each Mate update restarts the server) every
 * agent whose installed version is older than the named one gets the named one, through the one
 * maintenance runner the settings' update uses: its lock, its check of the installed version
 * after, its state on the agent. It never downgrades: a newer CLI a person installed stays.
 *
 * The installers download from their vendors: each try is bounded by the runner's timeout, a
 * failed one is tried again after 10 s, 1 min and 5 min, and the last failure is logged with the
 * agent, both versions and the runner's reason, while the agent keeps the CLI it has. A native
 * installer puts the new version beside the old one and switches its link in one rename, so a
 * running turn keeps the binary it started on.
 *
 * Elsewhere (a desktop, a dev server) the person's CLIs are theirs and nothing is installed.
 *
 * @module spi/agentCliRelease
 */
import type { ServerProvider } from "@t3tools/contracts";
import { compareSemverVersions } from "@t3tools/shared/semver";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../config.ts";
import { ProviderMaintenanceRunner } from "../provider/providerMaintenanceRunner.ts";
import { ProviderRegistry } from "../provider/Services/ProviderRegistry.ts";
import { isZeropsEnvironment } from "../zerops/ZeropsEnvironment.ts";

/** A vendor's download fails now and then: tried again after each of these. */
const RETRY_AFTER = [Duration.seconds(10), Duration.minutes(1), Duration.minutes(5)];

const STABLE = /^\d+\.\d+\.\d+$/;

/** The version the release names for this agent when its installed one is older, else none. */
export const releaseVersionToInstall = (
  provider: Pick<ServerProvider, "enabled" | "installed" | "version" | "compatibilityAdvisory">,
): string | undefined => {
  const named = provider.compatibilityAdvisory?.recommendedVersion ?? undefined;
  const installed = provider.version?.replace(/^v/, "");
  if (!provider.enabled || !provider.installed || named === undefined) return undefined;
  if (installed === undefined || !STABLE.test(installed)) return undefined;
  return compareSemverVersions(installed, named) < 0 ? named : undefined;
};

export const AgentCliReleaseLive = Layer.effectDiscard(
  Effect.gen(function* () {
    if (!isZeropsEnvironment(yield* ServerConfig)) return;
    const registry = yield* ProviderRegistry;
    const runner = yield* ProviderMaintenanceRunner;
    const scope = yield* Effect.scope;
    /** Each agent instance and named version is installed by one fiber per server run. */
    const started = new Set<string>();

    const installOnce = (provider: ServerProvider, version: string) =>
      runner
        .updateProvider({
          provider: provider.driver,
          instanceId: provider.instanceId,
          targetVersion: version,
        })
        .pipe(
          Effect.mapError((error) => error.reason),
          Effect.flatMap(({ providers }) => {
            const state = providers.find(
              (candidate) => candidate.instanceId === provider.instanceId,
            )?.updateState;
            return state?.status === "succeeded"
              ? Effect.void
              : Effect.fail(state?.message ?? "The install left no state.");
          }),
        );

    const install = (provider: ServerProvider, version: string) => {
      const attempt = (retries: ReadonlyArray<Duration.Duration>): Effect.Effect<void, string> =>
        installOnce(provider, version).pipe(
          Effect.catch((reason) => {
            const [wait, ...rest] = retries;
            return wait === undefined
              ? Effect.fail(reason)
              : Effect.logWarning("agent CLI release: try failed, trying again", {
                  instanceId: provider.instanceId,
                  version,
                  reason,
                  after: Duration.format(wait),
                }).pipe(Effect.andThen(Effect.sleep(wait)), Effect.andThen(attempt(rest)));
          }),
        );
      return Effect.logInfo("agent CLI release: installing", {
        instanceId: provider.instanceId,
        installed: provider.version,
        version,
      }).pipe(
        Effect.andThen(attempt(RETRY_AFTER)),
        Effect.andThen(
          Effect.logInfo("agent CLI release: installed", {
            instanceId: provider.instanceId,
            version,
          }),
        ),
        Effect.catch((reason) =>
          Effect.logError(
            "agent CLI release: the vendor's installer failed, the agent keeps its CLI",
            {
              driver: provider.driver,
              instanceId: provider.instanceId,
              installed: provider.version,
              version,
              reason,
            },
          ),
        ),
      );
    };

    yield* registry.snapshots.pipe(
      Stream.runForEach((providers) =>
        Effect.forEach(
          providers,
          (provider) => {
            const version = releaseVersionToInstall(provider);
            const key = `${provider.instanceId}@${version}`;
            if (version === undefined || started.has(key)) return Effect.void;
            started.add(key);
            return install(provider, version).pipe(Effect.forkIn(scope), Effect.asVoid);
          },
          { discard: true },
        ),
      ),
      Effect.forkIn(scope),
    );
  }),
);
