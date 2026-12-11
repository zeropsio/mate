/** Projects presentation joins each row's keyed owner evidence, independently of its neighbors. */
import { useAtomValue } from "@effect/atom-react";
import { accountReadsAtom, projectSummary } from "@t3tools/client-runtime/data";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { groupFlow, type CanonicalGroupTreeView } from "@t3tools/client-runtime/zerops";
import { changeStandingLine, type StandingReader } from "@t3tools/client-runtime/zerops";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { ProjectsFlowGroup } from "./ZeropsProjectsFlow";
import { groupNameUnread } from "../ZeropsGroupTree.logic";
import {
  changesUnknownOf,
  flowStepsAwaiting,
  groupFlowInputOf,
  groupMemberFactsOf,
  lastMergedCode,
} from "./projectsView.logic";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { mateConversationsReadAtom } from "~/zerops/useMenuMateReadings";
import {
  candidateHoldingAtom,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";
import { applicationFlowAtom } from "~/zerops/applicationFlow";
import type { ProjectFlows } from "~/zerops/projectFlows";

type Row = ProjectsFlowGroup<ZeropsCandidatePresentation>;

export function overviewStandingRows(
  changes: ReadonlyArray<HqNavigationChange> | undefined,
  mateProjectId: string,
  reader: StandingReader,
) {
  return (changes ?? []).flatMap((change) => {
    if (
      change.mateProjectId !== mateProjectId ||
      change.repos.some(({ repo }) => repo === RECIPE_REPO)
    )
      return [];
    const row = changeStandingLine(change, reader);
    return row === undefined ? [] : [row];
  });
}

interface ProjectsRowsInput {
  readonly groups: CanonicalGroupTreeView<ZeropsCandidatePresentation>["groups"];
  readonly flows: ProjectFlows;
  readonly lines: ReadonlyMap<string, string | undefined>;
}

export function projectsRowsAtom(input: ProjectsRowsInput) {
  const rows = input.groups.map(({ group, environments: allEnvironments }) =>
    Atom.make((get): Row => {
      const environments = allEnvironments.flatMap((entry) =>
        entry.item === undefined ? [] : [{ ...entry, item: entry.item }],
      );
      const account = get(accountReadsAtom);
      const activities = new Map(
        environments.flatMap(({ item }) => {
          const activity = get(mateActivityAtom(item.project.id));
          return activity === undefined ? [] : [[item.project.id, activity] as const];
        }),
      );
      const activityOf = (item: ZeropsCandidatePresentation) => activities.get(item.project.id);
      const members = groupMemberFactsOf(
        environments,
        activityOf,
        get(mateConversationsReadAtom),
        (projectId) =>
          account?.orgId == null
            ? undefined
            : get(account.data.project(mateRow, { orgId: account.orgId, projectId })),
        (projectId) => get(candidateHoldingAtom(projectId)),
      );
      const app =
        account?.orgId == null
          ? undefined
          : get(
              account.data.project(projectSummary, { orgId: account.orgId, appId: group.groupId }),
            );
      const reads = input.flows.flows.get(group.groupId);
      const changesUnknown = changesUnknownOf({
        offers: app === undefined ? undefined : { readRefused: app.changesRefused },
        changesFailure: reads?.changesFailure,
      });
      const awaiting = flowStepsAwaiting({
        read: reads !== undefined,
        changesKnown: reads?.changesKnown === true,
        changesUnknown,
        readOut: input.flows.hqAddress !== undefined,
      });
      const isStop = (role: string | undefined) => role === "stage" || role === "prod";
      const flow = groupFlow(
        groupFlowInputOf({
          groupId: group.groupId,
          members,
          // Its reads are held by the surface: the overview's menu set, or one application's place lines.
          flow: get(applicationFlowAtom(group.groupId)),
          pending: group.pending,
        }),
      );
      return {
        group,
        flow,
        awaiting: awaiting.steps,
        changesAwaiting: awaiting.changes,
        mates: new Map(
          // Its Mates as their rows say (`mateRow.mate`, through `groupMemberFactsOf`).
          environments
            .filter((_, index) => members[index]?.mate !== undefined)
            .map(({ item }) => [item.project.id, item]),
        ),
        stops: new Map(
          allEnvironments
            .filter(({ role }) => isStop(role))
            .map((entry) => [entry.kind === "managed" ? entry.id : entry.project.id, entry]),
        ),
        others: environments.filter(
          ({ role }, index) => members[index]?.mate === undefined && !isStop(role),
        ),
        // Navigation owns no last-merged summary. Already-held detail may enrich this fallback.
        lastMerged: reads === undefined ? undefined : lastMergedCode(reads.merged),
        line: input.lines.get(group.groupId),
        placeholder: groupNameUnread(group),
      };
    }).pipe(
      Atom.withEquality<Row>((a, b) =>
        sameValue(
          { ...a, mates: [...a.mates], stops: [...a.stops] },
          { ...b, mates: [...b.mates], stops: [...b.stops] },
        ),
      ),
    ),
  );
  return Atom.make((get) => rows.map((row) => get(row)));
}

export function useProjectsPageRows(input: ProjectsRowsInput): ReadonlyArray<Row> {
  const { groups, flows, lines } = input;
  const atom = useMemo(() => projectsRowsAtom({ groups, flows, lines }), [groups, flows, lines]);
  return useAtomValue(atom);
}
