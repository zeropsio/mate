import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { projectMates, type ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { NeedsYouItem, ReadAccessRead } from "@t3tools/client-runtime/data";
import { workReference } from "@t3tools/shared/hqWork";
import { useMemo } from "react";

import {
  OpenOverviewWork,
  Overview,
  OverviewStepButton,
  type OverviewStep,
} from "~/components/settingsNext/overview/Overview";
import {
  mateCardAddresses,
  overviewDevLine,
  overviewNextStep,
} from "~/components/settingsNext/overview/overview.logic";
import { useSettingsPlaceRows } from "~/components/settingsNext/places/useSettingsPlaceRows";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useAddMate } from "~/zerops/newMate";
import { useOpenPutLive } from "~/zerops/putLive";
import { useEnvironmentOffers } from "~/zerops/useAddEnvironment";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useHeldHqAppDetail } from "~/zerops/useHqAppDetail";
import { useNeedsYou } from "~/zerops/useNeedsYou";
import { useNowMs } from "~/zerops/useNowMs";
import { OverviewCodeRow } from "./github/GithubRepoRows";
import {
  OverviewMateCards,
  overviewMateAddresses,
  overviewMateDoors,
  OverviewMateRows,
  OverviewPlaces,
} from "./project/ProjectPageBody";
import { OverviewAccessView, useOverviewAccess } from "./projects/ProjectPeople";
import { ProjectSpendRowView, useProjectSpend } from "./projects/ProjectSpend";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { useApplicationAddresses } from "./system/useApplicationAddresses";
import type { ApplicationPlaces } from "./system/useApplicationPlaces";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";

const NO_SEARCH = {};
const NO_MATES = [] as const;
const MATE_CELLS = 6;

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

export function ProjectOverview({
  application,
  groupId,
  readRequests,
  readOnly,
  waits,
}: {
  readonly application: ApplicationPlaces;
  readonly groupId: string;
  /** Open read requests, for a viewer who can decide them. */
  readonly readRequests: ReadAccessRead | undefined;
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
          readRequests={readRequests}
          readOnly={readOnly}
          waits={waits}
        />
      ),
    }),
    [application, groupId, readRequests, readOnly, waits],
  );
  return <ZeropsProjectsContent project={project} search={NO_SEARCH} />;
}

function ProjectOverviewRead<T>({
  application,
  entry,
  groupId,
  props,
  readRequests,
  readOnly,
  waits,
}: {
  readonly application: ApplicationPlaces;
  readonly entry: ProjectsFlowGroup<T> | undefined;
  readonly groupId: string;
  readonly readRequests: ReadAccessRead | undefined;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly readOnly: boolean;
  readonly waits: ReadonlyArray<NeedsYouItem>;
}) {
  const { flow, groupRead, release, workReading, workRows } = application;
  const detail = useHeldHqAppDetail(groupId);
  const { rows: placeRows } = useSettingsPlaceRows(application, groupId);
  const {
    addresses,
    mateReads,
    read: addressesRead,
  } = useApplicationAddresses(groupId, application);
  const orgId = useAccountOrgId();
  const members = useProjection(
    projectMates,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const { people: access, openAccess } = useOverviewAccess(groupId, readRequests);
  const addMate = useAddMate();
  const addDoor = useAddMateDoor()(groupId);
  const showAdd = !readOnly && addDoor.kind === "offered";
  const { byMate } = useNeedsYou();
  const mateCount = members?.length;
  const matesShown = MATE_CELLS - Number(showAdd);
  const moreMates = mateCount !== undefined && mateCount > matesShown ? mateCount : undefined;
  const needsSomeone = (member: NonNullable<typeof members>[number]) =>
    Number(
      (byMate[member.projectId ?? ""]?.count ?? 0) > 0 ||
        (member.placement?.mate?.work?.failed.length ?? 0) > 0 ||
        member.placement?.person?.waitsOnViewer === true,
    );
  const mates =
    moreMates === undefined
      ? members
      : members
          ?.toSorted((left, right) => needsSomeone(right) - needsSomeone(left))
          .slice(0, matesShown);
  const env = useEnvironmentOffers()(groupId);
  const { blocked } = useEnvironmentCreationActivity();
  const openPutLive = useOpenPutLive();
  const canPutLive = !readOnly && env?.production === true && !blocked.has(groupId);
  const askFix = useAskMateToFix();
  const failing = placeRows.find(({ problem }) => problem !== undefined);
  const problem = failing?.problem;
  const fixer = useFixMates(
    problem === undefined ? undefined : { projectId: groupId, groupId },
  ).find((option) =>
    members?.some(
      (member) =>
        member.projectId === option.mateProjectId && member.placement?.person?.entry === "operates",
    ),
  );
  const releaseReading =
    !flow?.releasesKnown &&
    detail.read !== "read" &&
    detail.failure === null &&
    detail.unavailableReason === undefined;
  const type = overviewNextStep({
    reading:
      groupRead === "reading" ||
      (groupRead === "known" &&
        !readOnly &&
        (workReading || releaseReading || (problem !== undefined && !application.listed))),
    readOnly,
    failing: problem !== undefined,
    canAskFixer: fixer !== undefined,
    release: release.offered && !release.releasing,
    waits,
  });
  let step: OverviewStep | undefined;
  switch (type.kind) {
    case "failing":
      if (failing === undefined || problem === undefined || fixer === undefined) break;
      step = {
        tone: "failed",
        title: failing.down ? `${failing.title} is down` : `${failing.title}’s deploy failed`,
        line: problem.error ?? failing.reason ?? problem.ask,
        action: (
          <OverviewStepButton onClick={() => askFix(fixer.mateProjectId, problem)}>
            Ask {fixer.name} to fix it
          </OverviewStepButton>
        ),
      };
      break;
    case "release": {
      const first = release.carried?.values().next().value;
      const row = first === undefined ? undefined : workRows.get(first);
      const change = row?.change ?? (first === undefined ? null : workReference(first).change);
      // Named only by its Work row once read; before that the line says its number alone.
      const title = row === undefined || row.state === "unknown" ? undefined : row.title;
      step = {
        title: `${release.tag ?? "A release"} is ready to go live`,
        line:
          release.carries === 1 && change !== null
            ? [`Brings #${change.number}`, title].filter(Boolean).join(" ")
            : release.carries === undefined
              ? undefined
              : `Brings ${release.carries} ${release.carries === 1 ? "change" : "changes"}`,
        action: <OverviewStepButton onClick={release.onReview}>Review release</OverviewStepButton>,
      };
      break;
    }
    case "ready":
    case "waiting": {
      const row = workRows.get(type.item.sourceKey);
      const name = type.number === undefined ? "A task" : `#${type.number}`;
      const title = type.item.card?.title ?? row?.title;
      const more =
        type.kind === "waiting" && waits.length > 1
          ? `${waits.length - 1} more on the Board`
          : undefined;
      step = {
        ...(type.kind === "waiting" ? { tone: "attention" } : {}),
        title:
          type.kind === "ready"
            ? `${name} is ready to try`
            : `${type.number === undefined ? (title ?? name) : name} waits on you`,
        line:
          [type.number === undefined ? undefined : title, more].filter(Boolean).join(" · ") ||
          undefined,
        action: (
          <OpenOverviewWork groupId={groupId} work={type.item.sourceKey}>
            Open {type.number === undefined ? "task" : name}
          </OpenOverviewWork>
        ),
      };
      break;
    }
    case "failed-release":
      step = {
        tone: "attention",
        title: `${type.item.tag} waits on you`,
        line: [
          "Release failed",
          waits.length > 1 ? `${waits.length - 1} more on the Board` : undefined,
        ]
          .filter(Boolean)
          .join(" · "),
        action: <OverviewStepButton onClick={release.onReview}>Review release</OverviewStepButton>,
      };
      break;
  }
  const reading = type.kind === "reading";
  const spend = useProjectSpend({ appId: groupId });
  const { shown: repos } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const now = useNowMs(repos?.some(({ remote }) => remote?.expiresAt != null) ?? false);
  return (
    <Overview
      access={
        <OverviewAccessView
          groupId={groupId}
          openAccess={openAccess}
          people={access.kind === "people" ? access.people : undefined}
          status={access.kind === "unreadable" ? access.line : undefined}
        />
      }
      code={
        <OverviewCodeRow groupId={groupId} now={now} read={application.groupRead} repos={repos} />
      }
      groupId={groupId}
      moreMates={reading ? undefined : moreMates}
      mates={
        mateCount === 0 && !showAdd ? null : (
          <OverviewMateCards
            count={mateCount}
            onAdd={showAdd ? () => addMate(groupId) : undefined}
            unavailable={mateCount === undefined && groupRead === "unavailable"}
          >
            <OverviewMateRows
              entry={entry}
              doors={(key, projectId, opens) =>
                overviewMateDoors({
                  groupId,
                  mate: key,
                  vault: opens,
                })
              }
              addresses={(projectId) =>
                overviewMateAddresses(
                  addressesRead === "ready"
                    ? mateCardAddresses(addresses, mateReads.get(projectId), projectId)
                    : undefined,
                )
              }
              keys={mates ?? NO_MATES}
              listed={application.listed}
              props={props}
            />
          </OverviewMateCards>
        )
      }
      places={
        <OverviewPlaces
          dev={overviewDevLine({ mates: mateCount, openDrafts: detail.openChanges?.length })}
          groupId={groupId}
          onPutLive={canPutLive ? () => openPutLive(groupId) : undefined}
          places={placeRows}
          putLivePrimary={step === undefined && (mateCount ?? 0) > 0}
          read={reading ? "reading" : groupRead}
          spend={spend.places}
        />
      }
      reading={reading}
      spend={<ProjectSpendRowView appId={groupId} retry={spend.retry} state={spend.state} />}
      step={step}
    />
  );
}
