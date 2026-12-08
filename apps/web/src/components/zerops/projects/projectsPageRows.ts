import { mateSignInAttention } from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateStatusOf, mateStatusWords } from "@t3tools/client-runtime/data/mateStatus";
import { formatDayAwareTimestamp, formatUpcomingTimestamp } from "~/timestampFormat";
/** Projects presentation joins each row's keyed owner evidence, independently of its neighbors. */
import { useAtomValue } from "@effect/atom-react";
import {
  applicationPlacesAtom,
  accountReadsAtom,
  hqProjectPerson,
  projectSummary,
  mateSignIn,
} from "@t3tools/client-runtime/data";
import { groupFlow, hasMate, type CanonicalGroupTreeView } from "@t3tools/client-runtime/zerops";
import { changeStandingLine, type StandingReader } from "@t3tools/client-runtime/zerops";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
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
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import type { ProjectFlows, useStopDeploymentsShown } from "~/zerops/projectFlows";

type Row = ProjectsFlowGroup<ZeropsCandidatePresentation>;

export function overviewStandingRows(
  changes: ReadonlyArray<HqNavigationChange> | undefined,
  mateProjectId: string,
  reader: StandingReader,
) {
  return (changes ?? []).flatMap((change) => {
    if (change.mateProjectId !== mateProjectId || change.repo === RECIPE_REPO) return [];
    const row = changeStandingLine(change, reader);
    return row === undefined ? [] : [row];
  });
}

interface ProjectsRowsInput {
  readonly groups: CanonicalGroupTreeView<ZeropsCandidatePresentation>["groups"];
  readonly flows: ProjectFlows;
  readonly deployments: ReturnType<typeof useStopDeploymentsShown>;
  readonly lines: ReadonlyMap<string, string | undefined>;
}

export function projectsRowsAtom(input: ProjectsRowsInput, viewer?: string) {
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
          account?.orgId != null &&
          get(account.data.project(hqProjectPerson, { orgId: account.orgId, projectId }))
            ?.waitsOnViewer === true,
        (projectId) =>
          account?.orgId == null
            ? MATE_WORD
            : get(account.data.project(mateRow, { orgId: account.orgId, projectId })).name,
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
          flow: reads,
          deployments: input.deployments,
          pending: group.pending,
          places: get(applicationPlacesAtom(group.groupId)).places,
        }),
      );
      const statuses = environments.flatMap(({ item }, index) => {
        const name = members[index]?.mate?.name;
        if (name === undefined) return [];
        const signIn =
          account?.orgId == null
            ? undefined
            : get(
                account.data.project(mateSignIn, {
                  orgId: account.orgId,
                  projectId: item.project.id,
                  viewer,
                }),
              );
        const status = mateStatusOf(
          activityOf(item),
          signIn === undefined ? null : mateSignInAttention(signIn, name),
        );
        return status === null ? [] : [{ projectId: item.project.id, name, status }];
      });
      const attention =
        statuses.find(({ status }) => status.kind === "answer" || status.kind === "sign-in") ??
        statuses[0];
      const words =
        attention === undefined
          ? undefined
          : mateStatusWords(attention.status, attention.name, {
              upcoming: (iso) => formatUpcomingTimestamp(iso, "locale"),
              past: (iso) => formatDayAwareTimestamp(iso, "locale"),
            });
      return {
        group,
        flow:
          attention === undefined || words === undefined
            ? flow
            : {
                ...flow,
                nextStep: {
                  kind: attention.status.severity === "danger" ? "fix-mate" : "answer-mate",
                  text: words.cause,
                  verb: words.action,
                  target: { kind: "mate", projectId: attention.projectId },
                },
              },
        awaiting: awaiting.steps,
        changesAwaiting: awaiting.changes,
        mates: new Map(
          environments
            .filter(({ item }) => hasMate(item))
            .map(({ item }) => [item.project.id, item]),
        ),
        stops: new Map(
          allEnvironments
            .filter(({ role }) => isStop(role))
            .map((entry) => [entry.kind === "managed" ? entry.id : entry.project.id, entry]),
        ),
        others: environments.filter(({ item, role }) => !hasMate(item) && !isStop(role)),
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
  const { groups, flows, deployments, lines } = input;
  const viewer = useZeropsSessionOptional()?.user?.id;
  const atom = useMemo(
    () => projectsRowsAtom({ groups, flows, deployments, lines }, viewer),
    [groups, flows, deployments, lines, viewer],
  );
  return useAtomValue(atom);
}
