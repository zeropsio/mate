import type { ServerConfig, ServerConfigStreamEvent } from "@t3tools/contracts";
import * as Option from "effect/Option";

export interface ServerConfigProjection {
  readonly config: ServerConfig;
  readonly latestEvent: ServerConfigStreamEvent;
  readonly source: "cache" | "live";
}

/**
 * Cached config keeps the provider and model catalog available across reconnects.
 * Usage-limit sources are current machine state, so a cache could restore a
 * set the machine no longer reports. Replay sends it as a separate event.
 */
export function withoutUsageLimitSources(config: ServerConfig): ServerConfig {
  if (config.usageLimitSources === undefined) return config;
  const { usageLimitSources: _sources, ...rest } = config;
  return rest;
}

export function applyServerConfigProjection(
  current: Option.Option<ServerConfigProjection>,
  event: ServerConfigStreamEvent,
): Option.Option<ServerConfigProjection> {
  switch (event.type) {
    case "snapshot": {
      // The separate usage-limit event owns this value. A config snapshot carries it forward.
      const carriedSources = Option.getOrUndefined(current)?.config.usageLimitSources;
      return Option.some({
        config:
          carriedSources === undefined
            ? event.config
            : { ...event.config, usageLimitSources: carriedSources },
        latestEvent: event,
        source: "live" as const,
      });
    }
    case "keybindingsUpdated":
      return Option.map(current, (projection) => ({
        config: {
          ...projection.config,
          keybindings: event.payload.keybindings,
          issues: event.payload.issues,
        },
        latestEvent: event,
        source: "live",
      }));
    case "providerStatuses":
      return Option.map(current, (projection) => ({
        config: {
          ...projection.config,
          providers: event.payload.providers,
        },
        latestEvent: event,
        source: "live",
      }));
    case "catalogs":
      return Option.map(current, (projection) => {
        const byInstance = new Map(
          event.payload.providers.map((catalog) => [catalog.instanceId, catalog]),
        );
        return {
          config: {
            ...projection.config,
            providers: projection.config.providers.map((provider) => {
              const catalog = byInstance.get(provider.instanceId);
              return catalog === undefined
                ? provider
                : {
                    ...provider,
                    slashCommands: catalog.slashCommands,
                    skills: catalog.skills,
                    ...(catalog.workspaceSnapshots === undefined
                      ? {}
                      : { workspaceSnapshots: catalog.workspaceSnapshots }),
                  };
            }),
            keybindings: event.payload.keybindings,
          },
          latestEvent: event,
          source: "live",
        };
      });
    case "providersChanged":
      return Option.map(current, (projection) => {
        const byId = new Map(
          projection.config.providers.map((provider) => [provider.instanceId, provider]),
        );
        const kept = new Set(event.payload.catalogsKept ?? []);
        for (const provider of event.payload.providers) {
          const previous = byId.get(provider.instanceId);
          byId.set(
            provider.instanceId,
            kept.has(provider.instanceId) && previous !== undefined
              ? {
                  ...provider,
                  models: previous.models,
                  slashCommands: previous.slashCommands,
                  skills: previous.skills,
                }
              : provider,
          );
        }
        return {
          config: {
            ...projection.config,
            providers: event.payload.instanceIds.flatMap((instanceId) => {
              const provider = byId.get(instanceId);
              return provider === undefined ? [] : [provider];
            }),
          },
          latestEvent: event,
          source: "live",
        };
      });
    case "mateUpdate":
      return Option.map(current, (projection) => {
        const { update: _previous, ...environment } = projection.config.environment;
        return {
          config: {
            ...projection.config,
            environment: {
              ...environment,
              ...(event.payload.update === null ? {} : { update: event.payload.update }),
            },
          },
          latestEvent: event,
          source: "live",
        };
      });
    case "hqKey":
      return Option.map(current, (projection) => {
        const { hqKey: _previous, ...config } = projection.config;
        return {
          config: event.payload.hqKey === null ? config : { ...config, hqKey: event.payload.hqKey },
          latestEvent: event,
          source: "live",
        };
      });
    case "settingsUpdated":
      return Option.map(current, (projection) => ({
        config: {
          ...projection.config,
          settings: event.payload.settings,
        },
        latestEvent: event,
        source: "live",
      }));
    case "usageLimitSourcesUpdated":
      return Option.map(current, (projection) => ({
        config: {
          ...projection.config,
          usageLimitSources: event.payload.sources.length > 0 ? event.payload.sources : undefined,
        },
        latestEvent: event,
        source: "live",
      }));
  }
}
