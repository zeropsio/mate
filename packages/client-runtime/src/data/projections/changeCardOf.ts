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
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { mainPreviewBuilding } from "./mate/index.ts";
import { mergedGate, projectList, projectProduction } from "./project/index.ts";
import { changeCardLinksOf, previewCheckUsual, workReading } from "./work/index.ts";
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
  readonly title: string;
  readonly mate: ProcessMate;
  readonly process: WorkProcess;
  /** The reader, as the card's own reader is. */
  readonly person: ReaderPerson;
  readonly facts: CardFacts;
}

type ReaderPerson = NonNullable<ReturnType<typeof changeMomentOf>>["line"]["people"]["reader"];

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
    return {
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
