/**
 * A change as its card says it, for whoever says the same thing without drawing it: its moment for
 * the reader, and what the card reads beside it. `changeCard(process, reader, facts)` words both.
 * A door of its own, over the work, project and Mate doors, which none of them reads.
 *
 * @module data/projections/changeCardOf
 */
import { reviewedRepo } from "../../zerops/work/changeRepos.ts";
import type { CardFacts } from "../../zerops/work/changeCard.ts";
import type { ProcessMate, WorkProcess } from "../../zerops/work/processSteps.ts";
import { previewFailureKept } from "../../zerops/work/workStep.ts";
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { workReference } from "./appWork.ts";
import { sameValue } from "./equal.ts";
import { mainPreviewBuilding } from "./mate/index.ts";
import { mergedGate, projectList, projectProduction } from "./project/index.ts";
import {
  changeCardLinksOf,
  type DraftMark,
  draftMarks,
  previewCheckUsual,
  type WorkChange,
  workReading,
} from "./work/index.ts";
import { changeMomentOf } from "./work/changeMoment.ts";
import { workKeyOfChange } from "./work/workKeyOfChange.ts";

export interface ChangeCardFactsKey {
  readonly orgId: string;
  readonly appId: string;
  readonly number: number;
  /** The Mate whose change it is; none known, none of its Mate's runs is said. */
  readonly mateProjectId: string | undefined;
  /** The repository its review opens in (`reviewedRepo`), whose checks time its own. */
  readonly reviewed: string | undefined;
}

/**
 * What the change card reads beside its moment: the application's name for its phase tips, how
 * long its check usually takes, whether the application has Production, whether its Mate's main
 * preview builds main, where it runs, and the way to its release (`mergedGate`).
 */
export const changeCardFacts: Projection<ChangeCardFactsKey, CardFacts> = {
  name: "changeCardFacts",
  keyOf: ({ orgId, appId, number, mateProjectId, reviewed }) =>
    JSON.stringify([orgId, appId, number, mateProjectId, reviewed]),
  derive: (read, { orgId, appId, number, mateProjectId, reviewed }) => {
    const appProduction = read.derived(projectProduction, { orgId, appId });
    const checkUsualMs =
      reviewed === undefined
        ? undefined
        : read.derived(previewCheckUsual, { orgId, appId, repo: reviewed });
    const mate = mateProjectId === undefined ? undefined : { orgId, appId, mateProjectId };
    const links =
      mate === undefined ? undefined : read.derived(changeCardLinksOf, { ...mate, number });
    const releaseGate = read.derived(mergedGate, { orgId, appId });
    return {
      app: read.derived(projectList, orgId).names[appId] ?? reviewed ?? "",
      ...(appProduction === undefined ? {} : { appProduction }),
      ...(checkUsualMs === undefined ? {} : { checkUsualMs }),
      ...(mate !== undefined && read.derived(mainPreviewBuilding, mate)
        ? { mainBuilding: true as const }
        : {}),
      ...(links === undefined ? {} : { links }),
      ...(releaseGate.g === "unread" ? {} : { releaseGate }),
    };
  },
  equals: sameValue,
  demand: (read, { orgId, appId, number, mateProjectId, reviewed }) => [
    ...(reviewed === undefined
      ? []
      : (previewCheckUsual.demand?.(read, { orgId, appId, repo: reviewed }) ?? [])),
    ...(mateProjectId === undefined
      ? []
      : [
          ...(mainPreviewBuilding.demand?.(read, { orgId, appId, mateProjectId }) ?? []),
          ...(changeCardLinksOf.demand?.(read, { orgId, appId, mateProjectId, number }) ?? []),
        ]),
    ...(mergedGate.demand?.(read, { orgId, appId }) ?? []),
  ],
};

export interface ChangeCardKey {
  readonly orgId: string;
  readonly appId: string;
  readonly number: number;
  /** The organization as the reader sees it: a live change's release is named to who may see it. */
  readonly viewer: ZeropsOrganization | undefined;
}

/** A change by its number alone: what its card is worded from. */
export interface ChangeCardRead {
  readonly number: number;
  readonly title: string;
  readonly mate: ProcessMate;
  readonly process: WorkProcess;
  /** The reader, as the card's own reader is. */
  readonly person: ReaderPerson;
  readonly facts: CardFacts;
  /** Its latest check once it has ended, by HQ's build. */
  readonly check?: {
    readonly id: string;
    readonly passed: boolean;
    /** It passed with a Preview to open. */
    readonly runs?: true;
  };
  /** Asked to merge already, not only to be accepted: it merges by itself once its check passes. */
  readonly mergesAlone?: true;
}

type ReaderPerson = NonNullable<ReturnType<typeof changeMomentOf>>["line"]["people"]["reader"];

/** A failure its Mate has already been sent back with, and a build it could not judge, are no end. */
function endedCheck(change: WorkChange, process: WorkProcess): ChangeCardRead["check"] {
  const build = change.previewBuild;
  if (build === undefined) return undefined;
  if (previewFailureKept(change)) return { id: build.id, passed: false };
  const judged = !(process.at === "checked" && process.checkNotPassed !== undefined);
  if (build.state !== "passed" || !judged) return undefined;
  const runs = build.parts?.some(({ outcome }) => outcome === "ok") === true;
  return { id: build.id, passed: true, ...(runs ? { runs } : {}) };
}

/**
 * A change by its number alone, merged and live ones too; none until HQ lists the application's
 * changes, or where it lists it nowhere.
 */
export const changeCardOf: Projection<ChangeCardKey, ChangeCardRead | undefined> = {
  name: "changeCardOf",
  keyOf: ({ orgId, appId, number, viewer }) => JSON.stringify([orgId, appId, number, viewer]),
  derive: (read, key) => {
    const work = workKeyOfChange(read, key, key.viewer);
    const reading = work === undefined ? undefined : read.derived(workReading, work);
    const moment = reading === undefined ? undefined : changeMomentOf(reading, key.number);
    if (reading === undefined || moment === undefined) return undefined;
    const { change, line, process } = moment;
    const check = endedCheck(change, process);
    return {
      number: change.number,
      ...(check === undefined ? {} : { check }),
      ...(change.acceptWish === "merge" || change.acceptWish === "live"
        ? { mergesAlone: true as const }
        : {}),
      title: line.title,
      mate: reading.mate,
      process,
      person: line.people.reader,
      facts: read.derived(changeCardFacts, {
        orgId: key.orgId,
        appId: key.appId,
        number: key.number,
        mateProjectId: reading.mate.id,
        reviewed: reviewedRepo(change.repos ?? []),
      }),
    };
  },
  equals: sameValue,
  demand: (read, key) => {
    const work = workKeyOfChange(read, key, key.viewer);
    if (work === undefined) return [{ family: "hqAppDetail", ownerId: key.appId }];
    const change = read.derived(workReading, work)?.changes.at(0);
    return [
      { family: "hqAppDetail", ownerId: key.appId },
      ...(workReading.demand?.(read, work) ?? []),
      ...(changeCardFacts.demand?.(read, {
        orgId: key.orgId,
        appId: key.appId,
        number: key.number,
        mateProjectId: work.mateProjectId,
        reviewed: reviewedRepo(change?.repos ?? []),
      }) ?? []),
    ];
  },
};

export interface CardsAroundKey {
  readonly orgId: string;
  readonly appId: string;
  readonly viewer: ZeropsOrganization | undefined;
  /** The changes asked for whatever goes on with them. */
  readonly own: ReadonlyArray<number>;
  /** Of the others, this many at most. */
  readonly most: number;
}

export interface CardsAround {
  readonly own: ReadonlyArray<ChangeCardRead>;
  /** The application's other open changes, where something goes on with them: whose step is the reader's first. */
  readonly others: ReadonlyArray<ChangeCardRead>;
  /** How many more of them there are. */
  readonly more: number;
}

/** The others something goes on with, by what their marks say. */
function othersAround(
  read: ProjectionReads,
  { orgId, appId, own }: CardsAroundKey,
): ReadonlyArray<number> {
  const rank = ({ waits, rung }: DraftMark) =>
    waits ? 0 : rung === "failed" ? 1 : rung === "busy" ? 2 : 3;
  return Object.entries(read.derived(draftMarks, { orgId, appId }))
    .flatMap(([key, mark]) => {
      const { change: number } = workReference(key);
      return number == null || own.includes(number) || mark.fold !== undefined || rank(mark) > 2
        ? []
        : [{ number, mark }];
    })
    .toSorted((one, other) => rank(one.mark) - rank(other.mark) || other.number - one.number)
    .map(({ number }) => number);
}

const cardKeys = (read: ProjectionReads, key: CardsAroundKey) => {
  const { orgId, appId, viewer, own, most } = key;
  const others = othersAround(read, key);
  const keyed = (number: number): ChangeCardKey => ({ orgId, appId, number, viewer });
  return {
    own: own.map(keyed),
    others: others.slice(0, most).map(keyed),
    more: Math.max(0, others.length - most),
  };
};

/** What goes on around a conversation in its application, each change as its own card says it. */
export const cardsAround: Projection<CardsAroundKey, CardsAround> = {
  name: "cardsAround",
  keyOf: ({ orgId, appId, viewer, own, most }) => JSON.stringify([orgId, appId, viewer, own, most]),
  derive: (read, key) => {
    const { own, others, more } = cardKeys(read, key);
    const cards = (keys: ReadonlyArray<ChangeCardKey>) =>
      keys.flatMap((each) => read.derived(changeCardOf, each) ?? []);
    return { own: cards(own), others: cards(others), more };
  },
  equals: sameValue,
  demand: (read, key) => {
    const { own, others } = cardKeys(read, key);
    return [
      ...(draftMarks.demand?.(read, { orgId: key.orgId, appId: key.appId }) ?? []),
      ...[...own, ...others].flatMap((each) => changeCardOf.demand?.(read, each) ?? []),
    ];
  },
};
