import { useAtomValue } from "@effect/atom-react";
import { flowChange, nameUnderApp } from "@t3tools/client-runtime/zerops";
import { useCallback, useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useChangePlacement, useHqAddress } from "~/zerops/projectFlows";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";

import { applicationChangeStandings } from "../SidebarProjectReview.logic";
import { boardChangeRows } from "./boardChanges.logic";
import type { BoardChangesView, BoardView } from "./boardView";
import { boardStagesOf } from "./taskBoard.logic";

/**
 * The Board's change rows and the ways to open an ask, shared with the Overview card.
 */
export function useBoardRows(
  groupId: string,
  faceOf: BoardView["faceOf"],
  onPick: (taskId: string) => void,
) {
  const detail = useHqAppDetail(groupId);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const clock = useCallback(
    (at: string) => formatShortTimestamp(at, timestampFormat),
    [timestampFormat],
  );
  const openReview = useOpenReview();
  const address = useHqAddress();
  const work = useAppWork(groupId);
  const workRows = work.rows;
  const placement = useChangePlacement(groupId);
  const { user, activeOrganization } = useZeropsSession();
  const person = useHqPersonNames(activeOrganization?.id);
  const members = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.members,
  );
  const appName = useAtomValue(
    menuTreeAtom,
    (tree) => tree.groups.find(({ id }) => id === groupId)?.name,
  );
  const mateOf = useMemo(() => {
    const mates = new Map(
      members?.flatMap((member) => {
        if (member.kind !== "mate" || member.projectId === null || member.placement?.mate == null)
          return [];
        const face = faceOf?.(member.projectId);
        return [
          [
            member.projectId,
            {
              // Until its face is read: its project's name under the application, which a
              // face's name is, so the row never names the Mate two ways while it loads.
              name: face?.name ?? (nameUnderApp(member.placement.name ?? "", appName) || "Mate"),
              tint: face?.tint,
              shape: face?.shape,
              mine: member.placement.person?.mine,
              automated: member.placement.mate.automated === true,
              previews: member.placement.mate.preview,
            },
          ] as const,
        ];
      }),
    );
    return (projectId: string) => mates.get(projectId);
  }, [appName, faceOf, members]);
  const changes = detail.changes;
  const stages = useMemo(
    () => boardStagesOf(changes, placement, workRows),
    [changes, placement, workRows],
  );
  const sections = useMemo(
    () =>
      boardChangeRows({
        changes: applicationChangeStandings(changes)?.map((change) => flowChange(change, address)),
        mateOf,
        workRows,
        reader: {
          userId: user?.id,
          person,
          clock,
        },
      }),
    [address, changes, clock, mateOf, person, workRows, user?.id],
  );
  const openChange = (repository: string, number: number, from: HTMLElement) =>
    openReview({ kind: "change", groupId, repository, number }, { from });
  const changesView: BoardChangesView = {
    sections,
    stages,
    mateOf,
    work,
    failure: detail.failure?.message,
    onOpenChange: ({ repository, number }, from) => openChange(repository, number, from),
    onReviewAll: (pulls, from) => {
      const queue = pulls.map(({ repository, number }) => ({
        kind: "change" as const,
        groupId,
        repository,
        number,
      }));
      const [first] = queue;
      if (first !== undefined) openReview(first, { from, queue });
    },
  };
  const onOpenAsk: NonNullable<BoardView["onOpenAsk"]> = (ask, from) => {
    switch (ask.kind) {
      case "release-failed":
        openReview({ kind: "release", groupId }, { from });
        break;
      case "task":
        onPick(ask.taskId);
        break;
      case "change":
        openChange(ask.change.repo, ask.change.number, from);
        break;
    }
  };
  return { changes: changesView, onOpenAsk, hasMate: members?.some(({ kind }) => kind === "mate") };
}
