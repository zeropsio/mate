import { useAtomValue } from "@effect/atom-react";
import { flowChange, nameUnderApp } from "@t3tools/client-runtime/zerops";
import type { ReleaseFailure } from "@t3tools/client-runtime/zerops/releaseFacts";
import { useCallback, useMemo } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import type { WorkReference } from "~/rightPanelStore";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useChangePlacement, useHqAddress } from "~/zerops/projectFlows";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";

import { fixProblemOf } from "../SidebarProductionChip.logic";
import { applicationChangeStandings } from "../SidebarProjectReview.logic";
import { useReleaseOfferFromWork } from "../ZeropsReleaseVerb";
import { boardChangeRows } from "./boardChanges.logic";
import type { BoardChangesView, BoardView } from "./boardView";
import { boardStagesOf } from "./taskBoard.logic";

/**
 * The Board's change rows and the ways to open an ask, shared with the Overview card.
 */
export function useBoardRows(
  groupId: string,
  { faceOf, asks }: Pick<BoardView, "faceOf" | "asks">,
  onPick: (taskId: string) => void,
  failure: ReleaseFailure | undefined,
  onSelectChange?: (work: WorkReference) => void,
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
  const release = useReleaseOfferFromWork(groupId, work);
  const askedToFix = asks?.find((ask) => ask.kind === "release-failed")?.tag;
  const failedTag = release.releasing
    ? undefined
    : onSelectChange === undefined
      ? askedToFix
      : (failure?.tag ?? askedToFix);
  const [fixer] = useFixMates(
    failedTag === undefined ? undefined : { projectId: groupId, groupId },
  );
  const askToFix = useAskMateToFix();
  const fixRelease: BoardView["fixRelease"] =
    failedTag === undefined || fixer === undefined
      ? undefined
      : {
          name: fixer.name,
          press: () => {
            const problem =
              failure !== undefined && failure.tag === failedTag
                ? fixProblemOf({
                    chip: { label: "prod", state: "failed" },
                    serving: work.answer?.live?.tag ?? undefined,
                    failure,
                    down: [],
                  })
                : undefined;
            askToFix(
              fixer.mateProjectId,
              problem ?? {
                what: `Production's release ${failedTag} did not go live`,
                ask: "Find out why, fix it, and release again.",
              },
            );
          },
        };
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
  const openChange = (repository: string, number: number, from: HTMLElement) => {
    if (onSelectChange === undefined)
      openReview({ kind: "change", groupId, repository, number }, { from });
    else onSelectChange({ repository, number });
  };
  const changesView: BoardChangesView = {
    sections,
    stages,
    mateOf,
    work,
    failure: detail.failure?.message,
    onOpenChange: ({ repository, number }, from) => openChange(repository, number, from),
  };
  const onOpenAsk: NonNullable<BoardView["onOpenAsk"]> = (ask, from) => {
    switch (ask.kind) {
      case "release-failed":
        release.onReview(from);
        break;
      case "task":
        onPick(ask.taskId);
        break;
      case "change":
        openChange(ask.change.repo, ask.change.number, from);
        break;
    }
  };
  return {
    changes: changesView,
    release,
    fixRelease,
    onOpenAsk,
    hasMate: members?.some(({ kind }) => kind === "mate"),
  };
}
