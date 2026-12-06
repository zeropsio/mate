/**
 * The project's places, read from their owners and wired to their doors: the popover the app bar's
 * project part and the left menu's globe open, and the project page's Places. Nothing is read
 * while it is closed.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import {
  PLACE_TROUBLE_WORDS,
  PROJECT_PLACES_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import type { PlaceRow } from "@t3tools/client-runtime/zerops/work/projectPlaces";
import { releaseMeterOf } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { use, useMemo, useState, type ReactElement, type ReactNode } from "react";

import { toastManager } from "~/lib/toasts";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useAskMateToFix, type FixProblem } from "~/zerops/fixRequest";
import { OpenInMatePanelContext } from "~/zerops/openInMatePanel";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";
import { useOpenReview } from "~/zerops/review";
import { useAppWork } from "~/zerops/useAppWork";
import { useMateFaces } from "~/zerops/useBoardTasks";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { submitZeropsWrite } from "~/zerops/zeropsWrite";

import {
  ProjectPlacesPanel,
  ProjectPlacesPopup,
  type ProjectPlacesDoors,
} from "./ProjectPlacesPanel";
import { narrowPlaces, projectPlacesFacts, type PlacesNarrowing } from "./projectPlacesFacts.logic";
import { fixProblemOf } from "./SidebarProductionChip.logic";
import { useApplicationAddresses } from "./system/useApplicationAddresses";
import { useApplicationPlaces } from "./system/useApplicationPlaces";

interface ProjectPlacesTarget {
  readonly groupId: string;
  readonly projectName: string;
  /**
   * The Mate whose conversation it opens from: its Drafts stand as rows and it is asked to fix.
   * Absent (the left menu, the project page), the reader's own Mates are.
   */
  readonly ownMate?: string | undefined;
  /** One place or one Mate's work alone (a place's or a Mate's card); the whole project where absent. */
  readonly narrowing?: PlacesNarrowing | undefined;
}

/** The places in their popover under `trigger`, read only while open. */
export function ProjectPlacesPopover({
  trigger,
  children,
  surface,
  align,
  ...target
}: ProjectPlacesTarget & {
  readonly trigger: ReactElement;
  readonly children?: ReactNode;
  readonly surface: string;
  readonly align?: "start" | "center" | "end" | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <ProjectPlacesPopup
      align={align ?? "start"}
      renderContent={(touch) => (
        <ProjectPlacesRead {...target} onClose={() => setOpen(false)} touch={touch} />
      )}
      label={PROJECT_PLACES_WORDS.label(target.projectName)}
      onOpenChange={setOpen}
      open={open}
      surface={surface}
      trigger={trigger}
    >
      {children}
    </ProjectPlacesPopup>
  );
}

const NO_APPS: ReadonlyArray<string> = [];

/** The places read and drawn, for a popup the caller holds (`onClose` shuts it as a door opens). */
export function ProjectPlacesRead({
  groupId,
  projectName,
  ownMate,
  narrowing,
  touch = false,
  form,
  onClose,
}: ProjectPlacesTarget & {
  readonly touch?: boolean;
  /** Its rows in the popover, under its head, or alone in the project page's section. */
  readonly form?: "popover" | "section" | undefined;
  readonly onClose: () => void;
}) {
  const application = useApplicationPlaces(groupId);
  const { addresses } = useApplicationAddresses(groupId, application);
  const work = useAppWork(groupId);
  const people = useAtomValue(shownHqPersonFactsAtom);
  const faces = useMateFaces();
  const { groupFlow, flow, productionChip, stageChips, down } = application;
  // The release going out is measured by its steps, as the app bar's slot measures it.
  const going = productionChip?.state === "releasing" ? (productionChip.next ?? null) : null;
  const goingIds = useMemo(() => (going === null ? NO_APPS : [groupId]), [going, groupId]);
  const environments = useAppsEnvironments(goingIds)[groupId]?.environments;
  const production = environments?.find((environment) => environment.tier === "production");
  const releaseMeter = useMemo(
    () => releaseMeterOf(production?.jobs ?? [], going),
    [going, production?.jobs],
  );
  const own = useMemo(
    () => (projectId: string) =>
      ownMate === undefined ? people[projectId]?.mine === true : projectId === ownMate,
    [ownMate, people],
  );
  const read = useMemo(
    () =>
      application.groupRead === "reading"
        ? undefined
        : projectPlacesFacts({
            groupFlow,
            flow,
            addresses,
            productionChip,
            stageChips,
            down,
            work,
            own,
            releaseMeter,
          }),
    [
      addresses,
      releaseMeter,
      application.groupRead,
      down,
      flow,
      groupFlow,
      own,
      productionChip,
      stageChips,
      work,
    ],
  );
  const facts = useMemo(
    () => (read === undefined || narrowing === undefined ? read : narrowPlaces(read, narrowing)),
    [narrowing, read],
  );

  const fixer = groupFlow?.mates.find(({ projectId }) => own(projectId));
  const productionStop =
    groupFlow !== undefined && "stop" in groupFlow.production
      ? groupFlow.production.stop.id
      : undefined;
  // What the Mate is asked to fix: the chip's own fix problem for a place, the build for a Draft.
  const problemOf = (row: PlaceRow): FixProblem | undefined => {
    const stop = row.at === "live" ? productionStop : stopOfRow(row);
    const chip =
      row.at === "live" ? productionChip : stop === undefined ? undefined : stageChips.get(stop);
    if (row.at === "progress" || row.at === "review")
      return {
        what: `#${row.chip?.text ?? ""} ${PLACE_TROUBLE_WORDS.buildFailed}`,
        ask: PROJECT_PLACES_WORDS.fixBuild,
      };
    return chip === undefined
      ? undefined
      : fixProblemOf({
          chip,
          failure: row.at === "live" ? flow?.releaseFailure : undefined,
          down: stop === undefined ? [] : (down.get(stop) ?? []),
          name: row.at === "live" ? undefined : row.word,
        });
  };
  const productionProject = facts?.production?.projectId;
  const offers = useProjectRoleOffers(productionProject);
  const doors = usePlacesDoors({
    groupId,
    projectName,
    productionProject,
    productionStop,
    mates: groupFlow?.mates.map(({ projectId }) => projectId) ?? [],
    addresses,
    fixer: fixer?.projectId,
    problemOf,
    onClose,
  });
  return (
    <ProjectPlacesPanel
      doors={doors}
      faces={faces}
      facts={facts}
      fixer={fixer?.name}
      form={form}
      may={{
        manageAddresses: offers.manageAddresses,
        release: work.mayRelease === true,
        start: offers.start,
      }}
      projectName={projectName}
      touch={touch}
    />
  );
}

/** Every door out of the places, each closing the popup as it opens. */
function usePlacesDoors(input: {
  readonly groupId: string;
  readonly projectName: string;
  readonly productionProject: string | undefined;
  readonly productionStop: string | undefined;
  readonly mates: ReadonlyArray<string>;
  readonly addresses: ReturnType<typeof useApplicationAddresses>["addresses"];
  readonly fixer: string | undefined;
  readonly problemOf: (row: PlaceRow) => FixProblem | undefined;
  readonly onClose: () => void;
}): ProjectPlacesDoors {
  const {
    groupId,
    productionProject,
    productionStop,
    mates,
    addresses,
    fixer,
    problemOf,
    onClose,
  } = input;
  const navigate = useNavigate();
  const router = useRouter();
  const orgId = useAccountOrgId();
  const operations = useAccountOperations();
  const openInPanel = use(OpenInMatePanelContext);
  const openReview = useOpenReview();
  const askToFix = useAskMateToFix();
  const closing =
    <A extends ReadonlyArray<unknown>>(door: (...args: A) => void) =>
    (...args: A) => {
      onClose();
      door(...args);
    };
  const manage = (projectId: string | undefined, intent?: "add-domain") => {
    if (orgId === null || projectId === undefined) return;
    useAddressesSheet
      .getState()
      .open({ orgId, projectId, groupId, ...(intent === undefined ? {} : { intent }) });
  };
  return {
    onOpenPage: closing(() => {
      void navigate({ to: "/group/$groupId/settings", params: { groupId } });
    }),
    onDomains: closing((intent) => manage(productionProject, intent)),
    onVersions: closing(() => {
      const { publicHref } = router.buildLocation(previewWindowLocation(groupId));
      window.open(publicHref, "_blank", "noopener,noreferrer");
    }),
    onSettings: closing(() => {
      void navigate({ to: "/group/$groupId/settings", params: { groupId } });
    }),
    onOpen: closing((row, place) => {
      const address = addresses.find(({ key }) => key === place.key);
      if (address === undefined || openInPanel === null) return;
      openInPanel(
        groupId,
        row.mate === undefined ? mates : [row.mate.projectId],
        address.tab,
        address.url,
      );
    }),
    onPlacePage: closing((row) => {
      const projectId = row.at === "live" ? productionStop : stopOfRow(row);
      if (projectId === undefined) return;
      void navigate({ to: "/group/$groupId/$projectId", params: { groupId, projectId } });
    }),
    onManageAddresses: closing((row) => manage(row.projectId)),
    onStartProject:
      orgId === null
        ? undefined
        : ({ projectId }) => {
            submitZeropsWrite(operations, orgId, { kind: "start-project", projectId }).catch(
              (cause: unknown) => {
                toastManager.add({
                  type: "error",
                  title: PROJECT_PLACES_WORDS.startFailed,
                  description: zeropsErrorMessage(cause),
                });
              },
            );
          },
    onAskToFix:
      fixer === undefined
        ? undefined
        : closing((row) => {
            const problem = problemOf(row);
            if (problem !== undefined) askToFix(fixer, problem);
          }),
    onRollBack: closing((row) => {
      if (row.rollBackTo !== undefined)
        openReview({ kind: "rollback", groupId, tag: row.rollBackTo });
    }),
    onReleaseAgain: closing(() => {
      openReview({ kind: "release", groupId });
    }),
    platformUrl: zeropsProjectUrl,
  };
}

/** A stage row's stop: its key names it (`projectPlaces`' `stage:<stop id>`). */
function stopOfRow(row: PlaceRow): string | undefined {
  return row.at === "merged" || row.at === "stage" ? row.key.slice("stage:".length) : undefined;
}
