import { missedPush } from "../project/projectRelease.ts";
import type { GitMiss } from "../../../zerops/release.ts";
import { heldAskOf } from "../mate/heldAsk.ts";
import { repairAsk } from "../../../zerops/work/workStep.ts";
import { namedWork } from "../appWork.ts";
import { serviceAsksOf } from "../mate/serviceAsks.ts";
import type { MateServiceAsks } from "../../../zerops/mateServiceAsks.ts";
import { MateAttentionQuestion } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { HqWaitRule, type HqConnectionTarget, type HqWait } from "@t3tools/shared/hqStream";
import { changeWorkKey, HqWorkAsk, workReference } from "@t3tools/shared/hqWork";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { crewRunStanding } from "../../../zerops/crew/crewRunStanding.ts";
import type { MateSignInStanding } from "../../../zerops/mateSignIn.ts";
import {
  hqAppChangesScope,
  hqAppReleasesScope,
  hqAppsScope,
  hqAppWaitsScope,
  knownAppChanges,
  knownAppReleases,
  matePartsScope,
  placementsScope,
} from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { hqMateOverview } from "../hqMates.ts";
import { placementName } from "../hqNavigation.ts";
import { matesAttention } from "../mateAttention.ts";
import { zeropsPeople, zeropsViewerId, type ZeropsPerson } from "../zeropsPeople.ts";

type CrewWait = {
  readonly kind: "crew";
  readonly projectId: string;
  readonly handle: string;
  /** Its crewmate's name, in the row's own crew (`crewDigestSeat`). */
  readonly name: string;
  readonly sourceKey: string;
  /** The work it waits on, by its title, where the Mate names it: a piece, or the lead's task. */
  readonly title?: string | undefined;
  /** The crew that waits, where the Mate names it. */
  readonly crewId?: string | undefined;
} & (
  | {
      readonly need: "attention";
      readonly code: string;
      /** The dev service the row is about, where the Mate names it. */
      readonly host?: string | undefined;
    }
  | { readonly need: "chat"; readonly turnId: string | undefined }
  | { readonly need: "ready" }
);

const ConnectionNeed = Schema.Literals([
  "reconnect",
  "github-settings",
  "install",
  "resume-installation",
  "check",
  "unarchive",
]);
const isConnectionNeed = Schema.is(ConnectionNeed);

/** Who asks the reader, as every surface calls and draws them. */
export type NeedsYouPerson = Pick<ZeropsPerson, "called" | "avatarUrl">;

/**
 * An owner's key and the evidence needed to open that wait. Only asks wait: an offer (a ready
 * release, a merge another merger may make) is never one until somebody asks the reader for it.
 * If a release fails or its outcome is unknown, it asks whoever pressed Release.
 */
export type NeedsYouItem = { readonly sourceKey: string } & (
  | {
      readonly kind: "work";
      readonly appId: string;
      readonly projectId: string | null;
      readonly ask: HqWorkAsk;
      /**
       * Its ask would wake its Mate, whose sign-in waits on the reader: the reader's press is
       * Sign in.
       */
      readonly signIn?: true;
      /** The mark of the words a Take reads. */
      readonly wordsMark?: string;
      /** The task's mark as this ask was listed: an answer names the question it was read as. */
      readonly basis?: string;
      /** The work's title, as HQ's ask names it (`HqNavigationAsk`), else its change's own. */
      readonly title?: string;
      /**
       * The repository whose one press frees every change of the application asked alike
       * (`HqWait.repo`).
       */
      readonly repo?: string;
      /** What waits on it is a Draft, as navigation's record of the change says. */
      readonly draft?: true;
      /** Who asked the reader for it by name (`HqNavigationAsk.by`), where the member list holds them. */
      readonly by?: NeedsYouPerson;
      /**
       * The task whose ask it is (`HqNavigationAsk.task`), where the work has a change too: the press
       * opens the task, never the change.
       */
      readonly task?: string;
      /** A `take` ask whose Mate is stopped: a task taken into it waits until it starts. */
      readonly stopped?: true;
    }
  | {
      readonly kind: "release-failed" | "release-unknown";
      readonly appId: string;
      readonly tag: string;
      /** To a Git production: how much of it was not pushed. */
      readonly missed?: GitMiss;
    }
  | {
      /**
       * The key a handed-over Mate had is still valid in Zerops, which only an Owner may delete there: its
       * key is the deletion's operation, which their press continues.
       */
      readonly kind: "old-key";
      readonly appId: string;
      readonly projectId: string;
    }
  | {
      /** Merged work people asked the reader to put live: one release carries it all, so it asks once. */
      readonly kind: "release-asked";
      readonly appId: string;
      /** When the first of them asked. */
      readonly since: string;
      /** Who asked, each once, where the member list holds them. */
      readonly by: ReadonlyArray<NeedsYouPerson>;
      /** Each request the row stands for, by when it asked the reader: what one Not now answers. */
      readonly requests: ReadonlyArray<{ readonly by: string; readonly at: string }>;
      /** How many merged changes they want live. */
      readonly count: number;
      /** The change's title, where they ask for one alone. */
      readonly title?: string;
    }
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly question: MateAttentionQuestion["kind"];
      readonly turnId: MateAttentionQuestion["turnId"];
      /** What it asks about a repository, where only an Owner or Admin answers and the viewer is neither. */
      readonly held?: { readonly on: "origin" | "mirror"; readonly name: string };
    }
  | {
      /**
       * A Mate's question about a repository's GitHub that its own person may not answer and the
       * reader, an Owner or Admin, may: its key is the request's.
       */
      readonly kind: "repo";
      readonly on: "origin" | "mirror";
      readonly projectId: string;
      readonly threadId: string;
      readonly repository: string;
      readonly since: string;
      /** Its Mate is stopped: the answer waits until it starts. */
      readonly stopped?: true;
    }
  | {
      /**
       * A Mate's question to another Mate that waits for a Send the reader may press, whosever the
       * Mate is (`HqMateAsk`): its key is the card's proposal.
       */
      readonly kind: "send";
      /** The asking Mate, whose conversation `threadId` shows the card. */
      readonly projectId: string;
      readonly threadId: string;
      /** The asked Mate's name. */
      readonly to: string;
      readonly since: string;
    }
  | CrewWait
  | {
      readonly kind: "sign-in";
      readonly projectId: string;
      readonly need: Extract<MateSignInStanding, { readonly waitsOnViewer: boolean }>["need"];
    }
  | {
      /** A schedule the reader's Mate proposes, in the conversation that shows its card: its key is the card's. */
      readonly kind: "schedule";
      readonly projectId: string;
      readonly threadId: string;
      readonly name: string;
      /** When it would run, where this build reads it. */
      readonly rule?: HqWaitRule;
      readonly since?: string;
    }
  | {
      /** A change a Mate proposes for a person to decide on its card: its key is the proposal's. */
      readonly kind: "proposal";
      readonly projectId: string;
      readonly threadId: string;
      /** What it would do, in HQ's words. */
      readonly title: string;
      readonly since?: string;
    }
  | {
      readonly kind: "services";
      readonly projectId: string;
      readonly services: MateServiceAsks;
      readonly since?: string;
    }
  | {
      /** Zerops refuses the Mate's key: the reader may hand the Mate over, which makes a new one. */
      readonly kind: "mate-key";
      readonly projectId: string;
      /** The key has no access to the Mate's project, or is gone (`hqProjectPeople`). */
      readonly keyWithoutProject?: true;
    }
  | {
      /** A GitHub account Mate was added on, which the reader accepts: its key is the installation's id. */
      readonly kind: "installation";
      readonly connection?: HqConnectionTarget;
      readonly account?: string;
      readonly since?: string;
    }
  | {
      readonly kind: "connection";
      readonly need: typeof ConnectionNeed.Type;
      readonly connection: HqConnectionTarget;
      readonly account?: string;
      readonly since?: string;
    }
  | {
      /** A model provider refuses the organization's key: its key is the provider's id. */
      readonly kind: "model-key";
      readonly since?: string;
    }
  | {
      readonly kind: "read-access";
      readonly projectId: string;
      readonly since?: string;
      readonly person?: NeedsYouPerson;
      readonly place?: {
        readonly appId: string;
        readonly kind: "stage" | "production";
        readonly name?: string;
      };
    }
  | {
      /** Somebody asks for voice on the organization's key: its key is their user id. */
      readonly kind: "voice-ask";
      readonly person?: NeedsYouPerson;
      readonly since?: string;
    }
  | {
      /** Somebody asks for pictures and videos on the organization's key: a wait apart from voice. */
      readonly kind: "pictures-ask";
      readonly person?: NeedsYouPerson;
      readonly since?: string;
    }
  | {
      /** OpenRouter refuses the organization's key, or its credit is spent: nothing is made on it. */
      readonly kind: "pictures-key";
      readonly need: "replace" | "raise-limit";
      readonly since?: string;
    }
  | {
      /** OpenAI refuses the organization's voice key, or its limit is reached: nobody can call on it. */
      readonly kind: "voice-key";
      readonly need: "replace" | "raise-limit";
      readonly since?: string;
    }
  | {
      /** An operation of the reader's own that stopped until they continue it: its key is its id. */
      readonly kind: "operation";
      /** What it does, as HQ names it. */
      readonly what?: string;
      /** The project it acts on, by its name where the reader sees it. */
      readonly place?: string;
      /** Why it waits, HQ's failure code (`waitingWords`). */
      readonly code: string;
      readonly since?: string;
    }
);

/**
 * The change a work ask is about, by number: an ask to review, merge or free it. A task's own
 * question or Take is no review of the change beside it.
 */
function askedChange(item: NeedsYouItem): number | null {
  return item.kind === "work" && item.task === undefined
    ? workReference(item.sourceKey).change
    : null;
}

/** The task a work ask is about, also one whose work has a change too. */
function askedTask(item: NeedsYouItem): string | null {
  return item.kind === "work" ? (item.task ?? workReference(item.sourceKey).task) : null;
}

/** What waits, newest first: a question, a crew's need or a sign-in asks now; work since its ask. */
interface NeedsYouMate {
  readonly items: ReadonlyArray<NeedsYouItem>;
  readonly count: number;
  /**
   * Its changes whose Work asks the reader, by number in the list's order: the one answer of
   * whether a review of the reader's waits on it, which its menu row, rail tile, face and card read.
   */
  readonly changes: ReadonlyArray<number>;
}

declare const counted: unique symbol;
type Standing = "unread" | "refused" | "kept" | "live";

export type NeedsYouRead = {
  readonly items: ReadonlyArray<NeedsYouItem>;
  readonly byMate: Readonly<Record<string, NeedsYouMate>>;
  /** The applications whose release waits on the reader: somebody asked them for it, or it failed. */
  readonly releases: ReadonlyArray<string>;
} & {
  [S in Standing]: {
    readonly [counted]: S;
    readonly countStanding: S;
    readonly count: S extends "live" | "kept" ? number : null;
  };
}[Standing];

function viewerRead(
  countStanding: Standing,
  items: ReadonlyArray<NeedsYouItem>,
  byMate: NeedsYouRead["byMate"],
): NeedsYouRead {
  const count = countStanding === "live" || countStanding === "kept" ? items.length : null;
  const releases: NeedsYouRead["releases"] = items.flatMap((item) =>
    item.kind === "release-asked" ||
    item.kind === "release-unknown" ||
    item.kind === "release-failed"
      ? [item.appId]
      : [],
  );
  return { items, byMate, releases, countStanding, count } as NeedsYouRead;
}

function countStanding(read: ProjectionReads, orgId: string): Standing {
  const waits = hqAppWaitsScope(orgId);
  const phase = read.phase(waits);
  if (phase === "refused") return "refused";
  const complete = [
    placementsScope(orgId),
    matePartsScope(orgId),
    hqAppsScope(orgId),
    hqAppChangesScope(orgId),
    hqAppReleasesScope(orgId),
    waits,
  ].every((scope) => read.coverage(scope) === "complete");
  if (!complete) return "unread";
  for (const appId of read.members(hqAppsScope(orgId)).ids)
    if (read.fact("hqAppWaits", appId).kind !== "known") return "unread";
  return phase === "live" ? "live" : "kept";
}

/** When a wait began asking; one that asks now (a question, a crew's need, a sign-in) is newest. */
function askedAt(item: NeedsYouItem): number {
  const at = item.kind === "work" ? item.ask.since : "since" in item ? item.since : undefined;
  const time = at === undefined ? Number.NaN : Date.parse(at);
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

const newestFirst = (left: NeedsYouItem, right: NeedsYouItem): number => {
  const [a, b] = [askedAt(left), askedAt(right)];
  return a === b ? 0 : a < b ? 1 : -1;
};

/**
 * What HQ's row of a crew's wait is about, by its need and key: whose it is and what it names. HQ
 * decides that it waits; the crew's report beside the row, in the same navigation value, names it.
 */
function crewNames(overview: MateLiveView | null): ReadonlyMap<string, CrewName> {
  if (overview?.crew?.status !== "applied") return new Map();
  const standing = crewRunStanding({ overview: overview.crew, mine: true, current: true }, null);
  return new Map(
    standing?.waits.map((wait): readonly [string, CrewName] => {
      const base = (crewId: string | undefined) => ({
        handle: wait.seat.id,
        name: wait.seat.name,
        ...(crewId === undefined ? {} : { crewId }),
      });
      switch (wait.kind) {
        case "row":
          return [
            crewNameKey("attention", wait.row.id),
            {
              ...base(wait.row.crew),
              title: wait.row.title,
              code: wait.row.kind,
              ...(wait.row.host === undefined ? {} : { host: wait.row.host }),
            },
          ];
        case "chat":
          return [
            crewNameKey("chat", wait.chat.id),
            { ...base(wait.chat.crew), turnId: wait.turnId },
          ];
        case "ready":
          return [
            crewNameKey("ready", wait.task.id),
            { ...base(wait.task.crew), title: wait.task.title },
          ];
      }
    }),
  );
}

interface CrewName {
  readonly handle: string;
  readonly name: string;
  readonly title?: string | undefined;
  readonly code?: string;
  readonly crewId?: string;
  readonly host?: string;
  readonly turnId?: string | undefined;
}

const crewNameKey = (need: string, id: string): string => JSON.stringify([need, id]);

/** A crew's wait as HQ says it; null for a need this build does not know. */
function crewItem(
  projectId: string,
  row: HqWait,
  names: ReadonlyMap<string, CrewName>,
): NeedsYouItem | null {
  const name = names.get(crewNameKey(row.need ?? "", row.key));
  const base = {
    kind: "crew",
    projectId,
    sourceKey: row.key,
    handle: name?.handle ?? row.key,
    name: name?.name ?? "Crew",
    ...(name?.title === undefined ? {} : { title: name.title }),
    ...(name?.crewId === undefined ? {} : { crewId: name.crewId }),
  } as const;
  switch (row.need) {
    case "attention":
      return {
        ...base,
        need: "attention",
        code: name?.code ?? "question",
        ...(name?.host === undefined ? {} : { host: name.host }),
      };
    case "chat":
      return { ...base, need: "chat", turnId: name?.turnId };
    case "ready":
      return { ...base, need: "ready" };
    default:
      return null;
  }
}

/** Who asked, by Zerops user id; none for somebody the member list does not hold. */
function personOf(
  people: ReturnType<typeof zeropsPeople>,
  userId: string | undefined,
): NeedsYouPerson | undefined {
  const person = userId === undefined ? undefined : people.get(userId);
  return person === undefined ? undefined : { called: person.called, avatarUrl: person.avatarUrl };
}

const isQuestion = Schema.is(MateAttentionQuestion.fields.kind);
const isAsk = Schema.is(HqWorkAsk.fields.kind);
const decodeRule = Schema.decodeUnknownOption(HqWaitRule);

/** What waits in the organization itself; null for a kind this build does not know. */
function orgItem(
  read: ProjectionReads,
  { kind, key, name, project, need, since, connection, person: userId }: HqWait,
  people: ReturnType<typeof zeropsPeople>,
): NeedsYouItem | null {
  const base = { sourceKey: key, ...(since === undefined ? {} : { since }) };
  if (kind === "installation" || kind === "connection") {
    const account = name === undefined ? {} : { account: name };
    if (kind === "installation")
      return { ...base, kind, ...account, ...(connection === undefined ? {} : { connection }) };
    return connection !== undefined && isConnectionNeed(need)
      ? { ...base, kind, ...account, connection, need }
      : null;
  }
  if (kind === "read-access" && project !== undefined) {
    const person = personOf(people, userId);
    const item = {
      ...base,
      kind,
      projectId: project,
      ...(person === undefined ? {} : { person }),
    } as const;
    const placement = read.fact("placement", project);
    if (placement.kind !== "known") return item;
    const { appId, kind: tier } = placement.value;
    if (appId == null || (tier !== "stage" && tier !== "production")) return item;
    const title = placementName(read, project, placement.value.name);
    return {
      ...item,
      place: { appId, kind: tier, ...(title === undefined ? {} : { name: title }) },
    };
  }
  // HQ's media waits (media.md): an ask is keyed `<use>:<userId>`, a key by its provider.
  if (kind === "media-ask") {
    const [use, userId] = key.split(":");
    if (userId === undefined || (use !== "calls" && use !== "pictures")) return null;
    const person = personOf(people, userId);
    return {
      ...base,
      kind: use === "calls" ? "voice-ask" : "pictures-ask",
      ...(person === undefined ? {} : { person }),
    };
  }
  if (kind === "media-key" && (need === "replace" || need === "raise-limit")) {
    if (key === "openai") return { ...base, kind: "voice-key", need };
    return key === "openrouter" ? { ...base, kind: "pictures-key", need } : null;
  }
  if (kind === "operation" && need !== undefined) {
    const placement = project === undefined ? undefined : read.fact("placement", project);
    const projectName =
      project === undefined
        ? undefined
        : placementName(
            read,
            project,
            placement?.kind === "known" ? placement.value.name : undefined,
          );
    const place = projectName ?? project;
    return {
      ...base,
      kind,
      code: need,
      ...(name === undefined ? {} : { what: name }),
      ...(place === undefined ? {} : { place }),
    };
  }
  return kind === "model-key" ? { ...base, kind } : null;
}

/**
 * What waits for the reader in one organization: HQ's rows (mate-hq `spec/live.md`, What waits), each
 * with what navigation names beside it. Which rows there are is HQ's word alone, so the number is one
 * in every tab; a row of a kind or need HQ added after this build is left out.
 */
export const needsOfViewer: Projection<string, NeedsYouRead> = {
  name: "needsYou",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const items: Array<NeedsYouItem> = [];
    const attention = read.derived(matesAttention, orgId);
    const standing = countStanding(read, orgId);

    const signInOf = (row: HqWait): NeedsYouItem | null =>
      row.need === "first-sign-in" || row.need === "sign-in-again"
        ? { kind: "sign-in", projectId: row.key, sourceKey: row.key, need: row.need }
        : null;

    for (const projectId of read.members(matePartsScope(orgId)).ids) {
      const parts = read.fact("mateParts", projectId);
      if (parts.kind !== "known") continue;
      const rows = parts.value.waits ?? [];
      if (rows.length === 0) continue;
      const overview = read.derived(hqMateOverview, { orgId, projectId });
      const asks = overview?.asks ?? {};
      const crew = crewNames(overview);
      for (const row of rows) {
        const item = ((): NeedsYouItem | null => {
          switch (row.kind) {
            case "mate": {
              if (!isQuestion(row.need)) return null;
              const question = attention[projectId]?.attention?.questions.find(
                ({ threadId, kind }) => threadId === row.key && kind === row.need,
              );
              const held = question?.id === undefined ? undefined : heldAskOf(asks, question.id);
              return {
                kind: "mate",
                projectId,
                sourceKey: row.key,
                question: row.need,
                turnId: question?.turnId ?? null,
                ...(held === undefined ? {} : { held }),
              };
            }
            case "crew":
              return crewItem(projectId, row, crew);
            case "repo": {
              if (row.need !== "origin" && row.need !== "mirror") return null;
              const ask = asks[`${row.need}:${row.key}`];
              return ask === undefined
                ? null
                : {
                    kind: "repo",
                    on: row.need,
                    projectId,
                    sourceKey: row.key,
                    threadId: ask.conversation,
                    since: row.since ?? ask.since,
                    repository: ask.title,
                    ...(row.stopped ? { stopped: true as const } : {}),
                  };
            }
            case "send": {
              const ask = asks[`send:${row.key}`];
              return ask === undefined
                ? null
                : {
                    kind: "send",
                    projectId,
                    sourceKey: row.key,
                    threadId: ask.conversation,
                    since: row.since ?? ask.since,
                    to: ask.title,
                  };
            }
            case "sign-in":
              return signInOf(row);
            case "schedule": {
              if (row.conversation === undefined || row.name === undefined) return null;
              const rule = Option.getOrUndefined(decodeRule(row.rule));
              return {
                kind: "schedule",
                projectId,
                sourceKey: row.key,
                threadId: row.conversation,
                name: row.name,
                ...(rule === undefined ? {} : { rule }),
                ...(row.since === undefined ? {} : { since: row.since }),
              };
            }
            case "proposal":
              return row.conversation === undefined || row.name === undefined
                ? null
                : {
                    kind: "proposal",
                    projectId,
                    sourceKey: row.key,
                    threadId: row.conversation,
                    title: row.name,
                    ...(row.since === undefined ? {} : { since: row.since }),
                  };
            case "services": {
              if (row.need !== "answer" || row.key !== projectId) return null;
              const services = serviceAsksOf(read, projectId);
              if (services?.state !== "open") return null;
              return {
                kind: "services",
                projectId,
                sourceKey: row.key,
                services,
                ...(row.since === undefined ? {} : { since: row.since }),
              };
            }
            case "mate-key": {
              const placed = read.fact("placement", projectId);
              const without = placed.kind === "known" && placed.value.mate?.keyWithoutProject;
              return {
                kind: "mate-key",
                projectId,
                sourceKey: row.key,
                ...(without === true ? { keyWithoutProject: true } : {}),
              };
            }
            default:
              return null;
          }
        })();
        if (item !== null) items.push(item);
      }
    }

    const people = zeropsPeople(read, orgId);
    // HQ can omit the organization's own rows without delaying the count.
    const own = read.fact("hqOrgWaits", orgId);
    if (own.kind === "known")
      for (const row of own.value.rows ?? []) {
        const item = orgItem(read, row, people);
        if (item !== null) items.push(item);
      }

    const viewer = zeropsViewerId(read, orgId);
    for (const appId of read.members(hqAppsScope(orgId)).ids) {
      const waits = read.fact("hqAppWaits", appId);
      if (waits.kind !== "known") continue;
      const rows = waits.value.rows ?? [];
      if (rows.length === 0) continue;
      const listed = knownAppChanges(read, appId);
      const releases = knownAppReleases(read, appId);
      for (const row of rows) {
        const item = ((): NeedsYouItem | null => {
          switch (row.kind) {
            case "work": {
              if (!isAsk(row.need) || row.since === undefined) return null;
              const ask = listed?.asks?.[row.key];
              const { change } = workReference(row.key);
              const told =
                change === null
                  ? undefined
                  : listed?.changes?.find(({ number }) => number === change);
              const title = ask?.title ?? told?.title;
              const by = personOf(people, ask?.by);
              return {
                kind: "work",
                appId,
                sourceKey: row.key,
                ask: {
                  kind: row.need,
                  since: row.since,
                  ...(ask?.kind === row.need && ask.decline && { decline: ask.decline }),
                },
                projectId: row.mate ?? told?.mateProjectId ?? null,
                ...(title === undefined ? {} : { title }),
                ...(row.repo === undefined ? {} : { repo: row.repo }),
                ...(told?.standing.draft != null ? { draft: true as const } : {}),
                ...(ask?.task === undefined ? {} : { task: ask.task }),
                ...(ask?.wordsMark === undefined ? {} : { wordsMark: ask.wordsMark }),
                ...(ask?.basis === undefined ? {} : { basis: ask.basis }),
                ...(by === undefined ? {} : { by }),
                ...(row.stopped === true ? { stopped: true as const } : {}),
                ...(row.signIn === true ? { signIn: true as const } : {}),
              };
            }
            case "sign-in":
              return signInOf(row);
            case "old-key":
              return row.mate === undefined
                ? null
                : { kind: "old-key", appId, projectId: row.mate, sourceKey: row.key };
            case "release-failed":
            case "release-unknown":
              return {
                kind: row.kind,
                appId,
                sourceKey: row.key,
                tag: row.key.slice("release:".length),
                ...missedPush(read, appId, row.kind, row.key.slice("release:".length)),
              };
            case "release-asked": {
              const asked = releases?.asks?.release;
              const since = row.since ?? asked?.since;
              if (since === undefined) return null;
              // Who asks them, and for how much, stand in the requests.
              const requests = (releases?.releaseOffer?.requests ?? []).flatMap((request) => {
                const own = request.asked.find(({ id }) => id === viewer);
                return own === undefined || own.declinedAt !== undefined
                  ? []
                  : [{ by: request.by, at: own.at, changes: request.changes }];
              });
              return {
                kind: "release-asked",
                appId,
                sourceKey: row.key,
                since,
                by: requests.flatMap(({ by }) => personOf(people, by) ?? []),
                requests: requests.map(({ by, at }) => ({ by, at })),
                count: new Set(requests.flatMap(({ changes }) => changes)).size,
                ...(asked?.title === undefined ? {} : { title: asked.title }),
              };
            }
            default:
              return null;
          }
        })();
        if (item !== null) items.push(item);
      }
    }
    items.sort(newestFirst);
    const byMate = new Map<string, Array<NeedsYouItem>>();
    for (const item of items) {
      // Its replaced key asks nothing through the Mate, which works on its new one.
      if (
        !("projectId" in item) ||
        item.projectId === null ||
        item.kind === "old-key" ||
        item.kind === "read-access"
      )
        continue;
      const waits = byMate.get(item.projectId) ?? [];
      waits.push(item);
      byMate.set(item.projectId, waits);
    }
    return viewerRead(
      standing,
      items,
      Object.fromEntries(
        [...byMate].map(([projectId, waits]) => [
          projectId,
          {
            items: waits,
            count: waits.length,
            changes: waits.flatMap((item) => askedChange(item) ?? []),
          },
        ]),
      ),
    );
  },
  equals: sameValue,
};

/**
 * Whether an application's release waits on the reader as HQ has it now: `unread` until what waits
 * is read on the open connection, so rows kept from before a phone slept decide nothing.
 */
export type ReleaseWait = "waits" | "none" | "unread";

export const releaseWaitOfViewer: Projection<
  { readonly orgId: string; readonly appId: string },
  ReleaseWait
> = {
  name: "releaseWait",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const { releases, countStanding } = read.derived(needsOfViewer, orgId);
    if (countStanding !== "live") return "unread";
    return releases.includes(appId) ? "waits" : "none";
  },
  equals: Object.is,
};

/** What each Mate's crews wait on the reader for, by the Mate's project (`crewWaitsOfViewer`). */
export interface CrewWaitsRead {
  readonly [projectId: string]: ReadonlyArray<CrewWait>;
}

/**
 * What each Mate's crews wait on the reader for, as Needs you lists it, by the Mate's project: only
 * for a Mate whose word HQ holds of now (its overview live), so a Mate left out is not known now,
 * and one listed with none asks nothing. A crew at rest asks too: no crew of the Mate need have a
 * run on for its asks to count.
 */
export const crewWaitsOfViewer: Projection<string, CrewWaitsRead> = {
  name: "crewWaits",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const heard: Record<string, Array<CrewWait>> = {};
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const mate = read.derived(hqMateOverview, { orgId, projectId });
      if (mate?.presence.overview === "live") heard[projectId] = [];
    }
    for (const item of read.derived(needsOfViewer, orgId).items)
      if (item.kind === "crew") heard[item.projectId]?.push(item);
    return heard;
  },
  equals: sameValue,
};

/** What waits on the reader in one application: its items, and what each is about. */
export interface NeedsYouApp {
  readonly items: ReadonlyArray<NeedsYouItem>;
  /** What each work waits for, by its Work key. */
  readonly asks: Readonly<Record<string, HqWorkAsk>>;
  /** The changes whose review, merge or repair is asked of the reader, by number. */
  readonly changes: ReadonlyArray<number>;
  /** The tasks an ask is about, by id. */
  readonly tasks: ReadonlyArray<string>;
  /**
   * Each question the reader answers on a task, by the task's id: when it was asked, and the
   * task's mark their answer says back.
   */
  readonly questions: Readonly<
    Record<string, { readonly at: string; readonly basis?: string | undefined }>
  >;
}

export const needsOfApp: Projection<
  { readonly orgId: string; readonly appId: string },
  NeedsYouApp
> = {
  name: "appNeedsYou",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const items = read
      .derived(needsOfViewer, orgId)
      .items.filter((item) => "appId" in item && item.appId === appId);
    const work = items.filter((item) => item.kind === "work");
    return {
      items,
      asks: Object.fromEntries(work.map(({ sourceKey, ask }) => [sourceKey, ask])),
      changes: items.flatMap((item) => askedChange(item) ?? []),
      tasks: items.flatMap((item) => askedTask(item) ?? []),
      questions: Object.fromEntries(
        work.flatMap((item) => {
          const task = askedTask(item);
          return item.ask.kind === "answer" && task !== null
            ? [[task, { at: item.ask.since, basis: item.basis }]]
            : [];
        }),
      ),
    };
  },
  equals: sameValue,
};

/** One change of one application in one organization, as the reader sees it. */
export interface ReaderChangeKey {
  readonly orgId: string;
  readonly appId: string;
  readonly number: number;
}

/**
 * The change waits on the reader, the mark on its phase glyph (`WaitsOnYou`): Needs you lists its
 * Work, so a Draft HQ leaves out (its Mate at work on it, or stopped) wears none, or HQ asks the
 * reader to repair its GitHub connection, which Needs you counts once for the organization.
 */
export const changeWaitsOnViewer: Projection<ReaderChangeKey, boolean> = {
  name: "changeWaitsOnYou",
  keyOf: ({ orgId, appId, number }) => JSON.stringify([orgId, appId, number]),
  derive: (read, { orgId, appId, number }) => {
    const sourceKey = changeWorkKey(number);
    const { works } = read.derived(namedWork, { orgId, appId, keys: [sourceKey] });
    if (repairAsk(works.get(sourceKey)?.ask)) return true;
    return read
      .derived(needsOfViewer, orgId)
      .items.some(
        (item) => item.kind === "work" && item.appId === appId && item.sourceKey === sourceKey,
      );
  },
  equals: (left, right) => left === right,
};
