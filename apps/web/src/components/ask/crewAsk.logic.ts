/**
 * A crew a Mate sets up in its answer, as a `crew-ask` fence: the goal it works to and who is on
 * it — each crewmate's name, role and part, the agent, model and effort it runs on, and a
 * builder's place (`host`: a dev service or dev pool, by its hostname), setup (`setup`: the
 * command that readies a fresh copy, its dependencies installed) and check (`check`: the command
 * that builds its part). The card
 * reads that crew on this Mate's own sign-ins: an agent it isn't signed in to runs on one it is,
 * and the card says so. Its press opens the Crew tab's setup filled in with it, to change and
 * start there.
 */
import {
  crewEffortOptions,
  crewModelOptions,
} from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { isZeropsInstanceRunnable } from "@t3tools/client-runtime/data";
import type { MateOpenDraft } from "@t3tools/client-runtime/zerops/projectFlow";
import {
  type CrewFenceBase,
  crewFenceBaseOf,
} from "@t3tools/client-runtime/zerops/crew/crewRunBase";
import type { ZeropsAgentAvailability } from "@t3tools/client-runtime/zerops/agentAvailability";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import {
  agentIdForDriverKind,
  type CrewRunDraftKey,
  isZeropsAgentId,
  type CrewMemberKind,
  type CrewRun,
  type CrewStatus,
  type ProviderInstanceId,
  type ServerProvider,
  type ZeropsAgentId,
} from "@t3tools/contracts";
import { onlyCrewPlace, type CrewPlaces } from "@t3tools/shared/crewHome";
import type { CrewAskSeat } from "@t3tools/shared/crewTemplates";
import { codeReposOf } from "@t3tools/shared/recipeRepo";

import { crewLoginOptions } from "../zerops/crew/CrewEditors.logic";
import { type AskState, askKeyOf } from "./ask.logic";
import { crewLoginLimitedUntil } from "../zerops/crew/crewLimit.logic";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

/** The roles a fence names, as the crew's kinds: a builder changes files, a reviewer reads. */
const ROLES: Readonly<Record<string, CrewMemberKind>> = {
  lead: "lead",
  builder: "writer",
  reviewer: "reader",
};

/** A crew of eight tints, one of them the Mate's. */
const MOST_CREWMATES = 7;
const LONGEST_NAME = 40;
const LONGEST_PART = 240;
const LONGEST_TEXT = 4000;

/** One crewmate as the Mate set it up: its agent, model and effort as the Mate named them. */
export interface CrewAskCrewmate {
  readonly name: string;
  readonly kind: CrewMemberKind;
  /** One line: what it is responsible for. */
  readonly part: string;
  readonly agent: string | undefined;
  readonly model: string | undefined;
  readonly effort: string | undefined;
  /** A builder's dev service or dev pool as the Mate named it; never a reader's. */
  readonly host: string | undefined;
  /** A builder's setup as the Mate named it; never a reader's. */
  readonly setup: string | undefined;
  /** A builder's check as the Mate named it; never a reader's. */
  readonly check: string | undefined;
}

export interface CrewAsk {
  /** Its fence's text (`askKeyOf`) as parsed; on its card, the card's own key (`crewCardKeyOf`). */
  readonly key: string;
  /** A verb and its subject: "Set up a crew for the checkout". */
  readonly title: string;
  /** The crew's own name, as its card and the Crew tab head it: "Checkout crew". */
  readonly name: string | undefined;
  readonly why: string | undefined;
  /** What the crew builds and why, as the setup's goal says it. */
  readonly goal: string;
  readonly crew: ReadonlyArray<CrewAskCrewmate>;
  /** What its first run builds on, as the fence says it (`crewRunBase`). */
  readonly draft: CrewFenceBase;
  /** The Board task its fence says the run does, by HQ's id (`useCrewCardTask`). */
  readonly task: string | undefined;
}

/**
 * Where a run's work goes, as its card and its header say it: HQ's title now, the number unread;
 * with no Draft named, the branch its run lands on once it started (`CrewRun.lands`), else that it
 * builds on main while the Mate has open Drafts.
 */
export interface CrewDraftLine {
  readonly words: string;
  /** The words say why no crew starts in the Draft, so the card draws no start. */
  readonly held: boolean;
}

export function crewDraftLine(
  draft: CrewRunDraftKey | undefined,
  /** The Mate's open Drafts; `null` while HQ has not said them. */
  open: ReadonlyArray<MateOpenDraft> | null,
  /** Where the card's run in no Draft lands, once it started. */
  lands?: CrewRun["lands"],
): CrewDraftLine | null {
  if (draft === undefined) {
    const read = (lands ?? []).filter((land) => land.branch !== null);
    // A started run names the branch its dev services had checked out; before it, work with no
    // Draft starts from main, said whenever the Mate has a Draft its work may live on.
    const on =
      read.length === 0
        ? "Builds on the merged code"
        : oneOrMany(
            read.length,
            `Lands on branch ${read[0]!.branch}`,
            `Lands on ${read.map((land) => `${land.branch} in ${land.host}`).join(", ")}`,
          );
    const [only, ...more] = open ?? [];
    if (only === undefined) return read.length === 0 ? null : { words: on, held: false };
    return {
      words:
        more.length === 0
          ? `${on}, not on Draft · ${only.title}`
          : `${on}, not on your ${more.length + 1} open Drafts`,
      held: false,
    };
  }
  const found = open?.find((change) => change.number === draft.number);
  const heads = codeReposOf((found?.repos ?? []).filter((entry) => entry.hasHead)).length;
  if (open !== null && heads === 0) {
    return { words: "That Draft is no longer open", held: true };
  }
  if (heads > 1) return { words: CREW_TASK_WORDS.draftAcrossRepos, held: true };
  return { words: `Builds in Draft · ${found?.title ?? `#${draft.number}`}`, held: false };
}

function text(value: unknown, longest: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed.slice(0, longest);
}

/**
 * A crew's goal, whole: it becomes the crew's brief as the card holds it, and one too long for a
 * brief is refused by the crew's home in words (`CREW_BRIEF_MAX_CHARS`), never cut here.
 */
export const goalText = (value: unknown): string | undefined => text(value, Infinity);

/** One line of words, as a row says it: its breaks folded into spaces. */
const line = (value: unknown, longest: number): string | undefined =>
  text(typeof value === "string" ? value.replace(/\s+/gu, " ") : value, longest);

/** A card's title in plain words: a Mate that copies a brief's heading copies its `#` too. */
export const askTitle = (value: unknown, longest: number): string | undefined =>
  line(typeof value === "string" ? value.replace(/^\s*#{1,6}\s+/u, "") : value, longest);

function crewmateOf(value: unknown): CrewAskCrewmate | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  const name = line(fields.name, LONGEST_NAME);
  const part = line(fields.part, LONGEST_PART);
  const kind = typeof fields.role === "string" ? ROLES[fields.role] : undefined;
  if (name === undefined || part === undefined || kind === undefined) return null;
  return {
    name,
    kind,
    part,
    agent: line(fields.agent, LONGEST_NAME)?.toLowerCase(),
    model: line(fields.model, LONGEST_PART),
    effort: line(fields.effort, LONGEST_NAME)?.toLowerCase(),
    host: kind === "writer" ? line(fields.host, LONGEST_NAME) : undefined,
    setup: kind === "writer" ? line(fields.setup, LONGEST_PART) : undefined,
    check: kind === "writer" ? line(fields.check, LONGEST_PART) : undefined,
  };
}

/** The crew a `crew-ask` fence sets up, or `null` for words that set up none. */
export function parseCrewAsk(source: string): CrewAsk | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const fields = raw as Record<string, unknown>;
  const title = askTitle(fields.title, LONGEST_PART);
  const goal = goalText(fields.goal);
  const draft = crewFenceBaseOf(fields.draft);
  if (title === undefined || goal === undefined || !Array.isArray(fields.crew)) return null;
  if (draft === null) return null;
  const crew = fields.crew.map(crewmateOf);
  if (
    crew.length === 0 ||
    crew.length > MOST_CREWMATES ||
    crew.some((crewmate) => crewmate === null) ||
    crew.filter((crewmate) => crewmate?.kind === "lead").length > 1
  ) {
    return null;
  }
  return {
    key: askKeyOf(source.trim()),
    title,
    name: line(fields.name, LONGEST_NAME),
    why: text(fields.why, LONGEST_TEXT),
    goal,
    crew: crew as ReadonlyArray<CrewAskCrewmate>,
    draft,
    task: line(fields.task, LONGEST_PART),
  };
}

/** What the goal says before its first heading: what the crew builds and why. */
export const crewAskGoalLead = (goal: string): string =>
  (goal.split(/^#{1,6}\s/mu)[0] ?? goal).trim() || goal;

/** An agent as a fence names it, as its driver: Claude Code's is `claudeAgent`. */
const driverOf = (agent: string): string =>
  agent === "claude" || agent === "claude-code" ? "claudeAgent" : agent;

/** An agent's name for the person: "Codex", "OpenCode". */
function agentName(agent: string): string {
  const id = agentIdForDriverKind(driverOf(agent));
  if (id !== undefined) return ZEROPS_AGENT_NAMES[id];
  if (isZeropsAgentId(agent)) return ZEROPS_AGENT_NAMES[agent];
  return agent === "opencode" ? "OpenCode" : agent;
}

/** An agent the Mate named that this Mate isn't signed in to. */
export interface CrewAskMissingAgent {
  readonly name: string;
  /** Its driver, for its mark. */
  readonly driver: string;
  /** The agent Mate signs people in to; `undefined` for one it signs nobody in to (OpenCode). */
  readonly agentId: ZeropsAgentId | undefined;
}

/** Each login's sign-in as the model picker reads it (`resolveZeropsProviderAvailability`). */
export type CrewAskAvailability =
  | ReadonlyMap<ProviderInstanceId, ZeropsAgentAvailability>
  | undefined;

/**
 * What a crewmate runs on among this Mate's sign-ins: the login of the agent the Mate named, the
 * model it named there (by id or name), and the effort that model offers (by id or name). A login
 * counts once it may run as the model picker says (`isZeropsInstanceRunnable`): an agent installed
 * but signed out is one it isn't signed in to. Such an agent runs on its first login that may (a
 * lead's hosts the crew tools), and `missing` names that agent; `login` is `null` only where no
 * login may.
 */
export interface CrewAskRunsOn {
  readonly login: {
    readonly id: string;
    readonly label: string;
    /** Its driver, for its mark. */
    readonly driver: string | undefined;
  } | null;
  readonly model: { readonly slug: string; readonly name: string } | null;
  readonly effort: { readonly id: string; readonly label: string } | null;
  readonly missing: CrewAskMissingAgent | null;
  /**
   * The agent the Mate named, signed in here but at its plan's usage limit until `until`: the
   * crewmate starts on `login` instead, and never on that agent while its limit holds.
   */
  readonly limited: (CrewAskMissingAgent & { readonly until: string }) | null;
}

export function crewAskRunsOn(
  crewmate: CrewAskCrewmate,
  providers: ReadonlyArray<ServerProvider>,
  availability: CrewAskAvailability,
  nowMs: number,
): CrewAskRunsOn {
  const driverOfLogin = (id: string) =>
    providers.find((provider) => provider.instanceId === id)?.driver;
  const runnable = providers.filter((provider) =>
    isZeropsInstanceRunnable(availability, provider.instanceId),
  );
  // A login whose plan is used up starts nothing: its first turn would only meet the limit.
  const limitOf = (provider: (typeof providers)[number]) => crewLoginLimitedUntil(provider, nowMs);
  const logins = crewLoginOptions(
    runnable.filter((provider) => limitOf(provider) === null),
    crewmate.kind === "lead",
  );
  const driver = crewmate.agent === undefined ? undefined : driverOf(crewmate.agent);
  const named =
    driver === undefined ? undefined : logins.find((login) => driverOfLogin(login.id) === driver);
  const login = named ?? logins[0];
  const loginOf = (id: string, label: string) => ({ id, label, driver: driverOfLogin(id) });
  if (login === undefined || named === undefined) {
    const agent =
      crewmate.agent === undefined || driver === undefined
        ? null
        : { name: agentName(crewmate.agent), driver, agentId: agentIdForDriverKind(driver) };
    const atLimit = runnable.find(
      (provider) => provider.driver === driver && limitOf(provider) !== null,
    );
    const until = atLimit === undefined ? null : limitOf(atLimit);
    return {
      login: login === undefined ? null : loginOf(login.id, login.label),
      model: null,
      effort: null,
      missing: until === null ? agent : null,
      limited: agent === null || until === null ? null : { ...agent, until },
    };
  }
  const wanted = crewmate.model?.toLowerCase();
  const model =
    wanted === undefined
      ? undefined
      : crewModelOptions(providers, login.id).find(
          (option) => option.slug.toLowerCase() === wanted || option.name.toLowerCase() === wanted,
        );
  const effort =
    model === undefined || crewmate.effort === undefined
      ? undefined
      : crewEffortOptions(providers, login.id, model.slug).find(
          (option) =>
            option.id.toLowerCase() === crewmate.effort ||
            option.label.toLowerCase() === crewmate.effort,
        );
  return {
    login: loginOf(login.id, login.label),
    model: model ?? null,
    effort: effort ?? null,
    missing: null,
    limited: null,
  };
}

/**
 * Where a builder works, once the Mate's dev services and pools are read: the place the Mate
 * named, where this Mate has it; else the project's one place; else, among several, the person
 * chooses (`choose`); `none` where there is none yet. Until they are read, `unread`: no place is
 * named, so a named pool is never taken for a dev service. `null` for a crewmate that reads.
 */
export type CrewAskPlace =
  | { readonly kind: "on"; readonly place: string }
  | { readonly kind: "choose" }
  | { readonly kind: "none" }
  | { readonly kind: "unread" };

export function crewAskPlace(
  crewmate: Pick<CrewAskCrewmate, "kind" | "host">,
  places: CrewPlaces | null,
): CrewAskPlace | null {
  if (crewmate.kind !== "writer") return null;
  if (places === null) return { kind: "unread" };
  const all = [...places.devHosts, ...(places.pools ?? [])];
  if (crewmate.host !== undefined && all.includes(crewmate.host)) {
    return { kind: "on", place: crewmate.host };
  }
  const only = onlyCrewPlace(places);
  if (only !== null) return { kind: "on", place: "host" in only ? only.host : only.pool };
  return all.length === 0 ? { kind: "none" } : { kind: "choose" };
}

/** The crew as the setup takes it: each crewmate on what it runs on here, a builder on its place. */
export function crewAskSeats(
  ask: CrewAsk,
  providers: ReadonlyArray<ServerProvider>,
  availability: CrewAskAvailability,
  places: CrewPlaces | null,
  nowMs: number,
): ReadonlyArray<CrewAskSeat> {
  return ask.crew.map((crewmate) => {
    const runsOn = crewAskRunsOn(crewmate, providers, availability, nowMs);
    const place = crewAskPlace(crewmate, places);
    return {
      name: crewmate.name,
      kind: crewmate.kind,
      part: crewmate.part,
      login: runsOn.login?.id,
      model: runsOn.model?.slug,
      effort: runsOn.effort?.id,
      place: place?.kind === "on" ? place.place : undefined,
      setup: crewmate.setup,
      check: crewmate.check,
    };
  });
}

/**
 * Each agent the Mate named that this Mate isn't signed in to, once, with the crewmates who
 * wanted it and the login they start on instead.
 */
export function crewAskMissing(
  rows: ReadonlyArray<{ readonly crewmate: CrewAskCrewmate; readonly runsOn: CrewAskRunsOn }>,
): ReadonlyArray<{
  readonly agent: CrewAskMissingAgent;
  readonly crewmates: ReadonlyArray<string>;
  readonly instead: string | null;
}> {
  const byAgent = new Map<
    string,
    { agent: CrewAskMissingAgent; crewmates: string[]; instead: string | null }
  >();
  for (const { crewmate, runsOn } of rows) {
    if (runsOn.missing === null) continue;
    const entry = byAgent.get(runsOn.missing.driver) ?? {
      agent: runsOn.missing,
      crewmates: [],
      instead: runsOn.login?.label ?? null,
    };
    entry.crewmates.push(crewmate.name);
    byAgent.set(runsOn.missing.driver, entry);
  }
  return [...byAgent.values()];
}

/** "Sign in to Codex first, or Sol and Ivo start on Claude Code." */
export function crewAskMissingWords(
  missing: ReturnType<typeof crewAskMissing>[number],
  mate: string,
): string {
  const who = listWords(missing.crewmates);
  const start = oneOrMany(missing.crewmates.length, "starts", "start");
  if (missing.instead === null) return `${mate} isn't signed in to ${missing.agent.name}.`;
  return missing.agent.agentId === undefined
    ? `${mate} has no ${missing.agent.name}, so ${who} ${start} on ${missing.instead}.`
    : `Sign in to ${missing.agent.name} first, or ${who} ${start} on ${missing.instead}.`;
}

/**
 * What the card knows of its Mate's crew: its status, whose word that is — the Mate's own crew, or
 * HQ's last view of the Mate while that is read — and whether the standing crew names this card
 * (`CrewSummary.ask`); `null` while neither has said.
 */
export type CrewAskStanding = {
  readonly status: CrewStatus;
  readonly from: "mate" | "hq";
  readonly ours: boolean;
} | null;

/** The Mate's own crew, else HQ's word on it: the card takes its settled height from either. */
export function crewAskStanding(
  mate: { readonly status: CrewStatus | null; readonly ask: string | undefined },
  held: CrewStatus | null,
  key: string,
): CrewAskStanding {
  if (mate.status !== null) return { status: mate.status, from: "mate", ours: mate.ask === key };
  return held === null ? null : { status: held, from: "hq", ours: false };
}

/**
 * The card's state: its own crew set up only when the Mate's crew came from its press; any other
 * crew, or one HQ alone names, says the Mate has a crew. While nothing is read it waits as it
 * would with none.
 */
export function crewAskState(standing: CrewAskStanding, mate: string | undefined): AskState {
  if (standing === null || standing.status === "none") return { kind: "waiting" };
  if (standing.status === "off") {
    return { kind: "failed", words: `Crews are turned off for ${mate ?? MATE_WORD}.` };
  }
  return standing.from === "mate" && standing.ours
    ? { kind: "done", words: `${mate ?? "This Mate"}'s crew is set up`, told: null }
    : { kind: "replaced", words: `${mate ?? "This Mate"} has a crew` };
}
