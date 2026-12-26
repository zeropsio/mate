import type { MateAttentionQuestion, ZeropsUserId } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeWorkKey, workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";
import { crewTaskReviewable } from "../../../zerops/crew/crewAccess.ts";
import { crewRunStanding } from "../../../zerops/crew/crewRunStanding.ts";
import {
  mateSignInNeeded,
  mateSignInWaitsOnViewer,
  type MateSignInStanding,
} from "../../../zerops/mateSignIn.ts";
import { inMatesHands } from "../../../zerops/work/changeNow.ts";
import { askInMatesHands } from "../../../zerops/work/changeWork.ts";
import { changeHoldRepo, MATE_WAKING_ASKS } from "../../../zerops/work/workStep.ts";
import { appWorkRecordId, hqAppWorkScope } from "../../families/hqAppWork.ts";
import { hqMatesScope } from "../../families/hqMate.ts";
import {
  hqAppChangesScope,
  hqAppReleasesScope,
  hqAppsScope,
  knownAppChanges,
  knownAppReleases,
  placementsScope,
  type PlacementValue,
} from "../../families/hqNavigation.ts";
import type { ScopeKey } from "../../model.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { productionRollout, rolloutFailed } from "../place/productionRollout.ts";
import { hqMateOverview } from "../hqMates.ts";
import { matesAttention } from "../mateAttention.ts";
import { mateSignIn } from "../mate/mateSignIn.ts";
import { matesStopped } from "../mate/index.ts";
import { zeropsPeople, zeropsViewerId, type ZeropsPerson } from "../zeropsPeople.ts";
import { draftMark, draftReading } from "../work/index.ts";

type CrewWait = {
  readonly kind: "crew";
  readonly projectId: string;
  readonly handle: string;
  /** Its crewmate's name, in the row's own crew (`crewDigestSeat`). */
  readonly name: string;
  readonly sourceKey: string;
  /** The work it waits on, by its title, where the Mate names it: a piece, or the lead's task. */
  readonly title?: string | undefined;
} & (
  | {
      readonly need: "attention";
      readonly code: string;
      /** The crew the row is of and the dev service it is about, where the Mate names them. */
      readonly crewId?: string | undefined;
      readonly host?: string | undefined;
    }
  | { readonly need: "chat"; readonly turnId: string | undefined }
  | { readonly need: "ready" }
);

/** Who asks the reader, as every surface calls and draws them. */
export type NeedsYouPerson = Pick<ZeropsPerson, "called" | "avatarUrl">;

/**
 * An owner's key and the evidence needed to open that wait. Only asks wait: an offer (a ready
 * release, a merge another merger may make) is never one until somebody asks the reader for it. A
 * failed release asks whoever pressed Release.
 */
export type NeedsYouItem = { readonly sourceKey: string } & (
  | {
      readonly kind: "work";
      readonly appId: string;
      readonly projectId: string | null;
      readonly ask: HqWorkAsk;
      /**
       * Its ask would wake its Mate (`MATE_WAKING_ASKS`), whose sign-in waits on the reader
       * (`mateSignInWaitsOnViewer`): the reader's press is Sign in.
       */
      readonly signIn?: true;
      /** The work's title, as HQ's ask names it (`HqNavigationAsk`), else its Work row. */
      readonly title?: string;
      /**
       * The repository a change's shared hold is about (`changeHoldRepo`), as navigation's record of
       * the change names it: the changes one press frees together share it.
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
      readonly kind: "release-failed";
      readonly appId: string;
      /** The version whose release failed. */
      readonly tag: string;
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
interface NeedsYouList {
  readonly items: ReadonlyArray<NeedsYouItem>;
  readonly count: number;
}

/** What waits on the reader through one Mate. */
interface NeedsYouMate extends NeedsYouList {
  /**
   * Its changes whose Work asks the reader, by number in the list's order: the one answer of
   * whether a review of the reader's waits on it, which its menu row, rail tile, face and card read.
   */
  readonly changes: ReadonlyArray<number>;
}

export interface NeedsYouRead extends NeedsYouList {
  readonly byMate: Readonly<Record<string, NeedsYouMate>>;
  /**
   * Every read the count sums has answered: HQ's placements, applications and Mates' summaries,
   * one navigation. Before then the count is a part of the whole.
   */
  readonly whole: boolean;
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

function crewWaits(
  projectId: string,
  overview: MateLiveView | null,
  viewer: ZeropsUserId | undefined,
): ReadonlyArray<CrewWait> {
  if (overview?.presence.overview !== "live" || overview.crew?.status !== "applied") return [];
  const { crew } = overview;
  const standing = crewRunStanding({ overview: crew, mine: true, current: true }, null);
  const reviewable = crewTaskReviewable(crew, overview.logins ?? {}, viewer);
  return (
    standing?.waits.flatMap((wait): ReadonlyArray<CrewWait> => {
      const base = { kind: "crew", projectId, handle: wait.seat.id, name: wait.seat.name } as const;
      switch (wait.kind) {
        case "row":
          return [
            {
              ...base,
              sourceKey: wait.row.id,
              title: wait.row.title,
              need: "attention",
              code: wait.row.kind,
              ...(wait.row.crew === undefined ? {} : { crewId: wait.row.crew }),
              ...(wait.row.host === undefined ? {} : { host: wait.row.host }),
            },
          ];
        case "chat":
          return [{ ...base, sourceKey: wait.seat.id, need: "chat", turnId: wait.seat.turnId }];
        case "ready":
          return reviewable(wait.task.id)
            ? [{ ...base, sourceKey: wait.task.id, title: wait.task.title, need: "ready" }]
            : [];
      }
    }) ?? []
  );
}

/** A Mate's current Work as navigation carries it (`project:<id>.mate.work`). */
type CurrentWork = NonNullable<NonNullable<PlacementValue["mate"]>["work"]>;

/**
 * Each placed Mate's current Work by its Work row's id (`appWorkRecordId`), with the Mate: HQ's
 * selected `app-work` row as navigation carries it for every application, so what waits is named
 * and placed without holding any application's Work.
 */
function currentWorkOf(
  read: ProjectionReads,
  orgId: string,
): ReadonlyMap<string, { readonly projectId: string; readonly work: CurrentWork }> {
  const current = new Map<string, { readonly projectId: string; readonly work: CurrentWork }>();
  for (const projectId of read.members(placementsScope(orgId)).ids) {
    const placement = read.fact("placement", projectId);
    if (placement.kind !== "known") continue;
    const { appId, mate } = placement.value;
    if (appId == null || mate?.work == null) continue;
    current.set(appWorkRecordId(appId, `work:${mate.work.key}`), { projectId, work: mate.work });
  }
  return current;
}

/** Who asked, by Zerops user id; none for somebody the member list does not hold. */
function personOf(
  people: ReturnType<typeof zeropsPeople>,
  userId: string | undefined,
): NeedsYouPerson | undefined {
  const person = userId === undefined ? undefined : people.get(userId);
  return person === undefined ? undefined : { called: person.called, avatarUrl: person.avatarUrl };
}

/** HQ's finding that a Mate's replaced key is still valid in Zerops, sent to an organisation Owner. */
const REPLACED_KEY_OWED = "replaced_key_owed";

/** The current viewer's waits in one organization, indexed by the keys the owners publish. */
export const needsOfViewer: Projection<string, NeedsYouRead> = {
  name: "needsYou",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const items: Array<NeedsYouItem> = [];
    const viewer = zeropsViewerId(read, orgId);
    const attention = read.derived(matesAttention, orgId);
    const currentWork = currentWorkOf(read, orgId);
    const stopped = read.derived(matesStopped, orgId);
    const signInOf = (projectId: string) => read.derived(mateSignIn, { orgId, projectId, viewer });
    const answered = (scope: ScopeKey) =>
      read.coverage(scope) !== "unknown" || read.phase(scope) === "refused";
    const whole =
      answered(placementsScope(orgId)) &&
      answered(hqAppsScope(orgId)) &&
      answered(hqAppChangesScope(orgId)) &&
      answered(hqAppReleasesScope(orgId)) &&
      answered(hqMatesScope(orgId));
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const placement = read.fact("placement", projectId);
      if (placement.kind !== "known" || placement.value.mate == null) continue;

      const { asks = {} } = read.derived(hqMateOverview, { orgId, projectId }) ?? {};
      const parts = read.fact("mateParts", projectId);
      if (parts.kind === "known" && parts.value.waitsOnViewer === true) {
        const current = attention[projectId];
        if (current?.live === true && current.attention !== null) {
          // The aggregate waiting count can include questions past the published keys.
          for (const question of current.attention.questions) {
            const origin = asks[`origin-held:${question.id}`];
            const held = origin ?? asks[`mirror-held:${question.id}`];
            items.push({
              kind: "mate",
              projectId,
              sourceKey: question.threadId,
              question: question.kind,
              turnId: question.turnId,
              ...(held === undefined
                ? {}
                : { held: { on: origin === undefined ? "mirror" : "origin", name: held.title } }),
            });
          }
        }
        items.push(
          ...crewWaits(projectId, read.derived(hqMateOverview, { orgId, projectId }), viewer),
        );
      }

      // HQ names these for whoever may answer them, the Mate's own person or not. A stopped Mate's
      // card cannot be read, and the answer reaches it only once it starts: it asks nobody till then.
      const asked = new Set<string>();
      for (const [key, ask] of stopped[projectId] === true ? [] : Object.entries(asks)) {
        // Said on the question itself, above.
        if (ask.kind === "origin-held" || ask.kind === "mirror-held") continue;
        // One card asks once for every repository it brings in from one address.
        const card = JSON.stringify([ask.kind, ask.conversation, ask.title]);
        if (ask.kind === "origin" && asked.has(card)) continue;
        asked.add(card);
        const at = {
          projectId,
          sourceKey: key.slice(key.indexOf(":") + 1),
          threadId: ask.conversation,
          since: ask.since,
        };
        items.push(
          ask.kind === "send"
            ? { kind: "send", ...at, to: ask.title }
            : { kind: "repo", on: ask.kind, ...at, repository: ask.title },
        );
      }

      // The one verdict its row reads (`asksViewer`): a sign-in its container cannot take now asks
      // nobody.
      const signIn = signInOf(projectId);
      if (mateSignInNeeded(signIn) && signIn.asksViewer === true)
        items.push({ kind: "sign-in", projectId, sourceKey: projectId, need: signIn.need });
    }

    // Which Mate the waiting work is with and what it is called: from its Work row while the open
    // application's surfaces hold its `app-work` (a released scope's kept rows go stale), else from
    // navigation, which says it for every application: the Mate whose current Work it is, else for a
    // change only the change's own Mate.
    const workOf = (
      appId: string,
      key: string,
      told: HqNavigationChange | undefined,
    ): { readonly projectId: string | null; readonly title?: string } => {
      const rowId = appWorkRecordId(appId, `work:${key}`);
      const fact = read.demanded(hqAppWorkScope(orgId, appId))
        ? read.fact("hqAppWork", rowId)
        : undefined;
      const row = fact?.kind === "known" && fact.value.kind === "row" ? fact.value.value : null;
      const current = currentWork.get(rowId);
      const projectId =
        row?.mate === undefined ? (current?.projectId ?? told?.mateProjectId ?? null) : row.mate;
      const title = row?.title ?? current?.work.title ?? told?.title;
      return { projectId, ...(title === undefined ? {} : { title }) };
    };
    // An application's asks are read from its changes:<appId>, its release offer from its
    // releases:<appId>.
    const appIds = new Set([
      ...read.members(hqAppsScope(orgId)).ids,
      ...read.members(hqAppChangesScope(orgId)).ids,
      ...read.members(hqAppReleasesScope(orgId)).ids,
    ]);
    for (const appId of appIds) {
      const listed = knownAppChanges(read, appId);
      const people = zeropsPeople(read, orgId);
      const app = read.fact("hqApp", appId);
      for (const [sourceKey, ask] of Object.entries(listed?.asks ?? {})) {
        const change = workReference(sourceKey).change;
        // Merged work somebody wants live is asked under the release, never per change.
        if (ask.kind === "release") continue;
        const mark =
          change === null ? undefined : read.derived(draftMark, { orgId, appId, number: change });
        // A change in its Mate's hands asks nobody yet: its card offers no press until that stops.
        if (mark !== undefined && inMatesHands(mark.now)) continue;
        // With no detail of its application held it has no mark: its Mate's turns still tell.
        const unmarked =
          change === null || mark !== undefined
            ? undefined
            : read
                .derived(draftReading, { orgId, appId, number: change })
                ?.changes.find(({ number }) => number === change);
        if (unmarked !== undefined && askInMatesHands(ask.kind, unmarked, unmarked)) continue;
        const told =
          change === null ? undefined : listed?.changes?.find((each) => each.number === change);
        const { title: rowTitle, ...found } = workOf(appId, sourceKey, told);
        // A task put for the reader's Mate is with that Mate before anybody took it: HQ's ask names it.
        const work = ask.mate === undefined ? found : { ...found, projectId: ask.mate };
        // An ask whose press asks its Mate to act (`MATE_WAKING_ASKS`) asks nobody while that Mate
        // is stopped: nothing moves it until the Mate starts, which its row and page offer.
        if (
          work.projectId !== null &&
          MATE_WAKING_ASKS.has(ask.kind) &&
          stopped[work.projectId] === true
        )
          continue;
        const title = ask.title ?? rowTitle;
        const by = personOf(people, ask.by);
        const repo = told === undefined ? undefined : changeHoldRepo(told);
        // A task taken into a Mate the reader must sign in first waits there unworked: its press is
        // Sign in, as an ask that wakes the Mate. A stopped Mate starts before either: its row offers
        // Start (`waitingKinds` `given`), as the Board draws that Mate off.
        const startsFirst =
          ask.kind === "take" && work.projectId !== null && stopped[work.projectId] === true;
        const mateSignIn =
          work.projectId === null || !(MATE_WAKING_ASKS.has(ask.kind) || ask.kind === "take")
            ? undefined
            : signInOf(work.projectId);
        items.push({
          kind: "work",
          appId,
          sourceKey,
          ask: { kind: ask.kind, since: ask.since },
          ...work,
          ...(title === undefined ? {} : { title }),
          ...(repo === undefined ? {} : { repo }),
          ...(told?.standing.draft != null ? { draft: true as const } : {}),
          ...(ask.task === undefined ? {} : { task: ask.task }),
          ...(by === undefined ? {} : { by }),
          ...(startsFirst ? { stopped: true as const } : {}),
          ...(!startsFirst && mateSignIn !== undefined && mateSignInWaitsOnViewer(mateSignIn)
            ? { signIn: true as const }
            : {}),
        });
      }

      const releases = knownAppReleases(read, appId);
      for (const { code, where } of releases?.problems ?? [])
        if (
          code === REPLACED_KEY_OWED &&
          where.projectId !== undefined &&
          where.operationId !== undefined
        )
          items.push({
            kind: "old-key",
            appId,
            projectId: where.projectId,
            sourceKey: where.operationId,
          });

      // A failed release is read once its app:<appId> is, and asks whoever pressed it.
      const release =
        viewer === undefined || app.kind !== "known"
          ? undefined
          : read.derived(productionRollout, appId);
      if (release !== undefined && rolloutFailed(release) && release.requestedBy === viewer) {
        // It stands for what people asked too: releasing again answers both.
        items.push({
          kind: "release-failed",
          appId,
          sourceKey: `release:${release.tag}`,
          tag: release.tag,
        });
        continue;
      }
      const asked = releases?.asks?.release;
      if (asked === undefined) continue;
      // HQ says that the reader is asked; who asks them, and for how much, stand in the requests.
      const requests = (releases?.releaseOffer?.requests ?? []).flatMap((request) => {
        const own = request.asked.find(({ id }) => id === viewer);
        return own === undefined || own.declinedAt !== undefined
          ? []
          : [{ by: request.by, at: own.at, changes: request.changes }];
      });
      items.push({
        kind: "release-asked",
        appId,
        sourceKey: "release",
        since: asked.since,
        by: requests.flatMap(({ by }) => personOf(people, by) ?? []),
        requests: requests.map(({ by, at }) => ({ by, at })),
        count: new Set(requests.flatMap(({ changes }) => changes)).size,
        ...(asked.title === undefined ? {} : { title: asked.title }),
      });
    }
    // A Mate's sign-in is asked once: where a work's row already ends in its Sign in, or in the Start
    // that comes before it, the Mate's own row is not asked again.
    const ledByWork = new Set(
      items.flatMap((item) =>
        item.kind === "work" &&
        (item.signIn === true || item.stopped === true) &&
        item.projectId !== null
          ? [item.projectId]
          : [],
      ),
    );
    const asked = items.filter((item) => item.kind !== "sign-in" || !ledByWork.has(item.projectId));
    asked.sort(newestFirst);
    const byMate = new Map<string, Array<NeedsYouItem>>();
    for (const item of asked) {
      // Its replaced key asks nothing through the Mate, which works on its new one.
      if (!("projectId" in item) || item.projectId === null || item.kind === "old-key") continue;
      const waits = byMate.get(item.projectId) ?? [];
      waits.push(item);
      byMate.set(item.projectId, waits);
    }
    return {
      items: asked,
      count: asked.length,
      byMate: Object.fromEntries(
        [...byMate].map(([projectId, waits]) => [
          projectId,
          {
            items: waits,
            count: waits.length,
            changes: waits.flatMap((item) => askedChange(item) ?? []),
          },
        ]),
      ),
      whole,
    };
  },
  equals: sameValue,
};

/**
 * Whether an application's release waits on the reader as HQ has it now: `unread` until its releases
 * are read on the open connection, so rows kept from before a phone slept decide nothing.
 */
export type ReleaseWait = "waits" | "none" | "unread";

export const releaseWaitOfViewer: Projection<
  { readonly orgId: string; readonly appId: string },
  ReleaseWait
> = {
  name: "releaseWait",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const { items, whole } = read.derived(needsOfViewer, orgId);
    if (!whole || read.phase(hqAppReleasesScope(orgId)) !== "live") return "unread";
    return items.some(
      (item) =>
        (item.kind === "release-asked" || item.kind === "release-failed") && item.appId === appId,
    )
      ? "waits"
      : "none";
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
  /** When each question the reader answers on a task was asked, by the task's id. */
  readonly questions: Readonly<Record<string, string>>;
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
          return item.ask.kind === "answer" && task !== null ? [[task, item.ask.since]] : [];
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
 * The change waits on the reader: Needs you lists its Work, the reader's mark on the change's
 * phase glyph (`WaitsOnYou`). Read from Needs you's own answer, so a Draft it leaves out (its Mate
 * at work on it, or stopped) wears no mark either.
 */
export const changeWaitsOnViewer: Projection<ReaderChangeKey, boolean> = {
  name: "changeWaitsOnYou",
  keyOf: ({ orgId, appId, number }) => JSON.stringify([orgId, appId, number]),
  derive: (read, { orgId, appId, number }) => {
    const sourceKey = changeWorkKey(number);
    return read
      .derived(needsOfViewer, orgId)
      .items.some(
        (item) => item.kind === "work" && item.appId === appId && item.sourceKey === sourceKey,
      );
  },
  equals: (left, right) => left === right,
};
