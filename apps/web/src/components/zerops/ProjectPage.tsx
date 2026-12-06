import { useAtomValue } from "@effect/atom-react";
import { workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { nameUnderApp, productionRelease } from "@t3tools/client-runtime/zerops";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { useMemo } from "react";

import { projectMates } from "~/components/settingsNext/mates/mates.logic";
import {
  Overview,
  OverviewBoardButton,
  OverviewStepButton,
  type OverviewStep,
} from "~/components/settingsNext/overview/Overview";
import { overviewNextStep } from "~/components/settingsNext/overview/overview.logic";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useOpenPutLive } from "~/zerops/putLive";
import { useOpenReview } from "~/zerops/review";
import { useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { OverviewRepoRows } from "./github/GithubRepoRows";
import { OverviewMateCards, OverviewMateRows, OverviewPlaces } from "./project/ProjectPageBody";
import { liveBrought } from "./project/projectPage.logic";
import { mergingLine } from "./projectMerging/projectMerging.logic";
import { OverviewAccessView, useOverviewAccess } from "./projects/ProjectPeople";
import { ProjectOverviewSpend } from "./projects/ProjectSpend";
import { placeLabel } from "./projects/projectCard.logic";
import { spendPartsOf } from "./projects/projectSpend.logic";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { fixProblemOf } from "./SidebarProductionChip.logic";
import type { useApplicationPlaces } from "./system/useApplicationPlaces";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";

const NO_SEARCH = {};
const EMPTY_SPEND_PARTS = { production: [], stages: [], mates: [] };
const NO_MATES = [] as const;
const MATES_SHOWN = 4;
type Application = ReturnType<typeof useApplicationPlaces>;

export function ProjectOverview({
  application,
  groupId,
  readOnly,
  waits,
}: {
  readonly application: Application;
  readonly groupId: string;
  readonly readOnly: boolean;
  readonly waits: ReadonlyArray<NeedsYouItem>;
}) {
  const project = useMemo(
    (): ProjectPageSlot => ({
      groupId,
      render: ({ entry, props }) => (
        <ProjectOverviewRead
          application={application}
          entry={entry}
          groupId={groupId}
          props={props}
          readOnly={readOnly}
          waits={waits}
        />
      ),
      unread: () => (
        <ProjectOverviewRead
          application={application}
          groupId={groupId}
          readOnly={readOnly}
          waits={waits}
        />
      ),
    }),
    [application, groupId, readOnly, waits],
  );
  return <ZeropsProjectsContent project={project} search={NO_SEARCH} />;
}

function ProjectOverviewRead<T>({
  application,
  entry,
  groupId,
  props,
  readOnly,
  waits,
}: {
  readonly application: Application;
  readonly entry?: ProjectsFlowGroup<T>;
  readonly groupId: string;
  readonly props?: ZeropsProjectsFlowProps<T>;
  readonly readOnly: boolean;
  readonly waits: ReadonlyArray<NeedsYouItem>;
}) {
  const { flow, groupFlow, places, release } = application;
  const tree = useAtomValue(menuTreeAtom);
  const members = useMemo(
    () =>
      projectMates(tree.groups, groupId) ?? (tree.undrawn.includes(groupId) ? NO_MATES : undefined),
    [groupId, tree.groups, tree.undrawn],
  );
  const mates = useMemo(
    () => members?.filter((member) => member.placement?.mate?.automated !== true),
    [members],
  );
  const access = useOverviewAccess(groupId);
  const merging = useAppMergers(groupId);
  const addMate = useAddMate();
  const addDoor = useAddMateDoor()(groupId);
  const env = useEnvironmentOffers()(groupId);
  const { blocked } = useEnvironmentCreationActivity();
  const openPutLive = useOpenPutLive();
  const openReview = useOpenReview();
  const ready = waits.find(
    (item) =>
      item.kind === "work" &&
      item.projectId !== null &&
      (item.ask.kind === "accept" || item.ask.kind === "accept-merge") &&
      workReference(item.sourceKey).change !== null,
  );
  const change = ready === undefined ? null : workReference(ready.sourceKey).change;
  const readyMate =
    ready?.kind === "work"
      ? mates?.find((member) => member.projectId === ready.projectId)?.placement?.name
      : undefined;
  const askFix = useAskMateToFix();
  const fixer = useFixMates({ projectId: groupId, groupId }).find((option) =>
    mates?.some(
      (member) =>
        member.projectId === option.mateProjectId && member.placement?.person?.entry === "operates",
    ),
  );
  const failing = places.flatMap((line) => {
    const id = line.projectId ?? "";
    const chip =
      line.kind === "production" ? application.productionChip : application.stageChips?.get(id);
    if (chip === undefined) return [];
    const problem = fixProblemOf({
      chip,
      failure: flow?.releasesKnown ? flow.releaseFailure : undefined,
      down: application.down?.get(id) ?? [],
      ...(line.kind === "stage" ? { name: line.name } : {}),
    });
    return problem === undefined ? [] : [{ chip, line, problem }];
  })[0];
  const type = overviewNextStep(
    {
      failing: failing !== undefined,
      releaseWaiting: release.offered && !release.releasing,
      changeReady: change !== null,
      boardWaiting: waits.length,
      mateCount: mates?.length,
      notLive:
        flow?.declarationsRead === true &&
        groupFlow?.production.kind !== "unread" &&
        flow.outside === undefined &&
        !flow.environments.some(({ tier }) => tier === "production") &&
        groupFlow?.production.kind !== "creating",
    },
    {
      readOnly,
      canAskFixer: fixer !== undefined,
      addMate: addDoor,
      canPutLive: env?.production === true && !blocked.has(groupId),
    },
  );
  let step: OverviewStep | undefined;
  switch (type) {
    case "failing":
      if (failing === undefined || fixer === undefined) break;
      step = {
        kind: type,
        title:
          failing.chip.state === "down"
            ? `${placeLabel(failing.line)} is down`
            : `${placeLabel(failing.line)}’s last deploy failed`,
        line: `${fixer.name} investigates what failed and proposes a fix.`,
        action: (
          <OverviewStepButton onClick={() => askFix(fixer.mateProjectId, failing.problem)}>
            Ask {fixer.name} to fix it
          </OverviewStepButton>
        ),
      };
      break;
    case "release":
      step = {
        kind: type,
        title:
          release.tag === undefined ? "A release is waiting" : `${release.tag} is ready to release`,
        line: "See what would go to Production before you release.",
        action: <OverviewStepButton onClick={release.onReview}>Review release</OverviewStepButton>,
      };
      break;
    case "ready":
      if (change === null) break;
      step = {
        kind: type,
        title:
          readyMate === undefined
            ? "A change is ready to try"
            : `${nameUnderApp(readyMate, application.groupName)} has a change ready to try`,
        line: "Open the change to try its preview and review what changed.",
        action: (
          <OverviewStepButton
            onClick={(from) =>
              openReview(
                { kind: "change", groupId, repository: change.repo, number: change.number },
                { from },
              )
            }
          >
            Try it
          </OverviewStepButton>
        ),
      };
      break;
    case "board":
      step = {
        kind: type,
        title:
          waits.length === 1
            ? "One item on the Board needs you"
            : `${waits.length} items on the Board need you`,
        line: "See what is waiting for your answer.",
        action: <OverviewBoardButton groupId={groupId} />,
      };
      break;
    case "add":
      step = {
        kind: type,
        title: "Add a Mate to start work here",
        line: "It gets its own workspace and preview.",
        action: (
          <OverviewStepButton onClick={() => addMate(groupId)}>Add a Mate</OverviewStepButton>
        ),
      };
      break;
    case "not-live":
      step = {
        kind: type,
        title: "Not live yet",
        line: "Set up Production to give this project a live address.",
        action: (
          <OverviewStepButton onClick={() => openPutLive(groupId)}>Put it live</OverviewStepButton>
        ),
      };
      break;
  }
  const released = productionRelease(flow)?.tag;
  const parts = useMemo(
    () => (groupFlow === undefined ? EMPTY_SPEND_PARTS : spendPartsOf(groupFlow)),
    [groupFlow],
  );
  const repos = flow?.codeRepos ?? flow?.repos;
  const now = useNowMs(repos?.some(({ remote }) => remote?.expiresAt != null) ?? false);
  const mirror = useGitMirrorApps(
    repos?.some(({ remote }) => remote?.via === "app" && remote.invalidSince !== null) ?? false,
  );
  const session = useZeropsSessionOptional();
  const orgName = session?.activeOrganization?.name;
  return (
    <Overview
      access={
        <OverviewAccessView
          merging={merging.people === undefined ? undefined : mergingLine(merging.people)}
          people={access.kind === "people" ? access.people : undefined}
          status={access.kind === "unreadable" ? access.line : undefined}
        />
      }
      accessEditable={!readOnly && viewerOffers(session).editAccess}
      code={
        <OverviewRepoRows
          apps={mirror.apps?.kind === "ready" ? mirror.apps : null}
          groupId={groupId}
          now={now}
          orgName={orgName}
          repos={repos}
        />
      }
      groupId={groupId}
      mateCount={mates?.length}
      mates={
        <OverviewMateCards
          count={mates?.length}
          onAdd={
            !readOnly && type !== "add" && addDoor.kind === "offered"
              ? () => addMate(groupId)
              : undefined
          }
        >
          {entry === undefined || props === undefined ? null : (
            <OverviewMateRows
              entry={entry}
              keys={mates?.slice(0, MATES_SHOWN) ?? NO_MATES}
              props={props}
            />
          )}
        </OverviewMateCards>
      }
      places={
        <OverviewPlaces
          addressCounts={application.addressCounts}
          brought={liveBrought(flow)}
          groupId={groupId}
          lines={places}
          read={application.groupRead}
          released={released}
        />
      }
      spend={<ProjectOverviewSpend appId={groupId} parts={parts} />}
      step={step}
    />
  );
}
