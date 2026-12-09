import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import {
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import type { NeedsYouItem, ReadAccessRead } from "@t3tools/client-runtime/data";
import { openDrafts, type DraftStanding } from "@t3tools/client-runtime/data/projections/work";
import { workReference } from "@t3tools/shared/hqWork";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";

import { useSettingsPlaceRows } from "~/components/settingsNext/places/useSettingsPlaceRows";
import { EnvironmentSetupCards } from "~/components/zerops/EnvironmentSetupCards";
import { OverviewCodeRow } from "~/components/zerops/github/GithubRepoRows";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import { useOverviewAccess } from "~/components/zerops/projects/ProjectPeople";
import { useProjectSpend } from "~/components/zerops/projects/ProjectSpend";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useFixMates } from "~/zerops/fixMates";
import { openSiteInPanel } from "~/zerops/openInMatePanel";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useOpenAddStage, useOpenPutLive } from "~/zerops/placeSheet";
import { UNREAD_REPOSITORIES, useProjectName, useProjectOffers } from "~/zerops/projectDoor";
import { useNowMs } from "~/zerops/useNowMs";
import { useOpenMate } from "~/zerops/useOpenMate";

import { OpenOverviewWork, Overview, OverviewStepButton, type OverviewStep } from "./Overview";
import { OverviewCostDoor, OverviewMatesDoor, OverviewPeopleDoor } from "./OverviewDoors";
import { overviewAddresses, overviewDev, overviewNextStep } from "./overview.logic";
import { OverviewPlaces } from "./OverviewPlaces";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_OPEN_DRAFTS = Atom.make<ReadonlyArray<DraftStanding> | undefined>(undefined);

/**
 * The project's Overview over its owners' reads: the next step, where the app runs, and one door
 * a tab.
 */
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
  const { flow, groupRead, release, workReading, workRows } = application;
  const { rows: placeRows } = useSettingsPlaceRows(application, groupId);
  const orgId = useAccountOrgId();
  // In the order the menu's group and the Mates tab draw them (`projectMatesInOrder`).
  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const { people: access, openAccess } = useOverviewAccess(groupId, readRequests);
  const mateCount = members?.length;
  const { putLive: canPutLive, addStage } = useProjectOffers(groupId);
  const openPutLive = useOpenPutLive();
  const askFix = useAskMateToFix();
  const failing = placeRows.find(({ problem }) => problem !== undefined);
  const problem = failing?.problem;
  const [fixer] = useFixMates(
    problem === undefined ? undefined : { projectId: groupId, groupId },
    "operated",
  );
  const releaseReading = (flow?.releasesRead ?? "unread") === "unread";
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
  const name = useProjectName(groupId);
  const { addresses, read: addressesRead } = useApplicationAddresses(groupId, application);
  const phased = useMemo(() => overviewAddresses(addresses), [addresses]);
  const drafts = useProjection(
    openDrafts,
    orgId === null ? null : { orgId, appId: groupId },
    NO_OPEN_DRAFTS,
  );
  // Each Mate's work once its Mates and HQ's open Drafts are read.
  const dev = useMemo(
    () =>
      members === undefined || drafts === undefined
        ? undefined
        : overviewDev({ mates: members, drafts, addresses: phased.dev }),
    [members, drafts, phased.dev],
  );
  const openAddStage = useOpenAddStage();
  const openMate = useOpenMate();
  // Settings holds no conversation: the Mate's opens, with its browser on the address.
  const openDraft = useCallback(
    (projectId: string, url: string) =>
      openMate({ projectId }, (thread) => openSiteInPanel(thread, url)),
    [openMate],
  );
  const setupGroups = useMemo(() => [{ groupId, name: name ?? "this project" }], [groupId, name]);
  return (
    <Overview
      doors={
        <>
          <OverviewMatesDoor
            groupId={groupId}
            members={members}
            unavailable={groupRead === "unavailable"}
          />
          <OverviewPeopleDoor
            groupId={groupId}
            openAccess={openAccess}
            people={access.kind === "people" ? access.people.length : undefined}
            status={access.kind === "unreadable" ? access.line : undefined}
          />
          <OverviewCodeRow groupId={groupId} now={now} read={application.groupRead} repos={repos} />
          <OverviewCostDoor
            groupId={groupId}
            line={spend.total}
            reading={spend.state.kind === "loading"}
            retry={spend.retry}
          />
        </>
      }
      groupId={groupId}
      reading={reading}
      setups={<EnvironmentSetupCards groups={setupGroups} />}
      places={
        <OverviewPlaces
          addresses={phased}
          addressesRead={addressesRead}
          dev={dev}
          groupId={groupId}
          mates={mateCount}
          onAddStage={addStage ? () => openAddStage(groupId) : undefined}
          onOpenDraft={openDraft}
          onPutLive={canPutLive ? () => openPutLive(groupId) : undefined}
          places={placeRows}
          putLivePrimary={step === undefined && (mateCount ?? 0) > 0}
          read={reading ? "reading" : groupRead}
        />
      }
      step={step}
    />
  );
}
