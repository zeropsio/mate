/** Projects presentation joins each row's keyed owner evidence, independently of its neighbors. */
import { useAtomValue } from "@effect/atom-react";
import { accountReadsAtom } from "@t3tools/client-runtime/data";
import { mateRow } from "@t3tools/client-runtime/data/projections/mate";
import { groupFlow, type CanonicalGroupTreeView } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import type { ProjectsFlowGroup } from "./ZeropsProjectsFlow";
import { groupNameUnread } from "../ZeropsGroupTree.logic";
import { groupFlowInputOf, groupMemberFactsOf } from "./projectsView.logic";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { mateConversationsReadAtom } from "~/zerops/useMenuMateReadings";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { applicationFlowAtom } from "~/zerops/applicationFlow";

type Row = ProjectsFlowGroup<ZeropsCandidatePresentation>;

interface ProjectsRowsInput {
  readonly groups: CanonicalGroupTreeView<ZeropsCandidatePresentation>["groups"];
  readonly lines: ReadonlyMap<string, string | undefined>;
}

function projectsRowsAtom(input: ProjectsRowsInput) {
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
      );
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
  const { groups, lines } = input;
  const atom = useMemo(() => projectsRowsAtom({ groups, lines }), [groups, lines]);
  return useAtomValue(atom);
}
