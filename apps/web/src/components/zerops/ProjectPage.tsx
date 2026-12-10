import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAtomValue } from "@effect/atom-react";
import { appWorkIsReading, workReference, type NeedsYouItem } from "@t3tools/client-runtime/data";
import { nameUnderApp } from "@t3tools/client-runtime/zerops";
import { READY_TO_ACCEPT_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { useMemo } from "react";

import { isAutomatedMate, projectMates } from "~/components/settingsNext/mates/mates.logic";
import {
  Overview,
  OverviewBoardButton,
  OverviewStepButton,
  type OverviewStep,
} from "~/components/settingsNext/overview/Overview";
import { overviewNextStep } from "~/components/settingsNext/overview/overview.logic";
import { useSettingsPlaceRows } from "~/components/settingsNext/places/useSettingsPlaceRows";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useOpenPutLive } from "~/zerops/placeSheet";
import { useOpenReview } from "~/zerops/review";
import { useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useAppWork } from "~/zerops/useAppWork";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useGitMirrorApps } from "~/zerops/useGitMirrorApps";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { OverviewRepoRows } from "./github/GithubRepoRows";
import { OverviewMateCards, OverviewMateRows, OverviewPlaces } from "./project/ProjectPageBody";
import { mergingLine } from "./projectMerging/projectMerging.logic";
import { OverviewAccessView, useOverviewAccess } from "./projects/ProjectPeople";
import { ProjectOverviewSpend } from "./projects/ProjectSpend";
import { placeLabel } from "./projects/projectCard.logic";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { fixProblemOf } from "./SidebarProductionChip.logic";
import type { useApplicationPlaces } from "./system/useApplicationPlaces";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";

const NO_SEARCH = {};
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
  readonly entry: ProjectsFlowGroup<T> | undefined;
  readonly groupId: string;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly readOnly: boolean;
  readonly waits: ReadonlyArray<NeedsYouItem>;
}) {
  const { flow, groupFlow, places, release } = application;
  const { rows: placeRows } = useSettingsPlaceRows(application, groupId);
  // How many hosts answer at each place, by the place's id.
  const addressCounts = useMemo(
    () =>
      new Map(
        application.places.flatMap((line) =>
          line.projectId === undefined
            ? []
            : [[line.projectId, new Set(line.addresses.map(({ host }) => host)).size] as const],
        ),
      ),
    [application.places],
  );
  const tree = useAtomValue(menuTreeAtom);
  const members = useMemo(
    () =>
      projectMates(tree.groups, groupId) ?? (tree.undrawn.includes(groupId) ? NO_MATES : undefined),
    [groupId, tree.groups, tree.undrawn],
  );
  const mates = useMemo(() => members?.filter((member) => !isAutomatedMate(member)), [members]);
  const mateCount = mates?.length;
  const access = useOverviewAccess(groupId);
  const work = useAppWork(groupId);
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
      line.kind === "production"
        ? application.lines.production
        : application.lines.places[id]?.chip;
    if (chip === undefined) return [];
    const problem = fixProblemOf({
      chip,
      failure: flow?.releaseFailure,
      down: application.lines.places[id]?.down ?? [],
      ...(line.kind === "stage" ? { name: line.name } : {}),
    });
    return problem === undefined ? [] : [{ chip, line, problem }];
  })[0];
  const type = overviewNextStep(
    {
      failing: failing !== undefined,
      releaseWaiting: appWorkIsReading(work) ? undefined : release.offered && !release.releasing,
      changeReady: change !== null,
      boardWaiting: waits.length,
      mateCount,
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
            ? `A change is ${READY_TO_ACCEPT_WORD}`
            : `${nameUnderApp(readyMate, application.group?.name)} has a change ${READY_TO_ACCEPT_WORD}`,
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
  const orgId = useAccountOrgId();
  const repos = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  ).shown;
  const now = useNowMs(repos?.some(({ remote }) => remote != null) ?? false);
  const mirror = useGitMirrorApps(
    repos?.some(({ remote }) => remote?.via === "app" && remote.invalidSince !== null) ?? false,
  );
  const session = useZeropsSessionOptional();
  const orgName = session?.activeOrganization?.name;
  return (
    <Overview
      access={
        <OverviewAccessView
          groupId={groupId}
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
          read={application.groupRead}
          repos={repos}
        />
      }
      groupId={groupId}
      mateCount={mateCount}
      mates={
        <OverviewMateCards
          addStep={type === "add"}
          count={mateCount}
          onAdd={
            !readOnly && type !== "add" && addDoor.kind === "offered"
              ? () => addMate(groupId)
              : undefined
          }
          unavailable={mateCount === undefined && application.groupRead === "unavailable"}
        >
          <OverviewMateRows
            entry={entry}
            keys={mates?.slice(0, MATES_SHOWN) ?? NO_MATES}
            listed={application.listed}
            props={props}
          />
        </OverviewMateCards>
      }
      places={
        <OverviewPlaces
          addressCounts={addressCounts}
          groupId={groupId}
          places={placeRows}
          read={application.groupRead}
        />
      }
      spend={<ProjectOverviewSpend appId={groupId} />}
      step={step}
    />
  );
}
