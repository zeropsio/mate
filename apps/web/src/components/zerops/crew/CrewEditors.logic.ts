/**
 * What the crewmate's page computes: *Runs on*'s logins, models and effort levels from the Mate's
 * provider catalog, where a builder's copy may live, what the page offers (`crewmatePage`), and
 * what a save sends: at the crewmate's next message, in a fresh conversation where its login, seat
 * or copy changed. And the crew's own *Lead asks before building* switch (`crewAsksFirst`).
 *
 * The crew home's format is `@t3tools/shared/crewHome`'s, and the form ↔
 * definition adapter is `zerops/crew/crewHome.ts`.
 */
import { crewEffortDescriptor, crewRunsAt } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import {
  agentIdForDriverKind,
  agentIdForProviderInstance,
  type CrewCommand,
  type CrewDevHost,
  type CrewLogin,
  type CrewMemberKind,
  type CrewSnapshot,
  type Crewmate,
  type ModelSelection,
  type ProviderOptionDescriptor,
  type ServerProvider,
} from "@t3tools/contracts";
import type { CrewDefinition, CrewMemberSpec } from "@t3tools/shared/crewHome";
import { isCrewLeaseAlias } from "../../../zerops/crew/crewHome";

/** The login a crewmate the home names none for runs on. */
export const CREW_DEFAULT_LOGIN = "claudeAgent";

/** A login *Runs on* offers: whether its agent also hosts the crew tools. */
interface CrewLoginOption extends CrewLogin {
  readonly tools: boolean;
}

/**
 * The logins a crewmate may run on: every installed, enabled one whose agent
 * carries the crew's rules (`threadProfile`). The lead hands out and lands
 * the work with the crew tools, so it is offered only an agent that hosts them.
 * Where an agent has several accounts here, each is called by its address.
 */
export function crewLoginOptions(
  providers: ReadonlyArray<ServerProvider>,
  lead: boolean,
): ReadonlyArray<CrewLoginOption> {
  const several = (driver: ServerProvider["driver"]) =>
    providers.filter((provider) => provider.enabled && provider.driver === driver).length > 1;
  return providers.flatMap((provider) => {
    const profile = provider.threadProfile;
    if (!provider.enabled || !provider.installed || profile === undefined) return [];
    if (lead && !profile.tools) return [];
    const agent =
      agentIdForProviderInstance(provider.instanceId) ?? agentIdForDriverKind(provider.driver);
    return [
      {
        id: provider.instanceId,
        label:
          (several(provider.driver) ? provider.auth.email : undefined) ??
          provider.displayName ??
          provider.instanceId,
        ...(agent === undefined ? {} : { agent }),
        tools: profile.tools,
      },
    ];
  });
}

/**
 * What someone new runs on until its *Runs on* is picked: what the Mate itself runs (its main
 * conversation's model and effort, `useMateModel`) where a crewmate in its seat may run on that
 * login (`crewLoginOptions`); else the crew's default login on its own default model.
 */
export function crewNewRunsOn(
  providers: ReadonlyArray<ServerProvider>,
  lead: boolean,
  mate: Pick<ModelSelection, "instanceId" | "model" | "options"> | undefined,
): { readonly login: string; readonly model: string | null; readonly effort: string | null } {
  if (
    mate === undefined ||
    !crewLoginOptions(providers, lead).some((login) => login.id === mate.instanceId)
  )
    return { login: CREW_DEFAULT_LOGIN, model: null, effort: null };
  const descriptor = crewEffortDescriptor(providers, mate.instanceId, mate.model);
  const effort = mate.options?.find((option) => option.id === descriptor?.id)?.value;
  return {
    login: mate.instanceId,
    model: mate.model,
    effort: typeof effort === "string" ? effort : null,
  };
}

/**
 * What *Runs on* shows a crewmate on: its login, the model it runs (the login's default model
 * while it names none), and that model's effort option set to the effort it runs at (the option's
 * default while it names none), as the composer's control reads a model's options.
 */
export function crewRunsOnChoice(
  providers: ReadonlyArray<ServerProvider>,
  runsOn: { readonly login: string; readonly model: string | null; readonly effort: string | null },
): {
  readonly model: string;
  readonly effort: string | null;
  readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
} {
  const { model, effort } = crewRunsAt(providers, runsOn);
  const descriptor = crewEffortDescriptor(providers, runsOn.login, model);
  return {
    model: model ?? "",
    effort,
    descriptors:
      descriptor === undefined
        ? []
        : [{ ...descriptor, ...(effort === null ? {} : { currentValue: effort }) }],
  };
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
 * A save the crewmate cannot carry on its conversation through: its login, its seat or the dev
 * service its copy lives on changed (the crew rules it began with say them), as the Mate judges it.
 */
type CrewmateRuns = Pick<CrewMemberSpec, "login" | "kind"> & {
  readonly host?: string | undefined;
};

export const crewmateNeedsFresh = (
  before: CrewmateRuns | undefined,
  after: CrewmateRuns,
): boolean =>
  before !== undefined &&
  ((before.login ?? CREW_DEFAULT_LOGIN) !== (after.login ?? CREW_DEFAULT_LOGIN) ||
    before.kind !== after.kind ||
    before.host !== after.host);

/**
 * What a crewmate's Save sends once the crew home is written: a crewmate the crew has gets its job
 * at its next message (in a fresh conversation where `crewmateNeedsFresh`); one it lacks joins by
 * Apply whenever the crew stands, the first one of an emptied crew too. Before the crew stands,
 * nothing: *Create crew* applies it.
 */
export function crewmateSaveCommand(input: {
  readonly handle: string;
  readonly onRoster: boolean;
  readonly crewApplied: boolean;
  readonly fresh: boolean;
}): CrewCommand | null {
  if (input.onRoster) {
    return {
      _tag: "jobSave",
      handle: input.handle,
      apply: input.fresh ? "fresh" : "nextTurn",
    };
  }
  return input.crewApplied ? { _tag: "apply" } : null;
}

/** What the crewmate's page offers, by who it is and where it stands. */
export interface CrewmatePageModel {
  /** Someone new: its name field open, nothing written until *Add to <crew>*. */
  readonly fresh: boolean;
  /**
   * *Open conversation*: `open` to the conversation it has in this crew, `off` before it has
   * worked here; `null` for someone new, who has none to offer.
   */
  readonly conversation: "open" | "off" | null;
  /** The ··· menu (Clear its conversation, Remove from <crew>), for one that sits already. */
  readonly menu: { readonly clear: boolean } | null;
  /** The seat control, for one that sits already: `leadTaken` names who leads, Leads then off. */
  readonly seat: { readonly leadTaken: string | null } | null;
  /** *Works in*: a builder, where the project has several places. */
  readonly worksIn: boolean;
  /** The persona chip: only where the Mate keeps a crewmate's persona. */
  readonly persona: boolean;
  /** *Add to <crew>*: on once someone new has a name; `null` for one that sits already. */
  readonly add: boolean | null;
}

export function crewmatePage(input: {
  readonly known: Pick<CrewMemberSpec, "handle"> | undefined;
  readonly standing: Pick<Crewmate, "handle" | "currentThreadId"> | undefined;
  /** The name as typed. */
  readonly name: string;
  readonly seat: CrewMemberKind;
  /** The name of another crewmate who leads this crew; `null` while nobody else does. */
  readonly otherLead: string | null;
  /** The dev services and pools of the project a builder may work in. */
  readonly places: number;
  /** The Mate keeps a crewmate's persona (`crewPersonaKept`). */
  readonly personaKept: boolean;
}) {
  const handle = input.known?.handle ?? input.standing?.handle;
  const fresh = handle === undefined;
  const threadId = input.standing?.currentThreadId ?? null;
  return {
    fresh,
    conversation: fresh ? null : threadId === null ? "off" : "open",
    menu: fresh ? null : { handle, clear: threadId !== null },
    seat: fresh ? null : { leadTaken: input.otherLead },
    worksIn: input.seat === "writer" && input.places > 1,
    persona: input.personaKept,
    add: fresh ? input.name.trim() !== "" : null,
  } as const;
}

/**
 * Whether the Mate keeps a crewmate's persona: a Mate older than it omits the key from every
 * crewmate it reports, and refuses it in `crewmates.yaml`. With no crewmate standing yet nothing
 * says otherwise.
 */
export const crewPersonaKept = (crewmates: ReadonlyArray<Crewmate>): boolean =>
  crewmates.length === 0 || crewmates.some((crewmate) => "persona" in crewmate);

/**
 * The crew's *Lead asks before building* switch: the setting its home holds (off unless it says
 * `leadAsksFirst: true`), shown whether a lead sits or not, so a lead joining never turns it
 * under the person; pressable only while a lead sits to ask (`offered`), its reason said where not.
 */
export function crewAsksFirst(
  definition: Pick<CrewDefinition, "leadAsksFirst">,
  hasLead: boolean,
): { readonly on: boolean; readonly offered: boolean } {
  return { on: definition.leadAsksFirst === true, offered: hasLead };
}
