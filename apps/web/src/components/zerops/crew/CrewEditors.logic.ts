/**
 * What the crewmate editor computes: *Runs on*'s logins, models and effort levels from the Mate's
 * provider catalog, and where a builder's copy may live. One Save applies at the crewmate's next
 * message (in a fresh conversation).
 *
 * The crew home's format is `@t3tools/shared/crewHome`'s, and the form ↔
 * definition adapter is `zerops/crew/crewHome.ts`.
 */
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  type CrewCommand,
  type CrewDevHost,
  type CrewLogin,
  type CrewSnapshot,
  type Crewmate,
  type ServerProvider,
} from "@t3tools/contracts";
import { isCrewLeaseAlias } from "../../../zerops/crew/crewHome";

/** A login *Runs on* offers: whether its agent also hosts the crew tools. */
interface CrewLoginOption extends CrewLogin {
  readonly tools: boolean;
}

/**
 * The logins a crewmate may run on: every installed, enabled one whose agent
 * carries the crew's rules (`threadProfile`). The lead hands out and lands
 * the work with the crew tools, so it is offered only an agent that hosts them.
 */
export function crewLoginOptions(
  providers: ReadonlyArray<ServerProvider>,
  lead: boolean,
): ReadonlyArray<CrewLoginOption> {
  return providers.flatMap((provider) => {
    const profile = provider.threadProfile;
    if (!provider.enabled || !provider.installed || profile === undefined) return [];
    if (lead && !profile.tools) return [];
    const agent =
      agentIdForProviderInstance(provider.instanceId) ?? agentIdForDriverKind(provider.driver);
    return [
      {
        id: provider.instanceId,
        label: provider.displayName ?? provider.instanceId,
        ...(agent === undefined ? {} : { agent }),
        tools: profile.tools,
      },
    ];
  });
}

export function crewModelOptions(
  providers: ReadonlyArray<ServerProvider>,
  loginId: string,
): ReadonlyArray<{ readonly slug: string; readonly name: string }> {
  const provider = providers.find((candidate) => candidate.instanceId === loginId);
  return (provider?.models ?? []).map((model) => ({ slug: model.slug, name: model.name }));
}

/**
 * What a crewmate runs on, named as its login's catalog names them: the login,
 * then the model and effort it sets (`null` where it keeps the login's default).
 */
export function crewRunsOn(
  crewmate: Pick<Crewmate, "login" | "model" | "effort">,
  providers: ReadonlyArray<ServerProvider>,
): { readonly login: string; readonly model: string | null; readonly effort: string | null } {
  const model =
    crewmate.model === null
      ? null
      : (crewModelOptions(providers, crewmate.login.id).find(
          (option) => option.slug === crewmate.model,
        )?.name ?? crewmate.model);
  const effort =
    crewmate.effort === null
      ? null
      : (crewEffortOptions(providers, crewmate.login.id, crewmate.model).find(
          (option) => option.id === crewmate.effort,
        )?.label ?? crewmate.effort);
  return { login: crewmate.login.label, model, effort };
}

/**
 * The model option each agent's effort is (the one a crewmate's effort sets
 * on the server): Claude's `effort`, Codex's and Grok's `reasoningEffort`,
 * Cursor's `reasoning`, OpenCode's `variant`.
 */
const EFFORT_OPTION_IDS: ReadonlySet<string> = new Set([
  "effort",
  "reasoningEffort",
  "reasoning",
  "variant",
]);

/** A model's effort levels: the choices of its effort option. */
export function crewEffortOptions(
  providers: ReadonlyArray<ServerProvider>,
  loginId: string,
  modelSlug: string | null,
): ReadonlyArray<{ readonly id: string; readonly label: string }> {
  if (modelSlug === null) return [];
  const model = providers
    .find((candidate) => candidate.instanceId === loginId)
    ?.models.find((candidate) => candidate.slug === modelSlug);
  const descriptor = model?.capabilities?.optionDescriptors?.find(
    (candidate) => candidate.type === "select" && EFFORT_OPTION_IDS.has(candidate.id),
  );
  return descriptor?.type === "select"
    ? descriptor.options.map((option) => ({ id: option.id, label: option.label }))
    : [];
}

/**
 * Where a crewmate's copy may live: the dev services the engine names, with
 * whether each reaches a database, and any service the crew already names, so an
 * edit never loses one (its database unknown). Held leases in either list are private.
 */
export function crewDevHosts(
  crew: Pick<CrewSnapshot, "devHosts"> & {
    readonly hosts: ReadonlyArray<{ readonly host: string }>;
  },
): ReadonlyArray<CrewDevHost> {
  const services = crew.devHosts.filter(({ host }) => !isCrewLeaseAlias(host));
  const named = new Set(services.map((host) => host.host));
  return [
    ...services,
    ...crew.hosts
      .filter(({ host }) => !named.has(host) && !isCrewLeaseAlias(host))
      .map((host): CrewDevHost => ({ host: host.host, database: null })),
  ];
}

/**
 * What a crewmate's Save sends once the crew home is written: a crewmate the crew has gets its job
 * at its next message (in a fresh conversation when its login changed); one it lacks joins by
 * Apply whenever the crew stands, the first one of an emptied crew too. Before the crew stands,
 * nothing: *Start the crew* applies it.
 */
export function crewmateSaveCommand(input: {
  readonly handle: string;
  readonly onRoster: boolean;
  readonly crewApplied: boolean;
  readonly loginChanged: boolean;
}): CrewCommand | null {
  if (input.onRoster) {
    return {
      _tag: "jobSave",
      handle: input.handle,
      apply: input.loginChanged ? "fresh" : "nextTurn",
    };
  }
  return input.crewApplied ? { _tag: "apply" } : null;
}
